import type { MouseEvent } from 'react';
import type { Model } from '../model';

const input = { font: "inherit", padding: "3px 6px", border: "1px solid #d5dbe3", borderRadius: "4px", color: "#191919" } as const;
const cols = "minmax(240px,2fr) 90px 100px 80px";

export function MessageBrowser({ m }: { m: Model }) {
  const { messages: g } = m;
  const open = (name: string) => (e: MouseEvent) => { e.preventDefault(); g.openFile(name); };
  return (
    <div data-testid="messages" style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
      <div style={{ background: "#fff", border: "1px solid #e1e5eb", borderRadius: "6px" }}>
        <div style={{ padding: "8px 12px", borderBottom: "1px solid #eef0f3", display: "flex", gap: "12px", flexWrap: "wrap", alignItems: "center" }}>
          <span data-testid="msg-heading" style={{ fontWeight: "600", marginRight: "auto" }}>{g.heading}</span>
          <label style={{ display: "flex", gap: "6px", alignItems: "center" }}>Type
            <select aria-label="Type" data-testid="msg-type" value={g.typeValue} onChange={g.onType} style={input}>
              {g.typeOptions.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </label>
          <label style={{ display: "flex", gap: "6px", alignItems: "center" }}>Date
            <input aria-label="Date" data-testid="msg-date" value={g.form.date} onChange={g.onDate} style={{ ...input, width: "92px" }} />
          </label>
          <label style={{ display: "flex", gap: "6px", alignItems: "center" }}>Safe Code
            <input aria-label="Safe code" data-testid="msg-safe" value={g.form.safe} onChange={g.onSafe} style={{ ...input, width: "80px" }} />
          </label>
          <button type="button" data-testid="msg-list" onClick={g.onList} style={{ font: "inherit", fontWeight: "600", padding: "4px 12px", background: "#005daa", color: "#fff", border: "0", borderRadius: "6px", cursor: "pointer" }}>List</button>
        </div>
        {g.note && <div data-testid="msg-note" style={{ padding: "8px 12px", color: "#94520a", background: "#fdf0dd" }}>{g.note}</div>}
        {g.grid && <div data-testid="msg-grid" style={{ overflowX: "auto" }}><div style={{ minWidth: "560px" }}>
          <div style={{ display: "grid", gridTemplateColumns: cols, gap: "10px", padding: "6px 12px", background: "#f8f9fb", color: "rgba(25,25,25,.56)", fontSize: "11px" }}>
            {g.grid.header.map((h, i) => <span key={h} style={i === 3 ? { textAlign: "right" } : undefined}>{h}</span>)}
          </div>
          {g.grid.rows.map(r => (
            <div key={r.fileName} data-testid="msg-row" style={{ display: "grid", gridTemplateColumns: cols, gap: "10px", padding: "5px 12px", borderTop: "1px solid #f3f4f6", alignItems: "center" }} className="hov-row">
              <a data-testid="msg-file" href={`?screen=messages&file=${encodeURIComponent(r.fileName)}`} onClick={open(r.fileName)} style={{ fontFamily: "'IBM Plex Mono',monospace", fontSize: "11px", color: "#005daa" }}>{r.fileName}</a>
              <span data-testid="msg-msgtype">{r.msgType}</span>
              <span data-testid="msg-filedate">{r.date}</span>
              <span data-testid="msg-size" style={{ textAlign: "right" }}>{r.size}</span>
            </div>
          ))}
          <div style={{ display: "flex", justifyContent: "space-between", gap: "10px", padding: "6px 12px", borderTop: "1px solid #eef0f3", color: "rgba(25,25,25,.56)" }}>
            <span data-testid="msg-total">{g.grid.total} files · page {g.grid.page} of {g.grid.pageCount}</span>
            {g.grid.pager && <span data-testid="msg-pager" style={{ display: "flex", gap: "6px" }}>
              {g.grid.pager.map((p, i) => p.current
                ? <span key={i} data-testid="msg-page-current" style={{ fontWeight: "600", color: "#191919" }}>{p.label}</span>
                : <a key={i} href="#" data-testid="msg-page" onClick={() => g.onPage(p.page)} style={{ color: "#005daa" }}>{p.label}</a>)}
            </span>}
          </div>
        </div></div>}
      </div>
      {g.path && <div style={{ background: "#fff", border: "1px solid #e1e5eb", borderRadius: "6px" }}>
        <div data-testid="msg-path" style={{ padding: "8px 12px", borderBottom: "1px solid #eef0f3", fontFamily: "'IBM Plex Mono',monospace", fontSize: "11px" }}>{g.path}</div>
        <pre data-testid="msg-raw" style={{ margin: "0", padding: "10px 12px", font: "11px/15px 'IBM Plex Mono',monospace", whiteSpace: "pre", overflowX: "auto" }}>{g.raw}</pre>
      </div>}
    </div>
  );
}
