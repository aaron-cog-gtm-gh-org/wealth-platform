import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';
import { buildArchiveIndex } from './mt535';
import { buildConfirmIndex } from './pv/mt54x';
import { BAD_DATES, NO_SETTLEMENTS, addDays, buildSettlementsPage, fmtUkDate, parseUkDate, resolveSettlementsAccount, showSettlements } from './settlements';
import type { SettlementsSource } from './settlements';

const ROOT = 'fixtures/legacy/archive';
const json = (p: string) => JSON.parse(readFileSync(p, 'utf8'));
const ACCOUNT = json('fixtures/legacy/seed/ACCOUNT.json'), CLIENT = json('fixtures/legacy/seed/CLIENT.json');
const names = Object.fromEntries(json('fixtures/legacy/seed/INSTRUMENT.json').map((r: { ISIN: string; INSTR_NAME: string }) => [r.ISIN, r.INSTR_NAME]));
const src: SettlementsSource = {
  confirms: buildConfirmIndex(readdirSync(`${ROOT}/mt54x`).flatMap(d => readdirSync(`${ROOT}/mt54x/${d}`).map(n => ({ path: `mt54x/${d}/${n}`, text: readFileSync(`${ROOT}/mt54x/${d}/${n}`, 'latin1') })))),
  statements: buildArchiveIndex(readdirSync(`${ROOT}/mt535`).map(name => ({ name, text: readFileSync(`${ROOT}/mt535/${name}`, 'latin1') }))),
  names,
};
const acct = (id: string) => resolveSettlementsAccount(ACCOUNT, CLIENT, id)!;

test('FR-001 account: int.TryParse semantics; unknown or non-numeric → null (legacy redirects to ClientSearch.aspx)', () => {
  assert.deepEqual(acct('2038'), { acctId: 2038, acctNo: '01028-01', clientName: 'Miss M Whitlock', safeCode: '16558' });
  assert.equal(resolveSettlementsAccount(ACCOUNT, CLIENT, ' +2038 ')?.acctId, 2038);
  for (const bad of [null, '', 'x', '9999', '2038.0', '99999999999']) assert.equal(resolveSettlementsAccount(ACCOUNT, CLIENT, bad), null, String(bad));
});

test('FR-002 dates: exact dd/MM/yyyy after trim, real calendar days only', () => {
  assert.equal(parseUkDate(' 01/07/2026 '), '20260701');
  assert.equal(parseUkDate('29/02/2028'), '20280229');
  for (const bad of ['1/7/2026', '2026-07-01', '31/02/2026', '01/13/2026', '', 'bad', '01/07/26', null]) assert.equal(parseUkDate(bad), null, String(bad));
  assert.equal(fmtUkDate('20260709'), '09/07/2026');
  assert.equal(addDays('20261009', -90), '20260711');
  assert.equal(addDays('20260301', -1), '20260228');
});

test('FR-003 default window: latest MT535 statement date back 90 days; worked example 01028-01', () => {
  const p = buildSettlementsPage(src, acct('2038'), null, null, '20261208');
  assert.deepEqual([p.acctNo, p.client, p.safeCode, p.from, p.to, p.message, p.rows.length], ['01028-01', 'Miss M Whitlock', '16558', '11/07/2026', '09/10/2026', '', 13]);
  assert.deepEqual(p.rows[0], { tradeDate: '28-SEP-2026', settleDate: '01-OCT-2026', msg: 'MT545', dir: 'REC', isin: 'GB00ZZ012549', instrument: 'Greystoke Sterling Corporate Bond Fund I Acc', qty: '2,769', amount: '18,017.05', ccy: 'GBP', ref: 'KS5400064202' });
  assert.deepEqual([p.confirms[0].folder, p.confirms[0].fn], ['20261001', 'NEWM']);
});

test('FR-003 query bounds override independently; a bad one keeps its default', () => {
  const p = buildSettlementsPage(src, acct('2038'), 'bad', '31/07/2026', '20261208');
  assert.deepEqual([p.from, p.to], ['11/07/2026', '31/07/2026']);
  const q = buildSettlementsPage(src, acct('2038'), '01/07/2026', null, '20261208');
  assert.deepEqual([q.from, q.to], ['01/07/2026', '09/10/2026']);
});

test('FR-004 Show: both bounds must parse, else the message is set and the previous grid stays', () => {
  const first = buildSettlementsPage(src, acct('2038'), null, null, '20261208');
  for (const [f, t] of [['2026-07-01', '31/07/2026'], ['01/07/2026', ''], ['1/7/2026', '31/7/2026']]) {
    const p = showSettlements(src, acct('2038'), first, f, t);
    assert.deepEqual([p.from, p.to, p.message, p.rows], [f, t, BAD_DATES, first.rows]);
  }
  const ok = showSettlements(src, acct('2038'), first, '01/07/2026', '31/07/2026');
  assert.deepEqual([ok.message, ok.rows.length], ['', 3]);
  const inverted = showSettlements(src, acct('2038'), ok, '31/07/2026', '01/07/2026');
  assert.deepEqual([inverted.message, inverted.rows.length], [NO_SETTLEMENTS, 0]);
});

test('FR-005 rows: unknown instrument text, missing 19A::ESTT shows 0.00 and blank currency, one-digit fraction is /100', () => {
  const unknown = buildSettlementsPage(src, acct('2010'), '01/05/2026', '01/05/2026', '20261208').rows.find(r => r.isin === 'IE00ZZ014078')!;
  assert.equal(unknown.instrument, 'UNKNOWN INSTRUMENT IE00ZZ014078');
  const noAmt = buildSettlementsPage(src, acct('2105'), '20/04/2026', '20/04/2026', '20261208').rows.find(r => r.ref === 'SETT20260420256')!;
  assert.deepEqual([noAmt.amount, noAmt.ccy, noAmt.qty, noAmt.dir, noAmt.msg], ['0.00', '', '2,924.9', 'REC', 'MT544']);
  const frac = buildSettlementsPage(src, acct('2087'), '03/08/2026', '03/08/2026', '20261208').rows.find(r => r.ref === 'KS5400061650')!;
  assert.equal(frac.amount, '21,168.05');
});

test('FR-006 cross-folder CANC: the 14-JUL confirm for 01079-03 stays listed', () => {
  const p = buildSettlementsPage(src, acct('2145'), '14/07/2026', '14/07/2026', '20261208');
  assert.ok(p.rows.some(r => r.ref === 'KS5400060882'));
});

test('FR-006 8-digit 97A: 01072-01 never sees KS5400063562', () => {
  const p = buildSettlementsPage(src, acct('2129'), '01/01/2026', '31/12/2026', '20261208');
  assert.equal(p.rows.some(r => r.ref === 'KS5400063562'), false);
});
