// Parity with legacy Login.aspx, BasePage, Site.Master, ClientSearch err=1 and Error.aspx: every case captured
// from the running legacy app (scripts/legacy-parity/capture-auth.mjs) is replayed through the modern model.
// Accepted differences are listed in specs/002-auth/spec.md and named here by their D-number.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { SCREENS } from '../types';
import { LOGIN_MESSAGES, submitLogin } from './login';
import { SEED } from './pv/seed';
import {
  PV_LANDING, PV_PAGES, abandonSession, accessDenied, getSessionItem, readSession, requirePvPage, resolvePvRoute,
  setSessionItem, siteMaster, startSession,
} from './pv/session';
import type { PvPage } from './pv/session';
import { createLocalStorageStore, memoryStorage } from './pv/store';
import { serverReceived } from './pv/users';

type Landed = { userLabel: string; hasLogout: boolean; nav: { label: string; href: string }[] };
interface LoginCase { user: string; pwd: string; outcome: 'ok' | 'message' | 'error'; message?: string; userBox?: string; pwdBox?: string; lastLoginChanged: number[]; landed?: Landed; activeFlg?: string }
const g: {
  login: LoginCase[]; disabled: LoginCase[]; access: { user: string | null; page: PvPage; status: number; location: string }[];
  expiredSession: { location: string }; master: ({ user: string } & Landed)[]; err: { query: string; message: string }[];
  loginWhileSignedIn: { status: number; form: boolean }; unknownPage: { location: string }; errorPages: { message: string }[];
  returnUrl: { denied: string; location: string; outcome: string }; relogin: { firstSearchRows: number; second: string; after: Landed & { rows: number } };
  logout: { location: string; after: { location: string } };
} = JSON.parse(readFileSync('fixtures/legacy/golden/auth.json', 'utf8'));

const PV_PWD = process.env.PV_PWD ?? 'portfolio1';
const pwdOf = (p: string) => p.split('$PV_PWD').join(PV_PWD);
const NOW = new Date(2026, 11, 8, 9, 30, 0, 0);
/** D-5: Mono's request validation lets `</` and `<?` through; .NET 4.8 (and the port) rejects them. */
const MONO_ONLY = (c: LoginCase) => [c.user, pwdOf(c.pwd)].some(v => /<[/?]/.test(v));
const fresh = (flag?: string) => {
  const seed = { APP_USER: SEED.APP_USER.map(u => (flag !== undefined && u.USER_ID === 7 ? { ...u, ACTIVE_FLG: flag } : u)), RECON_NOTE: [] };
  const local = memoryStorage();
  return { store: createLocalStorageStore(seed, local), local, tab: memoryStorage() };
};
const changedIds = (store: ReturnType<typeof fresh>['store']) => store.appUsers().filter(u => u.LAST_LOGIN_DT === '2026-12-08 09:30:00.000').map(u => u.USER_ID);
const userOf = (name: string) => {
  const u = SEED.APP_USER.find(x => x.USERNAME === name);
  assert.ok(u);
  return { UserId: u.USER_ID, UserName: u.USERNAME, Role: u.ROLE_CD };
};
const navOf = (s: ReturnType<typeof userOf> | null) => siteMaster(s).nav.filter(n => n.visible).map(n => ({ label: n.label, href: `${n.page}.aspx` }));

async function replay(c: LoginCase) {
  const { store, tab } = fresh(c.activeFlg);
  const r = await submitLogin(store, tab, c.user, pwdOf(c.pwd), NOW);
  const want = MONO_ONLY(c) ? 'error' : c.outcome;
  assert.equal(r.kind, want, JSON.stringify(c.user));
  if (r.kind === 'message') assert.equal(r.message, c.message);
  if (r.kind === 'ok') {
    assert.ok(c.landed);
    assert.equal(r.session.UserName, c.landed.userLabel);
    assert.deepEqual(navOf(r.session), c.landed.nav);
    assert.equal(r.redirect, `?screen=${PV_LANDING}`);
  }
  if (c.outcome === 'message' && !MONO_ONLY(c)) {
    // D-7: legacy echoes the user box as the server decoded it (U+FFFD for non-ASCII); the port keeps what was typed.
    assert.equal(c.userBox, serverReceived(c.user));
    assert.equal(c.pwdBox, '');
  }
  assert.deepEqual(changedIds(store), c.lastLoginChanged);
  return want === c.outcome;
}

test('golden: sign-in outcomes, messages, LAST_LOGIN_DT writes and landing header', async t => {
  let same = 0;
  for (const c of g.login) same += Number(await replay(c));
  assert.equal(g.login.length, 49);
  assert.equal(g.login.length - same, 3);
  t.diagnostic(`sign-in: ${g.login.length} cases, ${same} identical, ${g.login.length - same} D-5`);
});

test('golden: disabled accounts (ACTIVE_FLG overridden in the disposable DB)', async () => {
  assert.equal(g.disabled.length, 5);
  for (const c of g.disabled) assert.equal(await replay(c), true);
});

test('golden: BasePage gate for every page and role', () => {
  assert.equal(g.access.length, 28);
  for (const a of g.access) {
    const want = a.location === '' ? 'allow' : a.location === '/ClientSearch.aspx?err=1' ? 'denied' : /^\/Login\.aspx/.test(a.location) ? 'login' : 'other';
    assert.ok(a.page in PV_PAGES);
    assert.equal(requirePvPage(a.page, a.user ? userOf(a.user) : null).kind, want, `${a.user} ${a.page}`);
  }
  assert.equal(g.expiredSession.location, '/Login.aspx');
  const tab = memoryStorage();
  startSession(tab, userOf('PVADMIN'), NOW);
  assert.equal(requirePvPage('Holdings', readSession(tab, new Date(NOW.getTime() + 20 * 60000))).kind, 'login');
});

test('golden: Site.Master header and nav by role', () => {
  assert.equal(g.master.length, 3);
  for (const m of g.master) {
    const s = userOf(m.user);
    assert.equal(siteMaster(s).userName, m.userLabel);
    assert.equal(m.hasLogout, true);
    assert.deepEqual(navOf(s), m.nav);
  }
});

test('golden: ClientSearch err=1 message', () => {
  assert.equal(g.err.length, 11);
  for (const e of g.err) assert.equal(accessDenied(e.query) ? LOGIN_MESSAGES.denied : '', e.message, e.query);
});

test('golden: Error page, sign-in while signed in, ReturnUrl, re-sign-in and log out', async () => {
  assert.equal(g.errorPages.length, 6);
  for (const e of g.errorPages) assert.equal(LOGIN_MESSAGES.error, e.message);
  assert.deepEqual(g.unknownPage, { status: 302, location: '/Error.aspx?aspxerrorpath=/Nope.aspx' });

  const { store, tab } = fresh();
  startSession(tab, userOf('PVADMIN'), NOW);
  assert.deepEqual(g.loginWhileSignedIn, { status: 200, form: true });
  assert.equal(resolvePvRoute('?screen=login', SCREENS, tab, NOW).view, 'login');

  abandonSession(tab);
  assert.match(g.returnUrl.denied, /ReturnUrl=/);
  assert.equal(resolvePvRoute('?screen=portfolio&acct=2038', SCREENS, tab, NOW).view, 'login');
  const r = await submitLogin(store, tab, 'PVADMIN', PV_PWD, NOW);
  assert.equal(g.returnUrl.location, '/ClientSearch.aspx');
  assert.equal(r.kind === 'ok' && r.redirect, `?screen=${PV_LANDING}`);

  // D-4: legacy keeps PVADMIN's search results in the session after JSMITH signs in; the port starts clean.
  setSessionItem(tab, 'LastClientSearch', 'a', NOW);
  assert.equal(g.relogin.firstSearchRows, g.relogin.after.rows);
  assert.equal((await submitLogin(store, tab, 'JSMITH', PV_PWD, NOW)).kind, g.relogin.second);
  assert.equal(siteMaster(readSession(tab, NOW)).userName, g.relogin.after.userLabel);
  assert.deepEqual(navOf(readSession(tab, NOW)), g.relogin.after.nav);
  assert.equal(getSessionItem(tab, 'LastClientSearch', NOW), null);

  abandonSession(tab);
  assert.equal(g.logout.location, '/Login.aspx');
  assert.match(g.logout.after.location, /^\/Login\.aspx/);
  assert.equal(resolvePvRoute('?screen=portfolio', SCREENS, tab, NOW).view, 'login');
});
