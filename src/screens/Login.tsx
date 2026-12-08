import { useState } from 'react';
import type { FormEvent } from 'react';
import { login } from '../model/pv/auth';
import { APP_USER } from '../model/pv/seed';
import type { PvSession } from '../model/pv/session';
import { browserStore } from '../model/pv/store';

const field = { font: "inherit", fontSize: "13px", padding: "7px 9px", border: "1px solid #cfd5dd", borderRadius: "6px", width: "100%", boxSizing: "border-box" } as const;

/** 006 Login.aspx: User ID, Password, Log In and the error label; signs in against the seed APP_USER (parity only). */
export function Login({ onSignIn }: { onSignIn: (s: PvSession) => void }) {
  const [user, setUser] = useState('');
  const [pwd, setPwd] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setErr('');
    setBusy(true);
    login(user, pwd, APP_USER, browserStore(), new Date()).then(r => {
      setBusy(false);
      if (r.ok) return onSignIn(r.session);
      // the postback re-renders txtUser as typed and an empty password box
      setPwd('');
      setErr(r.error);
    }, error => { console.error(error); setBusy(false); });
  };

  return (
    <div data-testid="login" style={{ minHeight: "100vh", display: "flex", flexDirection: "column", fontSize: "12px", lineHeight: "16px", background: "#f4f6f9" }}>
      <header style={{ height: "48px", background: "#005daa", color: "#fff", display: "flex", alignItems: "center", gap: "10px", padding: "0 16px", borderBottom: "3px solid #ffd200", flex: "none" }}>
        <img src="/assets/rbc-logo.png" alt="RBC" style={{ width: "26px", height: "34px", objectFit: "cover" }} />
        <div style={{ font: "600 14px/1 Inter,sans-serif", letterSpacing: "-0.01em" }}>Wealth Platform</div>
        <div style={{ font: "500 10px/1 'IBM Plex Mono',monospace", letterSpacing: ".04em", padding: "3px 6px", border: "1px solid rgba(255,255,255,.5)", borderRadius: "4px" }}>UAT</div>
      </header>
      <main style={{ flex: "1", display: "flex", alignItems: "flex-start", justifyContent: "center", padding: "72px 16px" }}>
        <form onSubmit={submit} style={{ width: "100%", maxWidth: "340px", background: "#fff", border: "1px solid #e1e5eb", borderRadius: "6px", padding: "20px 22px", display: "flex", flexDirection: "column", gap: "12px" }}>
          <div style={{ display: "flex", flexDirection: "column", gap: "3px" }}>
            <h1 style={{ margin: "0", font: "600 20px/26px Inter,sans-serif", letterSpacing: "-0.02em" }}>Sign in</h1>
            <span style={{ color: "rgba(25,25,25,.56)" }}>Portfolio Viewer</span>
          </div>
          <label style={{ display: "flex", flexDirection: "column", gap: "4px", fontWeight: "600" }}>
            User ID
            <input data-testid="login-user" name="txtUser" autoComplete="username" autoFocus value={user} onChange={e => setUser(e.target.value)} style={field} />
          </label>
          <label style={{ display: "flex", flexDirection: "column", gap: "4px", fontWeight: "600" }}>
            Password
            <input data-testid="login-pwd" name="txtPwd" type="password" autoComplete="current-password" value={pwd} onChange={e => setPwd(e.target.value)} style={field} />
          </label>
          <button data-testid="login-submit" type="submit" disabled={busy} style={{ font: "inherit", fontSize: "13px", padding: "8px 12px", background: "#005daa", color: "#fff", border: "0", borderRadius: "6px", fontWeight: "600", cursor: busy ? "default" : "pointer" }}>Log In</button>
          <div data-testid="login-error" role="alert" style={{ minHeight: "16px", color: "#b3201f", fontWeight: "600" }}>{err}</div>
        </form>
      </main>
    </div>
  );
}
