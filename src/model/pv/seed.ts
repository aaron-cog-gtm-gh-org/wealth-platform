// The five PV tables (legacy db/seed/*.sql) as exported by scripts/legacy-parity/import-fixtures.mjs.
// Rows keep the SQL column names and values as seeded: DATETIME columns are `yyyy-MM-dd` or
// `yyyy-MM-dd HH:mm` strings, CHAR/VARCHAR values keep their padding, NULL is `null`.
import APP_USER_ROWS from '../../../fixtures/legacy/seed/APP_USER.json';
import CLIENT_ROWS from '../../../fixtures/legacy/seed/CLIENT.json';
import ACCOUNT_ROWS from '../../../fixtures/legacy/seed/ACCOUNT.json';
import INSTRUMENT_ROWS from '../../../fixtures/legacy/seed/INSTRUMENT.json';
import RECON_NOTE_ROWS from '../../../fixtures/legacy/seed/RECON_NOTE.json';

export interface AppUserRow { USER_ID: number; USERNAME: string; PWD_HASH: string; FULL_NAME: string | null; ROLE_CD: 'ADVISER' | 'OPS' | 'ADMIN' | string; ACTIVE_FLG: string; LAST_LOGIN_DT?: string | null; CREATED_DT: string }
export interface ClientRow { CLIENT_ID: number; CLIENT_REF: string; CLIENT_NAME: string; ADVISER_USER_ID: number | null; STATUS_CD: 'A' | 'D' | 'C' | string; CREATED_DT: string | null }
export interface AccountRow { ACCT_ID: number; ACCT_NO: string; CLIENT_ID: number; ACCT_TYPE: string | null; BASE_CCY: string; SAFE_CODE: string | null; OPEN_DT: string | null; CLOSE_DT: string | null; STATUS_CD: 'O' | 'C' | string }
export interface InstrumentRow { ISIN: string; INSTR_NAME: string; ASSET_CLASS_CD: string | null; CCY: string | null; SEDOL: string | null; ADDED_DT: string | null }
export interface ReconNoteRow { ACCT_ID: number; ISIN: string; STMT_DT: string; STATUS_CD: string; NOTE_TXT: string | null; UPDATED_BY: string | null; UPDATED_DT: string | null }

export const APP_USER: readonly AppUserRow[] = APP_USER_ROWS;
export const CLIENT: readonly ClientRow[] = CLIENT_ROWS;
export const ACCOUNT: readonly AccountRow[] = ACCOUNT_ROWS;
export const INSTRUMENT: readonly InstrumentRow[] = INSTRUMENT_ROWS;
export const RECON_NOTE: readonly ReconNoteRow[] = RECON_NOTE_ROWS;
