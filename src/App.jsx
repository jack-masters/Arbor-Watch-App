import React, { useMemo, useState } from "react";
import { CapgoWatch } from "@capgo/capacitor-watch";
import Login from "./Login";
import ArborService from "./api/ArborService";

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
  const [error, setError] = useState("");
  const [calendar, setCalendar] = useState([]);
  const [assignments, setAssignments] = useState([]);
  const [displayName, setDisplayName] = useState("");
  const [debugLogs, setDebugLogs] = useState([]);

  const service = useMemo(() => new ArborService({
    onDebug: (entry) => {
      const meta = entry.meta ? ` ${JSON.stringify(entry.meta)}` : "";
      const line = `${entry.timestamp} ${entry.message}${meta}`;
      setDebugLogs((prev) => [...prev.slice(-24), line]);
    }
  }), []);

  const syncToWatch = async (calendarItems, assignmentItems) => {
    await CapgoWatch.updateApplicationContext({
      data: {
        calendar: calendarItems,
        assignments: assignmentItems
      }
    });
  };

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

      const cleanCalendar = (result.calendar || []).map(sanitizeCalendarItem);
      const cleanAssignments = (result.assignments || []).map(sanitizeAssignment);

      setDisplayName(result.user?.displayName || "");
      setCalendar(cleanCalendar);
      setAssignments(cleanAssignments);

      await syncToWatch(cleanCalendar, cleanAssignments);
      setDebugLogs((prev) => [...prev.slice(-24), `${new Date().toISOString()} Watch sync complete`]);
    } catch (syncError) {
      setError(syncError.message || "Unable to login and sync.");
      setDebugLogs((prev) => [...prev.slice(-24), `${new Date().toISOString()} ERROR ${syncError.message || "Unknown error"}`]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="app-shell">
      <Login onLogin={handleLogin} loading={loading} error={error} />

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
        <h3 className="panel-title">Overdue Assignments</h3>
        {assignments.length === 0 ? <p className="muted">No overdue assignments loaded.</p> : null}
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
    </main>
  );
}
