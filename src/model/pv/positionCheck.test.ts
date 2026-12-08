// PositionCheck.Run and PositionCheck.aspx rules, one test per FR / edge case (specs/004-position-check-recon).
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';
import { buildArchiveIndex, fmtQty } from '../mt535';
import { resolveSettlementsAccount } from '../settlements';
import type { SettlementsAccount, SettlementsSource } from '../settlements';
import { buildConfirmIndex } from './mt54x';
import { buildPositionCheckPage, checkAll, NO_DIFFERENCES, NO_PREVIOUS, NO_STATEMENTS, NOTES_SAVED, PICK_ACCOUNT, runPositionCheck, saveReconNote, STATUS_OPTIONS } from './positionCheck';
import type { PositionCheckState } from './positionCheck';
import type { ReconNoteRow } from './seed';
import { createStore } from './store';

/** The user the legacy captures sign in as (slice 006 gives the screen the signed-in session). */
const HARNESS_USER = 'PVADMIN';

const ROOT = 'fixtures/legacy/archive';
const json = (p: string) => JSON.parse(readFileSync(p, 'utf8'));
const ACCOUNT = json('fixtures/legacy/seed/ACCOUNT.json'), CLIENT = json('fixtures/legacy/seed/CLIENT.json');
const src: SettlementsSource = {
  confirms: buildConfirmIndex(readdirSync(`${ROOT}/mt54x`).flatMap(d => readdirSync(`${ROOT}/mt54x/${d}`).map(n => ({ path: `mt54x/${d}/${n}`, text: readFileSync(`${ROOT}/mt54x/${d}/${n}`, 'latin1') })))),
  statements: buildArchiveIndex(readdirSync(`${ROOT}/mt535`).map(name => ({ name, text: readFileSync(`${ROOT}/mt535/${name}`, 'latin1') }))),
  names: Object.fromEntries(json('fixtures/legacy/seed/INSTRUMENT.json').map((r: { ISIN: string; INSTR_NAME: string }) => [r.ISIN, r.INSTR_NAME])),
};
const accounts: SettlementsAccount[] = ACCOUNT.map((a: { ACCT_ID: number }) => resolveSettlementsAccount(ACCOUNT, CLIENT, String(a.ACCT_ID))!).sort((a: SettlementsAccount, b: SettlementsAccount) => (a.acctNo < b.acctNo ? -1 : a.acctNo > b.acctNo ? 1 : 0));
const A2038 = accounts.find(a => a.acctId === 2038)!;
const state = (p: Partial<PositionCheckState>): PositionCheckState => ({ acct: null, stmt: null, allDate: null, edit: null, saved: false, ...p });
const notes = (rows: ReconNoteRow[]) => ({ reconNotes: (acctId: number, ymd: string) => rows.filter(r => r.ACCT_ID === acctId && r.STMT_DT.replace(/-/g, '') === ymd) });
const NOW = new Date(2026, 11, 8, 10, 30);

test('FR-001: expected = previous statement + net settled (REC adds, DEL subtracts); diff = statement − expected', () => {
  const r = runPositionCheck(A2038, '20260626', src, createStore(null));
  assert.equal(r.prevStmtDate, '20260619');
  assert.equal(r.rows.length, 1);
  const [row] = r.rows;
  assert.deepEqual([row.isin, row.instrument, fmtQty(row.prevQty), fmtQty(row.netSettled), fmtQty(row.expected), fmtQty(row.stmtQty), fmtQty(row.diff)],
    ['GB00ZZ003373', 'Foxley Telecom PLC Ord', '0', '1,250', '1,250', '0', '-1,250']);
  assert.equal(typeof row.diff.units, 'bigint');
});

test('FR-001: first statement has no previous; agreeing positions give no rows', () => {
  assert.deepEqual(runPositionCheck(A2038, '20260417', src, createStore(null)), { prevStmtDate: null, noPrevMessage: NO_PREVIOUS, rows: [] });
  assert.deepEqual(runPositionCheck(A2038, '20261009', src, createStore(null)).rows, []);
});

test('FR-001: rows without a note are NEW; notes match on trimmed, case-insensitive ISIN and keep legacy codes', () => {
  assert.equal(runPositionCheck(A2038, '20260703', src, createStore(null)).rows[0].status, 'NEW');
  const r = runPositionCheck(A2038, '20260703', src, notes([{ ACCT_ID: 2038, ISIN: ' gb00zz003373 ', STMT_DT: '2026-07-03', STATUS_CD: 'O', NOTE_TXT: null, UPDATED_BY: 'TGARNER', UPDATED_DT: '2016-03-11 15:20' }]));
  assert.deepEqual([r.rows[0].status, r.rows[0].note, r.rows[0].updatedBy], ['O', null, 'TGARNER']);
});

test('FR-001: an ISIN missing from the instrument master shows UNKNOWN INSTRUMENT', () => {
  const r = runPositionCheck(A2038, '20260626', { ...src, names: {} }, createStore(null));
  assert.equal(r.rows[0].instrument, 'UNKNOWN INSTRUMENT GB00ZZ003373');
});

test('FR-003: selectors only for a missing, malformed, impossible or unlisted stmt; unknown acct selects the first account', () => {
  for (const stmt of [null, 'bad', '2026062', '20260230', '20990101']) {
    const p = buildPositionCheckPage(src, accounts, createStore(null), state({ acct: '2038', stmt }));
    assert.deepEqual([p.message, p.rows, p.allRows, p.run, p.acct], ['', null, null, null, '2038'], String(stmt));
  }
  const p = buildPositionCheckPage(src, accounts, createStore(null), state({ acct: 'x' }));
  assert.equal(p.acct, String(accounts[0].acctId));
  assert.equal(p.accounts[0].label, `${accounts[0].acctNo} - ${accounts[0].clientName}`);
  assert.equal(p.dates[0].label, '09-OCT-2026');
  assert.equal(buildPositionCheckPage(src, accounts, createStore(null), state({ acct: '2038', stmt: '' })).message, PICK_ACCOUNT);
});

test('FR-003: messages for no previous statement and no differences', () => {
  assert.equal(buildPositionCheckPage(src, accounts, createStore(null), state({ acct: '2038', stmt: '20260417' })).message, NO_PREVIOUS);
  assert.equal(buildPositionCheckPage(src, accounts, createStore(null), state({ acct: '2038', stmt: '20261009' })).message, NO_DIFFERENCES);
});

test('FR-003: Check All lists accounts with a statement on the date, "-" without a previous one; none → message', () => {
  const rows = checkAll(src, accounts, '20260417', createStore(null));
  assert.ok(rows.length > 0 && rows.every(r => r.diffs === '-'));
  const p = buildPositionCheckPage(src, accounts, createStore(null), state({ acct: '2038', stmt: '20260626', allDate: '20250101' }));
  assert.deepEqual([p.message, p.rows, p.allRows], [NO_STATEMENTS, null, null]);
  assert.deepEqual(buildPositionCheckPage(src, accounts, createStore(null), state({ allDate: 'bad' })).allRows, null);
});

test('FR-005: the editor offers the four statuses and starts at OPEN whatever the stored status', () => {
  const p = buildPositionCheckPage(src, accounts, createStore(null), state({ acct: '2038', stmt: '20260626', edit: 0 }));
  assert.equal(p.rows![0].status, 'OPEN');
  assert.deepEqual(p.rows![0].edit, { options: STATUS_OPTIONS, status: 'OPEN', note: p.rows![0].note });
  const s = createStore(null);
  saveReconNote(s, 2038, 'GB00ZZ003373', '20260626', 'RESOLVED', 'done', 'PVADMIN', NOW);
  assert.equal(buildPositionCheckPage(src, accounts, s, state({ acct: '2038', stmt: '20260626', edit: 0 })).rows![0].edit!.status, 'OPEN');
});

test('FR-002/FR-006: save stores the session user and now, blank note → NULL, then Notes saved.', () => {
  const s = createStore(null);
  saveReconNote(s, 2038, 'GB00ZZ003373', '20260703', 'CHASED', '', HARNESS_USER, NOW);
  assert.deepEqual(s.reconNotes(2038, '20260703'), [{ ACCT_ID: 2038, ISIN: 'GB00ZZ003373', STMT_DT: '2026-07-03', STATUS_CD: 'CHASED', NOTE_TXT: null, UPDATED_BY: 'PVADMIN', UPDATED_DT: '2026-12-08 10:30' }]);
  const p = buildPositionCheckPage(src, accounts, s, state({ acct: '2038', stmt: '20260703', saved: true }));
  assert.deepEqual([p.message, p.rows![0].status, p.rows![0].note, p.rows![0].updatedBy, p.rows![0].updated], [NOTES_SAVED, 'CHASED', '', 'PVADMIN', '08/12/2026']);
  assert.equal(buildPositionCheckPage(src, accounts, s, state({ acct: '2038', stmt: '20260626' })).rows![0].status, 'OPEN');
});
