import assert from 'node:assert/strict';
import test from 'node:test';
import { SEED } from './seed';
import type { PvSeed } from './seed';
import { STORE_KEYS, createLocalStorageStore, memoryStorage } from './store';

const NOW = new Date(2026, 11, 8, 14, 30, 5, 120);
const seed: Pick<PvSeed, 'APP_USER' | 'RECON_NOTE'> = {
  APP_USER: SEED.APP_USER.slice(0, 2),
  RECON_NOTE: [{ ACCT_ID: 2004, ISIN: 'US00ZZ011817', STMT_DT: '2016-03-11 00:00:00.000', STATUS_CD: 'O', NOTE_TXT: 'resend from custodian?', UPDATED_BY: 'TGARNER', UPDATED_DT: '2016-03-11 15:20:00.000' }],
};

test('seed tables: all five, every schema column, CHAR padded and DATETIME canonical', () => {
  assert.deepEqual(Object.entries(SEED).map(([t, rows]) => [t, rows.length]), [['APP_USER', 6], ['CLIENT', 50], ['ACCOUNT', 120], ['INSTRUMENT', 302], ['RECON_NOTE', 13]]);
  assert.deepEqual(Object.keys(SEED.APP_USER[0]), ['USER_ID', 'USERNAME', 'PWD_HASH', 'FULL_NAME', 'ROLE_CD', 'ACTIVE_FLG', 'LAST_LOGIN_DT', 'CREATED_DT']);
  assert.equal(SEED.APP_USER[0].LAST_LOGIN_DT, null);
  assert.ok(SEED.INSTRUMENT.every(i => i.ISIN.length === 12));
  assert.ok(SEED.RECON_NOTE.every(n => /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d\.\d{3}$/.test(n.STMT_DT)));
});

test('fresh store reads the seed rows', () => {
  const s = createLocalStorageStore(seed, memoryStorage());
  assert.deepEqual(s.appUsers(), seed.APP_USER);
  assert.deepEqual(s.reconNotes(), seed.RECON_NOTE);
  assert.notEqual(s.reconNotes()[0], seed.RECON_NOTE[0]);
});

test('setLastLogin writes LAST_LOGIN_DT for that user only; unknown users are a no-op; persists across stores', () => {
  const storage = memoryStorage();
  createLocalStorageStore(seed, storage).setLastLogin(2, NOW);
  createLocalStorageStore(seed, storage).setLastLogin(99, NOW);
  const users = createLocalStorageStore(seed, storage).appUsers();
  assert.deepEqual(users.map(u => u.LAST_LOGIN_DT), [null, '2026-12-08 14:30:05.120']);
  assert.deepEqual(JSON.parse(storage.data[STORE_KEYS.lastLogin]), { 2: '2026-12-08 14:30:05.120' });
});

test('saveReconNote updates the matching row in place (CI collation, trailing spaces, any DATETIME spelling)', () => {
  const storage = memoryStorage();
  createLocalStorageStore(seed, storage).saveReconNote(2004, 'us00zz011817  ', '2016-03-11', 'C', null, 'KPATEL', NOW);
  assert.deepEqual(createLocalStorageStore(seed, storage).reconNotes(), [
    { ACCT_ID: 2004, ISIN: 'US00ZZ011817', STMT_DT: '2016-03-11 00:00:00.000', STATUS_CD: 'C', NOTE_TXT: null, UPDATED_BY: 'KPATEL', UPDATED_DT: '2026-12-08 14:30:05.120' },
  ]);
});

test('saveReconNote inserts when nothing matches (ISIN CHAR(12) padded), re-saving replaces the insert', () => {
  const storage = memoryStorage();
  const s = createLocalStorageStore(seed, storage);
  s.saveReconNote(2004, 'GB00ZZ1', '2016-03-11 00:00', 'O', 'chase', 'KPATEL', NOW);
  s.saveReconNote(2010, 'GB00ZZ002334', '2016-05-20', 'O', '', 'KPATEL', NOW);
  s.saveReconNote(2004, 'GB00ZZ1', '2016-03-11', 'C', 'done', 'TGARNER', new Date(2026, 11, 9));
  const rows = s.reconNotes();
  assert.equal(rows.length, 3);
  assert.deepEqual(rows[0], seed.RECON_NOTE[0]);
  assert.deepEqual(rows.slice(1).map(r => [r.ACCT_ID, r.ISIN, r.STATUS_CD, r.NOTE_TXT, r.UPDATED_BY, r.UPDATED_DT]), [
    [2010, 'GB00ZZ002334', 'O', '', 'KPATEL', '2026-12-08 14:30:05.120'],
    [2004, 'GB00ZZ1     ', 'C', 'done', 'TGARNER', '2026-12-09 00:00:00.000'],
  ]);
});

test('saveReconNote rejects values longer than their column, like SQL Server, and writes nothing', () => {
  const storage = memoryStorage();
  const s = createLocalStorageStore(seed, storage);
  assert.throws(() => s.saveReconNote(1, 'GB00ZZ0000001', '2016-01-01', 'O', null, 'U', NOW), /truncated \(RECON_NOTE\.ISIN\)/);
  assert.throws(() => s.saveReconNote(1, 'GB', '2016-01-01', 'OPEN-ISSUE-X', null, 'U', NOW), /STATUS_CD/);
  assert.throws(() => s.saveReconNote(1, 'GB', '2016-01-01', 'O', 'x'.repeat(501), 'U', NOW), /NOTE_TXT/);
  assert.throws(() => s.saveReconNote(1, 'GB', '2016-01-01', 'O', null, 'U'.repeat(21), NOW), /UPDATED_BY/);
  assert.throws(() => s.saveReconNote(1, 'GB', '16-01-01', 'O', null, 'U', NOW), /not a DATETIME/);
  assert.deepEqual(storage.data, {});
  s.saveReconNote(1, 'GB', '2016-01-01', 'O   ', 'x'.repeat(500), 'U', NOW);
  assert.equal(s.reconNotes()[1].STATUS_CD, 'O   ');
});

test('unreadable or tampered storage reads as nothing written', () => {
  for (const [k, v] of [[STORE_KEYS.lastLogin, '{bad'], [STORE_KEYS.lastLogin, '[]'], [STORE_KEYS.lastLogin, '{"1":5}'],
    [STORE_KEYS.reconNotes, '{}'], [STORE_KEYS.reconNotes, '[{"ACCT_ID":"1"}]'], [STORE_KEYS.reconNotes, '[null]']]) {
    const s = createLocalStorageStore(seed, memoryStorage({ [k]: v }));
    assert.deepEqual([s.appUsers(), s.reconNotes()], [seed.APP_USER, seed.RECON_NOTE], `${k}=${v}`);
  }
});

test('default store uses window.localStorage and the full seed', () => {
  const g = globalThis as { window?: unknown };
  g.window = { localStorage: memoryStorage() };
  try {
    const s = createLocalStorageStore();
    s.setLastLogin(1, NOW);
    assert.equal(s.appUsers().length, 6);
    assert.equal(s.appUsers()[0].LAST_LOGIN_DT, '2026-12-08 14:30:05.120');
  } finally { delete g.window; }
});
