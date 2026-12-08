// PvStore: ReconNoteData.GetNotes/SaveNote over the seed RECON_NOTE overlay (FR-002).
import assert from 'node:assert/strict';
import test from 'node:test';
import type { ReconNoteRow } from './seed';
import { RECON_NOTE } from './seed';
import { createStore, sqlDateTime, STORE_KEY } from './store';
import type { KeyValueStorage } from './store';

const memoryStorage = (): KeyValueStorage & { data: Map<string, string> } => {
  const data = new Map<string, string>();
  return { data, getItem: k => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v), removeItem: k => void data.delete(k) };
};
const seed: ReconNoteRow[] = [
  { ACCT_ID: 2038, ISIN: 'GB00ZZ003373', STMT_DT: '2026-06-26', STATUS_CD: 'OPEN', NOTE_TXT: 'seeded', UPDATED_BY: 'LBRENNAN', UPDATED_DT: '2026-06-30 09:12' },
  { ACCT_ID: 2004, ISIN: 'US00ZZ011817', STMT_DT: '2016-03-11', STATUS_CD: 'O', NOTE_TXT: 'resend from custodian?', UPDATED_BY: 'TGARNER', UPDATED_DT: '2016-03-11 15:20' },
];
const NOW = new Date(2026, 11, 8, 10, 5);
const row = (p: Partial<ReconNoteRow>): Omit<ReconNoteRow, 'UPDATED_DT'> => ({ ACCT_ID: 2038, ISIN: 'GB00ZZ003373', STMT_DT: '2026-06-26', STATUS_CD: 'CHASED', NOTE_TXT: 'x', UPDATED_BY: 'PVADMIN', ...p });

test('reconNotes returns the seed rows for (ACCT_ID, STMT_DT), keeping pre-2017 codes', () => {
  const s = createStore(null, seed);
  assert.deepEqual(s.reconNotes(2038, '20260626'), [seed[0]]);
  assert.deepEqual(s.reconNotes(2038, '20260703'), []);
  assert.equal(s.reconNotes(2004, '20160311')[0].STATUS_CD, 'O');
  assert.equal(createStore(null).reconNotes(2038, '20260626').length, RECON_NOTE.filter(r => r.ACCT_ID === 2038 && r.STMT_DT === '2026-06-26').length);
});

test('saveReconNote updates the row with the same key: ISIN case-insensitive, trailing CHAR padding ignored', () => {
  const s = createStore(null, seed);
  s.saveReconNote(row({ ISIN: 'gb00zz003373  ', NOTE_TXT: null }), NOW);
  assert.deepEqual(s.reconNotes(2038, '20260626'), [{ ...seed[0], STATUS_CD: 'CHASED', NOTE_TXT: null, UPDATED_BY: 'PVADMIN', UPDATED_DT: '2026-12-08 10:05' }]);
});

test('saveReconNote inserts when no row matched; other statement dates do not share it', () => {
  const s = createStore(null, seed);
  s.saveReconNote(row({ STMT_DT: '2026-07-03', STATUS_CD: 'RESOLVED' }), NOW);
  assert.deepEqual(s.reconNotes(2038, '20260703'), [{ ...row({ STMT_DT: '2026-07-03', STATUS_CD: 'RESOLVED' }), UPDATED_DT: '2026-12-08 10:05' }]);
  assert.deepEqual(s.reconNotes(2038, '20260626'), [seed[0]]);
  s.saveReconNote(row({ STMT_DT: '2026-07-03', STATUS_CD: 'WRITEOFF' }), NOW);
  assert.equal(s.reconNotes(2038, '20260703').length, 1);
  assert.equal(s.reconNotes(2038, '20260703')[0].STATUS_CD, 'WRITEOFF');
});

test(`saved rows persist in ${STORE_KEY} across store instances; reset restores the seed`, () => {
  const storage = memoryStorage();
  createStore(storage, seed).saveReconNote(row({ NOTE_TXT: 'kept' }), NOW);
  assert.ok(storage.data.has(STORE_KEY));
  const again = createStore(storage, seed);
  assert.equal(again.reconNotes(2038, '20260626')[0].NOTE_TXT, 'kept');
  again.reset();
  assert.equal(storage.data.has(STORE_KEY), false);
  assert.deepEqual(createStore(storage, seed).reconNotes(2038, '20260626'), [seed[0]]);
});

test('unreadable saved state falls back to the seed', () => {
  const storage = memoryStorage();
  storage.setItem(STORE_KEY, '{not json');
  assert.deepEqual(createStore(storage, seed).reconNotes(2038, '20260626'), [seed[0]]);
});

test('sqlDateTime is local yyyy-MM-dd HH:mm', () => {
  assert.equal(sqlDateTime(new Date(2026, 0, 2, 3, 4, 59)), '2026-01-02 03:04');
});
