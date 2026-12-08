// Port of legacy PV.Web App_Code/WebUtil.cs display helpers (FmtQty/FmtPx/FmtMoney: use the Dec helpers in
// ../mt535.ts). Names kept from the C# so slice code reads like the page code-behind it ports.
import { parseSqlDateTime, sqlDateTimeOf } from './sql';

/** A DATETIME column value (canonical string, see ./sql.ts; any year from 0001) or a local Date. */
export type PvDateTime = string | Date;

const p = (n: number, w = 2) => String(n).padStart(w, '0');

/** `FmtDt(object)`: dd/MM/yyyy; null/DBNull -> "". Admin and MessageBrowser use this. */
export function FmtDt(o: PvDateTime | null | undefined): string {
  if (o == null) return '';
  const x = parseSqlDateTime(typeof o === 'string' ? o : sqlDateTimeOf(o), 1);
  if (!x) throw new Error(`FmtDt: not a DATETIME: '${String(o)}'`);
  return `${p(x.d)}/${p(x.mo)}/${p(x.y, 4)}`;
}

// .NET String.Trim() whitespace (Char.IsWhiteSpace), which differs from JS trim() (U+0085 yes, U+FEFF no).
const NET_WS = '[\\u0009-\\u000D\\u0020\\u0085\\u00A0\\u1680\\u2000-\\u200A\\u2028\\u2029\\u202F\\u205F\\u3000]';
const NET_TRIM = new RegExp(`^${NET_WS}+|${NET_WS}+$`, 'g');

/**
 * `TryParseUkDate(s, out d)`: DateTime.TryParseExact(s.Trim(), "dd/MM/yyyy", InvariantCulture, None).
 * Exactly two-digit day and month, four-digit year, a real calendar date (years 0001-9999).
 * Returns the date as 'yyyy-MM-dd', or null where the C# returns false.
 */
export function TryParseUkDate(s: string): string | null {
  const m = s.replace(NET_TRIM, '').match(/^([0-9]{2})\/([0-9]{2})\/([0-9]{4})$/);
  if (!m) return null;
  const [d, mo, y] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const leap = y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][mo - 1];
  if (y < 1 || days === undefined || d < 1 || d > days) return null;
  return `${m[3]}-${m[2]}-${m[1]}`;
}

/** `StatusText(cd)`: CLIENT.STATUS_CD A/D/C -> Active/Dormant/Closed; anything else unchanged. */
export function StatusText(cd: string | null): string | null {
  switch (cd) {
    case 'A': return 'Active';
    case 'D': return 'Dormant';
    case 'C': return 'Closed';
    default: return cd;
  }
}
