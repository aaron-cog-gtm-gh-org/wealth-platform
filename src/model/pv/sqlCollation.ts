// The SQL Server string semantics usp_ClientSearch depends on, for SQL_Latin1_General_CP1_CI_AS VARCHAR data:
// NVARCHAR → VARCHAR parameter conversion (best fit, else '?'), `=`/ORDER BY comparison and `LIKE`.
// Tables captured from the legacy server by scripts/legacy-parity/capture-sql-collation.mjs.
import table from '../../../fixtures/legacy/collation/SQL_Latin1_General_CP1_CI_AS.json';

/** A VARCHAR value: code page 1252 bytes. */
export type Varchar = readonly number[];

/** weights[b]: rank of byte b under the collation; equal rank = equal (case-insensitive, accent-sensitive). */
const W: readonly number[] = table.weights;
/** primary[b]: the same rank with accents ignored. */
const P: readonly number[] = table.primary;
const BEST_FIT: Readonly<Record<string, number>> = table.bestFit;
const SPACE = 0x20, QUESTION = 0x3f;
/** Ligatures that sort as two letters (`ae` < `æ` < `aez`, `ss` < `ß` < `ssz`); LIKE still treats them as one character. */
const EXPANSIONS: Readonly<Record<number, readonly number[]>> = { 0xc6: [0x41, 0x45], 0xe6: [0x61, 0x65], 0xdf: [0x73, 0x73] };
const expand = (v: Varchar) => v.flatMap(b => EXPANSIONS[b] ?? [b]);

/** CONVERT(VARCHAR(maxLen), @nvarchar): per UTF-16 code unit, best-fit byte or '?', then silent truncation. */
export function toVarchar(s: string, maxLen = Infinity): number[] {
  const out: number[] = [];
  for (let i = 0; i < s.length && out.length < maxLen; i++) {
    const u = s.charCodeAt(i);
    out.push(u < 0x80 ? u : BEST_FIT[u] ?? QUESTION);
  }
  return out;
}

/**
 * Collation comparison, the shorter value padded with spaces: accent-blind weights over the whole value (ligatures
 * expanded) first, then full weights.
 */
export function compareVarchar(a: Varchar, b: Varchar): number {
  return compareWeights(P, expand(a), expand(b)) || compareWeights(W, a, b);
}

function compareWeights(w: readonly number[], a: Varchar, b: Varchar): number {
  for (let i = 0, n = Math.max(a.length, b.length); i < n; i++) {
    const d = w[a[i] ?? SPACE] - w[b[i] ?? SPACE];
    if (d) return d < 0 ? -1 : 1;
  }
  return 0;
}

export const compareSql = (a: string, b: string) => compareVarchar(toVarchar(a), toVarchar(b));

type Token =
  | { k: 'any' }
  | { k: 'one' }
  | { k: 'lit'; w: number }
  | { k: 'set'; neg: boolean; ranges: [number, number][] }
  | { k: 'never' };

/** LIKE pattern: `%`, `_`, `[set]` / `[^set]` with `a-z` ranges by collation weight; no ESCAPE. An unclosed `[` never matches. */
function compile(p: Varchar): Token[] {
  const out: Token[] = [];
  for (let i = 0; i < p.length; i++) {
    const c = p[i];
    if (c === 0x25) { if (out[out.length - 1]?.k !== 'any') out.push({ k: 'any' }); }
    else if (c === 0x5f) out.push({ k: 'one' });
    else if (c === 0x5b) {
      const neg = p[i + 1] === 0x5e, start = i + 1 + (neg ? 1 : 0);
      const end = p.indexOf(0x5d, start);
      if (end < 0) return [...out, { k: 'never' }];
      const ranges: [number, number][] = [];
      for (let k = start; k < end;) {
        if (p[k + 1] === 0x2d && k + 2 < end) { ranges.push([W[p[k]], W[p[k + 2]]]); k += 3; }
        else { ranges.push([W[p[k]], W[p[k]]]); k++; }
      }
      out.push({ k: 'set', neg, ranges });
      i = end;
    } else out.push({ k: 'lit', w: W[c] });
  }
  return out;
}

/** `value LIKE pattern`. Trailing spaces of the value may be left unmatched; those of the pattern are significant. */
export function likeVarchar(value: Varchar, pattern: Varchar): boolean {
  const t = compile(pattern), V = value.length;
  const memo = new Int8Array((t.length + 1) * (V + 1));
  const m = (ti: number, vi: number): boolean => {
    const key = ti * (V + 1) + vi;
    if (memo[key]) return memo[key] === 1;
    let r: boolean;
    if (ti === t.length) { r = true; for (let k = vi; k < V; k++) if (value[k] !== SPACE) { r = false; break; } }
    else {
      const tok = t[ti];
      if (tok.k === 'any') { r = false; for (let k = vi; k <= V && !r; k++) r = m(ti + 1, k); }
      else if (vi >= V || tok.k === 'never') r = false;
      else if (tok.k === 'one') r = m(ti + 1, vi + 1);
      else if (tok.k === 'lit') r = W[value[vi]] === tok.w && m(ti + 1, vi + 1);
      else {
        const w = W[value[vi]];
        r = tok.ranges.some(([lo, hi]) => lo <= w && w <= hi) !== tok.neg && m(ti + 1, vi + 1);
      }
    }
    memo[key] = r ? 1 : 2;
    return r;
  };
  return m(0, 0);
}
