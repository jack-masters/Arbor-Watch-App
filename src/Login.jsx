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
    <section className="panel login-panel">
      <h1 className="app-title">Arbor Watch</h1>
      <p className="muted">Login and sync your Arbor assignments to Apple Watch.</p>

      <form onSubmit={submit} className="form-grid">
        <input
          className="input"
          type="email"
          placeholder="Email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          required
        />

        <input
          className="input"
          type="password"
          placeholder="Password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          required
        />

        <input
          className="input"
          type="url"
          placeholder="School URL override (optional)"
          value={schoolUrl}
          onChange={(event) => setSchoolUrl(event.target.value)}
        />

        <input
          className="input"
          type="text"
          placeholder="X-Context-School value (optional)"
          value={contextSchool}
          onChange={(event) => setContextSchool(event.target.value)}
        />

        <button className="button" type="submit" disabled={loading}>
          {loading ? "Logging in..." : "Login & Sync"}
        </button>
      </form>

      {error ? <p className="error-text">{error}</p> : null}
    </section>
  );
}
