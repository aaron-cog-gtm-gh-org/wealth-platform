/** Settlements.aspx (legacy PV.Web) as pure functions of the MT54x/MT535 indexes, the instrument master and the account. */
import { fmtMoney, fmtQty, formatStatementDate, getLatest, instrumentName, isValidYmd } from './mt535';
import type { ArchiveIndex } from './mt535';
import { getSettlements, toAmount } from './pv/mt54x';
import type { ConfirmIndex, SettlementConfirm } from './pv/mt54x';
import type { AccountRow, ClientRow } from './pv/seed';

/** AccountData.GetAccount: ACCOUNT joined to CLIENT. */
export interface SettlementsAccount { acctId: number; acctNo: string; clientName: string; safeCode: string }

export interface SettlementRow { tradeDate: string; settleDate: string; msg: string; dir: string; isin: string; instrument: string; qty: string; amount: string; ccy: string; ref: string }

export interface SettlementsPage {
  acctNo: string;
  client: string;
  safeCode: string;
  /** txtFrom / txtTo as rendered (posted text is kept as typed). */
  from: string;
  to: string;
  message: string;
  rows: SettlementRow[];
  /** The confirmations behind `rows`, same order (detail panel; not rendered by legacy). */
  confirms: SettlementConfirm[];
}

export interface SettlementsSource { confirms: ConfirmIndex; statements: ArchiveIndex; names: Readonly<Record<string, string>> }

export const NO_SETTLEMENTS = 'No settlements in period.';
export const BAD_DATES = 'Enter dates as dd/MM/yyyy.';

/** int.TryParse(Request["acct"]) then AccountData.GetAccount; null → legacy redirects to ClientSearch.aspx. */
export function resolveSettlementsAccount(accounts: readonly AccountRow[], clients: readonly ClientRow[], acct: string | null): SettlementsAccount | null {
  const m = acct?.match(/^\s*([+-]?\d+)\s*$/);
  if (!m || Math.abs(Number(m[1])) > 2147483647) return null;
  const a = accounts.find(r => r.ACCT_ID === Number(m[1]));
  const c = a && clients.find(r => r.CLIENT_ID === a.CLIENT_ID);
  return a && c ? { acctId: a.ACCT_ID, acctNo: a.ACCT_NO, clientName: c.CLIENT_NAME, safeCode: a.SAFE_CODE ?? '' } : null;
}

/** WebUtil.TryParseUkDate: DateTime.TryParseExact(s.Trim(), "dd/MM/yyyy", InvariantCulture) → yyyyMMdd. */
export function parseUkDate(s: string | null | undefined): string | null {
  const m = s?.trim().match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!m) return null;
  const ymd = m[3] + m[2] + m[1];
  return isValidYmd(ymd) && ymd >= '00010101' ? ymd : null;
}

/** DateTime.ToString("dd/MM/yyyy") */
export const fmtUkDate = (ymd: string) => `${ymd.slice(6, 8)}/${ymd.slice(4, 6)}/${ymd.slice(0, 4)}`;

export function addDays(ymd: string, days: number): string {
  const d = new Date(Date.UTC(+ymd.slice(0, 4), +ymd.slice(4, 6) - 1, +ymd.slice(6, 8)));
  d.setUTCFullYear(+ymd.slice(0, 4));
  d.setUTCDate(d.getUTCDate() + days);
  return String(d.getUTCFullYear()).padStart(4, '0') + String(d.getUTCMonth() + 1).padStart(2, '0') + String(d.getUTCDate()).padStart(2, '0');
}

/** Bind(): the grid rows for a parsed window. */
export function bindSettlements(src: SettlementsSource, acct: SettlementsAccount, from: string, to: string): Pick<SettlementsPage, 'message' | 'rows' | 'confirms'> {
  const confirms = getSettlements(src.confirms, acct.safeCode.padStart(7, '0'), from, to);
  const rows = confirms.map(c => ({
    tradeDate: formatStatementDate(c.tradeDate),
    settleDate: formatStatementDate(c.settleDate),
    msg: 'MT' + c.mtType,
    dir: c.direction,
    isin: c.isin ?? '',
    instrument: instrumentName(src.names, c.isin ?? ''),
    qty: fmtQty(c.qty),
    amount: fmtMoney(c.amountRaw != null ? toAmount(c.amountRaw) : { units: 0n, scale: 0 }),
    ccy: c.ccy ?? '',
    ref: c.seme ?? '',
  }));
  return { message: rows.length === 0 ? NO_SETTLEMENTS : '', rows, confirms };
}

/**
 * First load (GET Settlements.aspx?acct=&from=&to=): `to` defaults to the latest MT535 statement date (else
 * `today`), `from` to 90 days before it; each query bound that parses as dd/MM/yyyy overrides its default.
 */
export function buildSettlementsPage(src: SettlementsSource, acct: SettlementsAccount, qFrom: string | null, qTo: string | null, today: string): SettlementsPage {
  let to = getLatest(src.statements, acct.safeCode)?.statementDate ?? today;
  let from = addDays(to, -90);
  from = (qFrom != null && parseUkDate(qFrom)) || from;
  to = (qTo != null && parseUkDate(qTo)) || to;
  return { acctNo: acct.acctNo, client: acct.clientName, safeCode: acct.safeCode, from: fmtUkDate(from), to: fmtUkDate(to), ...bindSettlements(src, acct, from, to) };
}

/** btnShow_Click: both boxes must parse, else the message is set and the previous grid stays. */
export function showSettlements(src: SettlementsSource, acct: SettlementsAccount, prev: SettlementsPage, txtFrom: string, txtTo: string): SettlementsPage {
  const from = parseUkDate(txtFrom), to = from != null ? parseUkDate(txtTo) : null;
  const page = { ...prev, from: txtFrom, to: txtTo };
  if (from == null || to == null) return { ...page, message: BAD_DATES };
  return { ...page, ...bindSettlements(src, acct, from, to) };
}
