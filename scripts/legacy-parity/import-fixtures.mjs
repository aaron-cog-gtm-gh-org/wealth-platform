// Copies the whole legacy SWIFT archive (MT535 + MT54x day folders) and the five seed tables out of a
// legacy-wealth-platform checkout into fixtures/legacy/ (see specs/phase2-architecture.md). Archive
// files are copied byte for byte; seed rows are the INSERT values verbatim, keyed by column name.
// The phase-1 reference files (accounts.json, instruments.json) are still written for the portfolio screen.
// usage: node scripts/legacy-parity/import-fixtures.mjs <legacy checkout>
import { copyFileSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const SEED_TABLES = ['01_APP_USER', '02_CLIENT', '03_ACCOUNT', '04_INSTRUMENT', '05_RECON_NOTE'];

const LEGACY = process.argv[2];
if (!LEGACY) { console.error('usage: import-fixtures.mjs <legacy checkout>'); process.exit(2); }
const OUT = 'fixtures/legacy';

// Safekeeping accounts chosen for their edge cases (see specs/001-mt535-holdings/plan.md).
export const FIXTURE_SAFE_CODES = ['10024', '10226', '10548', '10925', '11848', '13398', '13483', '15116', '16558', '17862'];

const values = line => {
  const m = line.match(/VALUES \((.*)\)\s*$/);
  if (!m) return null;
  return [...m[1].matchAll(/'((?:[^']|'')*)'|(NULL)|(-?\d+(?:\.\d+)?)/g)].map(v => v[1] !== undefined ? v[1].replace(/''/g, "'") : v[2] ? null : Number(v[3]));
};
const inserts = file => readFileSync(join(LEGACY, 'db/seed', file), 'utf8').split('\n').filter(l => l.startsWith('INSERT'));
const rows = file => inserts(file).map(values).filter(Boolean);
const table = file => inserts(file).map(l => {
  const cols = l.match(/\(([^)]*)\) VALUES/)[1].split(',').map(c => c.trim());
  const vals = values(l);
  if (vals.length !== cols.length) throw new Error(`${file}: ${cols.length} columns, ${vals.length} values: ${l}`);
  return Object.fromEntries(cols.map((c, i) => [c, vals[i]]));
});

const clients = new Map(rows('02_CLIENT.sql').map(([id, , name]) => [id, name]));
const accounts = rows('03_ACCOUNT.sql')
  .map(([acctId, acctNo, clientId, , , safeCode]) => ({ acctId, acctNo, clientName: clients.get(clientId), safeCode }))
  .filter(a => FIXTURE_SAFE_CODES.includes(String(a.safeCode).replace(/^0+/, '')))
  .sort((a, b) => a.acctId - b.acctId);
const instruments = Object.fromEntries(rows('04_INSTRUMENT.sql').map(([isin, name]) => [isin.trim(), name]).sort(([a], [b]) => a < b ? -1 : 1));

const copyDir = (src, dst) => {
  rmSync(dst, { recursive: true, force: true });
  mkdirSync(dst, { recursive: true });
  let n = 0;
  for (const f of readdirSync(src).sort()) {
    if (statSync(join(src, f)).isDirectory()) n += copyDir(join(src, f), join(dst, f));
    else if (f.endsWith('.txt')) { copyFileSync(join(src, f), join(dst, f)); n++; }
  }
  return n;
};
const n535 = copyDir(join(LEGACY, 'archive/mt535'), join(OUT, 'archive/mt535'));
const n54x = copyDir(join(LEGACY, 'archive/mt54x'), join(OUT, 'archive/mt54x'));
mkdirSync(join(OUT, 'seed'), { recursive: true });
for (const t of SEED_TABLES) writeFileSync(join(OUT, `seed/${t.slice(3)}.json`), JSON.stringify(table(t + '.sql'), null, 2) + '\n');
mkdirSync(join(OUT, 'reference'), { recursive: true });
writeFileSync(join(OUT, 'reference/accounts.json'), JSON.stringify(accounts, null, 2) + '\n');
writeFileSync(join(OUT, 'reference/instruments.json'), JSON.stringify(instruments, null, 2) + '\n');
console.log(`${n535} MT535 + ${n54x} MT54x files, ${SEED_TABLES.length} seed tables, ${accounts.length} accounts, ${Object.keys(instruments).length} instruments -> ${OUT}`);
