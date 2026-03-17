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
    <main style={{ maxWidth: 700, margin: "0 auto", padding: 20, fontFamily: "-apple-system, BlinkMacSystemFont, sans-serif" }}>
      <Login onLogin={handleLogin} loading={loading} error={error} />

      {displayName ? <h2 style={{ marginTop: 24 }}>Welcome, {displayName}</h2> : null}

      <section>
        <h3>Upcoming Lessons</h3>
        {calendar.length === 0 ? <p>No lessons loaded yet.</p> : null}
        <ul>
          {calendar.map((item) => (
            <li key={item.id}>
              <strong>{item.title}</strong>
              {item.start ? <span> - {new Date(item.start).toLocaleString()}</span> : null}
            </li>
          ))}
        </ul>
      </section>

      <section>
        <h3>Assignments</h3>
        {assignments.length === 0 ? <p>No assignments loaded yet.</p> : null}
        <ul>
          {assignments.map((item) => (
            <li key={item.id}>
              <strong>{item.title}</strong>
              <div>{item.dueDate ? `Due ${new Date(item.dueDate).toLocaleDateString()}` : "No due date"}</div>
            </li>
          ))}
        </ul>
      </section>

      <section>
        <h3>Debug Log</h3>
        {debugLogs.length === 0 ? <p>No logs yet. Tap Login & Sync.</p> : null}
        {debugLogs.length > 0 ? (
          <pre style={{ whiteSpace: "pre-wrap", background: "#111", color: "#e5e5e5", padding: 12, borderRadius: 8, fontSize: 12 }}>
            {debugLogs.join("\n")}
          </pre>
        ) : null}
      </section>
    </main>
  );
}
