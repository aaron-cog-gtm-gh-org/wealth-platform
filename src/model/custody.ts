/// <reference types="vite/client" />
/**
 * Phase-1 custody source for the portfolio screen: MT535 statements and reference rows copied from
 * the legacy archive into fixtures/legacy (see specs/001-mt535-holdings/plan.md).
 */
import accounts from '../../fixtures/legacy/reference/accounts.json';
import instruments from '../../fixtures/legacy/reference/instruments.json';
import { buildArchiveIndex } from './mt535';
import type { ArchiveIndex } from './mt535';
import type { CustodyAccount } from './holdings';
import type { LegacyArchive } from './pv/archive';

let index: ArchiveIndex | null = null;
let loading: Promise<ArchiveIndex> | null = null;

/** Indexes the MT535 statements of the shared legacy archive once; the App awaits this before rendering. */
export function loadCustodyArchive(load: () => Promise<LegacyArchive>): Promise<ArchiveIndex> {
  return (loading ??= load().then(a => (index = buildArchiveIndex(a.mt535)), e => { loading = null; throw e; }));
}

export function custodyIndex(): ArchiveIndex {
  if (!index) throw new Error('custody archive not loaded (await loadCustodyArchive first)');
  return index;
}
export const CUSTODY_ACCOUNTS: readonly CustodyAccount[] = accounts;
export const INSTRUMENT_NAMES: Readonly<Record<string, string>> = instruments;

/** `?acct=<ACCT_ID>&stmt=<yyyyMMdd>`, the Holdings.aspx query string. */
export function readCustodyParams(search = window.location.search) {
  const q = new URLSearchParams(search);
  const acct = q.get('acct');
  return { custodyAcct: acct != null && /^-?\d+$/.test(acct.trim()) ? Number(acct) : null, custodyStmt: q.get('stmt') };
}

export function pushCustodyParams(acct: number, stmt: string | null) {
  const q = new URLSearchParams(window.location.search);
  q.set('acct', String(acct));
  if (stmt == null) q.delete('stmt'); else q.set('stmt', stmt);
  window.history.pushState(null, '', '?' + q.toString());
}
