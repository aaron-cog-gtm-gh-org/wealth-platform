// App_Code/BasePage.cs and Site.Master.cs: the PV session, the sign-in / RequiredRoles gate every migrated route
// goes through, and the role-based header and nav. Browser-only port: sessionStorage is per tab and can be
// edited by the user, so this gates the UI, not the data (the bundled fixtures are public to the browser).
import type { Screen } from '../../types';
import type { StorageLike } from './store';

export interface PvSession { UserId: number; UserName: string; Role: string }
interface StoredSession extends PvSession { lastActive: number; items: Record<string, unknown> }

export const SESSION_KEY = 'pv.session.v1';
/** Web.config `<sessionState mode="InProc" />` default timeout: 20 idle minutes, then the session is abandoned. */
export const SESSION_TIMEOUT_MS = 20 * 60 * 1000;

/** Legacy pages and their `RequiredRoles` (empty: any signed-in user). */
export const PV_PAGES = {
  ClientSearch: [],
  ClientSummary: [],
  Holdings: [],
  Settlements: [],
  PositionCheck: ['OPS', 'ADMIN'],
  MessageBrowser: ['OPS', 'ADMIN'],
  Admin: ['ADMIN'],
} as const satisfies Record<string, readonly string[]>;
export type PvPage = keyof typeof PV_PAGES;

/** Modern screens that are migrated legacy pages, so go through the gate. Later slices add theirs here. */
export const PV_SCREENS: Partial<Record<Screen, PvPage>> = { portfolio: 'Holdings' };
/** Where sign-in and access-denied land: legacy ClientSearch.aspx, `portfolio` until WP-103 migrates it. */
export const PV_LANDING: Screen = 'portfolio';

const isStored = (v: unknown): v is StoredSession => {
  if (typeof v !== 'object' || v === null) return false;
  const s = v as StoredSession;
  return Number.isInteger(s.UserId) && typeof s.UserName === 'string' && s.UserName !== '' && typeof s.Role === 'string'
    && Number.isFinite(s.lastActive) && typeof s.items === 'object' && s.items !== null && !Array.isArray(s.items);
};

function load(storage: StorageLike, now: Date): StoredSession | null {
  let v: unknown;
  try { v = JSON.parse(storage.getItem(SESSION_KEY) ?? 'null'); } catch { v = null; }
  if (!isStored(v)) return null;
  const idle = now.getTime() - v.lastActive;
  if (idle < 0 || idle >= SESSION_TIMEOUT_MS) { abandonSession(storage); return null; }
  return v;
}
const save = (storage: StorageLike, s: StoredSession) => storage.setItem(SESSION_KEY, JSON.stringify(s));

/** The signed-in user, or null (never signed in, abandoned, expired or unreadable). */
export function readSession(storage: StorageLike, now: Date): PvSession | null {
  const s = load(storage, now);
  return s && { UserId: s.UserId, UserName: s.UserName, Role: s.Role };
}

/** Sign-in: a new session replaces the old one with all of its items (WP-102 Q5; legacy kept them). */
export function startSession(storage: StorageLike, user: PvSession, now: Date): void {
  save(storage, { UserId: user.UserId, UserName: user.UserName, Role: user.Role, lastActive: now.getTime(), items: {} });
}

/** A request on a gated page: slides the idle timeout. */
export function touchSession(storage: StorageLike, now: Date): void {
  const s = load(storage, now);
  if (s) save(storage, { ...s, lastActive: now.getTime() });
}

/** `Session.Abandon()`. */
export function abandonSession(storage: StorageLike): void {
  storage.setItem(SESSION_KEY, 'null');
}

/** `Session["name"]` for later slices (e.g. LastClientSearch); null when unset or signed out. */
export function getSessionItem(storage: StorageLike, name: string, now: Date): unknown {
  const s = load(storage, now);
  return s && Object.prototype.hasOwnProperty.call(s.items, name) ? s.items[name] : null;
}
export function setSessionItem(storage: StorageLike, name: string, value: unknown, now: Date): void {
  const s = load(storage, now);
  if (s) save(storage, { ...s, items: { ...s.items, [name]: value } });
}

export type Gate = { kind: 'allow'; session: PvSession } | { kind: 'login' } | { kind: 'denied' };

/** BasePage.OnInit: no session goes to sign-in; a role outside RequiredRoles (exact match) is denied. */
export function requirePvPage(page: PvPage, session: PvSession | null): Gate {
  if (!session) return { kind: 'login' };
  const roles: readonly string[] = PV_PAGES[page];
  if (roles.length > 0 && !roles.includes(session.Role)) return { kind: 'denied' };
  return { kind: 'allow', session };
}

/** ClientSearch.aspx `Request["err"] == "1"`: query names are case-insensitive and repeats join with ','. */
export function accessDenied(search: string): boolean {
  const values = [...new URLSearchParams(search)].filter(([k]) => k.toLowerCase() === 'err').map(([, v]) => v);
  return values.length > 0 && values.join(',') === '1';
}

export interface NavEntry { page: PvPage; label: string; visible: boolean }
export interface SiteMaster { userName: string | null; nav: NavEntry[] }

/** Site.Master Page_Load: `Logged in as`, phOps for OPS/ADMIN, phAdmin for ADMIN. */
export function siteMaster(session: PvSession | null): SiteMaster {
  const role = session?.Role ?? '';
  const ops = role === 'OPS' || role === 'ADMIN';
  return {
    userName: session?.UserName ?? null,
    nav: [
      { page: 'ClientSearch', label: 'Client Search', visible: true },
      { page: 'PositionCheck', label: 'Position Check', visible: ops },
      { page: 'MessageBrowser', label: 'Message Browser', visible: ops },
      { page: 'Admin', label: 'Admin', visible: role === 'ADMIN' },
    ],
  };
}

/** The visible Site.Master entries that are migrated, as modern screens (Q3: each appears once its slice ships). */
export function pvNavScreens(session: PvSession | null): { screen: Screen; label: string }[] {
  const screenOf = (page: PvPage) => (Object.keys(PV_SCREENS) as Screen[]).find(s => PV_SCREENS[s] === page);
  return siteMaster(session).nav.flatMap(n => {
    const screen = n.visible ? screenOf(n.page) : undefined;
    return screen ? [{ screen, label: n.label }] : [];
  });
}

export type Route =
  | { view: 'login'; session: PvSession | null; redirect?: string }
  | { view: 'error'; session: PvSession | null; redirect?: string }
  | { view: 'screen'; screen: Screen; session: PvSession | null; redirect?: string };

/** What to render for a URL, like the legacy request pipeline: sign-in and Error are public, gated screens go
 * through requirePvPage (and slide the session), the rest are not PV pages. `redirect` replaces the URL (a 302). */
export function resolvePvRoute(search: string, screens: readonly Screen[], storage: StorageLike, now: Date): Route {
  const q = new URLSearchParams(search);
  const name = q.get('screen');
  const session = readSession(storage, now);
  if (name === 'login') return { view: 'login', session };
  if (name === 'error') return { view: 'error', session };
  const screen = screens.find(s => s === name) ?? 'c360';
  const page = PV_SCREENS[screen];
  if (!page) return { view: 'screen', screen, session };
  const gate = requirePvPage(page, session);
  if (gate.kind === 'login') return { view: 'login', session: null, redirect: '?screen=login' };
  touchSession(storage, now);
  if (gate.kind === 'denied') return { view: 'screen', screen: PV_LANDING, session, redirect: `?screen=${PV_LANDING}&err=1` };
  return { view: 'screen', screen, session };
}
