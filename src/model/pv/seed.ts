// The five legacy seed tables (fixtures/legacy/seed/*.json, from scripts/legacy-parity/import-fixtures.mjs)
// with every schema column as SQL Server returns it: CHAR(n) right-padded, DATETIME canonical (./sql.ts), NULL null.
// Demo data from the legacy repo; PWD_HASH holds the legacy demo SHA-1 values (never log or display them).
import APP_USER from '../../../fixtures/legacy/seed/APP_USER.json';
import CLIENT from '../../../fixtures/legacy/seed/CLIENT.json';
import ACCOUNT from '../../../fixtures/legacy/seed/ACCOUNT.json';
import INSTRUMENT from '../../../fixtures/legacy/seed/INSTRUMENT.json';
import RECON_NOTE from '../../../fixtures/legacy/seed/RECON_NOTE.json';

export interface AppUserRow {
  USER_ID: number; USERNAME: string; PWD_HASH: string; FULL_NAME: string | null; ROLE_CD: string;
  ACTIVE_FLG: string; LAST_LOGIN_DT: string | null; CREATED_DT: string;
}
export interface ClientRow {
  CLIENT_ID: number; CLIENT_REF: string; CLIENT_NAME: string; ADVISER_USER_ID: number | null; STATUS_CD: string; CREATED_DT: string | null;
}
export interface AccountRow {
  ACCT_ID: number; ACCT_NO: string; CLIENT_ID: number; ACCT_TYPE: string | null; BASE_CCY: string; SAFE_CODE: string | null;
  OPEN_DT: string | null; CLOSE_DT: string | null; STATUS_CD: string;
}
export interface InstrumentRow {
  ISIN: string; INSTR_NAME: string; ASSET_CLASS_CD: string | null; CCY: string | null; SEDOL: string | null; ADDED_DT: string | null;
}
export interface ReconNoteRow {
  ACCT_ID: number; ISIN: string; STMT_DT: string; STATUS_CD: string; NOTE_TXT: string | null; UPDATED_BY: string | null; UPDATED_DT: string | null;
}

export interface PvSeed {
  APP_USER: readonly AppUserRow[];
  CLIENT: readonly ClientRow[];
  ACCOUNT: readonly AccountRow[];
  INSTRUMENT: readonly InstrumentRow[];
  RECON_NOTE: readonly ReconNoteRow[];
}

/** Rows in seed-script order (SQL without ORDER BY has no defined order: ports apply the legacy ORDER BY). */
export const SEED: PvSeed = {
  APP_USER: APP_USER as AppUserRow[],
  CLIENT: CLIENT as ClientRow[],
  ACCOUNT: ACCOUNT as AccountRow[],
  INSTRUMENT: INSTRUMENT as InstrumentRow[],
  RECON_NOTE: RECON_NOTE as ReconNoteRow[],
};
