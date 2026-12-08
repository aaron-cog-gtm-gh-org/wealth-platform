// Replays a capture-holdings.mjs golden file against any MT535 archive folder (default: the full
// legacy archive) and reports every page that differs from Holdings.aspx.
// usage: npx tsx scripts/legacy-parity/check-archive.ts <golden.json> <archive/mt535 dir> <instruments.json>
import { readFileSync, readdirSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { buildHoldingsPage } from '../../src/model/holdings';
import { buildArchiveIndex } from '../../src/model/mt535';

const [goldenPath, dir, namesPath] = process.argv.slice(2);
const golden = JSON.parse(readFileSync(goldenPath, 'utf8'));
const names = JSON.parse(readFileSync(namesPath, 'utf8'));
const idx = buildArchiveIndex(readdirSync(dir).map(name => ({ name, text: readFileSync(`${dir}/${name}`, 'latin1') })));
let pages = 0, rows = 0, bad = 0;
for (const a of golden.accounts) {
  const p0 = a.cases[0].page;
  const acct = { acctId: a.acctId, acctNo: p0.acctNo, clientName: p0.client, safeCode: p0.safeCode };
  for (const c of a.cases) {
    const { statement: _s, ...page } = buildHoldingsPage(idx, names, acct, c.stmt);
    pages++; rows += c.page.rows.length;
    if (!isDeepStrictEqual(page, c.page)) { bad++; if (bad <= 5) console.log('DIFF', a.acctId, c.stmt, JSON.stringify(page).slice(0, 300), '\n vs', JSON.stringify(c.page).slice(0, 300)); }
  }
}
console.log(`${idx.mt535Count} files (${idx.parseErrors.length} parse errors), ${golden.accounts.length} accounts, ${pages} pages, ${rows} rows: ${bad} mismatches`);
process.exit(bad ? 1 : 0);
