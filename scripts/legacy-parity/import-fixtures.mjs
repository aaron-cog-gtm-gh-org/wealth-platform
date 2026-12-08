// Copies the MT535 statements and reference rows for the phase-1 fixture accounts out of a
// legacy-wealth-platform checkout into fixtures/legacy/. Files are copied byte for byte.
// usage: node scripts/legacy-parity/import-fixtures.mjs <legacy checkout>
import { copyFileSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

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
const rows = file => readFileSync(join(LEGACY, 'db/seed', file), 'utf8').split('\n').filter(l => l.startsWith('INSERT')).map(values).filter(Boolean);

const clients = new Map(rows('02_CLIENT.sql').map(([id, , name]) => [id, name]));
const accounts = rows('03_ACCOUNT.sql')
  .map(([acctId, acctNo, clientId, , , safeCode]) => ({ acctId, acctNo, clientName: clients.get(clientId), safeCode }))
  .filter(a => FIXTURE_SAFE_CODES.includes(String(a.safeCode).replace(/^0+/, '')))
  .sort((a, b) => a.acctId - b.acctId);
const instruments = Object.fromEntries(rows('04_INSTRUMENT.sql').map(([isin, name]) => [isin.trim(), name]).sort(([a], [b]) => a < b ? -1 : 1));

const src = join(LEGACY, 'archive/mt535'), dst = join(OUT, 'archive/mt535');
rmSync(dst, { recursive: true, force: true });
mkdirSync(dst, { recursive: true });
let n = 0;
for (const f of readdirSync(src).sort()) {
  const safe = readFileSync(join(src, f), 'latin1').match(/:97A::SAFE\/\/(\S+)/)?.[1]?.replace(/^0+/, '');
  if (f.endsWith('.txt') && FIXTURE_SAFE_CODES.includes(safe)) { copyFileSync(join(src, f), join(dst, f)); n++; }
}
mkdirSync(join(OUT, 'reference'), { recursive: true });
writeFileSync(join(OUT, 'reference/accounts.json'), JSON.stringify(accounts, null, 2) + '\n');
writeFileSync(join(OUT, 'reference/instruments.json'), JSON.stringify(instruments, null, 2) + '\n');
console.log(`${n} MT535 files, ${accounts.length} accounts, ${Object.keys(instruments).length} instruments -> ${OUT}`);
