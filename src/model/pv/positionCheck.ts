/**
 * PositionCheck.aspx (legacy PV.Web) and PV.Core/PositionCheck.Run as pure functions of the MT535/MT54x
 * indexes, the instrument master, the account list and PvStore (specs/004-position-check-recon).
 */
import { addDec, fmtQty, formatStatementDate, getPrevious, getStatement, getStatementDates, instrumentName, isValidYmd, ZERO } from '../mt535';
import type { ArchiveIndex, Dec } from '../mt535';
import { addDays, fmtUkDate } from '../settlements';
import type { SettlementsAccount, SettlementsSource } from '../settlements';
import { getSettlements } from './mt54x';
import { sqlDate } from './store';
import type { PvStore } from './store';

export interface PositionCheckRow {
  isin: string;
  instrument: string;
  prevQty: Dec;
  netSettled: Dec;
  expected: Dec;
  stmtQty: Dec;
  diff: Dec;
  status: string;
  note: string | null;
  updatedBy: string | null;
  /** `yyyy-MM-dd HH:mm` as stored */
  updatedDt: string | null;
}

export interface PositionCheckResult {
  prevStmtDate: string | null;
  /** set when there is no previous statement */
  noPrevMessage: string | null;
  rows: PositionCheckRow[];
}

export const NO_PREVIOUS = 'No previous statement on file.';
export const NO_DIFFERENCES = 'No differences.';
export const PICK_ACCOUNT = 'Pick an account and a statement date.';
export const NO_STATEMENTS = 'No statements on file for that date.';
export const NOTES_SAVED = 'Notes saved.';
/** ddlStatus items; the editor never preselects the stored status, so it opens (and posts) OPEN. */
export const STATUS_OPTIONS = ['OPEN', 'CHASED', 'RESOLVED', 'WRITEOFF'] as const;

const neg = (d: Dec): Dec => ({ units: -d.units, scale: d.scale });
const sub = (a: Dec, b: Dec) => addDec(a, neg(b));
const ordinal = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** PositionCheck.Run: expected = previous statement + net settled since; rows where the statement differs. */
export function runPositionCheck(acct: SettlementsAccount, ymd: string, src: SettlementsSource, store: Pick<PvStore, 'reconNotes'>): PositionCheckResult {
  const current = getStatement(src.statements, acct.safeCode, ymd);
  const previous = getPrevious(src.statements, acct.safeCode, ymd);
  if (!previous) return { prevStmtDate: null, noPrevMessage: NO_PREVIOUS, rows: [] };

  const settles = getSettlements(src.confirms, acct.safeCode.padStart(7, '0'), addDays(previous.statementDate, 1), ymd);
  const prevQty = new Map(previous.lines.map(l => [l.isin, l.qty] as const));
  const stmtQty = new Map((current?.lines ?? []).map(l => [l.isin, l.qty] as const));
  const net = new Map<string, Dec>();
  const isins = new Set([...prevQty.keys(), ...stmtQty.keys()]);
  for (const s of settles) {
    const isin = s.isin ?? '';
    isins.add(isin);
    const q = net.get(isin) ?? ZERO;
    net.set(isin, s.direction === 'REC' ? addDec(q, s.qty) : sub(q, s.qty));
  }

  // ReconNoteData.GetNotes: ISIN trimmed, OrdinalIgnoreCase dictionary (last row wins)
  const notes = new Map(store.reconNotes(acct.acctId, ymd).map(n => [n.ISIN.trim().toUpperCase(), n] as const));
  const rows: PositionCheckRow[] = [];
  for (const isin of isins) {
    const pq = prevQty.get(isin) ?? ZERO, ns = net.get(isin) ?? ZERO, sq = stmtQty.get(isin) ?? ZERO;
    const expected = addDec(pq, ns);
    if (sub(expected, sq).units === 0n) continue;
    const n = notes.get(isin.toUpperCase());
    rows.push({
      isin, instrument: instrumentName(src.names, isin), prevQty: pq, netSettled: ns, expected, stmtQty: sq, diff: sub(sq, expected),
      status: n ? n.STATUS_CD : 'NEW', note: n?.NOTE_TXT ?? null, updatedBy: n?.UPDATED_BY ?? null, updatedDt: n?.UPDATED_DT ?? null,
    });
  }
  rows.sort((a, b) => ordinal(a.isin, b.isin));
  return { prevStmtDate: previous.statementDate, noPrevMessage: null, rows };
}

/** ReconNoteData.SaveNote from gv_RowUpdating: blank note → NULL, UPDATED_BY = session user. */
export function saveReconNote(store: Pick<PvStore, 'saveReconNote'>, acctId: number, isin: string, stmtYmd: string, status: string, noteText: string, userName: string, now: Date) {
  store.saveReconNote({ ACCT_ID: acctId, ISIN: isin, STMT_DT: sqlDate(stmtYmd), STATUS_CD: status, NOTE_TXT: noteText === '' ? null : noteText, UPDATED_BY: userName }, now);
}

export interface Option { value: string; label: string }

/** A gv row as rendered (BindRows); `edit` is the inline editor of the row at gv.EditIndex. */
export interface PositionCheckGridRow {
  isin: string; instrument: string; prevQty: string; netSettled: string; expected: string; stmtQty: string; diff: string;
  status: string; note: string; updatedBy: string; updated: string;
  edit: { options: readonly string[]; status: string; note: string } | null;
}

/** A gvAll row; the View link is `PositionCheck.aspx?acct={acctId}&stmt={stmt}`. */
export interface CheckAllRow { acctNo: string; client: string; diffs: string; acctId: number; stmt: string }

export interface PositionCheckPage {
  accounts: Option[];
  /** effective selection (a list with no selected item shows, and posts, its first item) */
  acct: string | null;
  dates: Option[];
  date: string | null;
  allDates: Option[];
  allDate: string | null;
  message: string;
  /** null when gv renders nothing (no run, no previous statement, no differences) */
  rows: PositionCheckGridRow[] | null;
  /** null when gvAll renders nothing */
  allRows: CheckAllRow[] | null;
  /** the account and statement date the grid was run for (ViewState acct/stmt) */
  run: { acctId: number; stmt: string } | null;
}

/** What the page has been asked for: the GET query plus the postbacks the modern screen keeps in UiState. */
export interface PositionCheckState {
  /** `?acct=` as given */
  acct: string | null;
  /** `?stmt=` as given, or the date picked for Run Check ('' when Run Check had no date to pick) */
  stmt: string | null;
  /** Check All for this date (yyyyMMdd); takes the place of the single-account grid */
  allDate: string | null;
  /** gv.EditIndex */
  edit: number | null;
  /** after an Update: `Notes saved.` */
  saved: boolean;
}

/** Every distinct statement date in the archive, newest first (ddlAllDate). */
export const allStatementDates = (idx: ArchiveIndex) => [...new Set([...idx.statements.values()].flatMap(m => [...m.keys()]))].sort().reverse();

const dateOptions = (dates: string[]): Option[] => dates.map(d => ({ value: d, label: formatStatementDate(d) }));
const parseInt32 = (s: string | null) => { const m = s?.match(/^\s*([+-]?\d+)\s*$/); return m && Math.abs(Number(m[1])) <= 2147483647 ? Number(m[1]) : null; };

/** btnAll_Click: every account with a statement on `ymd`, its break count ("-" without a previous statement). */
export function checkAll(src: SettlementsSource, accounts: readonly SettlementsAccount[], ymd: string, store: Pick<PvStore, 'reconNotes'>): CheckAllRow[] {
  return accounts.filter(a => getStatementDates(src.statements, a.safeCode).includes(ymd)).map(a => {
    const r = runPositionCheck(a, ymd, src, store);
    return { acctNo: a.acctNo, client: a.clientName, diffs: r.noPrevMessage != null ? '-' : String(r.rows.length), acctId: a.acctId, stmt: ymd };
  });
}

const gridRow = (r: PositionCheckRow, edit: boolean): PositionCheckGridRow => ({
  isin: r.isin, instrument: r.instrument, prevQty: fmtQty(r.prevQty), netSettled: fmtQty(r.netSettled), expected: fmtQty(r.expected), stmtQty: fmtQty(r.stmtQty), diff: fmtQty(r.diff),
  status: r.status, note: r.note ?? '', updatedBy: r.updatedBy ?? '', updated: r.updatedDt ? fmtUkDate(r.updatedDt.slice(0, 4) + r.updatedDt.slice(5, 7) + r.updatedDt.slice(8, 10)) : '',
  edit: edit ? { options: STATUS_OPTIONS, status: STATUS_OPTIONS[0], note: r.note ?? '' } : null,
});

/** PositionCheck.aspx for `st`: Page_Load (acct/stmt query), RunCheck, btnAll_Click, gv edit/update. */
export function buildPositionCheckPage(src: SettlementsSource, accounts: readonly SettlementsAccount[], store: Pick<PvStore, 'reconNotes'>, st: PositionCheckState): PositionCheckPage {
  const allDates = dateOptions(allStatementDates(src.statements));
  const q = parseInt32(st.acct);
  const acct = accounts.find(a => a.acctId === q) ?? accounts[0] ?? null;
  const dates = acct ? dateOptions(getStatementDates(src.statements, acct.safeCode)) : [];
  const stmtListed = st.stmt != null && dates.some(d => d.value === st.stmt);
  const page: PositionCheckPage = {
    accounts: accounts.map(a => ({ value: String(a.acctId), label: `${a.acctNo} - ${a.clientName}` })),
    acct: acct ? String(acct.acctId) : null,
    dates, date: stmtListed ? st.stmt : dates[0]?.value ?? null,
    allDates, allDate: st.allDate != null && allDates.some(d => d.value === st.allDate) ? st.allDate : allDates[0]?.value ?? null,
    message: '', rows: null, allRows: null, run: null,
  };

  if (st.allDate != null) {
    if (!/^\d{8}$/.test(st.allDate) || !isValidYmd(st.allDate)) return page;
    const rows = checkAll(src, accounts, st.allDate, store);
    return { ...page, allRows: rows.length ? rows : null, message: rows.length ? '' : NO_STATEMENTS };
  }
  if (st.stmt === '' || !acct) return st.stmt === '' ? { ...page, message: PICK_ACCOUNT } : page;
  if (st.stmt == null || !/^\d{8}$/.test(st.stmt) || !isValidYmd(st.stmt) || !stmtListed) return page;

  const r = runPositionCheck(acct, st.stmt, src, store);
  const run = { acctId: acct.acctId, stmt: st.stmt };
  if (r.noPrevMessage != null) return { ...page, run, message: r.noPrevMessage };
  const rows = r.rows.map((row, i) => gridRow(row, i === st.edit));
  return { ...page, run, rows: rows.length ? rows : null, message: st.saved ? NOTES_SAVED : rows.length ? '' : NO_DIFFERENCES };
}
