// ClientSummary.aspx as a page model (specs/002-client-search-and-c360), shared by c360 and the client portal home.
import { addDec, fmtMoney, formatStatementDate, getLatest, ZERO } from './mt535';
import type { ArchiveIndex, Dec } from './mt535';
import { getAccountsByClient, getClient } from './pv/clientData';
import type { PvSeedTables } from './pv/clientData';
import { statusText, toYmd, tryParseInt } from './pv/webutil';

export interface ClientSummaryRow {
  acctId: number;
  acctNo: string;
  /** ACCT_TYPE as stored (trailing spaces kept; HTML collapses them). */
  acctType: string;
  ccy: string;
  safeCode: string;
  status: string;
  opened: string;
  closed: string;
  stmtDate: string;
  /** yyyyMMdd of the latest statement; null: no statement, `-` value and no Holdings link. */
  stmtYmd: string | null;
  mktVal: string;
}

export interface ClientSummaryPage {
  clientId: number;
  lblRef: string;
  lblName: string;
  lblAdviser: string;
  lblStatus: string;
  lblSince: string;
  rows: ClientSummaryRow[];
  lblTotal: string;
}

const fmtDate = (v: string | null) => { const ymd = toYmd(v); return ymd == null ? '' : formatStatementDate(ymd); };

/**
 * ClientSummary.aspx?cid=: null where legacy does `Response.Redirect("ClientSearch.aspx")` (cid not an Int32, or
 * no such client). Market value per account = Σ MktValGbp of its latest MT535 statement; the grand total sums
 * every account that has one (closed accounts included), `-` when none has.
 */
export function buildClientSummary(cid: string | number | null, seed: PvSeedTables, idx: ArchiveIndex): ClientSummaryPage | null {
  const id = typeof cid === 'number' ? (Number.isInteger(cid) ? cid : null) : tryParseInt(cid);
  if (id == null) return null;
  const c = getClient(id, seed);
  if (!c) return null;
  let total: Dec = ZERO, any = false;
  const rows = getAccountsByClient(id, seed).map(a => {
    const st = getLatest(idx, a.SAFE_CODE ?? '');
    let mktVal = '-', stmtDate = '', stmtYmd: string | null = null;
    if (st) {
      const mv = st.lines.reduce((s, l) => addDec(s, l.mktValGbp), ZERO);
      stmtDate = formatStatementDate(st.statementDate); stmtYmd = st.statementDate; mktVal = fmtMoney(mv);
      total = addDec(total, mv); any = true;
    }
    return {
      acctId: a.ACCT_ID, acctNo: a.ACCT_NO, acctType: a.ACCT_TYPE ?? '', ccy: a.BASE_CCY, safeCode: a.SAFE_CODE ?? '',
      status: a.STATUS_CD === 'O' ? 'Open' : 'Closed', opened: fmtDate(a.OPEN_DT), closed: fmtDate(a.CLOSE_DT), stmtDate, stmtYmd, mktVal,
    };
  });
  return {
    clientId: c.CLIENT_ID, lblRef: c.CLIENT_REF, lblName: c.CLIENT_NAME, lblAdviser: c.ADVISER_NAME ?? '', lblStatus: statusText(c.STATUS_CD),
    lblSince: fmtDate(c.CREATED_DT), rows, lblTotal: any ? fmtMoney(total) : '-',
  };
}
