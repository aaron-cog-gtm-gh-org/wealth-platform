// Captures what the running legacy Holdings.aspx renders for every fixture account and statement
// date (plus the default, a date with no statement and a malformed date) into
// fixtures/legacy/golden/holdings.json. Needs PV up (plugins/pv-migration/skills/legacy-portfolio-viewer).
// usage: node scripts/legacy-parity/capture-holdings.mjs [--all-accounts <legacy checkout>] [--out file]
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { arg, createPvSession, gridRows, selectOptions, span, writeGolden } from './pv-session.mjs';

export function parseHoldings(html) {
  const dates = selectOptions(html, 'ctl00$MainContent$ddlDate').map(d => ({ value: d.value, label: d.label, selected: d.selected }));
  const rows = gridRows(html).map(([isin, instrument, qty, px, ccy, mv, mvGbp]) => ({ isin, instrument, qty, px, ccy, mv, mvGbp }));
  return { acctNo: span(html, 'lblAcct'), client: span(html, 'lblClient'), safeCode: span(html, 'lblSafe'), dates, message: span(html, 'lblMsg'), rows, total: span(html, 'lblTotal') };
}

export async function holdings(session, acctId, stmt) {
  const res = await session.get(`/Holdings.aspx?acct=${acctId}${stmt === undefined ? '' : '&stmt=' + encodeURIComponent(stmt)}`);
  if (res.status !== 200) throw new Error(`Holdings acct=${acctId} stmt=${stmt}: HTTP ${res.status}`);
  return parseHoldings(res.html);
}

export async function captureAccount(session, acctId) {
  const def = await holdings(session, acctId);
  const cases = [{ stmt: null, page: def }];
  for (const d of def.dates) cases.push({ stmt: d.value, page: await holdings(session, acctId, d.value) });
  for (const stmt of ['20260101', 'notadate']) cases.push({ stmt, page: await holdings(session, acctId, stmt) });
  return { acctId, cases };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  const out = arg(args, '--out', 'fixtures/legacy/golden/holdings.json');
  const legacy = arg(args, '--all-accounts', null);
  const session = createPvSession();
  await session.login(process.env.PV_USER ?? 'PVADMIN', process.env.PV_PWD ?? 'portfolio1');
  const ids = legacy
    ? readFileSync(legacy + '/db/seed/03_ACCOUNT.sql', 'utf8').match(/VALUES \((\d+),/g).map(m => Number(m.match(/\d+/)[0]))
    : JSON.parse(readFileSync('fixtures/legacy/reference/accounts.json', 'utf8')).map(a => a.acctId);
  const accounts = [];
  for (const id of ids) { accounts.push(await captureAccount(session, id)); process.stdout.write('.'); }
  writeGolden(out, `${session.url}/Holdings.aspx`, { accounts });
  console.log(`\n${accounts.length} accounts, ${accounts.reduce((s, a) => s + a.cases.length, 0)} pages -> ${out}`);
}
