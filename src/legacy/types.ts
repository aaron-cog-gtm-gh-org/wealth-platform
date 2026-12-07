/**
 * TypeScript models mirroring legacy-wealth-platform (PV.Core/Models.cs,
 * PV.Core/SwiftMessage.cs, PV.Core/PositionCheck.cs, and db/schema/01_tables.sql).
 *
 * Note: APP_USER roles (ADVISER / OPS / ADMIN) are modeled for completeness but
 * authentication/RBAC is out of scope for v1 (app has no login).
 */

export interface SwiftField {
  Tag: string;
  Raw: string;
  Content: string;
  Qualifier: string | null;
}

export interface SwiftMessage {
  MtType: number;
  SenderLT: string | null;
  Fields: SwiftField[];
  FileName: string | null;
}

export interface Mt535Line {
  Isin: string;
  MsgDescription: string;
  Price: number;
  Qty: number;
  QtyType: string;
  Ccy: string;
  MktVal: number;
  MktValGbp: number;
}

export interface Mt535Statement {
  Function: string | null;
  /** ISO YYYY-MM-DD derived from 98A::STAT */
  StatementDate: string;
  SafekeepingAcct: string | null;
  Lines: Mt535Line[];
  FileName: string | null;
  FileSeq: number;
}

export interface SettlementConfirm {
  MtType: number;
  Seme: string | null;
  Prev: string | null;
  Function: string | null;
  /** ISO YYYY-MM-DD derived from 98A::TRAD */
  TradeDate: string;
  /** ISO YYYY-MM-DD derived from 98A::SETT */
  SettleDate: string;
  Isin: string | null;
  Qty: number;
  custAcct: string | null;
  AmountRaw: string | null;
  Ccy: string | null;
  Direction: 'REC' | 'DEL';
  FilePath: string | null;
  Folder: string | null;
}

export interface ReconNote {
  ACCT_ID: number;
  ISIN: string;
  STMT_DT: string;
  STATUS_CD: string;
  NOTE_TXT: string | null;
  UPDATED_BY: string | null;
  UPDATED_DT: string | null;
}

export interface Client {
  CLIENT_ID: number;
  CLIENT_REF: string;
  CLIENT_NAME: string;
  ADVISER_USER_ID: number | null;
  STATUS_CD: 'A' | 'D' | 'C';
  CREATED_DT: string | null;
}

export interface Account {
  ACCT_ID: number;
  ACCT_NO: string;
  CLIENT_ID: number;
  ACCT_TYPE: string | null;
  BASE_CCY: string;
  SAFE_CODE: string | null;
  OPEN_DT: string | null;
  CLOSE_DT: string | null;
  STATUS_CD: 'O' | 'C';
}

export interface Instrument {
  ISIN: string;
  INSTR_NAME: string;
  ASSET_CLASS_CD: string | null;
  CCY: string | null;
  SEDOL: string | null;
  ADDED_DT: string | null;
}

/** Out of scope for v1 (no login); retained for schema parity and future RBAC work. */
export interface AppUser {
  USER_ID: number;
  USERNAME: string;
  FULL_NAME: string | null;
  ROLE_CD: 'ADVISER' | 'OPS' | 'ADMIN';
  ACTIVE_FLG: 'Y' | 'N';
  LAST_LOGIN_DT: string | null;
  CREATED_DT: string;
}

export interface PositionCheckRow {
  Isin: string;
  Instrument: string;
  PrevQty: number;
  NetSettled: number;
  Expected: number;
  StmtQty: number;
  Diff: number;
  Status: string;
  Note: string | null;
  UpdatedBy: string | null;
  UpdatedDt: string | null;
}

export interface PositionCheckResult {
  PrevStmtDate: string | null;
  NoPrevMessage: string | null;
  Rows: PositionCheckRow[];
  Statement: Mt535Statement | null;
}

export interface RawSwiftFixture {
  path: string;
  text: string;
}

export interface LegacyArchiveIndex {
  /** Keyed by unpadded safekeeping account -> ISO statement date -> statements */
  statements: Map<string, Map<string, Mt535Statement[]>>;
  /** Keyed by mt54x day folder -> settlement confirmations */
  confirmFolders: Map<string, SettlementConfirm[]>;
}
