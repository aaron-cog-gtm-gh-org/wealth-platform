// Parity with legacy ClientSearch.aspx + ClientSummary.aspx (specs/002-client-search-and-c360): the slice-002
// cases of fixtures/legacy/golden/baseline.json and the full replay of fixtures/legacy/golden/clients.json
// (scripts/legacy-parity/capture-clients.mjs) rendered from the page models in the captured field shape.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';
import { ACCESS_DENIED, NO_CLIENTS, PAGE_SIZE, buildClientSearchPage, numericPager, onGet, onPage, onSearch } from './clientSearch';
import type { ClientSearchPage, ClientSearchState } from './clientSearch';
import { buildClientSummary } from './clientSummary';
import type { ClientSummaryPage } from './clientSummary';
import { buildArchiveIndex } from './mt535';
import { clientSearch } from './pv/clientData';
import type { PvSeedTables } from './pv/clientData';
import { ACCOUNT, APP_USER, CLIENT } from './pv/seed';
import type { AccountRow, ClientRow } from './pv/seed';

const DIR = 'fixtures/legacy/archive/mt535';
const files = readdirSync(DIR).map(name => ({ name, text: readFileSync(`${DIR}/${name}`, 'latin1') }));
const idx = buildArchiveIndex(files);
const seed: PvSeedTables = { APP_USER, CLIENT, ACCOUNT };
const json = (p: string) => JSON.parse(readFileSync(p, 'utf8'));

type Cell = { text: string; href?: string; links?: { text: string; href: string }[] };
type Row = Cell[] | { pager: { text: string; current: boolean }[] };
interface Captured { status: number; location?: string | null; labels?: Record<string, string>; inputs?: Record<string, string>; grids?: Record<string, { header: string[] | null; rows: Row[] }> }

const SEARCH_HEADER = ['Client Ref', 'Client Name', 'Adviser', 'Status', 'No. Accts'];
const SUMMARY_HEADER = ['Acct No', 'Acct Type', 'Ccy', 'Safe Code', 'Status', 'Opened', 'Closed', 'Stmt Date', 'Mkt Val (GBP)', ''];
const ws = (s: string) => s.replace(/\s+/g, ' ').trim();
/** What the capture parser reads back from the rendered page: trimmed text, whitespace inside a link cell collapsed. */
const normalise = (p: Captured): Captured => {
  if (p.status !== 200) return { status: p.status, location: p.location };
  const { lblUser: _u, ...labels } = p.labels ?? {};
  const grids = Object.fromEntries(Object.entries(p.grids ?? {}).map(([k, g]) => [k, { header: g.header, rows: g.rows.map(r => Array.isArray(r) ? r.map(c => (c.links || c.href?.startsWith('Settlements') ? { ...c, text: ws(c.text) } : c)) : r) }]));
  return { status: 200, labels, inputs: Object.fromEntries(Object.entries(p.inputs ?? {}).map(([k, v]) => [k, v.trim()])), grids };
};

const searchView = (p: ClientSearchPage): Captured => ({
  status: 200, labels: { lblErr: p.lblErr, lblMsg: p.lblMsg }, inputs: { txtSearch: p.txtSearch.trim() },
  grids: p.gv ? { gv: { header: SEARCH_HEADER, rows: [
    ...p.gv.rows.map(r => [{ text: r.clientRef.trim() }, { text: r.clientName.trim(), href: `ClientSummary.aspx?cid=${r.clientId}` }, { text: r.adviser.trim() }, { text: r.status.trim() }, { text: r.acctCount }]),
    ...(p.gv.pager ? [{ pager: p.gv.pager.map(x => ({ text: x.text, current: x.current })) }] : []),
  ] } } : {},
});

const summaryView = (p: ClientSummaryPage | null): Captured => p == null ? { status: 302, location: '/ClientSearch.aspx' } : {
  status: 200,
  labels: { lblRef: p.lblRef, lblName: p.lblName, lblAdviser: p.lblAdviser, lblStatus: p.lblStatus, lblSince: p.lblSince, lblTotal: p.lblTotal },
  inputs: {},
  grids: p.rows.length ? { gv: { header: SUMMARY_HEADER, rows: p.rows.map(r => {
    const links = [...(r.stmtYmd ? [{ text: 'Holdings', href: `Holdings.aspx?acct=${r.acctId}` }] : []), { text: 'Settlements', href: `Settlements.aspx?acct=${r.acctId}` }];
    return [r.acctNo, r.acctType, r.ccy, r.safeCode, r.status, r.opened, r.closed, r.stmtDate, r.mktVal].map(t => ({ text: t.trim() }))
      .concat([links.length === 1 ? { text: links[0].text, href: links[0].href } : { text: links.map(l => l.text).join(' '), links } as Cell]);
  }) } } : {},
};

/** Legacy request sequence → page, through the same state transitions the c360 screen uses. */
type Step = ['get', string?] | ['search', string] | ['page', number] | ['summary', string];
function replay(steps: Step[]) {
  let st: ClientSearchState = { lastSearch: null, pageIndex: 0 }, url = 'ClientSearch.aspx', box = '';
  return steps.map(step => {
    if (step[0] === 'summary') return summaryView(buildClientSummary(step[1], seed, idx));
    if (step[0] === 'get') { url = step[1] ?? 'ClientSearch.aspx'; st = onGet(st); box = ''; }
    else if (step[0] === 'search') { st = onSearch(st, step[1], seed); box = step[1]; }
    else st = onPage(st, step[1] - 1);
    const err = new URLSearchParams(url.split('?')[1] ?? '').get('err');
    return searchView(buildClientSearchPage(seed, { err, lastSearch: st.lastSearch, pageIndex: st.pageIndex, txtSearch: box }));
  });
}

const baseline: { cases: { slice: string; id: string; steps: string; status: number; location: string | null; page: Captured | null }[] } = json('fixtures/legacy/golden/baseline.json');
const BASELINE_STEPS: Record<string, Step[]> = {
  'search-initial': [['get']],
  'search-page-2': [['get'], ['search', ''], ['page', 2]],
};
for (const c of baseline.cases.filter(x => x.slice === '002')) {
  test(`baseline ${c.id}: ${c.steps}`, () => {
    const expected = normalise({ ...(c.page ?? {}), status: c.status, location: c.location });
    const summary = c.id.match(/^summary-(.*)$/);
    const steps: Step[] = summary ? [['summary', summary[1] === 'blank' ? '' : summary[1]]] : BASELINE_STEPS[c.id] ?? [['get'], ['search', JSON.parse(c.id.slice('search-'.length))]];
    const pages = replay(steps);
    assert.deepEqual(pages[pages.length - 1], expected);
  });
}

const clients: { searches: { text: string; pages: Captured[] }[]; summaries: (Captured & { cid: string | null; query?: string })[]; flows: { id: string; steps: Step[]; pages: Captured[] }[] } = json('fixtures/legacy/golden/clients.json');

test(`replay: ${clients.searches.length} ClientSearch.aspx searches, every pager page`, () => {
  for (const s of clients.searches) {
    const steps: Step[] = [['get'], ['search', s.text], ...s.pages.slice(1).map((_, i) => ['page', i + 2] as Step)];
    assert.deepEqual(replay(steps).slice(1), s.pages.map(normalise), JSON.stringify(s.text));
  }
});

test(`replay: ${clients.summaries.length} ClientSummary.aspx requests (all ${CLIENT.length} clients + malformed cids)`, () => {
  assert.ok(CLIENT.every(c => clients.summaries.some(s => s.cid === String(c.CLIENT_ID))));
  for (const s of clients.summaries) {
    const cid = s.query ? new URLSearchParams(s.query).getAll('cid').join(',') : s.cid;
    assert.deepEqual(summaryView(buildClientSummary(cid, seed, idx)), normalise(s), JSON.stringify(s.cid));
  }
});

for (const f of clients.flows) test(`replay flow ${f.id}: ${f.steps.map(s => s.join(' ')).join(' → ')}`, () => assert.deepEqual(replay(f.steps), f.pages.map(normalise)));

// Behaviour the seed does not exercise.
const client = (o: Partial<ClientRow>): ClientRow => ({ CLIENT_ID: 1, CLIENT_REF: 'R1', CLIENT_NAME: 'N', ADVISER_USER_ID: null, STATUS_CD: 'A', CREATED_DT: null, ...o });
const account = (o: Partial<AccountRow>): AccountRow => ({ ACCT_ID: 1, ACCT_NO: '1', CLIENT_ID: 1, ACCT_TYPE: null, BASE_CCY: 'GBP', SAFE_CODE: null, OPEN_DT: null, CLOSE_DT: null, STATUS_CD: 'O', ...o });

test('summary: account without any statement shows -, blank date, no Holdings link; no statement anywhere → total -', () => {
  const s = { APP_USER, CLIENT: [client({ CLIENT_ID: 5, STATUS_CD: 'X' })], ACCOUNT: [account({ ACCT_ID: 9, CLIENT_ID: 5, ACCT_TYPE: 'SIPP ', SAFE_CODE: '99999' }), account({ ACCT_ID: 8, ACCT_NO: '0', CLIENT_ID: 5 })] };
  const p = buildClientSummary('5', s, idx)!;
  assert.deepEqual([p.lblStatus, p.lblAdviser, p.lblSince, p.lblTotal], ['X', '', '', '-']);
  assert.deepEqual(p.rows.map(r => [r.acctNo, r.acctType, r.safeCode, r.stmtDate, r.stmtYmd, r.mktVal, r.opened]), [['0', '', '', '', null, '-', ''], ['1', 'SIPP ', '99999', '', null, '-', '']]);
  const row = summaryView(p).grids!.gv.rows[1] as Cell[];
  assert.deepEqual(row[row.length - 1], { text: 'Settlements', href: 'Settlements.aspx?acct=9' });
});

test('summary: total adds accounts with a statement only, closed accounts included', () => {
  const s = { APP_USER, CLIENT: [client({ CLIENT_ID: 5 })], ACCOUNT: [account({ ACCT_ID: 1, ACCT_NO: 'A', CLIENT_ID: 5, SAFE_CODE: '16558', STATUS_CD: 'C' }), account({ ACCT_ID: 2, ACCT_NO: 'B', CLIENT_ID: 5, SAFE_CODE: '99999' })] };
  const p = buildClientSummary(5, s, idx)!;
  assert.deepEqual([p.rows[0].status, p.rows[0].mktVal, p.rows[1].mktVal, p.lblTotal], ['Closed', '325,091.03', '-', '325,091.03']);
});

test('summary: latest statement is a same-day resend → highest file sequence wins', () => {
  const upTo0626 = buildArchiveIndex(files.filter(f => !/_2026(0[7-9]|1)\d+_/.test(f.name) && f.name.match(/_(\d{8})_/)![1] <= '20260626'));
  const p = buildClientSummary(1028, seed, upTo0626)!;
  assert.deepEqual([p.rows[0].safeCode, p.rows[0].stmtDate, p.rows[0].mktVal], ['16558', '26-JUN-2026', '234,569.71']);
});

test('search: ? err text, no-adviser rows, closed accounts counted, text used as typed', () => {
  assert.equal(buildClientSearchPage(seed, { err: '1', lastSearch: null, pageIndex: 0, txtSearch: '' }).lblErr, ACCESS_DENIED);
  assert.equal(buildClientSearchPage(seed, { err: '0', lastSearch: 'zzzz', pageIndex: 0, txtSearch: '' }).lblMsg, NO_CLIENTS);
  const bellamy = clientSearch('Mrs T Bellamy', seed);
  assert.deepEqual(bellamy.map(r => [r.CLIENT_REF, r.ADVISER_NAME]), [['C2017-0145', null]]);
  const closed = ACCOUNT.find(a => a.STATUS_CD !== 'O')!;
  assert.equal(clientSearch(CLIENT.find(c => c.CLIENT_ID === closed.CLIENT_ID)!.CLIENT_REF, seed)[0].ACCT_COUNT, ACCOUNT.filter(a => a.CLIENT_ID === closed.CLIENT_ID).length);
  assert.deepEqual([clientSearch(' smith ', seed).length, clientSearch('smith', seed).length, clientSearch('Smith ', seed).length], [0, 0, 0]);
  assert.equal(clientSearch('[w]hit', seed)[0].CLIENT_NAME, 'Miss M Whitlock');
});

test('search: GridView numeric pager in blocks of 10 with ... links, page index clamped on rebind', () => {
  const many = { APP_USER, ACCOUNT: [], CLIENT: Array.from({ length: PAGE_SIZE * 23 }, (_, i) => client({ CLIENT_ID: i, CLIENT_NAME: 'C' + String(i).padStart(4, '0') })) };
  const p = buildClientSearchPage(many, { err: null, lastSearch: '', pageIndex: 12, txtSearch: '' });
  assert.deepEqual(p.gv!.pager!.map(x => x.text + (x.current ? '*' : '')), ['...', '11', '12', '13*', '14', '15', '16', '17', '18', '19', '20', '...']);
  assert.equal(p.gv!.rows[0].clientName, 'C0300');
  assert.deepEqual(numericPager(20, 23)!.map(x => x.text), ['...', '21', '22', '23']);
  assert.equal(numericPager(0, 1), null);
  assert.equal(onSearch({ lastSearch: '', pageIndex: 22 }, 'C00', many).pageIndex, 3);
});
