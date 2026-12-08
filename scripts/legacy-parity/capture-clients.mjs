// Full replay capture for slice 002 (specs/002-client-search-and-c360): what the running legacy PV renders for
// ClientSearch.aspx (every distinct 1-3 character prefix of the seeded client names and refs, the SQL edge-case
// texts of capture-sql-collation.mjs, every pager page) and ClientSummary.aspx (all clients and malformed cids),
// plus multi-step session/pager flows. Written to fixtures/legacy/golden/clients.json; src/model/clients.parity.test.ts
// replays it. Read-only. Needs PV up (legacy-portfolio-viewer skill).
// usage: node scripts/legacy-parity/capture-clients.mjs [--out file]
import { readFileSync, writeFileSync } from 'node:fs';
import { Session } from './capture-baseline.mjs';

const args = process.argv.slice(2);
const OUT = args.includes('--out') ? args[args.indexOf('--out') + 1] : 'fixtures/legacy/golden/clients.json';
const M = 'ctl00$MainContent$';
const CLIENT = JSON.parse(readFileSync('fixtures/legacy/seed/CLIENT.json', 'utf8'));
const SQL = JSON.parse(readFileSync('fixtures/legacy/golden/sql-collation.json', 'utf8'));

/** The part of a page slice 002 owns (title, nav and lblUser belong to the 006 shell). */
const slim = r => {
  if (!r.page) return { status: r.status, location: r.location };
  const labels = { ...r.page.labels };
  delete labels.lblUser;
  return { status: r.status, labels, inputs: r.page.inputs, grids: r.page.grids };
};
const pagerTargets = r => (r.page?.grids.gv?.rows ?? []).filter(x => !Array.isArray(x)).flatMap(x => x.pager.filter(p => !p.current).map(p => p.text));

async function session() {
  const s = new Session();
  if ((await s.login('PVADMIN')).status !== 302) throw new Error('PV login failed');
  return s;
}
const search = (s, text) => s.post('ClientSearch.aspx', { [M + 'txtSearch']: text, [M + 'btnSearch']: 'Search' });
const page = (s, n) => s.post('ClientSearch.aspx', { __EVENTTARGET: M + 'gv', __EVENTARGUMENT: 'Page$' + n });

const s = await session();
const prefixes = [...new Set(CLIENT.flatMap(c => [c.CLIENT_NAME, c.CLIENT_REF]).flatMap(v => [1, 2, 3].map(n => v.slice(0, n))))].sort();
const names = CLIENT.map(c => c.CLIENT_NAME.toLowerCase());
const substrings = [...new Set(names.flatMap(n => [...n].flatMap((_, i) => [n.slice(i, i + 2), n.slice(i, i + 3)])))].filter(x => x.length > 1).sort();
const texts = [...new Set([...prefixes, ...prefixes.map(p => p.toLowerCase()), ...substrings, ...SQL.search.map(x => x.text)])];
const searches = [];
for (const text of texts) {
  await s.get('ClientSearch.aspx');
  const first = await search(s, text);
  const pages = [slim(first)];
  for (const n of pagerTargets(first)) pages.push(slim(await page(s, n)));
  searches.push({ text, pages });
  process.stdout.write('.');
}

const cids = [...CLIENT.map(c => String(c.CLIENT_ID)), '9999', '0', '-1', 'abc', '', ' 1028', '1028 ', '+1028', '01028', '1028.0', '1,028', '2147483648', '-2147483649', '1e3', '\uff11\uff10\uff12\uff18', '\t1028'];
const summaries = [];
for (const cid of cids) { summaries.push({ cid, ...slim(await s.get('ClientSummary.aspx?cid=' + encodeURIComponent(cid))) }); process.stdout.write('.'); }
summaries.push({ cid: null, ...slim(await s.get('ClientSummary.aspx')) });
summaries.push({ cid: '1028,1029', query: 'cid=1028&cid=1029', ...slim(await s.get('ClientSummary.aspx?cid=1028&cid=1029')) });

/** Each flow is a fresh PVADMIN session; every step's page is recorded. */
const FLOWS = {
  'fresh-get': [['get']],
  'blank-p2-blank': [['get'], ['search', ''], ['page', 2], ['search', '']],
  'blank-p2-mrs-blank': [['get'], ['search', ''], ['page', 2], ['search', 'MRS'], ['search', '']],
  'blank-p2-zzzz-blank': [['get'], ['search', ''], ['page', 2], ['search', 'zzzz'], ['search', '']],
  'blank-p2-get': [['get'], ['search', ''], ['page', 2], ['get']],
  'blank-p2-p1': [['get'], ['search', ''], ['page', 2], ['page', 1]],
  'whit-summary-get': [['get'], ['search', 'whit'], ['summary', '1028'], ['get']],
  'zzzz-get': [['get'], ['search', 'zzzz'], ['get']],
  'err-search': [['get', 'ClientSearch.aspx?err=1'], ['search', 'whit'], ['get']],
  'err-blank-p2': [['get', 'ClientSearch.aspx?err=1'], ['search', ''], ['page', 2]],
  'whit-then-blank-search': [['get'], ['search', 'whit'], ['search', ''], ['page', 2], ['search', 'whit']],
};
const flows = [];
for (const [id, steps] of Object.entries(FLOWS)) {
  const t = await session();
  const pages = [];
  for (const [op, arg] of steps) {
    const r = op === 'get' ? await t.get(arg ?? 'ClientSearch.aspx') : op === 'search' ? await search(t, arg) : op === 'page' ? await page(t, arg) : await t.get('ClientSummary.aspx?cid=' + arg);
    pages.push(slim(r));
  }
  flows.push({ id, steps, pages });
  process.stdout.write('.');
}

writeFileSync(OUT, '{"source":"http://localhost:8080","capturedBy":"scripts/legacy-parity/capture-clients.mjs",\n"searches":[\n' + searches.map(x => JSON.stringify(x)).join(',\n') +
  '],\n"summaries":[\n' + summaries.map(x => JSON.stringify(x)).join(',\n') + '],\n"flows":[\n' + flows.map(x => JSON.stringify(x)).join(',\n') + ']}\n');
console.log(`\n${searches.length} searches (${searches.reduce((n, x) => n + x.pages.length, 0)} pages), ${summaries.length} summaries, ${flows.length} flows -> ${OUT}`);
