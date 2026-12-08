/**
 * PV.Core `ArchiveIndex.Files` (the flat file list behind MessageBrowser.aspx) as pure TypeScript:
 * `Build` (which files are indexed, ordinal sort on the full path), `MakeEntry` (type, date and safe
 * code from the file name, size on disk) and the `WebUtil` date helpers the page uses.
 */

export type MsgType = 'MT535' | 'MT54x';

/** A file as supplied by `virtual:pv-archive`: `path` relative to the archive root, `size` in bytes. */
export interface ArchiveSourceFile { path: string; name: string; size: number; text: string }

/** `ArchiveIndex.ArchiveFileEntry`. `date` is `yyyyMMdd` as a number; `DateTime.MinValue` is `10101`. */
export interface ArchiveFileEntry {
  path: string;
  fileName: string;
  msgType: MsgType;
  date: number;
  safeCode: string | null;
  size: number;
  text: string;
}

export const MIN_DATE = 10101;

/** .NET `Char.IsWhiteSpace`, which `String.Trim()` strips (JS `trim` differs on U+0085 and U+FEFF). */
const WS = '\\t\\n\\v\\f\\r \\u0085\\u00a0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000';
const TRIM = new RegExp(`^[${WS}]+|[${WS}]+$`, 'g');
export const dotnetTrim = (s: string) => s.replace(TRIM, '');
export const trimStartZeros = (s: string) => s.replace(/^0+/, '');

const DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const leap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
function ymd(y: number, m: number, d: number): number | null {
  if (y < 1 || m < 1 || m > 12 || d < 1 || d > (m === 2 && leap(y) ? 29 : DAYS[m - 1])) return null;
  return y * 10000 + m * 100 + d;
}

/** `DateTime.TryParseExact(s, "yyyyMMdd", Invariant, None)`. */
export function parseYyyymmdd(s: string): number | null {
  const m = /^(\d{4})(\d{2})(\d{2})$/.exec(s);
  return m ? ymd(+m[1], +m[2], +m[3]) : null;
}

/** `WebUtil.TryParseUkDate`: `TryParseExact(s.Trim(), "dd/MM/yyyy", Invariant, None)`. */
export function tryParseUkDate(s: string): number | null {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(dotnetTrim(s));
  return m ? ymd(+m[3], +m[2], +m[1]) : null;
}

const pad = (n: number, w: number) => String(n).padStart(w, '0');
/** `WebUtil.FmtDt`: `dd/MM/yyyy`. */
export const fmtDt = (d: number) => `${pad(d % 100, 2)}/${pad(Math.floor(d / 100) % 100, 2)}/${pad(Math.floor(d / 10000), 4)}`;

/** `ArchiveIndex.MakeEntry`: `MT535_<safe>_<yyyyMMdd>_NNN.txt` / `MT54n_<safe>_<yyyyMMdd>_NNN.txt`. */
export function makeEntry(f: ArchiveSourceFile, msgType: MsgType): ArchiveFileEntry {
  const parts = f.name.replace(/\.[^.]*$/, '').split('_');
  const named = parts.length >= 3;
  return {
    path: f.path,
    fileName: f.name,
    msgType,
    date: (named && parseYyyymmdd(parts[2])) || MIN_DATE,
    safeCode: named ? parts[1] : null,
    size: f.size,
    text: f.text,
  };
}

/** Ordinal (UTF-16 code unit) compare, `string.CompareOrdinal`. */
const ordinal = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/**
 * `ArchiveIndex.Build` → `Files`: `mt535/*.txt` and `mt54x/<day>/*.txt` (nothing deeper), sorted by full
 * path. Every full path shares the archive root, so ordering by the relative path is the same.
 */
export function buildArchiveFiles(files: readonly ArchiveSourceFile[]): ArchiveFileEntry[] {
  const out: ArchiveFileEntry[] = [];
  for (const f of files) {
    const seg = f.path.split('/');
    if (!f.name.endsWith('.txt') || seg[seg.length - 1] !== f.name) continue;
    if (seg.length === 2 && seg[0] === 'mt535') out.push(makeEntry(f, 'MT535'));
    else if (seg.length === 3 && seg[0] === 'mt54x') out.push(makeEntry(f, 'MT54x'));
  }
  return out.sort((a, b) => ordinal(a.path, b.path));
}
