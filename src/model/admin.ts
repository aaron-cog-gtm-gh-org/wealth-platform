/**
 * Legacy Admin.aspx (slice 007) as pure functions: archive statistics, Reload archive and the users grid,
 * every value formatted as the page renders it. See specs/007-admin/plan.md.
 */
import { archiveStats } from './pv/archive';
import type { PvArchiveIndex } from './pv/archive';
import type { AppUser } from './pv/users';

export const ADMIN_NOT_LOADED = 'Archive not loaded.';
export const ADMIN_RELOADED = 'Archive reloaded.';
export const ADMIN_RELOAD_CONFIRM = 'Reload the archive index?';

export interface AdminUserRow { userName: string; fullName: string; role: string; active: string; lastLogin: string }

export interface AdminPage {
  /** lblRoot … lblMs; all '' when the archive is not loaded */
  root: string;
  mt535: string;
  mt54x: string;
  statements: string;
  confirmations: string;
  parseErrors: string;
  loaded: string;
  loadTime: string;
  /** lblMsg */
  message: string;
  /** gvUsers */
  users: AdminUserRow[];
}

const p2 = (n: number) => String(n).padStart(2, '0');
/** WebUtil.FmtDt(d) + " " + d.ToString("HH:mm:ss"), local time */
export const fmtLoaded = (d: Date) => `${p2(d.getDate())}/${p2(d.getMonth() + 1)}/${String(d.getFullYear()).padStart(4, '0')} ${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())}`;

/**
 * WebUtil.FmtDt(LAST_LOGIN_DT) + " " + ToString("HH:mm") for a `yyyy-MM-dd HH:mm[:ss]` (or ISO `T`) DATETIME
 * string as the seed / PvStore holds it; '' for null (never signed in).
 */
export function fmtLastLogin(dt: string | null): string {
  if (dt == null) return '';
  const m = dt.match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}))?/);
  if (!m) return '';
  return `${m[3]}/${m[2]}/${m[1]} ${m[4] ?? '00'}:${m[5] ?? '00'}`;
}

/** Admin.BindUsers */
export const adminUserRows = (users: readonly AppUser[]): AdminUserRow[] =>
  users.map(u => ({ userName: u.userName, fullName: u.fullName ?? '', role: u.roleCd, active: u.activeFlg, lastLogin: fmtLastLogin(u.lastLoginDt) }));

/** Admin.Page_Load (BindStats + BindUsers); after btnReload_Click pass `message: ADMIN_RELOADED` with the new index. */
export function buildAdminPage(idx: PvArchiveIndex | null, users: readonly AppUser[], message = ''): AdminPage {
  const rows = adminUserRows(users);
  if (idx == null) return { root: '', mt535: '', mt54x: '', statements: '', confirmations: '', parseErrors: '', loaded: '', loadTime: '', message: ADMIN_NOT_LOADED, users: rows };
  const s = archiveStats(idx);
  return {
    root: s.root, mt535: String(s.mt535Count), mt54x: String(s.mt54xCount), statements: String(s.statements), confirmations: String(s.confirmations),
    parseErrors: String(s.parseErrors), loaded: fmtLoaded(s.loadedAt), loadTime: `${s.loadMs} ms`, message, users: rows,
  };
}
