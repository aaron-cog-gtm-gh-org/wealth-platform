// The Portfolio Viewer parts of the shell: the standalone page frame for sign-in and Error (legacy pages without
// Site.Master), the signed-in identity (Site.Master pnlUser) and the access-denied message (ClientSearch err=1).
import type { ReactNode } from 'react';

export const FOOTER = 'Portfolio Viewer v3.2.1 (build 2018.11)';

export function PvPage({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div style={{ minHeight: "100vh", display: "flex", flexDirection: "column", fontSize: "12px", lineHeight: "16px" }}>
      <header style={{ height: "48px", background: "#005daa", color: "#fff", display: "flex", alignItems: "center", gap: "10px", padding: "0 16px", borderBottom: "3px solid #ffd200", flex: "none" }}>
        <img src="/assets/rbc-logo.png" alt="RBC" style={{ width: "26px", height: "34px", objectFit: "cover" }} />
        <div style={{ font: "600 14px/1 Inter,sans-serif", letterSpacing: "-0.01em" }}>Wealth Platform</div>
        <div style={{ font: "500 10px/1 'IBM Plex Mono',monospace", letterSpacing: ".04em", padding: "3px 6px", border: "1px solid rgba(255,255,255,.5)", borderRadius: "4px" }}>UAT</div>
      </header>
      <main style={{ flex: "1", display: "flex", alignItems: "flex-start", justifyContent: "center", padding: "72px 20px 32px" }}>
        <section aria-labelledby="pv-page-title" style={{ width: "100%", maxWidth: "380px", background: "#fff", border: "1px solid #e1e5eb", borderRadius: "6px", padding: "22px 24px", display: "flex", flexDirection: "column", gap: "14px" }}>
          <div style={{ display: "flex", flexDirection: "column", gap: "3px" }}>
            <div style={{ fontSize: "11px", color: "rgba(25,25,25,.56)" }}>Portfolio Viewer</div>
            <h1 id="pv-page-title" style={{ margin: "0", font: "600 20px/26px Inter,sans-serif", letterSpacing: "-0.02em" }}>{title}</h1>
          </div>
          {children}
        </section>
      </main>
      <footer style={{ padding: "10px 16px", fontSize: "11px", color: "rgba(25,25,25,.56)", textAlign: "center" }}>{FOOTER}</footer>
    </div>
  );
}

export function PvUser({ userName, onLogout }: { userName: string; onLogout: () => void }) {
  return (
    <div data-testid="pv-user" style={{ display: "flex", alignItems: "center", gap: "10px", flex: "none", whiteSpace: "nowrap" }}>
      <span>Logged in as: <strong data-testid="pv-user-name" style={{ color: "#fff" }}>{userName}</strong></span>
      <button type="button" data-testid="pv-logout" onClick={onLogout} style={{ padding: "4px 10px", background: "transparent", color: "#fff", border: "1px solid rgba(255,255,255,.6)", borderRadius: "6px", font: "600 11px Inter,sans-serif", cursor: "pointer" }}>Log out</button>
    </div>
  );
}

export function AccessDenied({ message }: { message: string }) {
  return (
    <div role="alert" data-testid="pv-access-denied" style={{ margin: "12px 20px 0", padding: "8px 12px", border: "1px solid #f3c2c1", background: "#fdecec", color: "#b3201f", borderRadius: "6px", fontWeight: "600" }}>{message}</div>
  );
}
