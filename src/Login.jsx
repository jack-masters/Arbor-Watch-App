import React, { useState } from "react";

export default function Login({ onLogin, loading, error }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [schoolUrl, setSchoolUrl] = useState("");
  const [contextSchool, setContextSchool] = useState("");

  const submit = async (event) => {
    event.preventDefault();
    await onLogin({
      email: email.trim(),
      password,
      schoolUrl: schoolUrl.trim() || null,
      contextSchool: contextSchool.trim() || null
    });
  };

  return (
    <div style={{ maxWidth: 460, margin: "0 auto", padding: 20, fontFamily: "-apple-system, BlinkMacSystemFont, sans-serif" }}>
      <h1 style={{ marginBottom: 12 }}>Arbor Watch</h1>
      <p style={{ marginTop: 0, color: "#666" }}>Login and sync your Arbor assignments to Apple Watch.</p>

      <form onSubmit={submit} style={{ display: "grid", gap: 12 }}>
        <input
          type="email"
          placeholder="Email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          required
        />

        <input
          type="password"
          placeholder="Password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          required
        />

        <input
          type="url"
          placeholder="School URL override (optional)"
          value={schoolUrl}
          onChange={(event) => setSchoolUrl(event.target.value)}
        />

        <input
          type="text"
          placeholder="X-Context-School value (optional)"
          value={contextSchool}
          onChange={(event) => setContextSchool(event.target.value)}
        />

        <button type="submit" disabled={loading}>
          {loading ? "Logging in..." : "Login & Sync"}
        </button>
      </form>

      {error ? <p style={{ color: "#b00020" }}>{error}</p> : null}
    </div>
  );
}
