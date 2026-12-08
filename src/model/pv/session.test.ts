import assert from 'node:assert/strict';
import test from 'node:test';
import { SCREENS } from '../../types';
import {
  PV_LANDING, PV_PAGES, PV_SCREENS, SESSION_KEY, pvNavScreens, SESSION_TIMEOUT_MS, abandonSession, accessDenied, getSessionItem,
  readSession, requirePvPage, resolvePvRoute, setSessionItem, siteMaster, startSession, touchSession,
} from './session';
import { memoryStorage } from './store';

const T0 = new Date(2026, 11, 8, 9, 0, 0);
const at = (ms: number) => new Date(T0.getTime() + ms);
const ADMIN = { UserId: 1, UserName: 'PVADMIN', Role: 'ADMIN' };
const OPS = { UserId: 9, UserName: 'LBRENNAN', Role: 'OPS' };
const ADVISER = { UserId: 7, UserName: 'JSMITH', Role: 'ADVISER' };

test('startSession and readSession round-trip; abandonSession signs out', () => {
  const st = memoryStorage();
  assert.equal(readSession(st, T0), null);
  startSession(st, ADMIN, T0);
  assert.deepEqual(readSession(st, T0), ADMIN);
  abandonSession(st);
  assert.equal(st.data[SESSION_KEY], 'null');
  assert.equal(readSession(st, T0), null);
});

test('the session expires after 20 idle minutes and touchSession slides it', () => {
  const st = memoryStorage();
  startSession(st, OPS, T0);
  assert.deepEqual(readSession(st, at(SESSION_TIMEOUT_MS - 1)), OPS);
  touchSession(st, at(SESSION_TIMEOUT_MS - 1));
  assert.deepEqual(readSession(st, at(2 * SESSION_TIMEOUT_MS - 2)), OPS);
  assert.equal(readSession(st, at(2 * SESSION_TIMEOUT_MS - 1)), null);
  assert.equal(st.data[SESSION_KEY], 'null');
  touchSession(st, at(3 * SESSION_TIMEOUT_MS));
  assert.equal(st.data[SESSION_KEY], 'null');
});

test('a clock behind the session or unreadable storage means no session', () => {
  const st = memoryStorage();
  startSession(st, ADMIN, T0);
  assert.equal(readSession(st, at(-1)), null);
  for (const raw of ['{', '1', '[]', '{"UserId":1,"UserName":"","Role":"ADMIN","lastActive":0,"items":{}}',
    '{"UserId":"1","UserName":"X","Role":"ADMIN","lastActive":0,"items":{}}', '{"UserId":1,"UserName":"X","Role":"ADMIN","lastActive":0,"items":[]}',
    '{"UserId":1,"UserName":"X","Role":"ADMIN","lastActive":null,"items":{}}', '{"UserId":1,"UserName":"X","Role":1,"lastActive":0,"items":{}}',
    '{"UserId":1,"UserName":"X","Role":"ADMIN","lastActive":0,"items":null}'])
    assert.equal(readSession(memoryStorage({ [SESSION_KEY]: raw }), new Date(0)), null, raw);
});

test('session items live and die with the session; a new sign-in starts empty', () => {
  const st = memoryStorage();
  setSessionItem(st, 'LastClientSearch', 'a', T0);
  assert.equal(getSessionItem(st, 'LastClientSearch', T0), null);
  startSession(st, ADMIN, T0);
  assert.equal(getSessionItem(st, 'LastClientSearch', T0), null);
  setSessionItem(st, 'LastClientSearch', 'a', T0);
  assert.equal(getSessionItem(st, 'LastClientSearch', T0), 'a');
  assert.equal(getSessionItem(st, 'toString', T0), null);
  startSession(st, ADVISER, T0);
  assert.equal(getSessionItem(st, 'LastClientSearch', T0), null);
});

test('requirePvPage: no session signs in; RequiredRoles match exactly', () => {
  assert.deepEqual(requirePvPage('Holdings', null), { kind: 'login' });
  const expect: Record<string, Record<keyof typeof PV_PAGES, boolean>> = {
    ADMIN: { ClientSearch: true, ClientSummary: true, Holdings: true, Settlements: true, PositionCheck: true, MessageBrowser: true, Admin: true },
    OPS: { ClientSearch: true, ClientSummary: true, Holdings: true, Settlements: true, PositionCheck: true, MessageBrowser: true, Admin: false },
    ADVISER: { ClientSearch: true, ClientSummary: true, Holdings: true, Settlements: true, PositionCheck: false, MessageBrowser: false, Admin: false },
    admin: { ClientSearch: true, ClientSummary: true, Holdings: true, Settlements: true, PositionCheck: false, MessageBrowser: false, Admin: false },
  };
  for (const [Role, pages] of Object.entries(expect))
    for (const [page, ok] of Object.entries(pages)) {
      const s = { UserId: 1, UserName: 'U', Role };
      assert.deepEqual(requirePvPage(page as keyof typeof PV_PAGES, s), ok ? { kind: 'allow', session: s } : { kind: 'denied' }, `${Role} ${page}`);
    }
});

test('accessDenied reads Request["err"] == "1"', () => {
  for (const q of ['?err=1', '?ERR=1', '?Err=1', '?err=%31', '?x=1&err=1', 'err=1']) assert.equal(accessDenied(q), true, q);
  for (const q of ['', '?err=01', '?err=1%20', '?err=2', '?err=', '?err=1&err=1', '?err=1&ERR=1']) assert.equal(accessDenied(q), false, q);
});

test('siteMaster shows the user name and the nav by role', () => {
  const visible = (s: Parameters<typeof siteMaster>[0]) => siteMaster(s).nav.filter(n => n.visible).map(n => n.label);
  assert.deepEqual(visible(ADMIN), ['Client Search', 'Position Check', 'Message Browser', 'Admin']);
  assert.deepEqual(visible(OPS), ['Client Search', 'Position Check', 'Message Browser']);
  assert.deepEqual(visible(ADVISER), ['Client Search']);
  assert.deepEqual(visible({ ...ADMIN, Role: 'Admin' }), ['Client Search']);
  assert.equal(siteMaster(OPS).userName, 'LBRENNAN');
  assert.equal(siteMaster(null).userName, null);
  for (const n of siteMaster(ADMIN).nav) assert.ok(n.page in PV_PAGES);
});

test('resolvePvRoute gates the PV screens and leaves the rest open', () => {
  const st = memoryStorage();
  assert.equal(PV_SCREENS.portfolio, 'Holdings');
  assert.deepEqual(resolvePvRoute('?screen=c360', SCREENS, st, T0), { view: 'screen', screen: 'c360', session: null });
  assert.deepEqual(resolvePvRoute('?screen=nope', SCREENS, st, T0), { view: 'screen', screen: 'c360', session: null });
  assert.deepEqual(resolvePvRoute('?screen=portfolio&acct=2038', SCREENS, st, T0), { view: 'login', session: null, redirect: '?screen=login' });
  assert.deepEqual(resolvePvRoute('?screen=login', SCREENS, st, T0), { view: 'login', session: null });
  assert.deepEqual(resolvePvRoute('?screen=error', SCREENS, st, T0), { view: 'error', session: null });
  startSession(st, ADVISER, T0);
  assert.deepEqual(resolvePvRoute('?screen=portfolio', SCREENS, st, at(1000)), { view: 'screen', screen: 'portfolio', session: ADVISER });
  assert.deepEqual(resolvePvRoute('?screen=login', SCREENS, st, at(1000)), { view: 'login', session: ADVISER });
  assert.deepEqual(readSession(st, at(1000 + SESSION_TIMEOUT_MS - 1)), ADVISER);
  assert.equal(resolvePvRoute('?screen=c360', SCREENS, st, at(1000 + SESSION_TIMEOUT_MS)).session, null);
});

test('resolvePvRoute sends a role outside RequiredRoles to the landing screen with err=1', () => {
  const st = memoryStorage();
  startSession(st, ADVISER, T0);
  const before = PV_SCREENS.exceptions;
  PV_SCREENS.exceptions = 'PositionCheck';
  try {
    assert.deepEqual(resolvePvRoute('?screen=exceptions', SCREENS, st, T0), { view: 'screen', screen: PV_LANDING, session: ADVISER, redirect: `?screen=${PV_LANDING}&err=1` });
    startSession(st, OPS, T0);
    assert.deepEqual(resolvePvRoute('?screen=exceptions', SCREENS, st, T0), { view: 'screen', screen: 'exceptions', session: OPS });
  } finally { if (before) PV_SCREENS.exceptions = before; else delete PV_SCREENS.exceptions; }
});

test('pvNavScreens lists only the visible Site.Master entries that have a modern screen', () => {
  assert.deepEqual(pvNavScreens(ADMIN), []);
  PV_SCREENS.exceptions = 'PositionCheck';
  try {
    assert.deepEqual(pvNavScreens(ADMIN), [{ screen: 'exceptions', label: 'Position Check' }]);
    assert.deepEqual(pvNavScreens(OPS), [{ screen: 'exceptions', label: 'Position Check' }]);
    assert.deepEqual(pvNavScreens(ADVISER), []);
    assert.deepEqual(pvNavScreens(null), []);
  } finally { delete PV_SCREENS.exceptions; }
});
