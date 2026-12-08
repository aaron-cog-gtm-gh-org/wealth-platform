/** Holdings.aspx (legacy PV.Web) as a pure function of the archive index, instrument master and account. */
import { addDec, fmtMoney, fmtPx, fmtQty, formatStatementDate, getStatement, getStatementDates, instrumentName, isValidYmd, ZERO } from './mt535';
import type { ArchiveIndex, Mt535Statement } from './mt535';

/** Legacy ACCOUNT row joined to CLIENT (CLIENT_NAME). */
export interface CustodyAccount { acctId: number; acctNo: string; clientName: string; safeCode: string }

export interface HoldingsRow { isin: string; instrument: string; qty: string; px: string; ccy: string; mv: string; mvGbp: string }

export interface HoldingsPage {
  acctNo: string;
  client: string;
  safeCode: string;
  /** Statement date dropdown, newest first; `selected` only when `stmt` named a listed date. */
  dates: { value: string; label: string; selected: boolean }[];
  message: string;
  rows: HoldingsRow[];
  /** Sum of the GBP market values, '' when no rows are shown. */
  total: string;
}

export const NO_STATEMENT = 'No statement on file for this date.';
export const NO_HOLDINGS = 'No holdings on statement.';

/** Resolves `?stmt=` like Holdings.aspx: a valid yyyyMMdd is used as is, anything else falls back to the latest date. */
export function resolveStatementDate(idx: ArchiveIndex, acct: CustodyAccount, stmt: string | null): string | null {
  if (stmt != null && isValidYmd(stmt)) return stmt;
  return getStatementDates(idx, acct.safeCode)[0] ?? null;
}

export function buildHoldingsPage(idx: ArchiveIndex, names: Readonly<Record<string, string>>, acct: CustodyAccount, stmt: string | null): HoldingsPage & { statement: Mt535Statement | null } {
  const valid = stmt != null && isValidYmd(stmt);
  const dates = getStatementDates(idx, acct.safeCode).map(d => ({ value: d, label: formatStatementDate(d), selected: valid && d === stmt }));
  const page = { acctNo: acct.acctNo, client: acct.clientName, safeCode: acct.safeCode, dates, message: '', rows: [] as HoldingsRow[], total: '', statement: null as Mt535Statement | null };
  const date = resolveStatementDate(idx, acct, stmt);
  const st = date ? getStatement(idx, acct.safeCode, date) : null;
  if (!st) return { ...page, message: NO_STATEMENT };
  if (st.lines.length === 0) return { ...page, message: NO_HOLDINGS, statement: st };
  let total = ZERO;
  const rows = st.lines.map(l => {
    total = addDec(total, l.mktValGbp);
    return { isin: l.isin, instrument: instrumentName(names, l.isin), qty: fmtQty(l.qty), px: fmtPx(l.price), ccy: l.ccy ?? '', mv: fmtMoney(l.mktVal), mvGbp: fmtMoney(l.mktValGbp) };
  });
  return { ...page, rows, total: fmtMoney(total), statement: st };
}
