/**
 * TypeScript port of the legacy Portfolio Viewer MT54x settlement-confirmation path (legacy-wealth-platform
 * src/PV.Core: SwiftParser.ParseConfirm, ArchiveIndex.ConfirmFolders, SettlementReader). Owned by slice 003
 * (specs/003-settlements); 004, 005 and 007 import it. Quirks are kept: CANC only cancels inside its own day
 * folder, the account match is a plain string compare, ToAmount divides the fraction digits by 100 as an
 * integer, and the newest-first sort is .NET's unstable introsort.
 */
import { MIN_DATE, fieldContent, fieldQualifier, isValidYmd, parseDecimal, parseMessage } from '../mt535';
import type { Dec } from '../mt535';

export interface SettlementConfirm {
  mtType: number;
  seme: string | null;        // first 20C (SEME)
  prev: string | null;        // 20C::PREV
  fn: string | null;          // 23G trimmed: NEWM / CANC
  tradeDate: string;          // 98A::TRAD yyyyMMdd; 00010101 when absent
  settleDate: string;         // 98A::SETT yyyyMMdd; 00010101 when absent
  isin: string | null;        // 35B first line `ISIN x`
  qty: Dec;                   // 36B after the first `/`, not rounded
  custAcct: string | null;    // 97A content as sent
  amountRaw: string | null;   // 19A::ESTT content as sent, e.g. GBP4303,01
  ccy: string | null;         // first 3 chars of amountRaw
  direction: 'REC' | 'DEL';   // 544/545 REC, 546/547 DEL
  filePath: string | null;    // archive-relative path, e.g. mt54x/20260715/MT545_16056_20260715_002.txt
  fileName: string | null;
  folder: string | null;      // day folder the file was found in
}

const parseYmd = (s: string) => {
  const t = s.trim();
  if (!isValidYmd(t)) throw new Error(`String "${t}" was not recognized as a valid DateTime.`);
  return t;
};

/** SwiftParser.ParseConfirm */
export function parseConfirm(text: string, path: string | null): SettlementConfirm {
  const msg = parseMessage(text, path);
  const find = (tag: string) => msg.fields.find(f => f.tag === tag);
  const all = (tag: string) => msg.fields.filter(f => f.tag === tag);
  const parts = path != null ? path.split(/[\\/]/) : null;
  const c: SettlementConfirm = {
    mtType: msg.mtType, seme: null, prev: null, fn: null, tradeDate: MIN_DATE, settleDate: MIN_DATE, isin: null,
    qty: { units: 0n, scale: 0 }, custAcct: null, amountRaw: null, ccy: null,
    direction: msg.mtType === 544 || msg.mtType === 545 ? 'REC' : 'DEL',
    filePath: path, fileName: msg.fileName, folder: parts && parts.length > 1 ? parts[parts.length - 2] : null,
  };
  const f20 = find('20C');
  c.seme = f20 ? fieldContent(f20) : null;
  const f23 = find('23G');
  c.fn = f23 ? f23.raw.trim() : null;
  for (const f of all('20C')) if (fieldQualifier(f) === 'PREV') c.prev = fieldContent(f);
  for (const f of all('98A')) {
    const q = fieldQualifier(f);
    if (q === 'TRAD') c.tradeDate = parseYmd(fieldContent(f));
    else if (q === 'SETT') c.settleDate = parseYmd(fieldContent(f));
  }
  const f35 = find('35B');
  if (f35) {
    const first = f35.raw.split('\n')[0];
    if (first.startsWith('ISIN ')) c.isin = first.slice(5).trim();
  }
  const f36 = find('36B');
  if (f36) {
    const v = fieldContent(f36), slash = v.indexOf('/');
    c.qty = parseDecimal(slash >= 0 ? v.slice(slash + 1) : v);
  }
  const f97 = find('97A');
  c.custAcct = f97 ? fieldContent(f97) : null;
  const f19 = find('19A');
  if (f19 && fieldQualifier(f19) === 'ESTT') {
    c.amountRaw = fieldContent(f19);
    if (c.amountRaw.length > 3) c.ccy = c.amountRaw.slice(0, 3);
  }
  return c;
}

export interface ConfirmFile { path: string; text: string }

export interface ConfirmIndex {
  /** day folder → confirmations in ordinal file-name order; Map order = folder enumeration order */
  folders: Map<string, SettlementConfirm[]>;
  mt54xCount: number;
  parseErrors: { fileName: string; message: string }[];
}

const ordinal = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const baseName = (p: string) => p.slice(Math.max(p.lastIndexOf('/'), p.lastIndexOf('\\')) + 1);

/**
 * ArchiveIndex.Build for `mt54x/<yyyyMMdd>/*.txt`. Folders are enumerated in name order (what
 * Directory.GetDirectories returns on NTFS); pass `folderOrder` to reproduce another enumeration.
 */
export function buildConfirmIndex(files: readonly ConfirmFile[], folderOrder?: readonly string[]): ConfirmIndex {
  const idx: ConfirmIndex = { folders: new Map(), mt54xCount: 0, parseErrors: [] };
  const byFolder = new Map<string, ConfirmFile[]>();
  for (const f of files) {
    const m = f.path.match(/^(?:.*[\\/])?mt54x[\\/]([^\\/]+)[\\/][^\\/]+\.txt$/i);
    if (!m) continue;
    const day = byFolder.get(m[1]);
    if (day) day.push(f); else byFolder.set(m[1], [f]);
  }
  const names = [...byFolder.keys()].sort(ordinal);
  const order = folderOrder ? [...folderOrder.filter(n => byFolder.has(n)), ...names.filter(n => !folderOrder.includes(n))] : names;
  for (const name of order) {
    const confs: SettlementConfirm[] = [];
    for (const f of byFolder.get(name)!) {
      idx.mt54xCount++;
      try { confs.push(parseConfirm(f.text, f.path)); } catch (e) { idx.parseErrors.push({ fileName: baseName(f.path), message: (e as Error).message }); }
    }
    confs.sort((a, b) => ordinal(a.fileName ?? '', b.fileName ?? ''));
    idx.folders.set(name, confs);
  }
  return idx;
}

/** yyyyMMdd → yyyyMMdd compare (both are fixed-width digit strings). */
const cmpYmd = (a: string, b: string) => ordinal(a, b);

/**
 * SettlementReader.GetSettlements: per day folder, every CANC removes the active confirms whose SEME is its
 * PREV (same folder only); then a plain `custAcct` compare (callers pad SAFE_CODE to 7) and an inclusive
 * settle-date window; newest settle date first via List.Sort's introsort (ties are not stable).
 */
export function getSettlements(idx: ConfirmIndex, custAcct: string, from: string, to: string): SettlementConfirm[] {
  const result: SettlementConfirm[] = [];
  for (const confs of idx.folders.values()) {
    let active = confs.filter(c => c.fn !== 'CANC');
    for (const canc of confs.filter(c => c.fn === 'CANC')) active = active.filter(c => c.seme !== canc.prev);
    for (const c of active) {
      if (c.custAcct !== custAcct) continue;
      if (cmpYmd(c.settleDate, from) < 0 || cmpYmd(c.settleDate, to) > 0) continue;
      result.push(c);
    }
  }
  listSort(result, (a, b) => cmpYmd(b.settleDate, a.settleDate));
  return result;
}

/** SettlementReader.ToAmount: `GBP21637,5` → 21637 + 5/100 = 21637.05 (the fraction is an integer over 100). */
export function toAmount(raw: string): Dec {
  const parts = raw.slice(3).split(',');
  const whole = dotNetInt(parts[0]);
  if (parts.length > 1 && parts[1].length > 0) return { units: whole * 100n + dotNetInt(parts[1]), scale: 2 };
  return { units: whole, scale: 0 };
}

/** int.Parse (NumberStyles.Integer): optional surrounding whitespace and sign, Int32 range. */
function dotNetInt(s: string): bigint {
  const m = s.match(/^[\s]*([+-]?)(\d+)[\s]*$/);
  if (!m) throw new Error('Input string was not in a correct format.');
  const v = BigInt(m[1] === '-' ? '-' + m[2] : m[2]);
  if (v > 2147483647n || v < -2147483648n) throw new Error('Value was either too large or too small for an Int32.');
  return v;
}

// ---- List<T>.Sort(Comparison<T>) on .NET Framework 4.5+ / Mono: ArraySortHelper<T>.IntrospectiveSort ----

/** Capacity of a List<T> built by Add() only: 0, then 4, doubling. IntrospectiveSort sizes its depth limit from it. */
const listCapacity = (n: number) => { if (n === 0) return 0; let c = 4; while (c < n) c *= 2; return c; };
const floorLog2 = (n: number) => { let r = 0; while (n >= 1) { r++; n = Math.floor(n / 2); } return r; };

/** In-place port of IntrospectiveSort, reproducing the legacy order of equal keys. */
export function listSort<T>(keys: T[], cmp: (a: T, b: T) => number): void {
  if (keys.length < 2) return;
  introSort(keys, 0, keys.length - 1, 2 * floorLog2(listCapacity(keys.length)), cmp);
}

function swap<T>(a: T[], i: number, j: number) { if (i !== j) { const t = a[i]; a[i] = a[j]; a[j] = t; } }
function swapIfGreater<T>(a: T[], cmp: (x: T, y: T) => number, i: number, j: number) { if (i !== j && cmp(a[i], a[j]) > 0) swap(a, i, j); }

function introSort<T>(a: T[], lo: number, hi: number, depthLimit: number, cmp: (x: T, y: T) => number): void {
  while (hi > lo) {
    const size = hi - lo + 1;
    if (size <= 16) {
      if (size === 1) return;
      if (size === 2) { swapIfGreater(a, cmp, lo, hi); return; }
      if (size === 3) { swapIfGreater(a, cmp, lo, hi - 1); swapIfGreater(a, cmp, lo, hi); swapIfGreater(a, cmp, hi - 1, hi); return; }
      insertionSort(a, lo, hi, cmp);
      return;
    }
    if (depthLimit === 0) { heapsort(a, lo, hi, cmp); return; }
    depthLimit--;
    const p = pickPivotAndPartition(a, lo, hi, cmp);
    introSort(a, p + 1, hi, depthLimit, cmp);
    hi = p - 1;
  }
}

function pickPivotAndPartition<T>(a: T[], lo: number, hi: number, cmp: (x: T, y: T) => number): number {
  const mid = lo + ((hi - lo) >> 1);
  swapIfGreater(a, cmp, lo, mid);
  swapIfGreater(a, cmp, lo, hi);
  swapIfGreater(a, cmp, mid, hi);
  const pivot = a[mid];
  swap(a, mid, hi - 1);
  let left = lo, right = hi - 1;
  while (left < right) {
    while (cmp(a[++left], pivot) < 0);
    while (cmp(pivot, a[--right]) < 0);
    if (left >= right) break;
    swap(a, left, right);
  }
  swap(a, left, hi - 1);
  return left;
}

function insertionSort<T>(a: T[], lo: number, hi: number, cmp: (x: T, y: T) => number) {
  for (let i = lo; i < hi; i++) {
    let j = i;
    const t = a[i + 1];
    while (j >= lo && cmp(t, a[j]) < 0) { a[j + 1] = a[j]; j--; }
    a[j + 1] = t;
  }
}

function heapsort<T>(a: T[], lo: number, hi: number, cmp: (x: T, y: T) => number) {
  const n = hi - lo + 1;
  for (let i = n >> 1; i >= 1; i--) downHeap(a, i, n, lo, cmp);
  for (let i = n; i > 1; i--) { swap(a, lo, lo + i - 1); downHeap(a, 1, i - 1, lo, cmp); }
}

function downHeap<T>(a: T[], i: number, n: number, lo: number, cmp: (x: T, y: T) => number) {
  const d = a[lo + i - 1];
  while (i <= n >> 1) {
    let child = 2 * i;
    if (child < n && cmp(a[lo + child - 1], a[lo + child]) < 0) child++;
    if (!(cmp(d, a[lo + child - 1]) < 0)) break;
    a[lo + i - 1] = a[lo + child - 1];
    i = child;
  }
  a[lo + i - 1] = d;
}
