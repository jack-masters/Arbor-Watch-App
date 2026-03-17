import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CapgoWatch } from "@capgo/capacitor-watch";
import Login from "./Login";
import ArborService from "./api/ArborService";

const STORAGE_KEY = "arbor_watch_state_v1";

function sanitizeAssignment(assignment) {
  return {
    id: String(assignment.id || `${assignment.title}-${assignment.dueDate || "no-date"}`),
    title: assignment.title || "Untitled assignment",
    dueDate: assignment.dueDate || null,
    description: assignment.description || null
  };
}

function sanitizeCalendarItem(item) {
  return {
    id: String(item.id || `${item.title}-${item.start || "no-start"}`),
    title: item.title || "Lesson",
    start: item.start || null,
    end: item.end || null,
    location: item.location || null
  };
}

export default function App() {
  const [loading, setLoading] = useState(false);
  const [initialized, setInitialized] = useState(false);
  const [error, setError] = useState("");
  const [calendar, setCalendar] = useState([]);
  const [assignments, setAssignments] = useState([]);
  const [displayName, setDisplayName] = useState("");
  const [auth, setAuth] = useState(null);
  const [lastUpdatedAt, setLastUpdatedAt] = useState(null);
  const [debugLogs, setDebugLogs] = useState([]);
  const refreshInFlightRef = useRef(false);

  const service = useMemo(() => new ArborService({
    onDebug: (entry) => {
      const meta = entry.meta ? ` ${JSON.stringify(entry.meta)}` : "";
      const line = `${entry.timestamp} ${entry.message}${meta}`;
      setDebugLogs((prev) => [...prev.slice(-24), line]);
    }
  }), []);

  const pushLog = useCallback((text) => {
    setDebugLogs((prev) => [...prev.slice(-24), `${new Date().toISOString()} ${text}`]);
  }, []);

  const persistState = useCallback((nextState) => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(nextState));
  }, []);

  const syncToWatch = useCallback(async (calendarItems, assignmentItems) => {
    await CapgoWatch.updateApplicationContext({
      data: {
        calendar: calendarItems,
        assignments: assignmentItems
      }
    });
  }, []);

  const applyData = useCallback(async (result) => {
    const cleanCalendar = (result.calendar || []).map(sanitizeCalendarItem);
    const cleanAssignments = (result.assignments || []).map(sanitizeAssignment);
    const nextDisplayName = result.user?.displayName || result.auth?.displayName || "";

    setDisplayName(nextDisplayName);
    setCalendar(cleanCalendar);
    setAssignments(cleanAssignments);
    setAuth(result.auth);
    setLastUpdatedAt(new Date().toISOString());

    persistState({
      auth: result.auth,
      user: { displayName: nextDisplayName },
      calendar: cleanCalendar,
      assignments: cleanAssignments,
      lastUpdatedAt: new Date().toISOString()
    });

    await syncToWatch(cleanCalendar, cleanAssignments);
    pushLog("Watch sync complete");
  }, [persistState, pushLog, syncToWatch]);

  const refreshFromSavedAuth = useCallback(async (savedAuth, reason = "manual") => {
    if (!savedAuth || refreshInFlightRef.current) return;

    try {
      refreshInFlightRef.current = true;
      setLoading(true);
      setError("");
      pushLog(`Refreshing data (${reason})`);
      const result = await service.refreshWithAuth(savedAuth);
      await applyData(result);
    } catch (refreshError) {
      const msg = refreshError.message || "Unable to refresh saved session.";
      setError(msg);
      pushLog(`ERROR ${msg}`);
    } finally {
      refreshInFlightRef.current = false;
      setLoading(false);
    }
  }, [applyData, pushLog, service]);

  useEffect(() => {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      setInitialized(true);
      return;
    }

    try {
      const saved = JSON.parse(raw);
      if (saved?.auth) {
        setAuth(saved.auth);
        setDisplayName(saved?.user?.displayName || saved.auth.displayName || "");
      }

      if (Array.isArray(saved?.calendar)) setCalendar(saved.calendar);
      if (Array.isArray(saved?.assignments)) setAssignments(saved.assignments);
      if (saved?.lastUpdatedAt) setLastUpdatedAt(saved.lastUpdatedAt);

      if (Array.isArray(saved?.calendar) || Array.isArray(saved?.assignments)) {
        syncToWatch(saved.calendar || [], saved.assignments || []).catch(() => {
          pushLog("Watch sync skipped during startup");
        });
      }

      if (saved?.auth) {
        refreshFromSavedAuth(saved.auth, "startup");
      }
    } catch {
      localStorage.removeItem(STORAGE_KEY);
    } finally {
      setInitialized(true);
    }
  }, [pushLog, refreshFromSavedAuth, syncToWatch]);

  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === "visible" && auth) {
        refreshFromSavedAuth(auth, "app reopen");
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [auth, refreshFromSavedAuth]);

  const handleLogin = async ({ email, password, schoolUrl, contextSchool }) => {
    try {
      setLoading(true);
      setError("");
      setDebugLogs([]);

      const result = await service.loginAndFetchData({
        email,
        password,
        schoolUrlOverride: schoolUrl,
        contextSchool
      });

      await applyData(result);
    } catch (syncError) {
      setError(syncError.message || "Unable to login and sync.");
      pushLog(`ERROR ${syncError.message || "Unknown error"}`);
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = () => {
    setAuth(null);
    setDisplayName("");
    setCalendar([]);
    setAssignments([]);
    setError("");
    setLastUpdatedAt(null);
    localStorage.removeItem(STORAGE_KEY);
    pushLog("Logged out and cleared saved session");
  };

  if (!initialized) {
    return (
      <main className="app-shell">
        <section className="panel">
          <p className="muted">Loading saved session...</p>
        </section>
      </main>
    );
  }

  return (
    <main className="app-shell">
      {!auth ? <Login onLogin={handleLogin} loading={loading} error={error} /> : null}

      {auth ? (
        <section className="panel action-panel">
          <div className="action-row">
            <h3 className="panel-title">Session Active</h3>
            <div className="button-row">
              <button className="button button-secondary" onClick={() => refreshFromSavedAuth(auth, "manual refresh")} disabled={loading}>Refresh</button>
              <button className="button button-danger" onClick={handleLogout} disabled={loading}>Logout</button>
            </div>
          </div>
          {lastUpdatedAt ? <p className="muted">Last updated: {new Date(lastUpdatedAt).toLocaleString()}</p> : null}
          {error ? <p className="error-text">{error}</p> : null}
        </section>
      ) : null}

      {displayName ? <h2 className="welcome-title">Welcome, {displayName}</h2> : null}

      <section className="panel">
        <h3 className="panel-title">Upcoming Lessons</h3>
        {calendar.length === 0 ? <p className="muted">No lessons loaded yet.</p> : null}
        <ul className="item-list">
          {calendar.map((item) => (
            <li key={item.id} className="item-card">
              <strong>{item.title}</strong>
              {item.start ? <span className="item-meta">{new Date(item.start).toLocaleString()}</span> : null}
            </li>
          ))}
        </ul>
      </section>

      <section className="panel">
        <h3 className="panel-title">Overdue & Due Assignments</h3>
        {assignments.length === 0 ? <p className="muted">No assignments loaded.</p> : null}
        <ul className="item-list">
          {assignments.map((item) => (
            <li key={item.id} className="item-card">
              <strong>{item.title}</strong>
              <div className="item-meta">{item.dueDate ? `Due ${new Date(item.dueDate).toLocaleDateString()}` : "No due date"}</div>
            </li>
          ))}
        </ul>
      </section>

      <section className="panel">
        <h3 className="panel-title">Debug Log</h3>
        {debugLogs.length === 0 ? <p className="muted">No logs yet. Tap Login & Sync.</p> : null}
        {debugLogs.length > 0 ? (
          <pre className="log-box">
            {debugLogs.join("\n")}
          </pre>
        ) : null}
      </section>

      {!auth ? (
        <section className="panel">
          <p className="muted">Login once and this app will keep your session, auto-refresh on reopen, and keep watch data cached for offline viewing.</p>
        </section>
      ) : null}
    </main>
  );
}
