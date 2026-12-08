// PV.Web.WebUtil (App_Code/WebUtil.cs) and the .NET parsing rules the Phase 2 pages rely on. Owned by 002;
// later slices import these instead of copying them (specs/phase2-architecture.md D1).
import { isValidYmd } from '../mt535';

/** WebUtil.StatusText: client status code → display text; unknown codes are shown as stored. */
export function statusText(cd: string): string {
  switch (cd) {
    case 'A': return 'Active';
    case 'D': return 'Dormant';
    case 'C': return 'Closed';
    default: return cd;
  }
}

/** A seed DATETIME (`yyyy-MM-dd` or `yyyy-MM-dd HH:mm`) or `yyyyMMdd` as `yyyyMMdd`; null for NULL. */
export function toYmd(v: string | null | undefined): string | null {
  if (v == null) return null;
  const m = v.match(/^(\d{4})-?(\d{2})-?(\d{2})/);
  if (!m) throw new Error(`not a date: ${v}`);
  return m[1] + m[2] + m[3];
}

/** WebUtil.FmtDt: `dd/MM/yyyy`, '' for NULL. */
export function fmtDt(v: string | null | undefined): string {
  const ymd = toYmd(v);
  return ymd == null ? '' : `${ymd.slice(6, 8)}/${ymd.slice(4, 6)}/${ymd.slice(0, 4)}`;
}

/** WebUtil.TryParseUkDate: `DateTime.TryParseExact(s.Trim(), "dd/MM/yyyy", Invariant, None)` → `yyyyMMdd` or null. */
export function tryParseUkDate(s: string): string | null {
  const m = s.trim().match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!m) return null;
  const ymd = m[3] + m[2] + m[1];
  return isValidYmd(ymd) ? ymd : null;
}

/** `int.TryParse(s, out n)` (NumberStyles.Integer): ASCII white space around, optional sign, ASCII digits, Int32 range. */
export function tryParseInt(s: string | null | undefined): number | null {
  if (s == null) return null;
  const m = s.match(/^[\t\n\v\f\r ]*([+-]?)([0-9]+)[\t\n\v\f\r ]*$/);
  if (!m) return null;
  const n = BigInt(m[1] + m[2]);
  return n >= -2147483648n && n <= 2147483647n ? Number(n) : null;
}
