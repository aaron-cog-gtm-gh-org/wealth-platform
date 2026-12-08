import assert from 'node:assert/strict';
import test from 'node:test';
import { LOGIN_MESSAGES, submitLogin } from './login';
import { SEED } from './pv/seed';
import { getSessionItem, readSession, setSessionItem } from './pv/session';
import { STORE_KEYS, createLocalStorageStore, memoryStorage } from './pv/store';
import { HashPassword } from './pv/users';

const NOW = new Date(2026, 11, 8, 14, 30, 5, 120);
const PWD = 'test-pwd';
async function setup(active = 'Y') {
  const hash = await HashPassword(PWD);
  const seed = { APP_USER: SEED.APP_USER.map(u => ({ ...u, PWD_HASH: u.USER_ID === 2 ? hash.toLowerCase() : hash, ACTIVE_FLG: u.USER_ID === 7 ? active : u.ACTIVE_FLG })), RECON_NOTE: [] };
  const local = memoryStorage();
  const tab = memoryStorage();
  return { store: createLocalStorageStore(seed, local), local, tab };
}

test('a good sign-in starts the session, writes LAST_LOGIN_DT and lands on the landing screen', async () => {
  const { store, local, tab } = await setup();
  assert.deepEqual(await submitLogin(store, tab, ' jsmith ', PWD, NOW), { kind: 'ok', session: { UserId: 7, UserName: 'JSMITH', Role: 'ADVISER' }, redirect: '?screen=portfolio' });
  assert.deepEqual(readSession(tab, NOW), { UserId: 7, UserName: 'JSMITH', Role: 'ADVISER' });
  assert.deepEqual(JSON.parse(local.data[STORE_KEYS.lastLogin]), { 7: '2026-12-08 14:30:05.120' });
  assert.equal(store.appUsers().find(u => u.USER_ID === 7)?.LAST_LOGIN_DT, '2026-12-08 14:30:05.120');
});

test('wrong password or unknown user is the same message and writes nothing', async () => {
  const { store, local, tab } = await setup();
  for (const [u, p] of [['JSMITH', 'nope'], ['JSMITH', ''], ['NOBODY', PWD], ['', ''], ['JSMITH', ` ${PWD}`]])
    assert.deepEqual(await submitLogin(store, tab, u, p, NOW), { kind: 'message', message: LOGIN_MESSAGES.invalid });
  assert.equal(local.data[STORE_KEYS.lastLogin], undefined);
  assert.equal(readSession(tab, NOW), null);
});

test('the hash compare ignores case', async () => {
  const { store, tab } = await setup();
  assert.deepEqual(await submitLogin(store, tab, 'RMCKAY', PWD, NOW), { kind: 'message', message: LOGIN_MESSAGES.disabled });
});

test('inactive accounts are told they are disabled, but only with the right password', async () => {
  for (const flag of ['N', 'y', ' ']) {
    const { store, local, tab } = await setup(flag);
    assert.deepEqual(await submitLogin(store, tab, 'JSMITH', PWD, NOW), { kind: 'message', message: 'Your account has been disabled. Please contact Support (ext. 4417).' });
    assert.deepEqual(await submitLogin(store, tab, 'JSMITH', 'nope', NOW), { kind: 'message', message: LOGIN_MESSAGES.invalid });
    assert.equal(local.data[STORE_KEYS.lastLogin], undefined);
  }
});

test('markup-like input in either box goes to the Error page', async () => {
  const { store, tab } = await setup();
  assert.deepEqual(await submitLogin(store, tab, '<b', PWD, NOW), { kind: 'error', redirect: '?screen=error' });
  assert.deepEqual(await submitLogin(store, tab, 'JSMITH', `${PWD}&#`, NOW), { kind: 'error', redirect: '?screen=error' });
  assert.equal(LOGIN_MESSAGES.error, 'An error has occurred. Please contact Support (ext. 4417).');
});

test('signing in again replaces the whole session', async () => {
  const { store, tab } = await setup();
  await submitLogin(store, tab, 'PVADMIN', PWD, NOW);
  setSessionItem(tab, 'LastClientSearch', 'a', NOW);
  await submitLogin(store, tab, 'JSMITH', PWD, NOW);
  assert.equal(readSession(tab, NOW)?.UserName, 'JSMITH');
  assert.equal(getSessionItem(tab, 'LastClientSearch', NOW), null);
});
