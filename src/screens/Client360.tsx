import { Fragment, useEffect, useState } from 'react';
import type { CSSProperties } from 'react';
import type { Model } from '../model';

const card: CSSProperties = { background: "#fff", border: "1px solid #e1e5eb", borderRadius: "6px" };
const cardHead: CSSProperties = { padding: "9px 12px", borderBottom: "1px solid #eef0f3", display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px" };
const th: CSSProperties = { padding: "6px 12px", background: "#f8f9fb", color: "rgba(25,25,25,.56)", fontSize: "11px", fontWeight: "400", textAlign: "left", whiteSpace: "nowrap" };
const td: CSSProperties = { padding: "7px 12px", borderTop: "1px solid #f3f4f6", whiteSpace: "nowrap" };
const num: CSSProperties = { ...td, textAlign: "right", fontWeight: "600" };
const mute = "rgba(25,25,25,.56)";
const SEARCH_COLS = ['Client Ref', 'Client Name', 'Adviser', 'Status', 'No. Accts'];
const SUMMARY_COLS = ['Acct No', 'Acct Type', 'Ccy', 'Safe Code', 'Status', 'Opened', 'Closed', 'Stmt Date', 'Mkt Val (GBP)', ''];

export function Client360({ m }: { m: Model }) {
  const { alloc, c360, comms, docs, goOrders, tasks } = m;
  const { search, summary } = c360;
  const [text, setText] = useState('');
  // A fresh visit is a GET of ClientSearch.aspx: page 1 of the session's last search, empty box.
  useEffect(() => { c360.onEnter(); }, []);
  return (
    <>
      <div style={{ display: "flex", flexDirection: "column", gap: "12px", marginBottom: "12px" }}>
        <div style={card} data-testid="c360-search">
          <div style={cardHead}><span style={{ fontWeight: "600" }}>Client search</span><span style={{ color: mute, fontSize: "11px" }}>Name contains or client ref starts with · % _ [ ] wildcards</span></div>
          <form onSubmit={e => { e.preventDefault(); c360.onSearch(text); }} style={{ display: "flex", gap: "8px", alignItems: "center", padding: "10px 12px" }}>
            <input aria-label="Search clients" data-testid="c360-search-input" value={text} onChange={e => setText(e.target.value)} maxLength={100} style={{ font: "inherit", width: "260px", padding: "5px 8px", border: "1px solid #cfd5dd", borderRadius: "4px" }} />
            <button type="submit" data-testid="c360-search-button" style={{ font: "inherit", fontWeight: "600", padding: "5px 12px", background: "#005daa", color: "#fff", border: "0", borderRadius: "4px", cursor: "pointer" }}>Search</button>
            {search.lblErr && <span data-testid="c360-search-err" style={{ color: "#b3201f", fontWeight: "600" }}>{search.lblErr}</span>}
          </form>
          {search.lblMsg && <div data-testid="c360-search-msg" style={{ padding: "0 12px 10px", color: mute }}>{search.lblMsg}</div>}
          {search.gv && (<>
            <table data-testid="c360-search-grid" style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead><tr>{SEARCH_COLS.map(h => <th key={h} style={h === 'No. Accts' ? { ...th, textAlign: "right" } : th}>{h}</th>)}</tr></thead>
              <tbody>
                {search.gv.rows.map(r => (
                  <tr key={r.clientId} data-testid="c360-search-row">
                    <td style={td} data-col="ref">{r.clientRef}</td>
                    <td style={td} data-col="name"><a href="#" onClick={() => c360.openClient(r.clientId)}>{r.clientName}</a></td>
                    <td style={td} data-col="adviser">{r.adviser}</td>
                    <td style={td} data-col="status">{r.status}</td>
                    <td style={num} data-col="acctCount">{r.acctCount}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {search.gv.pager && (
              <div data-testid="c360-search-pager" style={{ display: "flex", gap: "10px", padding: "8px 12px", borderTop: "1px solid #eef0f3" }}>
                {search.gv.pager.map((p, p_i) => (<Fragment key={p_i}>
                  {p.current ? <span data-current="true" style={{ fontWeight: "700" }}>{p.text}</span> : <a href="#" onClick={() => c360.onPage(p.pageIndex)}>{p.text}</a>}
                </Fragment>))}
              </div>
            )}
          </>)}
        </div>
        {summary && (
          <div style={card} data-testid="c360-summary">
            <div style={cardHead}><span style={{ fontWeight: "600" }}>Client summary</span><a href="#" onClick={c360.closeClient}>Back to search</a></div>
            <div style={{ display: "grid", gridTemplateColumns: "110px 1fr", rowGap: "6px", padding: "10px 12px" }}>
              {([['Client Ref', 'ref', summary.lblRef], ['Client Name', 'name', summary.lblName], ['Adviser', 'adviser', summary.lblAdviser], ['Status', 'status', summary.lblStatus], ['Client Since', 'since', summary.lblSince]] as const).map(([k, id, v]) => (<Fragment key={id}>
                <span style={{ color: mute }}>{k}</span><span data-testid={`c360-summary-${id}`} style={{ fontWeight: "500" }}>{v}</span>
              </Fragment>))}
            </div>
            {summary.rows.length > 0 && (
              <table data-testid="c360-summary-grid" style={{ width: "100%", borderCollapse: "collapse" }}>
                <thead><tr>{SUMMARY_COLS.map((h, h_i) => <th key={h_i} style={h === 'Mkt Val (GBP)' ? { ...th, textAlign: "right" } : th}>{h}</th>)}</tr></thead>
                <tbody>
                  {summary.rows.map(r => (
                    <tr key={r.acctId} data-testid="c360-summary-row">
                      <td style={td} data-col="acctNo">{r.acctNo}</td>
                      <td style={td} data-col="acctType">{r.acctType}</td>
                      <td style={td} data-col="ccy">{r.ccy}</td>
                      <td style={td} data-col="safeCode">{r.safeCode}</td>
                      <td style={td} data-col="status">{r.status}</td>
                      <td style={td} data-col="opened">{r.opened}</td>
                      <td style={td} data-col="closed">{r.closed}</td>
                      <td style={td} data-col="stmtDate">{r.stmtDate}</td>
                      <td style={num} data-col="mktVal">{r.mktVal}</td>
                      <td style={{ ...td, display: "flex", gap: "10px" }} data-col="links">
                        {r.onHoldings && <a href="#" onClick={r.onHoldings}>Holdings</a>}
                        <a href="#" onClick={r.onSettlements}>Settlements</a>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            <div style={{ padding: "9px 12px", borderTop: "1px solid #eef0f3" }}><b>Grand Total (GBP):</b> <span data-testid="c360-summary-total" style={{ fontWeight: "600" }}>{summary.lblTotal}</span></div>
          </div>
        )}
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(340px,1fr))", gap: "12px", alignItems: "start" }}>
          <div style={{ background: "#fff", border: "1px solid #e1e5eb", borderRadius: "6px" }}>
            <div style={{ padding: "9px 12px", borderBottom: "1px solid #eef0f3", display: "flex", justifyContent: "space-between" }}><span style={{ fontWeight: "600" }}>Drift vs Balanced Growth model</span><a href="#" onClick={goOrders}>Propose rebalance</a></div>
            <div style={{ padding: "10px 12px", display: "flex", flexDirection: "column", gap: "9px" }}>
              {alloc.map((d, d_i) => (<Fragment key={d_i}>
                <div style={{ display: "grid", gridTemplateColumns: "86px 1fr 92px", gap: "10px", alignItems: "center" }}>
                  <span>{d.cls}</span>
                  <div style={{ position: "relative", height: "10px", background: "#eef1f5", borderRadius: "2px" }}>
                    <div style={{ position: "absolute", left: "0", top: "0", bottom: "0", width: d.actualW, background: d.color, borderRadius: "2px" }}></div>
                    <div style={{ position: "absolute", top: "-3px", bottom: "-3px", width: "2px", background: "#191919", left: d.targetW }}></div>
                  </div>
                  <span style={{ textAlign: "right" }}><span style={{ fontWeight: "600" }}>{d.actual}</span> <span style={{ color: d.driftColor }}>{d.drift}</span></span>
                </div>
              </Fragment>))}
              <div style={{ fontSize: "11px", color: "rgba(25,25,25,.56)" }}>Bar = actual weight · black tick = target · tolerance ±2.0 pts per class</div>
            </div>
          </div>
        <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
          <div style={{ background: "#fff", border: "1px solid #e1e5eb", borderRadius: "6px" }}>
            <div style={{ padding: "9px 12px", borderBottom: "1px solid #eef0f3", display: "flex", justifyContent: "space-between" }}><span style={{ fontWeight: "600" }}>Tasks &amp; alerts</span><span style={{ color: "rgba(25,25,25,.56)" }}>5 open</span></div>
            {tasks.map((t, t_i) => (<Fragment key={t_i}>
              <div style={{ display: "grid", gridTemplateColumns: "8px 1fr auto", gap: "10px", padding: "7px 12px", borderBottom: "1px solid #f3f4f6", alignItems: "start" }}>
                <span style={{ width: "8px", height: "8px", borderRadius: "50%", background: t.color, marginTop: "4px" }}></span>
                <div style={{ display: "flex", flexDirection: "column" }}><span style={{ fontWeight: "500" }}>{t.t}</span><span style={{ color: "rgba(25,25,25,.56)" }}>{t.next}</span></div>
                <span style={{ color: t.dueColor, whiteSpace: "nowrap" }}>{t.due}</span>
              </div>
            </Fragment>))}
          </div>
          <div style={{ background: "#fff", border: "1px solid #e1e5eb", borderRadius: "6px" }}>
            <div style={{ padding: "9px 12px", borderBottom: "1px solid #eef0f3", fontWeight: "600" }}>Recent communication</div>
            {comms.map((c, c_i) => (<Fragment key={c_i}>
              <div style={{ padding: "7px 12px", borderBottom: "1px solid #f3f4f6", display: "flex", flexDirection: "column", gap: "2px" }}>
                <div style={{ display: "flex", justifyContent: "space-between" }}><span style={{ fontWeight: "500" }}>{c.t}</span><span style={{ color: "rgba(25,25,25,.56)" }}>{c.d}</span></div>
                <span style={{ color: "rgba(25,25,25,.65)" }}>{c.s}</span>
              </div>
            </Fragment>))}
          </div>
          <div style={{ background: "#fff", border: "1px solid #e1e5eb", borderRadius: "6px" }}>
            <div style={{ padding: "9px 12px", borderBottom: "1px solid #eef0f3", display: "flex", justifyContent: "space-between" }}><span style={{ fontWeight: "600" }}>Documents</span><a href="#">All 38</a></div>
            {docs.map((d, d_i) => (<Fragment key={d_i}>
              <div style={{ display: "grid", gridTemplateColumns: "1fr auto", gap: "8px", padding: "6px 12px", borderBottom: "1px solid #f3f4f6" }}><a href="#">{d.n}</a><span style={{ color: "rgba(25,25,25,.56)" }}>{d.d}</span></div>
            </Fragment>))}
          </div>
        </div>
      </div>
    </>
  );
}
