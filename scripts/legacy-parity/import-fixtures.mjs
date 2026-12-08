// Imports the legacy Portfolio Viewer data out of a legacy-wealth-platform checkout into fixtures/legacy/:
//  - archive/{mt535,mt54x}/  the whole SWIFT archive, copied byte for byte (`-text` in .gitattributes)
//  - seed/<TABLE>.json        all five seed tables, every schema column, as SQL Server returns them
//                             (CHAR(n) right-padded, DATETIME as 'yyyy-MM-dd HH:mm:ss.fff', NULL as null)
//  - reference/*.json         the slice 001 extracts (fixture accounts, instrument names)
// usage: node scripts/legacy-parity/import-fixtures.mjs <legacy checkout> [out dir]
import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

// Safekeeping accounts chosen for their edge cases (see specs/001-mt535-holdings/plan.md).
export const FIXTURE_SAFE_CODES = ['10024', '10226', '10548', '10925', '11848', '13398', '13483', '15116', '16558', '17862'];
export const SEED_TABLES = ['APP_USER', 'CLIENT', 'ACCOUNT', 'INSTRUMENT', 'RECON_NOTE'];

/** Column definitions per table from db/schema/01_tables.sql. */
export function parseSchema(sql) {
  const tables = {};
  for (const m of sql.matchAll(/CREATE TABLE (\w+) \(([\s\S]*?)\n\)/g)) {
    tables[m[1]] = [...m[2].matchAll(/^\s+(\w+)\s+(\w+)(?:\((\d+)\))?\s+(NOT NULL|NULL)\b(.*)$/gm)]
      .filter(c => c[1] !== 'CONSTRAINT')
      .map(c => ({ name: c[1], type: c[2], length: c[3] ? Number(c[3]) : null, nullable: c[4] === 'NULL', hasDefault: /\bDEFAULT\b/.test(c[5]) }));
  }
  return tables;
}

const literal = /'((?:[^']|'')*)'|(NULL)|(-?\d+(?:\.\d+)?)/g;
const list = s => [...s.matchAll(literal)].map(v => v[1] !== undefined ? v[1].replace(/''/g, "'") : v[2] ? null : Number(v[3]));

/** `INSERT INTO T (cols) VALUES (...)` lines of a seed script as { table, columns, values }. */
export function parseInserts(sql) {
  return sql.split(/\r?\n/).flatMap(line => {
    const m = line.match(/^INSERT INTO (\w+) \(([^)]*)\) VALUES \((.*)\)\s*$/);
    return m ? [{ table: m[1], columns: m[2].split(',').map(c => c.trim()), values: list(m[3]) }] : [];
  });
}

/** SQL Server DATETIME literal -> 'yyyy-MM-dd HH:mm:ss.fff'. */
export function sqlDateTime(s) {
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?)?$/);
  if (!m) throw new Error(`not a DATETIME literal: '${s}'`);
  const [, y, mo, d, h = '00', mi = '00', sec = '00', ms = '0'] = m;
  return `${y}-${mo}-${d} ${h}:${mi}:${sec}.${ms.padEnd(3, '0')}`;
}

function column(table, col, value) {
  if (value === null) {
    if (!col.nullable) throw new Error(`${table}.${col.name} is NOT NULL`);
    return null;
  }
  switch (col.type) {
    case 'INT':
      if (!Number.isInteger(value)) throw new Error(`${table}.${col.name}: not an INT: ${value}`);
      return value;
    case 'DATETIME': return sqlDateTime(String(value));
    case 'CHAR': case 'VARCHAR': {
      const s = String(value);
      if (s.length > col.length) throw new Error(`${table}.${col.name}: '${s}' longer than ${col.length}`);
      return col.type === 'CHAR' ? s.padEnd(col.length) : s;
    }
    default: throw new Error(`${table}.${col.name}: unsupported type ${col.type}`);
  }
}

/** Seed rows of one table, keyed by every schema column in schema order. */
export function seedRows(table, columns, inserts) {
  return inserts.filter(i => i.table === table).map(i => {
    if (i.values.length !== i.columns.length) throw new Error(`${table}: ${i.columns.length} columns, ${i.values.length} values`);
    return Object.fromEntries(columns.map(col => {
      const at = i.columns.indexOf(col.name);
      if (at < 0 && col.hasDefault) throw new Error(`${table}.${col.name} omitted but has a DEFAULT`);
      return [col.name, column(table, col, at < 0 ? null : i.values[at])];
    }));
  });
}

const countFiles = dir => readdirSync(dir).reduce((n, f) => n + (statSync(join(dir, f)).isDirectory() ? countFiles(join(dir, f)) : 1), 0);

export function importFixtures(legacy, out = 'fixtures/legacy') {
  const schema = parseSchema(readFileSync(join(legacy, 'db/schema/01_tables.sql'), 'utf8'));
  const inserts = readdirSync(join(legacy, 'db/seed')).filter(f => f.endsWith('.sql')).sort()
    .flatMap(f => parseInserts(readFileSync(join(legacy, 'db/seed', f), 'utf8')));
  const seed = Object.fromEntries(SEED_TABLES.map(t => {
    if (!schema[t]) throw new Error(`table ${t} not in schema`);
    return [t, seedRows(t, schema[t], inserts)];
  }));

  const archive = {};
  for (const type of ['mt535', 'mt54x']) {
    const dst = join(out, 'archive', type);
    rmSync(dst, { recursive: true, force: true });
    cpSync(join(legacy, 'archive', type), dst, { recursive: true });
    archive[type] = countFiles(dst);
  }

  mkdirSync(join(out, 'seed'), { recursive: true });
  for (const t of SEED_TABLES) writeFileSync(join(out, 'seed', `${t}.json`), JSON.stringify(seed[t], null, 1) + '\n');

  const clients = new Map(seed.CLIENT.map(c => [c.CLIENT_ID, c.CLIENT_NAME]));
  const accounts = seed.ACCOUNT
    .map(a => ({ acctId: a.ACCT_ID, acctNo: a.ACCT_NO, clientName: clients.get(a.CLIENT_ID), safeCode: a.SAFE_CODE }))
    .filter(a => FIXTURE_SAFE_CODES.includes(String(a.safeCode).replace(/^0+/, '')))
    .sort((a, b) => a.acctId - b.acctId);
  const instruments = Object.fromEntries(seed.INSTRUMENT.map(i => [i.ISIN.trim(), i.INSTR_NAME]).sort(([a], [b]) => a < b ? -1 : 1));
  mkdirSync(join(out, 'reference'), { recursive: true });
  writeFileSync(join(out, 'reference/accounts.json'), JSON.stringify(accounts, null, 2) + '\n');
  writeFileSync(join(out, 'reference/instruments.json'), JSON.stringify(instruments, null, 2) + '\n');
  return { archive, seed: Object.fromEntries(SEED_TABLES.map(t => [t, seed[t].length])), accounts: accounts.length, instruments: Object.keys(instruments).length };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [legacy, out] = process.argv.slice(2);
  if (!legacy) { console.error('usage: import-fixtures.mjs <legacy checkout> [out dir]'); process.exit(2); }
  const r = importFixtures(legacy, out);
  console.log(`archive ${r.archive.mt535} MT535 + ${r.archive.mt54x} MT54x files; seed ${Object.entries(r.seed).map(([t, n]) => `${t} ${n}`).join(', ')}; ${r.accounts} fixture accounts, ${r.instruments} instruments -> ${out ?? 'fixtures/legacy'}`);
}
