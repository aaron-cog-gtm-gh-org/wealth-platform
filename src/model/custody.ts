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

const files = import.meta.glob<string>('../../fixtures/legacy/archive/mt535/*.txt', { query: '?raw', import: 'default', eager: true });

let index: ArchiveIndex | null = null;
export const custodyIndex = () => (index ??= buildArchiveIndex(Object.entries(files).map(([name, text]) => ({ name, text }))));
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
