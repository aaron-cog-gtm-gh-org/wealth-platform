/// <reference types="vite/client" />
/**
 * Slice-003 source for the exceptions and activity screens: MT54x confirmations from `virtual:pv-archive`,
 * MT535 dates for the default window, and the seed ACCOUNT/CLIENT/INSTRUMENT tables (specs/003-settlements/plan.md).
 */
import archive from 'virtual:pv-archive';
import { custodyIndex } from './custody';
import { buildConfirmIndex } from './pv/mt54x';
import { ACCOUNT, CLIENT, INSTRUMENT } from './pv/seed';
import { resolveSettlementsAccount } from './settlements';
import type { SettlementsSource } from './settlements';

let source: SettlementsSource | null = null;
export const settlementsSource = () => (source ??= {
  confirms: buildConfirmIndex(archive.filter(f => f.path.startsWith('mt54x/'))),
  statements: custodyIndex(),
  names: Object.fromEntries(INSTRUMENT.map(r => [r.ISIN, r.INSTR_NAME])),
});

export const SETTLEMENT_ACCOUNTS = ACCOUNT.map(a => resolveSettlementsAccount(ACCOUNT, CLIENT, String(a.ACCT_ID))!).sort((a, b) => (a.acctNo < b.acctNo ? -1 : a.acctNo > b.acctNo ? 1 : 0));
export const settlementsAccount = (acct: string | null) => resolveSettlementsAccount(ACCOUNT, CLIENT, acct);

/** `?from=&to=` of Settlements.aspx, kept as typed. */
export function readSettlementParams(search = window.location.search) {
  const q = new URLSearchParams(search);
  return { settleFrom: q.get('from'), settleTo: q.get('to') };
}

export function pushSettlementParams(acct: number, from: string | null, to: string | null) {
  const q = new URLSearchParams(window.location.search);
  q.set('acct', String(acct));
  for (const [k, v] of [['from', from], ['to', to]] as const) if (v == null) q.delete(k); else q.set(k, v);
  window.history.pushState(null, '', '?' + q.toString());
}

/** Settlements.aspx redirects to ClientSearch.aspx when `acct` is not an int or not an account; c360 stands in until 002. */
export function settlementsRedirect(search = window.location.search): boolean {
  const q = new URLSearchParams(search);
  return (q.get('screen') === 'exceptions' || q.get('screen') === 'activity') && q.has('acct') && settlementsAccount(q.get('acct')) == null;
}

/** Local calendar date as yyyyMMdd (DateTime.Today), used only when an account has no MT535 statement. */
export function todayYmd(now = new Date()) {
  return String(now.getFullYear()).padStart(4, '0') + String(now.getMonth() + 1).padStart(2, '0') + String(now.getDate()).padStart(2, '0');
}
