/** TypeScript port of legacy PV.Data UserData.GetAllUsers (slice 007). Read-only: legacy has no user maintenance writes. */
import type { AppUserRow } from './seed';

export interface AppUser { userId: number; userName: string; fullName: string | null; roleCd: string; activeFlg: string; lastLoginDt: string | null }

/** Last sign-in per USER_ID; `PvStore.lastLogin` (004/006) satisfies it. */
export interface LastLoginSource { lastLogin(userId: number): string | null }

/** Seed only: `LAST_LOGIN_DT` is absent in db/seed (nobody has signed in). */
export const seedLastLogin = (rows: readonly AppUserRow[]): LastLoginSource => ({ lastLogin: id => rows.find(r => r.USER_ID === id)?.LAST_LOGIN_DT ?? null });

/** Ordinal; USERNAME is stored upper case, so this equals SQL Server's case-insensitive collation order. */
const byUserName = (a: AppUser, b: AppUser) => (a.userName < b.userName ? -1 : a.userName > b.userName ? 1 : 0);

/** UserData.GetAllUsers: `SELECT USER_ID, USERNAME, FULL_NAME, ROLE_CD, ACTIVE_FLG, LAST_LOGIN_DT FROM APP_USER ORDER BY USERNAME` */
export function listUsers(rows: readonly AppUserRow[], logins: LastLoginSource = seedLastLogin(rows)): AppUser[] {
  return rows.map(r => ({ userId: r.USER_ID, userName: r.USERNAME, fullName: r.FULL_NAME, roleCd: r.ROLE_CD, activeFlg: r.ACTIVE_FLG, lastLoginDt: logins.lastLogin(r.USER_ID) }))
    .sort(byUserName);
}
