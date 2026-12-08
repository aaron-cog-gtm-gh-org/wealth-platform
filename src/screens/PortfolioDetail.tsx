import { Fragment } from 'react';
import type { Model } from '../model';

export function PortfolioDetail({ m }: { m: Model }) {
  const { alloc, benchPath, custody, fees, kpis, perfB, perfP, perfPath, perfStart, periods } = m;
  return (
    <>
      <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))", background: "#fff", border: "1px solid #e1e5eb", borderRadius: "6px" }}>
          {kpis.map((k, k_i) => (<Fragment key={k_i}>
            <div style={{ padding: "10px 14px", borderRight: "1px solid #eef0f3", display: "flex", flexDirection: "column", gap: "3px" }}>
              <span style={{ fontSize: "11px", color: "rgba(25,25,25,.56)" }}>{k.k}</span>
              <span title={k.src} style={{ font: "600 17px/22px Inter,sans-serif", letterSpacing: "-0.01em", color: k.color, alignSelf: "flex-start", borderBottom: "1px dotted #8a94a3" }}>{k.v}</span>
              <span style={{ fontSize: "11px", color: "rgba(25,25,25,.56)" }}>{k.sub}</span>
            </div>
          </Fragment>))}
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1.6fr) minmax(300px,1fr)", gap: "12px" }}>
          <div style={{ background: "#fff", border: "1px solid #e1e5eb", borderRadius: "6px" }}>
            <div style={{ padding: "8px 12px", borderBottom: "1px solid #eef0f3", display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
              <span style={{ fontWeight: "600" }}>Performance vs benchmark <span style={{ fontWeight: "400", color: "rgba(25,25,25,.56)" }}>· time-weighted, net of fees, CAD</span></span>
              <div style={{ display: "flex", gap: "2px", background: "rgba(0,0,0,.06)", borderRadius: "7px", padding: "2px" }}>
                {periods.map((p, p_i) => (<Fragment key={p_i}>
                  <div onClick={p.onClick} style={{ padding: "3px 9px", border: "1px solid #cfd5dd", borderRadius: "5px", cursor: "pointer", background: p.bg, boxShadow: p.shadow, fontWeight: "500" }}>{p.id}</div>
                </Fragment>))}
              </div>
            </div>
            <div style={{ padding: "10px 12px", display: "flex", gap: "18px", fontSize: "11.5px" }}>
              <span style={{ display: "flex", alignItems: "center", gap: "6px" }}><span style={{ width: "14px", height: "2px", background: "#005daa" }}></span>Portfolio <strong>{perfP}</strong></span>
              <span style={{ display: "flex", alignItems: "center", gap: "6px" }}><span style={{ width: "14px", height: "0", borderTop: "2px dashed #8a94a3" }}></span>Benchmark (45% S&amp;P/TSX · 25% FTSE Universe · 20% MSCI World · 10% FTSE 91d T-bill) <strong>{perfB}</strong></span>
            </div>
            <svg viewBox="0 0 600 170" preserveAspectRatio="none" style={{ width: "100%", height: "190px", display: "block" }}>
              <line x1="0" y1="42" x2="600" y2="42" stroke="#eef0f3" /><line x1="0" y1="85" x2="600" y2="85" stroke="#eef0f3" /><line x1="0" y1="128" x2="600" y2="128" stroke="#eef0f3" />
              <path d={benchPath} fill="none" stroke="#8a94a3" strokeWidth="1.5" strokeDasharray="4 3" vectorEffect="non-scaling-stroke" />
              <path d={perfPath} fill="none" stroke="#005daa" strokeWidth="2" vectorEffect="non-scaling-stroke" />
            </svg>
            <div style={{ display: "flex", justifyContent: "space-between", padding: "4px 12px 10px", color: "rgba(25,25,25,.5)", fontSize: "10.5px" }}><span>{perfStart}</span><span>12-Oct-2026</span></div>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
            <div style={{ background: "#fff", border: "1px solid #e1e5eb", borderRadius: "6px" }}>
              <div style={{ padding: "9px 12px", borderBottom: "1px solid #eef0f3", fontWeight: "600" }}>Allocation</div>
              <div style={{ padding: "10px 12px 4px" }}><div style={{ display: "flex", height: "12px", borderRadius: "2px", overflow: "hidden", gap: "1px" }}>
                {alloc.map((d, d_i) => (<Fragment key={d_i}><div style={{ width: d.actualW, background: d.color }}></div></Fragment>))}
              </div></div>
              {alloc.map((d, d_i) => (<Fragment key={d_i}>
                <div style={{ display: "grid", gridTemplateColumns: "10px 1fr 80px 50px 50px", gap: "8px", padding: "5px 12px", alignItems: "center" }}>
                  <span style={{ width: "10px", height: "10px", borderRadius: "2px", background: d.color }}></span><span>{d.cls}</span><span title={d.src} style={{ textAlign: "right" }}>{d.mvFmt}</span><span style={{ textAlign: "right", fontWeight: "600" }}>{d.actual}</span><span style={{ textAlign: "right", color: "rgba(25,25,25,.56)" }}>{d.target}</span>
                </div>
              </Fragment>))}
              <div style={{ padding: "2px 12px 8px", fontSize: "10.5px", color: "rgba(25,25,25,.5)", textAlign: "right" }}>value · actual · target</div>
            </div>
            <div style={{ background: "#fff", border: "1px solid #e1e5eb", borderRadius: "6px" }}>
              <div style={{ padding: "9px 12px", borderBottom: "1px solid #eef0f3", fontWeight: "600" }}>Fees, YTD</div>
              {fees.map((f, f_i) => (<Fragment key={f_i}>
                <div style={{ display: "grid", gridTemplateColumns: "1fr auto auto", gap: "12px", padding: "5px 12px", borderBottom: "1px solid #f3f4f6" }}><span>{f.k}</span><span style={{ color: "rgba(25,25,25,.56)" }}>{f.r}</span><span style={{ fontWeight: "600", width: "70px", textAlign: "right" }}>{f.v}</span></div>
              </Fragment>))}
            </div>
          </div>
        </div>
        <div data-testid="custody-holdings" style={{ background: "#fff", border: "1px solid #e1e5eb", borderRadius: "6px" }}>
          <div style={{ padding: "8px 12px", borderBottom: "1px solid #eef0f3", display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
            <span style={{ fontWeight: "600" }}>Holdings <span style={{ fontWeight: "400", color: "rgba(25,25,25,.56)" }}>· Acct No <span data-testid="custody-acct-no">{custody.acctNo}</span> · <span data-testid="custody-client">{custody.client}</span> · Safe code <span data-testid="custody-safe-code">{custody.safeCode}</span></span></span>
            <div style={{ display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap" }}>
              <label style={{ display: "flex", gap: "5px", alignItems: "center", color: "rgba(25,25,25,.56)" }}>Account
                <select aria-label="Account" value={String(custody.acctId)} onChange={custody.onAcct} style={{ font: "inherit", padding: "3px 6px", border: "1px solid #d5dbe3", borderRadius: "4px", color: "#191919" }}>
                  {custody.accounts.map(a => <option key={a.value} value={a.value}>{a.label}</option>)}
                </select>
              </label>
              <label style={{ display: "flex", gap: "5px", alignItems: "center", color: "rgba(25,25,25,.56)" }}>Statement date
                <select aria-label="Statement date" data-testid="custody-stmt" value={custody.stmtValue} onChange={custody.onStmt} style={{ font: "inherit", padding: "3px 6px", border: "1px solid #d5dbe3", borderRadius: "4px", color: "#191919" }}>
                  {custody.dates.map(d => <option key={d.value} value={d.value}>{d.label}</option>)}
                </select>
              </label>
            </div>
          </div>
          {custody.message && <div data-testid="custody-message" style={{ padding: "8px 12px", color: "#94520a", background: "#fdf0dd" }}>{custody.message}</div>}
          {custody.rows.length > 0 && <div style={{ overflowX: "auto" }}><div style={{ minWidth: "860px" }}>
            <div style={{ display: "grid", gridTemplateColumns: "112px minmax(220px,2.4fr) 96px 96px 44px 110px 120px", gap: "10px", padding: "6px 12px", background: "#f8f9fb", color: "rgba(25,25,25,.56)", fontSize: "11px" }}>
              <span>ISIN</span><span>Instrument</span><span style={{ textAlign: "right" }}>Qty</span><span style={{ textAlign: "right" }}>Px</span><span>Ccy</span><span style={{ textAlign: "right" }}>Mkt Val</span><span style={{ textAlign: "right" }}>Mkt Val (GBP)</span>
            </div>
            {custody.rows.map(h => (
              <div key={h.isin} data-testid="custody-row" style={{ display: "grid", gridTemplateColumns: "112px minmax(220px,2.4fr) 96px 96px 44px 110px 120px", gap: "10px", padding: "5px 12px", borderTop: "1px solid #f3f4f6", alignItems: "center" }} className="hov-row">
                <span data-col="isin" style={{ fontFamily: "'IBM Plex Mono',monospace", fontSize: "11px" }}>{h.isin}</span>
                <span data-col="instrument" style={{ fontWeight: "500", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }} title={h.instrument}>{h.instrument}</span>
                <span data-col="qty" style={{ textAlign: "right" }}>{h.qty}</span>
                <span data-col="px" style={{ textAlign: "right" }}>{h.px}</span>
                <span data-col="ccy">{h.ccy}</span>
                <span data-col="mv" style={{ textAlign: "right" }}>{h.mv}</span>
                <span data-col="mvGbp" style={{ textAlign: "right", fontWeight: "600" }}>{h.mvGbp}</span>
              </div>
            ))}
          </div></div>}
          <div style={{ display: "grid", gridTemplateColumns: "1fr 120px", gap: "10px", padding: "6px 12px", borderTop: "1px solid #e1e5eb", background: "#f8f9fb" }}>
              <span style={{ textAlign: "right", color: "rgba(25,25,25,.56)" }} title={custody.source}>Total Mkt Val (GBP)</span><span data-testid="custody-total" style={{ textAlign: "right", fontWeight: "600" }}>{custody.total}</span>
          </div>
        </div>
      </div>
    </>
  );
}
