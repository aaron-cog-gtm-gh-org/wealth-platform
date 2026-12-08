import type { Model } from '../model';

const input = { font: "inherit", padding: "3px 6px", border: "1px solid #d5dbe3", borderRadius: "4px", color: "#191919" } as const;
const button = { font: "inherit", padding: "3px 10px", background: "#005daa", color: "#fff", border: "0", borderRadius: "4px", fontWeight: "600", cursor: "pointer" } as const;
const ghost = { ...button, background: "#fff", color: "#005daa", border: "1px solid #c7d3e2" } as const;
const mono = { fontFamily: "'IBM Plex Mono',monospace", fontSize: "11px" } as const;
const num = { textAlign: "right" } as const;
const cols = "18px 96px minmax(130px,1fr) 64px 72px 64px 64px 64px 84px minmax(140px,1.2fr) 76px 72px 112px";
const allCols = "90px minmax(160px,1fr) 90px 48px";

/** PositionCheck.aspx: account/statement check, Check All for a date, inline status/note edit (RECON_NOTE). */
export function Reconciliation({ m }: { m: Model }) {
  const rc = m.recon;
  return (
    <div data-testid="recon" style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
      <div style={{ background: "#fff", border: "1px solid #e1e5eb", borderRadius: "6px", minWidth: "0" }}>
        <form key={rc.formKey} onSubmit={rc.onSubmit} style={{ padding: "8px 12px", borderBottom: "1px solid #eef0f3", display: "flex", flexWrap: "wrap", alignItems: "center", gap: "8px 14px", color: "rgba(25,25,25,.56)" }}>
          <span style={{ fontWeight: "600", color: "#191919" }}>Position check</span>
          <label>Account <select aria-label="Account" data-testid="recon-acct" value={rc.acct ?? ''} onChange={rc.onAcct} style={{ ...input, maxWidth: "260px" }}>
            {rc.accounts.map(a => <option key={a.value} value={a.value}>{a.label}</option>)}
          </select></label>
          <label>Stmt Date <select name="stmt" aria-label="Stmt Date" data-testid="recon-date" defaultValue={rc.date ?? ''} style={input}>
            {rc.dates.map(d => <option key={d.value} value={d.value}>{d.label}</option>)}
          </select></label>
          <button type="submit" name="run" data-testid="recon-run" style={button}>Run Check</button>
          <span style={{ width: "1px", alignSelf: "stretch", background: "#e1e5eb" }} />
          <label>All accounts for <select name="allDate" aria-label="All accounts for" data-testid="recon-all-date" defaultValue={rc.allDate ?? ''} style={input}>
            {rc.allDates.map(d => <option key={d.value} value={d.value}>{d.label}</option>)}
          </select></label>
          <button type="submit" name="all" data-testid="recon-all" style={ghost}>Check All</button>
        </form>
        {rc.message && <div data-testid="recon-message" style={{ padding: "8px 12px", color: "#94520a", background: "#fdf0dd" }}>{rc.message}</div>}

        {rc.allRows && <div data-testid="recon-all-grid" style={{ overflowX: "auto" }}><div style={{ minWidth: "420px", fontSize: "11.5px" }}>
          <div style={{ display: "grid", gridTemplateColumns: allCols, gap: "8px", padding: "6px 12px", background: "#f8f9fb", color: "rgba(25,25,25,.56)", fontSize: "11px" }}><span>Acct No</span><span>Client</span><span style={num}>Differences</span><span /></div>
          {rc.allRows.map(r => (
            <div key={r.key} data-testid="recon-all-row" style={{ display: "grid", gridTemplateColumns: allCols, gap: "8px", padding: "5px 12px", borderTop: "1px solid #f3f4f6", alignItems: "center" }}>
              <span data-testid="recon-all-acct-no" style={mono}>{r.acctNo}</span>
              <span data-testid="recon-all-client">{r.client}</span>
              <span data-testid="recon-all-diffs" style={{ ...num, fontWeight: r.diffs !== '0' && r.diffs !== '-' ? "600" : "400", color: r.diffs !== '0' && r.diffs !== '-' ? "#b3201f" : "inherit" }}>{r.diffs}</span>
              <a data-testid="recon-all-view" href={r.href} onClick={r.onView} style={{ color: "#005daa", fontWeight: "500" }}>View</a>
            </div>
          ))}
        </div></div>}

        {rc.rows && <div data-testid="recon-grid" style={{ overflowX: "auto" }}><div style={{ minWidth: "1080px", fontSize: "11.5px" }}>
          <div style={{ display: "grid", gridTemplateColumns: cols, gap: "8px", padding: "6px 12px", background: "#f8f9fb", color: "rgba(25,25,25,.56)", fontSize: "11px" }}>
            <span /><span>ISIN</span><span>Instrument</span><span style={num}>Prev Qty</span><span style={num}>Net Settled</span><span style={num}>Expected</span><span style={num}>Stmt Qty</span><span style={num}>Diff</span><span>Status</span><span>Note</span><span>Updated By</span><span>Updated</span><span />
          </div>
          {rc.rows.map(r => {
            const cells = (<>
              <span title="Break" style={{ width: "14px", height: "14px", borderRadius: "50%", background: "#fdecec", color: "#b3201f", font: "700 10px Inter,sans-serif", display: "inline-flex", alignItems: "center", justifyContent: "center" }}>!</span>
              <span data-testid="recon-isin" style={mono}>{r.isin}</span>
              <span data-testid="recon-instrument" style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{r.instrument}</span>
              <span data-testid="recon-prev-qty" style={num}>{r.prevQty}</span>
              <span data-testid="recon-net-settled" style={num}>{r.netSettled}</span>
              <span data-testid="recon-expected" style={num}>{r.expected}</span>
              <span data-testid="recon-stmt-qty" style={num}>{r.stmtQty}</span>
              <span data-testid="recon-diff" style={{ ...num, fontWeight: "600", color: "#b3201f" }}>{r.diff}</span>
            </>);
            const tail = (<>
              <span data-testid="recon-updated-by">{r.updatedBy}</span>
              <span data-testid="recon-updated">{r.updated}</span>
            </>);
            const rowStyle = { display: "grid", gridTemplateColumns: cols, gap: "8px", padding: "5px 12px", borderTop: "1px solid #f3f4f6", alignItems: "center" } as const;
            return r.edit ? (
              <form key={r.key} data-testid="recon-row" onSubmit={r.onUpdate} style={{ ...rowStyle, background: "#f5f8fc" }}>
                {cells}
                <select name="status" aria-label="Status" data-testid="recon-status-select" defaultValue={r.edit.status} style={input}>
                  {r.edit.options.map(o => <option key={o} value={o}>{o}</option>)}
                </select>
                <textarea name="note" aria-label="Note" data-testid="recon-note-input" rows={2} defaultValue={r.edit.note} style={{ ...input, resize: "vertical" }} />
                {tail}
                <span style={{ display: "flex", gap: "4px" }}>
                  <button type="submit" data-testid="recon-update" style={button}>Update</button>
                  <button type="button" data-testid="recon-cancel" onClick={r.onCancel} style={ghost}>Cancel</button>
                </span>
              </form>
            ) : (
              <div key={r.key} data-testid="recon-row" style={rowStyle}>
                {cells}
                <span data-testid="recon-status" style={{ fontWeight: "600" }}>{r.status}</span>
                <span data-testid="recon-note" style={{ whiteSpace: "pre-line" }}>{r.note}</span>
                {tail}
                <span><button type="button" data-testid="recon-edit" onClick={r.onEdit} style={ghost}>Edit</button></span>
              </div>
            );
          })}
        </div></div>}
      </div>
    </div>
  );
}
