import type { Model } from '../model';

const card = { background: "#fff", border: "1px solid #e1e5eb", borderRadius: "6px", minWidth: "0" } as const;
const head = { padding: "8px 12px", borderBottom: "1px solid #eef0f3", fontWeight: "600" } as const;
const muted = "rgba(25,25,25,.56)";

export function Admin({ m }: { m: Model }) {
  const a = m.admin();
  const stats: [string, string, string][] = [
    ['Archive Root', a.root, 'admin-root'], ['MT535 Files', a.mt535, 'admin-mt535'], ['MT54x Files', a.mt54x, 'admin-mt54x'],
    ['Statements', a.statements, 'admin-statements'], ['Confirmations', a.confirmations, 'admin-confirmations'], ['Parse Errors', a.parseErrors, 'admin-parse-errors'],
    ['Last Loaded', a.loaded, 'admin-loaded'], ['Load Time', a.loadTime, 'admin-load-time'],
  ];
  const cols = "minmax(90px,1fr) minmax(160px,2fr) 90px 60px 130px";
  return (
    <div data-testid="admin" style={{ display: "flex", flexWrap: "wrap", gap: "12px", alignItems: "flex-start" }}>
      <div style={{ ...card, flex: "1 1 340px" }}>
        <div style={head}>Archive</div>
        <div style={{ display: "flex", flexDirection: "column", gap: "6px", padding: "10px 12px" }}>
          {stats.map(([k, v, id]) => (
            <div key={id} style={{ display: "flex", flexWrap: "wrap", columnGap: "12px" }}>
              <span style={{ flex: "0 0 130px", color: muted }}>{k}</span>
              <span data-testid={id} style={{ flex: "1 1 140px", minWidth: "0", fontFamily: id === 'admin-root' ? "'IBM Plex Mono',monospace" : undefined, overflowWrap: "anywhere" }}>{v}</span>
            </div>
          ))}
        </div>
        <div style={{ padding: "8px 12px", borderTop: "1px solid #eef0f3", display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
          <button type="button" data-testid="admin-reload" onClick={a.onReload} style={{ font: "inherit", padding: "4px 12px", background: "#005daa", color: "#fff", border: "0", borderRadius: "4px", fontWeight: "600", cursor: "pointer" }}>Reload archive</button>
          <span data-testid="admin-message" style={{ color: "#00427a" }}>{a.message}</span>
        </div>
      </div>
      <div style={{ ...card, flex: "2 1 520px" }}>
        <div style={head}>Users <span style={{ fontWeight: "400", color: muted }}>· {a.users.length}</span></div>
        <div style={{ overflowX: "auto" }}><div style={{ minWidth: "520px", whiteSpace: "nowrap" }}>
          <div style={{ display: "grid", gridTemplateColumns: cols, gap: "8px", padding: "6px 12px", background: "#f8f9fb", color: muted, fontSize: "11px" }}><span>User ID</span><span>Name</span><span>Role</span><span>Active</span><span>Last Login</span></div>
          {a.users.map(u => (
            <div key={u.userName} data-testid="admin-user-row" style={{ display: "grid", gridTemplateColumns: cols, gap: "8px", padding: "5px 12px", borderTop: "1px solid #f3f4f6", alignItems: "center" }}>
              <span data-testid="admin-user-id" style={{ fontFamily: "'IBM Plex Mono',monospace", fontSize: "11px" }}>{u.userName}</span>
              <span data-testid="admin-user-name">{u.fullName}</span>
              <span data-testid="admin-user-role">{u.role}</span>
              <span data-testid="admin-user-active">{u.active}</span>
              <span data-testid="admin-user-last-login">{u.lastLogin}</span>
            </div>
          ))}
        </div></div>
      </div>
    </div>
  );
}
