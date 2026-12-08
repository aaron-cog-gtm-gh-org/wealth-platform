// Parity with legacy Holdings.aspx: every page captured from the running legacy app
// (scripts/legacy-parity/capture-holdings.mjs) must be reproduced exactly from the copied archive.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';
import { buildHoldingsPage } from './holdings';
import type { CustodyAccount } from './holdings';
import { buildArchiveIndex } from './mt535';
import { custodyAccounts } from './pv/clientData';
import { ACCOUNT, APP_USER, CLIENT } from './pv/seed';

const DIR = 'fixtures/legacy/archive/mt535';
const json = (p: string) => JSON.parse(readFileSync(p, 'utf8'));
const idx = buildArchiveIndex(readdirSync(DIR).map(name => ({ name, text: readFileSync(`${DIR}/${name}`, 'latin1') })));
const names = json('fixtures/legacy/reference/instruments.json');
const golden: { accounts: { acctId: number; cases: { stmt: string | null; page: unknown }[] }[] } = json('fixtures/legacy/golden/holdings.json');
const accounts: CustodyAccount[] = custodyAccounts({ APP_USER, CLIENT, ACCOUNT });

test('archive fixture loads without parse errors', () => {
  assert.equal(idx.mt535Count, readdirSync(DIR).length);
  assert.deepEqual(idx.parseErrors, []);
});

test('every captured account is a seed ACCOUNT row (the portfolio account list)', () => {
  for (const g of golden.accounts) assert.ok(accounts.some(a => a.acctId === g.acctId), String(g.acctId));
});

for (const g of golden.accounts) {
  const acct = accounts.find(a => a.acctId === g.acctId)!;
  test(`Holdings.aspx?acct=${g.acctId} (${acct.acctNo}, safe ${acct.safeCode}): ${g.cases.length} pages match legacy`, () => {
    for (const c of g.cases) {
      const { statement: _statement, ...page } = buildHoldingsPage(idx, names, acct, c.stmt);
      assert.deepEqual(page, c.page, `stmt=${c.stmt}`);
    }
  });
}

test('worked example: 01028-01 on 26-JUN-2026 shows the NEWM/DUPL resend (seq 3), not the RPLC', () => {
  const p = buildHoldingsPage(idx, names, accounts.find(a => a.acctId === 2038)!, '20260626');
  assert.equal(p.statement!.fileName, 'MT535_16558_20260626_003.txt');
  assert.deepEqual([p.rows.length, p.total, p.rows[0].mvGbp], [9, '234,569.71', '6,341.81']);
});
