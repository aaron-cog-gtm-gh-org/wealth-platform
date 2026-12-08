// Login.aspx(.cs) and Error.aspx(.cs) over the PV store and the PV session (src/model/pv/session.ts).
import type { PvStore, StorageLike } from './pv/store';
import { PV_LANDING, startSession } from './pv/session';
import type { PvSession } from './pv/session';
import { GetUserByName, HashPassword, isDangerousRequestValue } from './pv/users';

/** Web.config appSettings SupportExt. */
export const SUPPORT_EXT = '4417';
export const LOGIN_MESSAGES = {
  invalid: 'Invalid user ID or password.',
  disabled: `Your account has been disabled. Please contact Support (ext. ${SUPPORT_EXT}).`,
  error: `An error has occurred. Please contact Support (ext. ${SUPPORT_EXT}).`,
  denied: 'You do not have access to that page.',
} as const;

export type LoginResult =
  | { kind: 'ok'; session: PvSession; redirect: string }
  | { kind: 'message'; message: string }
  | { kind: 'error'; redirect: string };

/** btnLogin_Click. Request validation runs first (any posted box); then the password, then ACTIVE_FLG. */
export async function submitLogin(store: PvStore, storage: StorageLike, user: string, pwd: string, now: Date): Promise<LoginResult> {
  if (isDangerousRequestValue(user) || isDangerousRequestValue(pwd)) return { kind: 'error', redirect: '?screen=error' };
  const u = GetUserByName(store, user);
  if (!u || u.PWD_HASH.toUpperCase() !== await HashPassword(pwd)) return { kind: 'message', message: LOGIN_MESSAGES.invalid };
  if (u.ACTIVE_FLG !== 'Y') return { kind: 'message', message: LOGIN_MESSAGES.disabled };
  const session = { UserId: u.USER_ID, UserName: u.USERNAME, Role: u.ROLE_CD };
  startSession(storage, session, now);
  store.setLastLogin(u.USER_ID, now);
  return { kind: 'ok', session, redirect: `?screen=${PV_LANDING}` };
}
