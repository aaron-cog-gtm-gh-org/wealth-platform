// Slice 007 unit tests: one per FR / edge case of specs/007-admin/spec.md.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { ADMIN_NOT_LOADED, ADMIN_RELOADED, buildAdminPage, fmtLastLogin, fmtLoaded } from './admin';
import { archiveStats, buildPvArchiveIndex } from './pv/archive';
import type { PvArchiveFile, PvClock } from './pv/archive';
import { listUsers } from './pv/users';
import type { AppUserRow } from './pv/seed';

const ROOT = 'fixtures/legacy/archive';
const file = (path: string): PvArchiveFile => ({ path, text: readFileSync(`${ROOT}/${path}`, 'latin1') });
const USERS: AppUserRow[] = JSON.parse(readFileSync('fixtures/legacy/seed/APP_USER.json', 'utf8'));
const clock = (at: string, ms: number[]): PvClock => { const q = [...ms]; return { now: () => new Date(at), ms: () => q.shift()! }; };
const SMALL = [
  'mt535/MT535_16558_20260626_001.txt', 'mt535/MT535_16558_20260626_002.txt', 'mt535/MT535_16558_20260626_003.txt',
  'mt54x/20260428/MT547_14397_20260428_003.txt', 'mt54x/20260428/MT547_14397_20260428_004.txt', 'mt54x/20260714/MT545_16056_20260714_001.txt',
].map(file);

test('FR-001 archiveStats: resends are separate statements, CANC files are confirmations, injected clock', () => {
  const idx = buildPvArchiveIndex(SMALL, '/srv/pv/archive', clock('2026-12-08T09:05:07', [1000, 1412.7]));
  assert.deepEqual(archiveStats(idx), { root: '/srv/pv/archive', mt535Count: 3, mt54xCount: 3, statements: 3, confirmations: 3, parseErrors: 0, loadedAt: new Date('2026-12-08T09:05:07'), loadMs: 412 });
});

test('FR-001 a broken MT535 and a broken MT54x are counted as parse errors, not statements, and do not throw', () => {
  const bad535 = { path: 'mt535/MT535_99999_20260626_001.txt', text: SMALL[0].text.replace(/:98A::STAT\/\/\d+/, ':98A::STAT//2026XX26') };
  const bad54x = { path: 'mt54x/20260714/MT545_99999_20260714_001.txt', text: SMALL[5].text.replace(/:98A::SETT\/\/\d+/, ':98A::SETT//20261341') };
  const s = archiveStats(buildPvArchiveIndex([...SMALL, bad535, bad54x], 'r'));
  assert.deepEqual([s.mt535Count, s.mt54xCount, s.statements, s.confirmations, s.parseErrors], [4, 4, 3, 3, 2]);
});

test('FR-001 only Directory.GetFiles(mt535, "*.txt") and mt54x day folders are counted', () => {
  const s = archiveStats(buildPvArchiveIndex([
    ...SMALL, { path: 'mt535/readme.md', text: 'x' }, { path: 'mt535/old/MT535_16558_20260626_001.txt', text: SMALL[0].text },
    { path: 'mt54x/MT545_16056_20260714_001.txt', text: SMALL[5].text }, { path: 'other/MT535_1_20260101_001.txt', text: SMALL[0].text },
  ], 'r'));
  assert.deepEqual([s.mt535Count, s.mt54xCount, s.statements, s.confirmations], [3, 3, 3, 3]);
});

test('Admin page: labels formatted as Admin.BindStats (Loaded dd/MM/yyyy HH:mm:ss, Load Time "<n> ms")', () => {
  const p = buildAdminPage(buildPvArchiveIndex(SMALL, '/srv/pv/archive', clock('2026-01-02T03:04:05', [0, 9])), []);
  assert.deepEqual({ ...p, users: undefined }, { root: '/srv/pv/archive', mt535: '3', mt54x: '3', statements: '3', confirmations: '3', parseErrors: '0', loaded: '02/01/2026 03:04:05', loadTime: '9 ms', message: '', users: undefined });
  assert.equal(fmtLoaded(new Date('2026-12-31T23:59:59')), '31/12/2026 23:59:59');
});

test('Admin page: no index → "Archive not loaded." and blank stats, users still listed', () => {
  const p = buildAdminPage(null, listUsers(USERS));
  assert.equal(p.message, ADMIN_NOT_LOADED);
  assert.deepEqual([p.root, p.mt535, p.mt54x, p.statements, p.confirmations, p.parseErrors, p.loaded, p.loadTime], ['', '', '', '', '', '', '', '']);
  assert.equal(p.users.length, 6);
});

test('FR-002 Reload: a rebuilt index keeps the counts, takes the new Loaded time and shows "Archive reloaded."', () => {
  const first = buildAdminPage(buildPvArchiveIndex(SMALL, 'r', clock('2026-12-08T09:00:00', [0, 5])), []);
  const again = buildAdminPage(buildPvArchiveIndex(SMALL, 'r', clock('2026-12-08T09:10:30', [0, 7])), [], ADMIN_RELOADED);
  assert.deepEqual([again.mt535, again.mt54x, again.statements, again.confirmations, again.parseErrors], [first.mt535, first.mt54x, first.statements, first.confirmations, first.parseErrors]);
  assert.deepEqual([first.loaded, again.loaded, first.message, again.message], ['08/12/2026 09:00:00', '08/12/2026 09:10:30', '', 'Archive reloaded.']);
});

test('FR-003 listUsers: APP_USER ORDER BY USERNAME, Active as stored, Last Login blank when never signed in', () => {
  const rows = buildAdminPage(null, listUsers(USERS)).users;
  assert.deepEqual(rows.map(r => [r.userName, r.fullName, r.role, r.active, r.lastLogin]), [
    ['DHOLT', 'Diane Holt', 'ADVISER', 'N', ''], ['JSMITH', 'James Smith', 'ADVISER', 'Y', ''], ['LBRENNAN', 'Lauren Brennan', 'OPS', 'Y', ''],
    ['PVADMIN', 'System Administrator', 'ADMIN', 'Y', ''], ['RMCKAY', 'Robert McKay', 'ADVISER', 'N', ''], ['TGARNER', 'Tom Garner', 'OPS', 'N', ''],
  ]);
});

test('FR-003 Last Login from the store, dd/MM/yyyy HH:mm (seconds dropped)', () => {
  const users = listUsers(USERS, { lastLogin: id => (id === 7 ? '2026-12-08 04:54:37' : id === 1 ? '2026-12-08T04:54:00.123Z' : null) });
  assert.deepEqual(users.map(u => [u.userName, fmtLastLogin(u.lastLoginDt)]).filter(([, l]) => l), [['JSMITH', '08/12/2026 04:54'], ['PVADMIN', '08/12/2026 04:54']]);
  assert.equal(fmtLastLogin(null), '');
});
