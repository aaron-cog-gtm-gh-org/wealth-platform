// Slice 006: Login.aspx / GetUserByName / HashPassword decision order, the session store, the role gates and
// PvStore last login (specs/006-auth-login/spec.md FR-001…FR-005, SC-002).
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { SCREENS } from '../../types';
import type { Screen } from '../../types';
import { fmtLastLogin } from '../admin';
import { buildShell } from '../shell';
import { canOpen, getUserByName, hashPassword, login, LOGIN_DISABLED, LOGIN_INVALID, normalizeUserName, REQUIRED_ROLES } from './auth';
import { APP_USER } from './seed';
import type { AppUserRow } from './seed';
import { createSessionStore, SESSION_KEY } from './session';
import type { PvSession } from './session';
import { createStore, STORE_KEY } from './store';
import { listUsers } from './users';

const SEED_PWD = 'portfolio1';
const NOW = new Date(2026, 11, 8, 10, 5, 42);
const memory = () => {
  const data = new Map<string, string>();
  return { data, getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), removeItem: (k: string) => void data.delete(k), clear: () => data.clear() };
};
const sha1 = (s: string) => createHash('sha1').update(s, 'utf8').digest('hex').toUpperCase();
const ACTIVE = ['PVADMIN', 'JSMITH', 'LBRENNAN'], INACTIVE = ['RMCKAY', 'DHOLT', 'TGARNER'];

test('FR-001 HashPassword: SHA-1 of the UTF-8 text, upper hex, = the seed hash of portfolio1', async () => {
  assert.equal(await hashPassword(SEED_PWD), 'AA8C99BFBBB8E5A779B931363699C82F58783858');
  for (const p of ['', ' portfolio1 ', 'PORTFOLIO1', 'pässwörd', '\t']) assert.equal(await hashPassword(p), sha1(p), JSON.stringify(p));
  for (const u of ACTIVE) assert.equal(getUserByName(APP_USER, u)!.PWD_HASH, sha1(SEED_PWD), u);
});

test('FR-001 GetUserByName: VARCHAR(20) truncation, then spaces trimmed and upper-cased; tabs and wildcards do not match', () => {
  assert.equal(normalizeUserName(' pvadmin '), 'PVADMIN');
  assert.equal(getUserByName(APP_USER, 'PVADMIN' + ' '.repeat(13) + 'x')?.USER_ID, 1);
  for (const u of ['PVADMINXXXXXXXXXXXXXXX', '\tPVADMIN', 'PVADMIN\t', 'PVADMI_', 'PVADMIN%', '', '   ', 'NOBODY']) assert.equal(getUserByName(APP_USER, u), null, JSON.stringify(u));
});

test('FR-001 every seed user × {right, wrong, upper-cased} password, user id as typed in any case/padding', async () => {
  for (const r of APP_USER) {
    for (const typed of [r.USERNAME, r.USERNAME.toLowerCase(), `  ${r.USERNAME.toLowerCase()} `]) {
      const ok = await login(typed, SEED_PWD, APP_USER, createStore(null), NOW);
      // inactive users' real passwords are unknown (spec 006): portfolio1 is a wrong password for them
      if (ACTIVE.includes(r.USERNAME)) assert.deepEqual(ok, { ok: true, session: { userId: r.USER_ID, userName: r.USERNAME, role: r.ROLE_CD } }, typed);
      else assert.deepEqual(ok, { ok: false, error: LOGIN_INVALID }, typed);
      for (const bad of ['wrong', 'PORTFOLIO1', 'portfolio1 ', ' portfolio1', '']) assert.deepEqual(await login(typed, bad, APP_USER, createStore(null), NOW), { ok: false, error: LOGIN_INVALID }, `${typed}/${bad}`);
    }
  }
  assert.deepEqual(await login('', '', APP_USER, createStore(null), NOW), { ok: false, error: LOGIN_INVALID });
  assert.deepEqual(INACTIVE, APP_USER.filter(r => r.ACTIVE_FLG !== 'Y').map(r => r.USERNAME));
});

test('FR-001 disabled branch (test hash, no live seed password): right password → ext. 4417, wrong → invalid first', async () => {
  const pwd = 'Temp-Pwd-2018';
  const rows: AppUserRow[] = [
    ...APP_USER,
    { USER_ID: 9901, USERNAME: 'ZZDISABLED', PWD_HASH: sha1(pwd), FULL_NAME: null, ROLE_CD: 'ADVISER', ACTIVE_FLG: 'N', CREATED_DT: '2018-01-01' },
    { USER_ID: 9902, USERNAME: 'ZZLOWERFLG', PWD_HASH: sha1(pwd), FULL_NAME: null, ROLE_CD: 'OPS', ACTIVE_FLG: 'y', CREATED_DT: '2018-01-01' },
    { USER_ID: 9903, USERNAME: 'ZZLOWERHASH', PWD_HASH: sha1(pwd).toLowerCase(), FULL_NAME: null, ROLE_CD: 'ADVISER', ACTIVE_FLG: 'Y', CREATED_DT: '2018-01-01' },
  ];
  assert.equal(LOGIN_DISABLED, 'Your account has been disabled. Please contact Support (ext. 4417).');
  const store = createStore(null);
  assert.deepEqual(await login('zzdisabled', pwd, rows, store, NOW), { ok: false, error: LOGIN_DISABLED });
  assert.deepEqual(await login('ZZDISABLED', 'wrong', rows, store, NOW), { ok: false, error: LOGIN_INVALID });
  assert.deepEqual(await login('ZZLOWERFLG', pwd, rows, store, NOW), { ok: false, error: LOGIN_DISABLED }, 'ACTIVE_FLG compared ordinally');
  assert.equal(store.lastLogin(9901), null, 'no SetLastLogin when disabled');
  assert.deepEqual(await login('ZZLOWERHASH', pwd, rows, store, NOW), { ok: true, session: { userId: 9903, userName: 'ZZLOWERHASH', role: 'ADVISER' } }, 'hash compared case-insensitively');
});

test('FR-005 success calls SetLastLogin (to the second); failures do not; admin Last Login reads the store', async () => {
  const storage = memory(), store = createStore(storage);
  assert.equal(store.lastLogin(7), null);
  await login('jsmith', 'wrong', APP_USER, store, NOW);
  assert.equal(store.lastLogin(7), null);
  await login('jsmith', SEED_PWD, APP_USER, store, NOW);
  assert.equal(store.lastLogin(7), '2026-12-08 10:05:42');
  assert.equal(createStore(storage).lastLogin(7), '2026-12-08 10:05:42', 'persisted under pv.store.v1');
  assert.deepEqual(Object.keys(JSON.parse(storage.data.get(STORE_KEY)!)), ['reconNotes', 'lastLogin']);
  const users = listUsers(APP_USER, store);
  assert.deepEqual(users.map(u => [u.userName, fmtLastLogin(u.lastLoginDt)]).filter(([, l]) => l), [['JSMITH', '08/12/2026 10:05']]);
  await login('JSMITH', SEED_PWD, APP_USER, store, new Date(2026, 11, 9, 8, 0, 1));
  assert.equal(store.lastLogin(7), '2026-12-09 08:00:01', 'each sign-in overwrites');
});

test('PvStore: last login and recon notes share pv.store.v1 without clobbering each other; reset clears both', () => {
  const storage = memory(), store = createStore(storage, []);
  store.setLastLogin(1, NOW);
  store.saveReconNote({ ACCT_ID: 2038, ISIN: 'GB00ZZ003373', STMT_DT: '2026-06-26', STATUS_CD: 'OPEN', NOTE_TXT: 'x', UPDATED_BY: 'PVADMIN' }, NOW);
  store.setLastLogin(9, NOW);
  const again = createStore(storage, []);
  assert.equal(again.reconNotes(2038, '20260626').length, 1);
  assert.deepEqual([again.lastLogin(1), again.lastLogin(9), again.lastLogin(7)], ['2026-12-08 10:05:42', '2026-12-08 10:05:42', null]);
  storage.data.set(STORE_KEY, JSON.stringify({ reconNotes: [] }));
  assert.equal(again.lastLogin(1), null, 'a store saved before 006 has no lastLogin');
  storage.data.set(STORE_KEY, '{bad');
  assert.equal(again.lastLogin(1), null);
  again.setLastLogin(1, NOW); again.reset();
  assert.equal(again.lastLogin(1), null);
  const seeded = createStore(null, [], [{ ...APP_USER[0], LAST_LOGIN_DT: '2018-11-02 09:00' }]);
  assert.equal(seeded.lastLogin(APP_USER[0].USER_ID), '2018-11-02 09:00', 'seed LAST_LOGIN_DT until a sign-in here');
});

test('FR-002 session: none before sign-in, survives a reload (same sessionStorage), Log out abandons every session value', () => {
  const storage = memory();
  const s = createSessionStore(storage);
  assert.equal(s.current(), null);
  const lbrennan: PvSession = { userId: 9, userName: 'LBRENNAN', role: 'OPS' };
  s.start(lbrennan);
  assert.deepEqual(createSessionStore(storage).current(), lbrennan, 'reload');
  storage.setItem('pv.LastClientSearch', 'smith');
  createSessionStore(storage).abandon();
  assert.equal(s.current(), null);
  assert.equal(storage.getItem('pv.LastClientSearch'), null, 'Session.Abandon also drops LastClientSearch');
  assert.equal(createSessionStore(memory()).current(), null, 'a new tab has no session');
  for (const bad of ['{bad', 'null', '{"userId":"1","userName":"X","role":"ADMIN"}', '{"userId":1,"userName":"","role":"ADMIN"}']) {
    storage.setItem(SESSION_KEY, bad);
    assert.equal(s.current(), null, bad);
  }
  const mem = createSessionStore(null);
  mem.start(lbrennan);
  assert.deepEqual(mem.current(), lbrennan);
  mem.abandon();
  assert.equal(mem.current(), null);
});

const ADVISER: PvSession = { userId: 7, userName: 'JSMITH', role: 'ADVISER' };
const OPS: PvSession = { userId: 9, userName: 'LBRENNAN', role: 'OPS' };
const ADMIN: PvSession = { userId: 1, userName: 'PVADMIN', role: 'ADMIN' };
const GATED: Screen[] = ['recon', 'messages', 'admin'];

test('FR-003 / SC-002 role matrix: 3 roles + no session × every screen', () => {
  const expected: Record<string, Screen[]> = {
    none: [],
    ADVISER: SCREENS.filter(s => !GATED.includes(s)),
    OPS: SCREENS.filter(s => s !== 'admin'),
    ADMIN: [...SCREENS],
  };
  for (const [name, session] of [['none', null], ['ADVISER', ADVISER], ['OPS', OPS], ['ADMIN', ADMIN]] as const)
    assert.deepEqual(SCREENS.filter(s => canOpen(s, session)), expected[name], name);
  assert.deepEqual(REQUIRED_ROLES, { recon: ['OPS', 'ADMIN'], messages: ['OPS', 'ADMIN'], admin: ['ADMIN'] });
  assert.equal(canOpen('recon', { ...OPS, role: 'ops' }), false, 'RequiredRoles compared ordinally');
  assert.equal(canOpen('c360', { ...OPS, role: 'ops' }), true);
});

test('FR-004 shell: user name, role, Log out; nav entries only for screens the role can open', () => {
  const navOf = (s: PvSession) => buildShell('c360', 'Populated', () => {}, null, s).nav.flatMap(g => g.items.map(i => i.id));
  assert.deepEqual(navOf(ADVISER), ['c360', 'portfolio', 'orders', 'alts', 'exceptions', 'home', 'activity', 'money']);
  assert.deepEqual(navOf(OPS), ['c360', 'portfolio', 'orders', 'alts', 'exceptions', 'recon', 'messages', 'home', 'activity', 'money']);
  assert.deepEqual(navOf(ADMIN), ['c360', 'portfolio', 'orders', 'alts', 'exceptions', 'recon', 'messages', 'admin', 'home', 'activity', 'money']);
  let out = 0;
  const sh = buildShell('recon', 'Populated', () => {}, null, OPS, () => { out++; });
  assert.deepEqual([sh.userName, sh.userRole, sh.userInitials], ['LBRENNAN', 'Operations', 'LB']);
  sh.logout();
  assert.equal(out, 1);
  assert.equal(buildShell('c360', 'Populated', () => {}, null, null).nav.length, 0);
});
