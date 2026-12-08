// Parity with legacy Settlements.aspx: every page captured from the running legacy app
// (scripts/legacy-parity/capture-settlements.mjs and the slice-003 cases of capture-baseline.mjs)
// must be reproduced exactly from the copied archive and seed.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';
import { buildArchiveIndex } from './mt535';
import { buildConfirmIndex } from './pv/mt54x';
import { buildSettlementsPage, resolveSettlementsAccount, showSettlements } from './settlements';
import type { SettlementsPage, SettlementsSource } from './settlements';

const ROOT = 'fixtures/legacy/archive';
const json = (p: string) => JSON.parse(readFileSync(p, 'utf8'));
const ACCOUNT = json('fixtures/legacy/seed/ACCOUNT.json'), CLIENT = json('fixtures/legacy/seed/CLIENT.json');
const names: Record<string, string> = Object.fromEntries(json('fixtures/legacy/seed/INSTRUMENT.json').map((r: { ISIN: string; INSTR_NAME: string }) => [r.ISIN, r.INSTR_NAME]));
const confirmFiles = readdirSync(`${ROOT}/mt54x`).flatMap(d => readdirSync(`${ROOT}/mt54x/${d}`).map(n => ({ path: `mt54x/${d}/${n}`, text: readFileSync(`${ROOT}/mt54x/${d}/${n}`, 'latin1') })));
const golden: { folderOrder: string[]; accounts: { acctId: number; cases: { query: { from: string; to: string } | null; page: LegacyPage }[] }[] } = json('fixtures/legacy/golden/settlements.json');
const statements = buildArchiveIndex(readdirSync(`${ROOT}/mt535`).map(name => ({ name, text: readFileSync(`${ROOT}/mt535/${name}`, 'latin1') })));
// The legacy run enumerated the day folders in raw readdir order (recorded by the capture); the app uses name order.
const src: SettlementsSource = { confirms: buildConfirmIndex(confirmFiles, golden.folderOrder), statements, names };
const byName: SettlementsSource = { confirms: buildConfirmIndex(confirmFiles), statements, names };
const TODAY = '20261208';

interface LegacyPage { labels: Record<string, string>; inputs: Record<string, string>; grids: { gv?: { rows: { text: string }[][] } } }
const fromLegacy = (p: LegacyPage) => ({
  acctNo: p.labels.lblAcct, client: p.labels.lblClient, safeCode: p.labels.lblSafe, from: p.inputs.txtFrom, to: p.inputs.txtTo, message: p.labels.lblMsg,
  rows: (p.grids.gv?.rows ?? []).map(r => {
    const [tradeDate, settleDate, msg, dir, isin, instrument, qty, amount, ccy, ref] = r.map(c => c.text);
    return { tradeDate, settleDate, msg, dir, isin, instrument, qty, amount, ccy, ref };
  }),
});
const view = ({ confirms: _c, ...p }: SettlementsPage) => p;

test('mt54x archive fixture loads all 2971 confirmations without parse errors', () => {
  assert.equal(src.confirms.mt54xCount, 2971);
  assert.equal(src.confirms.folders.size, 122);
  assert.deepEqual(src.confirms.parseErrors, []);
});

test('golden capture covers every seeded account', () => {
  assert.deepEqual(golden.accounts.map(a => a.acctId).sort(), ACCOUNT.map((a: { ACCT_ID: number }) => a.ACCT_ID).sort());
});

for (const g of golden.accounts) {
  test(`Settlements.aspx?acct=${g.acctId}: default and full-year windows match legacy`, () => {
    const acct = resolveSettlementsAccount(ACCOUNT, CLIENT, String(g.acctId))!;
    for (const c of g.cases) assert.deepEqual(view(buildSettlementsPage(src, acct, c.query?.from ?? null, c.query?.to ?? null, TODAY)), fromLegacy(c.page), JSON.stringify(c.query));
  });
}

test('in name order (NTFS, the app default) every captured page has the same rows; only equal settle dates may swap', () => {
  let pages = 0, reordered = 0;
  for (const g of golden.accounts) {
    const acct = resolveSettlementsAccount(ACCOUNT, CLIENT, String(g.acctId))!;
    for (const c of g.cases) {
      const a = view(buildSettlementsPage(byName, acct, c.query?.from ?? null, c.query?.to ?? null, TODAY)), b = fromLegacy(c.page);
      const key = (r: object) => JSON.stringify(r);
      assert.deepEqual({ ...a, rows: a.rows.map(key).sort() }, { ...b, rows: b.rows.map(key).sort() });
      assert.deepEqual(a.rows.map(r => r.settleDate), b.rows.map(r => r.settleDate));
      pages++;
      if (a.rows.some((r, i) => key(r) !== key(b.rows[i]))) reordered++;
    }
  }
  assert.deepEqual({ pages, reordered }, { pages: 240, reordered: 79 });
});

const baseline: { cases: { slice: string; id: string; steps: string; status: number; location: string | null; page: LegacyPage | null }[] } = json('fixtures/legacy/golden/baseline.json');
for (const c of baseline.cases.filter(x => x.slice === '003')) {
  test(`baseline ${c.id}: ${c.steps}`, () => {
    const get = c.steps.match(/^GET Settlements\.aspx\?(.*)$/), show = c.steps.match(/^Settlements acct=(\d+) txtFrom=(.*) txtTo=(.*) \+ Show$/);
    const q = new URLSearchParams(get ? get[1] : `acct=${show![1]}`);
    const acct = resolveSettlementsAccount(ACCOUNT, CLIENT, q.get('acct'));
    if (c.status === 302) { assert.equal(acct, null); assert.equal(c.location, '/ClientSearch.aspx'); return; }
    let page = buildSettlementsPage(src, acct!, q.get('from'), q.get('to'), TODAY);
    if (show) page = showSettlements(src, acct!, page, show[2], show[3]);
    assert.deepEqual(view(page), fromLegacy(c.page!));
  });
}
