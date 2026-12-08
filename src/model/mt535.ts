/**
 * TypeScript port of the legacy Portfolio Viewer MT535 path (legacy-wealth-platform
 * src/PV.Core: SwiftMessage.cs, SwiftParser.cs, ArchiveIndex.cs, PositionBuilder.cs, DateUtil.cs and
 * PV.Web/App_Code/WebUtil.cs). Behaviour, including its quirks, is kept identical so the portfolio
 * screen shows the same positions as Holdings.aspx; see specs/001-mt535-holdings/spec.md.
 * Amounts are exact decimals (scaled bigints), never floats.
 */

/** Exact decimal: value = units / 10^scale. */
export interface Dec { units: bigint; scale: number }

const TEN = (n: number) => 10n ** BigInt(n);

/** SwiftParser.ParseDecimal: `,` is the decimal mark ("230," and ",5" allowed); anything else throws. */
export function parseDecimal(s: string): Dec {
  const m = s.replace(/,/g, '.').match(/^\s*([+-]?)(\d*)(?:\.(\d*))?\s*([+-]?)\s*$/);
  if (!m || (!m[2] && !m[3]) || (m[1] && m[4])) throw new Error(`Input string was not in a correct format: "${s}"`);
  const frac = m[3] ?? '';
  const units = BigInt((m[2] || '0') + frac);
  return { units: m[1] === '-' || m[4] === '-' ? -units : units, scale: frac.length };
}

function rescale(d: Dec, scale: number, halfEven: boolean): Dec {
  if (scale >= d.scale) return { units: d.units * TEN(scale - d.scale), scale };
  const div = TEN(d.scale - scale), neg = d.units < 0n, abs = neg ? -d.units : d.units;
  let q = abs / div;
  const r2 = (abs % div) * 2n;
  if (r2 > div || (r2 === div && (!halfEven || q % 2n === 1n))) q += 1n;
  return { units: neg ? -q : q, scale };
}

/** C# Math.Round(decimal, n): banker's rounding (MidpointRounding.ToEven). */
export const roundHalfEven = (d: Dec, scale: number): Dec => rescale(d, scale, true);

export const ZERO: Dec = { units: 0n, scale: 0 };
export function addDec(a: Dec, b: Dec): Dec {
  const s = Math.max(a.scale, b.scale);
  return { units: rescale(a, s, true).units + rescale(b, s, true).units, scale: s };
}
export const decToNumber = (d: Dec) => Number(d.units) / Number(TEN(d.scale));
export const decFrom = (s: string) => parseDecimal(s.replace(/\./g, ','));

/** .NET custom numeric format `#,##0.<minFrac zeros><extra #>`: rounds half away from zero, groups thousands. */
export function formatDec(d: Dec, minFrac: number, maxFrac: number): string {
  const r = rescale(d, maxFrac, false);
  const neg = r.units < 0n, digits = (neg ? -r.units : r.units).toString().padStart(maxFrac + 1, '0');
  const int = digits.slice(0, digits.length - maxFrac).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  let frac = digits.slice(digits.length - maxFrac);
  while (frac.length > minFrac && frac.endsWith('0')) frac = frac.slice(0, -1);
  const out = int + (frac ? '.' + frac : '');
  return neg && /[1-9]/.test(digits) ? '-' + out : out;
}

/** WebUtil.FmtQty `#,##0.####` */
export const fmtQty = (d: Dec) => formatDec(d, 0, 4);
/** WebUtil.FmtPx `#,##0.0000` */
export const fmtPx = (d: Dec) => formatDec(d, 4, 4);
/** WebUtil.FmtMoney `#,##0.00` */
export const fmtMoney = (d: Dec) => formatDec(d, 2, 2);

const MON = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
/** DateUtil.FormatDate: `20181115` → `15-NOV-2018`. */
export const formatStatementDate = (ymd: string) => `${ymd.slice(6, 8)}-${MON[+ymd.slice(4, 6) - 1]}-${ymd.slice(0, 4)}`;

/** DateTime.ParseExact(s, "yyyyMMdd") validity (no whitespace, real calendar date). */
export function isValidYmd(s: string): boolean {
  if (!/^\d{8}$/.test(s)) return false;
  const y = +s.slice(0, 4), m = +s.slice(4, 6), d = +s.slice(6, 8);
  if (y < 1 || m < 1 || m > 12 || d < 1) return false;
  return d <= new Date(Date.UTC(2000, m, 0)).getUTCDate() - (m === 2 && !(y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0)) ? 1 : 0);
}

/** A block-4 field. `raw` keeps the qualifier text as sent, continuation lines joined with `\n`. */
export interface SwiftField { tag: string; raw: string }

/** Value after `//` for qualified fields, else the trimmed raw value. */
export const fieldContent = (f: SwiftField) => { const i = f.raw.indexOf('//'); return (i < 0 ? f.raw : f.raw.slice(i + 2)).trim(); };
/** Qualifier between `::` and `//` (STAT, HOLD, AGGR, ...) or null. */
export const fieldQualifier = (f: SwiftField) => { const s = f.raw.startsWith(':') ? f.raw.slice(1) : f.raw; const i = s.indexOf('//'); return i < 0 ? null : s.slice(0, i); };

export interface SwiftMessage { mtType: number; senderLT: string | null; fields: SwiftField[]; fileName: string | null }

const baseName = (path: string) => path.split(/[\\/]/).pop()!;

/** SwiftParser.Parse: block 2 header, then block 4 split into `:TAG:` fields. */
export function parseMessage(text: string, path: string | null): SwiftMessage {
  const msg: SwiftMessage = { mtType: 0, senderLT: null, fields: [], fileName: path != null ? baseName(path) : null };
  const b2s = text.indexOf('{2:');
  if (b2s >= 0) {
    const b2e = text.indexOf('}', b2s);
    if (b2e < 0) throw new Error('unterminated block 2');
    const b2 = text.slice(b2s + 3, b2e);
    if (b2.length > 0 && b2[0] === 'O') {
      if (b2.length < 23) throw new Error('short block 2 header');
      msg.mtType = Number(b2.slice(1, 4));
      if (!/^\d{3}$/.test(b2.slice(1, 4))) throw new Error('bad MT type');
      msg.senderLT = b2.slice(11, 23);
    }
  }
  const b4s = text.indexOf('{4:');
  if (b4s < 0) return msg;
  let b4e = text.indexOf('\n-}', b4s);
  if (b4e < 0) b4e = text.indexOf('-}', b4s);
  if (b4e < b4s + 3) throw new Error('unterminated block 4');
  const body = text.slice(b4s + 3, b4e).replace(/^[\r\n]+|[\r\n]+$/g, '');
  let cur: SwiftField | null = null;
  for (const line of body.split('\n')) {
    const l = line.replace(/\r+$/, '');
    if (l.startsWith(':')) {
      const p = l.indexOf(':', 1);
      if (p < 0) throw new Error(`malformed field line "${l}"`);
      cur = { tag: l.slice(1, p), raw: l.slice(p + 1) };
      msg.fields.push(cur);
    } else if (cur && l.length > 0) {
      cur.raw += '\n' + l;
    }
  }
  return msg;
}

/** SwiftMessage.Blocks: fields between `16R:<id>` and `16S:<id>` (nested blocks flattened). */
export function blocks(msg: SwiftMessage, id: string): SwiftField[][] {
  const out: SwiftField[][] = [];
  let cur: SwiftField[] | null = null;
  for (const f of msg.fields) {
    if (f.tag === '16R' && f.raw.trim() === id) { cur = []; out.push(cur); }
    else if (f.tag === '16S' && f.raw.trim() === id) cur = null;
    else if (cur) cur.push(f);
  }
  return out;
}

export type QtyType = 'UNIT' | 'FAMT' | string;

export interface Mt535Line {
  isin: string;
  msgDescription: string | null;   // last line of 35B; not displayed (names come from the instrument master)
  price: Dec;                      // 90A/90B, unrounded
  qty: Dec;                        // 93B::AGGR, rounded to 4 dp half-even
  qtyType: QtyType | null;         // UNIT or FAMT, reference only
  ccy: string | null;              // first 19A::HOLD currency
  mktVal: Dec;                     // first 19A::HOLD amount, 2 dp half-even
  mktValGbp: Dec;                  // GBP 19A::HOLD amount (custodian-converted), 0 if none
}

export interface Mt535Statement {
  fn: string | null;               // whole 23G text: NEWM, RPLC, NEWM/DUPL ...
  statementDate: string;           // 98A::STAT as yyyyMMdd; 00010101 (DateTime.MinValue) when absent
  safekeepingAcct: string | null;  // 97A::SAFE as sent (usually zero padded to 7)
  lines: Mt535Line[];
  fileName: string | null;
  fileSeq: number;
}

export const MIN_DATE = '00010101';

/** Trailing `_NNN` of the file name (without extension), 0 when absent or not numeric. */
export function fileSeq(path: string | null): number {
  if (path == null) return 0;
  const n = baseName(path).replace(/\.[^.]*$/, '');
  const us = n.lastIndexOf('_');
  if (us < 0) return 0;
  const t = n.slice(us + 1).trim();
  return /^[+-]?\d+$/.test(t) && Math.abs(Number(t)) <= 2147483647 ? Number(t) : 0;
}

function parseYmd(s: string): string {
  const t = s.trim();
  if (!isValidYmd(t)) throw new Error(`String "${t}" was not recognized as a valid DateTime.`);
  return t;
}

/** SwiftParser.ParseStatement */
export function parseStatement(text: string, path: string | null): Mt535Statement {
  const msg = parseMessage(text, path);
  const find = (tag: string) => msg.fields.find(f => f.tag === tag);
  const f23 = find('23G'), f98 = find('98A'), f97 = find('97A');
  const st: Mt535Statement = {
    fn: f23 ? f23.raw.trim() : null,
    statementDate: f98 ? parseYmd(fieldContent(f98)) : MIN_DATE,
    safekeepingAcct: f97 ? fieldContent(f97) : null,
    lines: [], fileName: msg.fileName, fileSeq: fileSeq(path),
  };
  for (const fin of blocks(msg, 'FIN')) {
    const line: Omit<Mt535Line, 'isin'> & { isin: string | null } = { isin: null, msgDescription: null, price: ZERO, qty: ZERO, qtyType: null, ccy: null, mktVal: ZERO, mktValGbp: ZERO };
    for (const f of fin) {
      if (f.tag === '35B') {
        const parts = f.raw.split('\n');
        if (parts[0].startsWith('ISIN ')) line.isin = parts[0].slice(5).trim();
        line.msgDescription = parts[parts.length - 1].trim();
      } else if (f.tag === '90A' || f.tag === '90B') {
        let v = fieldContent(f);
        const slash = v.lastIndexOf('/');
        if (slash >= 0) v = v.slice(slash + 1);
        if (v.length > 3 && /\p{L}/u.test(v[0])) v = v.slice(3);
        line.price = parseDecimal(v);
      } else if (f.tag === '93B' && fieldQualifier(f) === 'AGGR') {
        const v = fieldContent(f), slash = v.indexOf('/');
        line.qtyType = slash >= 0 ? v.slice(0, slash) : v;
        line.qty = roundHalfEven(parseDecimal(slash >= 0 ? v.slice(slash + 1) : v), 4);
      } else if (f.tag === '19A' && fieldQualifier(f) === 'HOLD') {
        const v = fieldContent(f);
        if (v.length < 3) throw new Error('short 19A amount');
        const ccy = v.slice(0, 3), mv = roundHalfEven(parseDecimal(v.slice(3)), 2);
        if (line.ccy == null) {
          line.ccy = ccy; line.mktVal = mv;
          if (ccy === 'GBP') line.mktValGbp = mv;
        } else if (ccy === 'GBP') {
          line.mktValGbp = mv;
        }
      }
    }
    if (line.isin != null) st.lines.push(line as Mt535Line);
  }
  return st;
}

/** PositionBuilder.Key / ArchiveIndex key: safekeeping account with leading zeros removed. */
export const safeKey = (safekeepingAcct: string | null | undefined) => (safekeepingAcct ?? '').replace(/^0+/, '');

export interface ArchiveFile { name: string; text: string }

export interface ArchiveIndex {
  /** safe key → yyyyMMdd → statements in load order */
  statements: Map<string, Map<string, Mt535Statement[]>>;
  mt535Count: number;
  parseErrors: { fileName: string; message: string }[];
}

/** ArchiveIndex.Build for the mt535 folder: files that fail to parse are counted and skipped. */
export function buildArchiveIndex(files: ArchiveFile[]): ArchiveIndex {
  const idx: ArchiveIndex = { statements: new Map(), mt535Count: 0, parseErrors: [] };
  const sorted = files.filter(f => f.name.toLowerCase().endsWith('.txt')).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  for (const f of sorted) {
    idx.mt535Count++;
    try {
      const st = parseStatement(f.text, f.name);
      const key = safeKey(st.safekeepingAcct);
      let byDate = idx.statements.get(key);
      if (!byDate) idx.statements.set(key, (byDate = new Map()));
      const day = byDate.get(st.statementDate);
      if (day) day.push(st); else byDate.set(st.statementDate, [st]);
    } catch (e) {
      idx.parseErrors.push({ fileName: baseName(f.name), message: (e as Error).message });
    }
  }
  return idx;
}

/** PositionBuilder.GetStatementDates: newest first. */
export const getStatementDates = (idx: ArchiveIndex, safe: string | null) =>
  [...(idx.statements.get(safeKey(safe))?.keys() ?? [])].sort().reverse();

/** PositionBuilder.GetStatement: on custodian resends the highest FileSeq wins (ties: first loaded). */
export function getStatement(idx: ArchiveIndex, safe: string | null, ymd: string): Mt535Statement | null {
  const day = idx.statements.get(safeKey(safe))?.get(ymd);
  if (!day) return null;
  return day.reduce((best, s) => (s.fileSeq > best.fileSeq ? s : best));
}

/** PositionBuilder.GetLatest */
export function getLatest(idx: ArchiveIndex, safe: string | null): Mt535Statement | null {
  const dates = getStatementDates(idx, safe);
  return dates.length ? getStatement(idx, safe, dates[0]) : null;
}

/** PositionBuilder.GetPrevious: latest statement strictly before `ymd`. */
export function getPrevious(idx: ArchiveIndex, safe: string | null, ymd: string): Mt535Statement | null {
  const best = getStatementDates(idx, safe).find(d => d < ymd && d > MIN_DATE);
  return best ? getStatement(idx, safe, best) : null;
}

/** PositionBuilder.InstrumentName: instrument master name; the statement's 35B text is not used. */
export const instrumentName = (names: Readonly<Record<string, string>>, isin: string) =>
  Object.prototype.hasOwnProperty.call(names, isin) ? names[isin] : 'UNKNOWN INSTRUMENT ' + isin;
