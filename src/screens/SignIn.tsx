// Login.aspx: User ID, Password, Log In and the message label. The model (src/model/login.ts) decides the outcome.
import { useState } from 'react';
import type { FormEvent } from 'react';
import { PvPage } from './PvChrome';

const input = { height: "32px", padding: "0 10px", border: "1px solid #cfd5dd", borderRadius: "6px", font: "13px Inter,sans-serif", color: "#191919" };
const label = { display: "flex", flexDirection: "column" as const, gap: "4px", fontWeight: "600" };

/** `submit` returns the message to show (password cleared, user ID kept) or null when it navigated away. */
export function SignIn({ submit, initialMessage = '' }: { submit: (user: string, pwd: string) => Promise<string | null>; initialMessage?: string }) {
  const [user, setUser] = useState('');
  const [pwd, setPwd] = useState('');
  const [message, setMessage] = useState(initialMessage);
  const [busy, setBusy] = useState(false);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMessage('');
    const msg = await submit(user, pwd);
    setBusy(false);
    if (msg !== null) { setMessage(msg); setPwd(''); }
  };

  return (
    <PvPage title="Sign in">
      <form onSubmit={onSubmit} style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
        <label style={label}>User ID
          <input data-testid="pv-login-user" name="user" autoComplete="username" value={user} onChange={e => setUser(e.target.value)} style={input} />
        </label>
        <label style={label}>Password
          <input data-testid="pv-login-pwd" name="password" type="password" autoComplete="current-password" value={pwd} onChange={e => setPwd(e.target.value)} style={input} />
        </label>
        <button type="submit" data-testid="pv-login-submit" disabled={busy} style={{ height: "34px", background: "#005daa", color: "#fff", border: "none", borderRadius: "6px", font: "600 13px Inter,sans-serif", cursor: busy ? "wait" : "pointer" }}>Log In</button>
        <div role="status" aria-live="polite" data-testid="pv-login-message" style={{ minHeight: "16px", color: "#b3201f", fontWeight: "600" }}>{message}</div>
      </form>
    </PvPage>
  );
}
