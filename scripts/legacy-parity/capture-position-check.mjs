// Captures what the running legacy PositionCheck.aspx renders, into fixtures/legacy/golden/position-check.json
// (slice 004): every (account, statement date) single-account check, Check All for every archive date, and a
// sequence of inline edits (RECON_NOTE update / insert / blank note / untouched status / cancel).
// Pages are stored compactly (message + grid cell texts); field-level parsing is capture-baseline.mjs's.
// The edit flows write RECON_NOTE rows: re-run pv-up.sh (without PV_KEEP_DB) afterwards to restore the seed.
// usage: node scripts/legacy-parity/capture-position-check.mjs [--out file]
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { Session } from './capture-baseline.mjs';

const args = process.argv.slice(2);
const OUT = args.includes('--out') ? args[args.indexOf('--out') + 1] : 'fixtures/legacy/golden/position-check.json';
const M = 'ctl00$MainContent$';
const PAGE = 'PositionCheck.aspx';

const selected = opts => (opts ?? []).find(o => o.selected)?.value ?? null;
/** The parts of a PositionCheck page a port can differ on. */
const view = p => ({
  message: p.labels.lblMsg,
  acct: selected(p.selects.ddlAcct), date: selected(p.selects.ddlDate), allDate: selected(p.selects.ddlAllDate),
  gv: p.grids.gv ? p.grids.gv.rows.map(r => r.map(({ text, ...c }) => (Object.keys(c).length ? { text, ...c } : text))) : null,
  gvAll: p.grids.gvAll ? p.grids.gvAll.rows.map(r => r.map(c => (c.href ? { text: c.text, href: c.href } : c.text))) : null,
});

const s = new Session();
if ((await s.login('PVADMIN')).status !== 302) throw new Error('PV login failed');
const first = (await s.get(PAGE)).page;
const accounts = first.selects.ddlAcct.map(o => ({ value: o.value, label: o.label }));
const allDates = first.selects.ddlAllDate.map(o => ({ value: o.value, label: o.label }));
let header = null, allHeader = null;

const checks = [];
for (const a of accounts) {
  const dates = (await s.get(`${PAGE}?acct=${a.value}`)).page.selects.ddlDate.map(o => ({ value: o.value, label: o.label }));
  const pages = {};
  for (const d of dates) {
    const r = await s.get(`${PAGE}?acct=${a.value}&stmt=${d.value}`);
    if (r.status !== 200) throw new Error(`${a.value}/${d.value}: HTTP ${r.status}`);
    header ??= r.page.grids.gv?.header ?? null;
    const v = view(r.page);
    pages[d.value] = { message: v.message, rows: v.gv };
  }
  checks.push({ acctId: Number(a.value), dates, pages });
  process.stdout.write('.');
}

const checkAll = [];
for (const d of allDates) {
  await s.get(PAGE);
  const r = await s.post(PAGE, { [M + 'ddlAllDate']: d.value, [M + 'btnAll']: 'Check All' });
  allHeader ??= r.page.grids.gvAll?.header ?? null;
  const v = view(r.page);
  checkAll.push({ date: d.value, message: v.message, rows: v.gvAll });
}
console.log(`\n${checks.reduce((n, c) => n + c.dates.length, 0)} checks, ${checkAll.length} Check All dates`);

// Inline edit flows. Each step records the page after the postback; `editRow` uses the controls of the row in edit.
const rowName = (i, ctl) => `${M}gv$ctl${String(i + 2).padStart(2, '0')}$${ctl}`;
const flows = [];
async function flow(id, acct, stmt, steps) {
  const url = `${PAGE}?acct=${acct}&stmt=${stmt}`;
  const out = [{ step: 'GET', ...view((await s.get(url)).page) }];
  for (const st of steps) {
    let r;
    if (st.op === 'edit') r = await s.post(url, { __EVENTTARGET: M + 'gv', __EVENTARGUMENT: `Edit$${st.row}` });
    else if (st.op === 'cancel') r = await s.post(url, { __EVENTTARGET: M + 'gv', __EVENTARGUMENT: `Cancel$${st.row}`, ...(st.note != null ? { [rowName(st.row, 'txtNote')]: st.note } : {}) });
    else if (st.op === 'update') r = await s.post(url, { __EVENTTARGET: rowName(st.row, 'ctl00'), ...(st.status ? { [rowName(st.row, 'ddlStatus')]: st.status } : {}), ...(st.note != null ? { [rowName(st.row, 'txtNote')]: st.note } : {}) });
    else if (st.op === 'get') r = await s.get(url);
    if (r.status !== 200) throw new Error(`${id} ${st.op}: HTTP ${r.status}`);
    out.push({ step: st, ...view(r.page) });
  }
  flows.push({ id, acct, stmt, steps: out });
}

// The insert path: a NEW row (no RECON_NOTE), preferring a page with more than one break.
const pagesWithNew = checks.flatMap(c => Object.entries(c.pages).map(([stmt, p]) => ({ acct: c.acctId, stmt, rows: p.rows ?? [] })))
  .map(p => ({ ...p, row: p.rows.findIndex(r => r[8] === 'NEW') })).filter(p => p.row >= 0);
const ins = pagesWithNew.find(p => p.rows.length >= 2) ?? pagesWithNew[0];
if (!ins) throw new Error('no page with a NEW row');

await flow('update-existing', 2038, '20260626', [{ op: 'edit', row: 0 }, { op: 'update', row: 0, status: 'CHASED', note: 'Chased KSS again, awaiting corrected statement' }, { op: 'get' }]);
await flow('update-untouched-status', 2038, '20260626', [{ op: 'edit', row: 0 }, { op: 'update', row: 0 }, { op: 'get' }]);
await flow('update-blank-note', 2038, '20260626', [{ op: 'edit', row: 0 }, { op: 'update', row: 0, status: 'WRITEOFF', note: '' }, { op: 'get' }]);
await flow('cancel-after-typing', 2038, '20260626', [{ op: 'edit', row: 0 }, { op: 'cancel', row: 0, note: 'typed but cancelled' }]);
await flow('insert-new', ins.acct, ins.stmt, [{ op: 'edit', row: ins.row }, { op: 'update', row: ins.row, status: 'RESOLVED', note: 'Late MT545 & contract note agree\r\nno action' }, { op: 'get' }, { op: 'edit', row: ins.row }, { op: 'update', row: ins.row, status: 'CHASED', note: 'reopened' }]);

mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, JSON.stringify({ source: (process.env.PV_URL ?? 'http://localhost:8080') + '/' + PAGE, capturedBy: 'scripts/legacy-parity/capture-position-check.mjs', capturedAt: new Date().toISOString(), header, allHeader, accounts, allDates, checks, checkAll, flows }) + '\n');
console.log(`${flows.length} edit flows -> ${OUT}`);
