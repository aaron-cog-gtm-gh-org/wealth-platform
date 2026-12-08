// SQL Server DATETIME values as the seed JSON and PvStore hold them: 'yyyy-MM-dd HH:mm:ss.fff' strings
// (server-local time, like GETDATE()), which sort and compare like the DATETIME they stand for.

export interface SqlDateTimeParts { y: number; mo: number; d: number; h: number; mi: number; s: number; ms: number }

const LITERAL = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?)?$/;

/**
 * 'yyyy-MM-dd[ HH:mm[:ss[.fff]]]' (or with 'T') -> parts, or null when it is not a valid date/time.
 * `minYear` is 1753 for DATETIME; 1 accepts any .NET DateTime (e.g. DateTime.MinValue).
 */
export function parseSqlDateTime(s: string, minYear = 1753): SqlDateTimeParts | null {
  const m = s.match(LITERAL);
  if (!m) return null;
  const [y, mo, d, h, mi, sec] = m.slice(1, 7).map(v => Number(v ?? 0));
  const ms = Number((m[7] ?? '0').padEnd(3, '0'));
  const days = new Date(Date.UTC(2000, mo, 0)).getUTCDate() + (mo === 2 && !(y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0)) ? -1 : 0);
  if (y < minYear || mo < 1 || mo > 12 || d < 1 || d > days || h > 23 || mi > 59 || sec > 59) return null;
  return { y, mo, d, h, mi, s: sec, ms };
}

const p = (n: number, w = 2) => String(n).padStart(w, '0');
const format = (x: SqlDateTimeParts) => `${p(x.y, 4)}-${p(x.mo)}-${p(x.d)} ${p(x.h)}:${p(x.mi)}:${p(x.s)}.${p(x.ms, 3)}`;

/** Canonical 'yyyy-MM-dd HH:mm:ss.fff'; throws on anything that is not a DATETIME. */
export function sqlDateTime(s: string): string {
  const x = parseSqlDateTime(s);
  if (!x) throw new Error(`not a DATETIME: '${s}'`);
  return format(x);
}

/** A local Date (e.g. "now", standing in for GETDATE()) as a canonical DATETIME string. */
export const sqlDateTimeOf = (d: Date) =>
  format({ y: d.getFullYear(), mo: d.getMonth() + 1, d: d.getDate(), h: d.getHours(), mi: d.getMinutes(), s: d.getSeconds(), ms: d.getMilliseconds() });
