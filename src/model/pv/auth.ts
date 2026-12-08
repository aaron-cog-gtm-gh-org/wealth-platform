/**
 * TypeScript port of legacy Login.aspx(.cs), PV.Data UserData.GetUserByName / HashPassword and the BasePage role
 * gate (slice 006). A parity port, not a security boundary: the browser compares SHA1(password) with `PWD_HASH`
 * from the bundled seed (phase2-architecture D1). Production needs server-side auth or SSO first.
 */
import type { Screen } from '../../types';
import type { AppUserRow } from './seed';
import type { PvRole, PvSession } from './session';

/** Web.config `appSettings/SupportExt`. */
export const SUPPORT_EXT = '4417';
export const LOGIN_INVALID = 'Invalid user ID or password.';
export const LOGIN_DISABLED = `Your account has been disabled. Please contact Support (ext. ${SUPPORT_EXT}).`;

/**
 * `usp_GetUserByName @Username VARCHAR(20)`: the parameter truncates to 20 characters, then
 * `UPPER(LTRIM(RTRIM(@Username)))` trims spaces only (a tab is kept, so it never matches).
 */
export const normalizeUserName = (userId: string) => userId.slice(0, 20).replace(/^ +| +$/g, '').toUpperCase();

/** GetUserByName: the APP_USER row for the user id, or null (USERNAME is unique, compared case-insensitively). */
export function getUserByName(rows: readonly AppUserRow[], userId: string): AppUserRow | null {
  const key = normalizeUserName(userId);
  return key === '' ? null : rows.find(r => r.USERNAME.toUpperCase() === key) ?? null;
}

/** HashPassword: `FormsAuthentication.HashPasswordForStoringInConfigFile(pwd, "SHA1")`, SHA-1 of the UTF-8 text, upper hex. */
export async function hashPassword(pwd: string): Promise<string> {
  const digest = await globalThis.crypto.subtle.digest('SHA-1', new TextEncoder().encode(pwd));
  return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, '0')).join('').toUpperCase();
}

/** The PvStore write a successful sign-in makes (`usp_SetLastLogin`). */
export interface LastLoginSink { setLastLogin(userId: number, now: Date): void }

export type LoginResult = { ok: true; session: PvSession } | { ok: false; error: string };

/**
 * btnLogin_Click: unknown user or wrong password → invalid (checked first, so an inactive user with a wrong password
 * is also "invalid"); then `ACTIVE_FLG != "Y"` (ordinal) → disabled; else the session, SetLastLogin, client search.
 */
export async function login(userId: string, pwd: string, rows: readonly AppUserRow[], store: LastLoginSink, now: Date): Promise<LoginResult> {
  const u = getUserByName(rows, userId);
  if (!u || u.PWD_HASH.toUpperCase() !== (await hashPassword(pwd))) return { ok: false, error: LOGIN_INVALID };
  if (u.ACTIVE_FLG !== 'Y') return { ok: false, error: LOGIN_DISABLED };
  store.setLastLogin(u.USER_ID, now);
  return { ok: true, session: { userId: u.USER_ID, userName: u.USERNAME, role: u.ROLE_CD } };
}

/** `RequiredRoles` per page: PositionCheck and MessageBrowser `OPS`/`ADMIN`, Admin `ADMIN`; every other page any signed-in user. */
export const REQUIRED_ROLES: Partial<Record<Screen, readonly PvRole[]>> = {
  recon: ['OPS', 'ADMIN'],
  messages: ['OPS', 'ADMIN'],
  admin: ['ADMIN'],
};

/** BasePage.OnInit: no session → sign-in; a role outside `RequiredRoles` (ordinal) → denied. */
export function canOpen(screen: Screen, session: PvSession | null): boolean {
  if (!session) return false;
  const roles = REQUIRED_ROLES[screen];
  return !roles || roles.some(r => r === session.role);
}

/** Where Log In sends the user: `Response.Redirect("ClientSearch.aspx")`, whatever `ReturnUrl` the deep link carried. */
export const SIGNED_IN_LANDING = '?screen=c360';
/** Where a denied page sends the user: `ClientSearch.aspx?err=1` → client search with the access message. */
export const DENIED_SEARCH = '?screen=c360&err=1';
