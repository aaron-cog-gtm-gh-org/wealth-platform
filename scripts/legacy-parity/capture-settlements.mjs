// Captures what the running legacy Settlements.aspx renders for every seeded account, for the default
// window and the full-year 2026 query window, into fixtures/legacy/golden/settlements.json (slice 003).
// Field-level pages come from capture-baseline.mjs's parsePage/Session. Needs PV up (legacy-portfolio-viewer).
// Also records `folderOrder`: the order PV's Directory.GetDirectories enumerated archive/mt54x on this run
// (raw readdir order, PV_ARCHIVE, default ~/pv-run/archive as pv-up.sh lays it out). Settlements sort with
// .NET's unstable introsort, so equal settle dates come out in an order that depends on it.
// usage: node scripts/legacy-parity/capture-settlements.mjs <legacy checkout> [--out file]
import { mkdirSync, opendirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { Session } from './capture-baseline.mjs';

const args = process.argv.slice(2);
const OUT = args.includes('--out') ? args[args.indexOf('--out') + 1] : 'fixtures/legacy/golden/settlements.json';
const legacy = args.find(a => !a.startsWith('--') && a !== OUT);
if (!legacy) throw new Error('usage: capture-settlements.mjs <legacy checkout> [--out file]');

export const WINDOWS = [null, { from: '01/01/2026', to: '31/12/2026' }];
const ids = readFileSync(legacy + '/db/seed/03_ACCOUNT.sql', 'utf8').match(/VALUES \((\d+),/g).map(m => Number(m.match(/\d+/)[0]));

const ARCHIVE = process.env.PV_ARCHIVE ?? `${process.env.HOME}/pv-run/archive`;
const folderOrder = [];  // opendir, not readdirSync: libuv's scandir sorts
const dir = opendirSync(`${ARCHIVE}/mt54x`);
for (let d; (d = dir.readSync()); ) if (d.isDirectory()) folderOrder.push(d.name);
dir.closeSync();

const s = new Session();
if ((await s.login('PVADMIN')).status !== 302) throw new Error('PV login failed');
const accounts = [];
for (const acctId of ids) {
  const cases = [];
  for (const w of WINDOWS) {
    const r = await s.get(`Settlements.aspx?acct=${acctId}${w ? `&from=${w.from}&to=${w.to}` : ''}`);
    if (r.status !== 200) throw new Error(`Settlements acct=${acctId}: HTTP ${r.status}`);
    cases.push({ query: w, page: r.page });
  }
  accounts.push({ acctId, cases });
  process.stdout.write('.');
}
mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, JSON.stringify({ source: (process.env.PV_URL ?? 'http://localhost:8080') + '/Settlements.aspx', capturedBy: 'scripts/legacy-parity/capture-settlements.mjs', folderOrder, accounts }, null, 1) + '\n');
console.log(`\n${accounts.length} accounts, ${accounts.reduce((n, a) => n + a.cases.length, 0)} pages, ${accounts.reduce((n, a) => n + a.cases.reduce((m, c) => m + (c.page.grids.gv?.rows.length ?? 0), 0), 0)} rows -> ${OUT}`);
