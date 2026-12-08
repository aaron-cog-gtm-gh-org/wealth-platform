// Slice 006 golden parity: every `login-*`, `role-*`, `unauth-*` and `logout` baseline case (SC-001) and the
// capture-login.mjs cases (user-id trimming/truncation, password exactness, ReturnUrl, the disabled branch through
// temporary DB users) replayed through the port, the session store, the role gates and the shell nav.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import type { Screen } from '../types';
import { fmtLastLogin } from './admin';
import { buildClientSearchPage } from './clientSearch';
import { canOpen, DENIED_SEARCH, login, SIGNED_IN_LANDING } from './pv/auth';
import type { LoginResult } from './pv/auth';
import { ACCOUNT, APP_USER, CLIENT } from './pv/seed';
import type { AppUserRow } from './pv/seed';
import { createSessionStore } from './pv/session';
import type { PvSession } from './pv/session';
import { createStore, sqlDateTimeSec } from './pv/store';
import { buildShell } from './shell';

interface Page { title: string; labels: Record<string, string>; inputs: Record<string, string>; nav: { id: string; text: string }[] }
interface Case { id: string; slice?: string; steps: string; status: number; location: string | null; page: Page | null; then?: Case; lastLoginDt?: string }
const json = (p: string) => JSON.parse(readFileSync(p, 'utf8'));
const BASELINE: Case[] = json('fixtures/legacy/golden/baseline.json').cases.filter((c: Case) => c.slice === '006');
const CAPTURE = json('fixtures/legacy/golden/login.json') as { tempPassword: string; tempUsers: Omit<AppUserRow, 'CREATED_DT'>[]; cases: Case[] };
const ROWS: AppUserRow[] = [...APP_USER, ...CAPTURE.tempUsers.map(u => ({ ...u, CREATED_DT: '2018-01-01' }))];
const SEED_PWD = 'portfolio1';
const NOW = new Date(2026, 11, 8, 10, 5, 42);

/** Legacy page → modern screen (phase2 D5) and Site.Master nav link → screen. */
const PAGE: Record<string, Screen> = { 'ClientSearch.aspx': 'c360', 'PositionCheck.aspx': 'recon', 'MessageBrowser.aspx': 'messages', 'Admin.aspx': 'admin' };
const NAV: Record<string, Screen> = { navClients: 'c360', navCheck: 'recon', navBrowser: 'messages', navAdmin: 'admin' };
const ROLE_USER: Record<string, string> = { ADMIN: 'PVADMIN', ADVISER: 'JSMITH', OPS: 'LBRENNAN' };
/** Legacy redirect → the modern location it maps to. */
const LANDING: Record<string, string> = { '/ClientSearch.aspx': SIGNED_IN_LANDING, '/ClientSearch.aspx?err=1': DENIED_SEARCH };

const seedSession = async (user: string): Promise<PvSession> => {
  const r = await login(user, SEED_PWD, APP_USER, createStore(null), NOW);
  assert.ok(r.ok, user);
  return r.session;
};

/** Site.Master as the modern shell renders it: Log out iff signed in, the four PV nav links iff the role may open them. */
function assertMaster(session: PvSession, page: Page, id: string) {
  assert.equal(page.labels.lblUser, session.userName, id);
  const shell = buildShell('c360', 'Populated', () => {}, null, session);
  const modern = new Set(shell.nav.flatMap(g => g.items.map(i => i.id)));
  const legacy = page.nav.filter(n => n.id !== 'lnkLogout').map(n => NAV[n.id]);
  assert.deepEqual(Object.values(NAV).filter(s => modern.has(s)), legacy, `${id} nav`);
  assert.ok(page.nav.some(n => n.id === 'lnkLogout') && shell.userName === session.userName, `${id} logout + user`);
}

/** POST Login.aspx: lblErr text, or the session the 302 to ClientSearch.aspx carries. */
async function assertLogin(c: Case, result: LoginResult) {
  if (c.status === 302) {
    assert.ok(result.ok, c.id);
    assert.equal(LANDING[c.location!], SIGNED_IN_LANDING, c.id);
    if (c.then?.page) assertMaster(result.session, c.then.page, c.id);
  } else {
    assert.equal(c.page!.title, 'Portfolio Viewer - Log In', c.id);
    assert.deepEqual(result, { ok: false, error: c.page!.labels.lblErr }, c.id);
  }
}

const quoted = (steps: string, key: string) => { const m = steps.match(new RegExp(`${key}=("(?:[^"\\\\]|\\\\.)*")`)); return m ? JSON.parse(m[1]) as string : null; };
const password = (steps: string) => (steps.includes('pwd=<temp pwd>') ? CAPTURE.tempPassword : quoted(steps, 'pwd') ?? SEED_PWD);

test('SC-001 baseline: 22 slice-006 cases, 0 mismatches', async () => {
  assert.equal(BASELINE.length, 22);
  let replayed = 0;
  for (const c of BASELINE) {
    if (c.id === 'login-page') {
      assert.deepEqual([c.page!.labels.lblErr, c.page!.inputs], ['', { txtUser: '', txtPwd: '' }]);
      assert.equal(createSessionStore(null).current(), null);
    } else if (c.id.startsWith('unauth-')) {
      const screen = PAGE[c.steps.match(/GET (\w+\.aspx)/)![1]];
      assert.match(c.location!, /^\/Login\.aspx\?ReturnUrl=/, c.id);
      assert.equal(canOpen(screen, null), false, c.id);
    } else if (c.id.startsWith('login-')) {
      const user = quoted(c.steps, 'user')!;
      await assertLogin(c, await login(user, password(c.steps), APP_USER, createStore(null), NOW));
    } else if (c.id === 'logout') {
      const sessions = createSessionStore(null);
      sessions.start(await seedSession('LBRENNAN'));
      sessions.abandon();
      assert.equal(c.location, '/Login.aspx');
      assert.match(c.then!.location!, /^\/Login\.aspx\?ReturnUrl=/);
      assert.equal(canOpen('c360', sessions.current()), false);
    } else if (c.id === 'role-denied-landing') {
      const session = await seedSession('JSMITH');
      assert.equal(buildClientSearchPage({ APP_USER, CLIENT, ACCOUNT }, { err: new URLSearchParams(DENIED_SEARCH).get('err'), lastSearch: null, pageIndex: 0, txtSearch: '' }).lblErr, c.page!.labels.lblErr);
      assertMaster(session, c.page!, c.id);
    } else {
      const [, role, page] = c.steps.match(/^(\w+) GET (\w+\.aspx)/)!;
      const session = await seedSession(ROLE_USER[role]);
      const open = canOpen(PAGE[page], session);
      if (c.status === 302) assert.deepEqual([open, LANDING[c.location!]], [false, DENIED_SEARCH], c.id);
      else { assert.equal(open, true, c.id); assertMaster(session, c.page!, c.id); }
    }
    replayed++;
  }
  assert.equal(replayed, 22);
});

/** Legacy behaviour the modern gate does not reproduce, by design (plan.md D5). */
const NOT_REPLAYED: Record<string, string> = {
  'login-page-while-signed-in': 'legacy still serves Login.aspx to a signed-in user; the modern sign-in gate only exists while signed out',
};

test('capture-login.mjs: 17 cases (trim/truncation, password exactness, ReturnUrl, disabled via temporary users), 0 mismatches', async () => {
  assert.equal(CAPTURE.cases.length, 17);
  for (const c of CAPTURE.cases) {
    if (NOT_REPLAYED[c.id]) continue;
    if (c.id === 'last-login-set') {
      const store = createStore(null);
      await login('JSMITH', SEED_PWD, APP_USER, store, NOW);
      const fmt = /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/;
      assert.match(c.lastLoginDt!, fmt);
      assert.match(store.lastLogin(7)!, fmt);
      assert.equal(store.lastLogin(7), sqlDateTimeSec(NOW));
      assert.match(fmtLastLogin(c.lastLoginDt!), /^\d\d\/\d\d\/\d{4} \d\d:\d\d$/);
      continue;
    }
    if (c.id === 'return-url-ignored') {
      assert.deepEqual([c.status, c.location], [302, '/ClientSearch.aspx']);
      assert.ok((await login('PVADMIN', SEED_PWD, APP_USER, createStore(null), NOW)).ok);
      continue;
    }
    await assertLogin(c, await login(quoted(c.steps, 'user')!, password(c.steps), ROWS, createStore(null), NOW));
  }
  const ids = CAPTURE.cases.map(c => c.id);
  assert.ok(['disabled-right-pwd', 'disabled-lower-flag', 'lower-hash-signs-in', 'user-truncated-to-20'].every(i => ids.includes(i)));
});
