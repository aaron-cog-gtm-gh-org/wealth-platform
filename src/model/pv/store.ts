// PvStore: the two tables the legacy app writes (APP_USER.LAST_LOGIN_DT, RECON_NOTE), read and written through
// one interface so a server API can replace the browser implementation without touching the ports.
// The localStorage implementation keeps only what was written; reads overlay it on the seed rows.
// Browser-local state: a functional port, not a security boundary (WP-101 plan, Risks).
import { SEED } from './seed';
import type { AppUserRow, PvSeed, ReconNoteRow } from './seed';
import { sqlDateTime, sqlDateTimeOf } from './sql';

export interface PvStore {
  /** APP_USER rows (seed order) with LAST_LOGIN_DT as last written. */
  appUsers(): AppUserRow[];
  /** usp_SetLastLogin: UPDATE APP_USER SET LAST_LOGIN_DT = GETDATE() WHERE USER_ID = @UserId (`now` is GETDATE()). */
  setLastLogin(userId: number, now: Date): void;
  /** RECON_NOTE rows: seed rows (updated in place) then inserted rows in insert order. */
  reconNotes(): ReconNoteRow[];
  /**
   * ReconNoteData.SaveNote: UPDATE ... WHERE ACCT_ID, ISIN, STMT_DT match (SQL_Latin1_General_CP1_CI_AS: case- and
   * trailing-space-insensitive ISIN), else INSERT. `stmtDt` is a DATETIME (see ./sql.ts); `now` is GETDATE().
   * Throws like SQL Server when a value is longer than its column.
   */
  saveReconNote(acctId: number, isin: string, stmtDt: string, status: string, note: string | null, userName: string, now: Date): void;
}

export interface StorageLike { getItem(key: string): string | null; setItem(key: string, value: string): void }

export const STORE_KEYS = { lastLogin: 'pv.store.v1.lastLogin', reconNotes: 'pv.store.v1.reconNotes' } as const;

/** In-memory StorageLike for tests and non-browser callers. */
export function memoryStorage(init: Record<string, string> = {}): StorageLike & { data: Record<string, string> } {
  const data = { ...init };
  return { data, getItem: k => (Object.prototype.hasOwnProperty.call(data, k) ? data[k] : null), setItem: (k, v) => { data[k] = v; } };
}

function fit(column: string, length: number, value: string): string {
  if (value.replace(/ +$/, '').length > length) throw new Error(`String or binary data would be truncated (RECON_NOTE.${column}).`);
  return value.slice(0, length);
}

const noteKey = (acctId: number, isin: string, stmtDt: string) => `${acctId}|${isin.replace(/ +$/, '').toUpperCase()}|${sqlDateTime(stmtDt)}`;
const rowKey = (r: ReconNoteRow) => noteKey(r.ACCT_ID, r.ISIN, r.STMT_DT);

const isString = (v: unknown) => typeof v === 'string';
const isNullableString = (v: unknown) => v === null || typeof v === 'string';
const isNoteRow = (r: unknown): r is ReconNoteRow => {
  if (typeof r !== 'object' || r === null) return false;
  const x = r as ReconNoteRow;
  return Number.isInteger(x.ACCT_ID) && isString(x.ISIN) && isString(x.STMT_DT) && isString(x.STATUS_CD)
    && isNullableString(x.NOTE_TXT) && isNullableString(x.UPDATED_BY) && isNullableString(x.UPDATED_DT);
};

function read<T>(storage: StorageLike, key: string, valid: (v: unknown) => v is T, empty: T): T {
  try {
    const v: unknown = JSON.parse(storage.getItem(key) ?? 'null');
    return valid(v) ? v : empty;
  } catch {
    return empty;
  }
}
const isLoginMap = (v: unknown): v is Record<string, string> =>
  typeof v === 'object' && v !== null && !Array.isArray(v) && Object.values(v).every(isString);
const isNoteList = (v: unknown): v is ReconNoteRow[] => Array.isArray(v) && v.every(isNoteRow);

export function createLocalStorageStore(
  seed: Pick<PvSeed, 'APP_USER' | 'RECON_NOTE'> = SEED,
  storage: StorageLike = window.localStorage,
): PvStore {
  const logins = () => read(storage, STORE_KEYS.lastLogin, isLoginMap, {});
  const written = () => read(storage, STORE_KEYS.reconNotes, isNoteList, []);
  const reconNotes = () => {
    const rows = seed.RECON_NOTE.map(r => ({ ...r }));
    for (const w of written()) {
      const at = rows.findIndex(r => rowKey(r) === rowKey(w));
      if (at >= 0) rows[at] = { ...w }; else rows.push({ ...w });
    }
    return rows;
  };
  return {
    appUsers: () => {
      const l = logins();
      return seed.APP_USER.map(u => ({ ...u, LAST_LOGIN_DT: Object.prototype.hasOwnProperty.call(l, String(u.USER_ID)) ? l[u.USER_ID] : u.LAST_LOGIN_DT }));
    },
    setLastLogin(userId, now) {
      if (!seed.APP_USER.some(u => u.USER_ID === userId)) return;
      storage.setItem(STORE_KEYS.lastLogin, JSON.stringify({ ...logins(), [userId]: sqlDateTimeOf(now) }));
    },
    reconNotes,
    saveReconNote(acctId, isin, stmtDt, status, note, userName, now) {
      const set = { STATUS_CD: fit('STATUS_CD', 10, status), NOTE_TXT: note === null ? null : fit('NOTE_TXT', 500, note), UPDATED_BY: fit('UPDATED_BY', 20, userName), UPDATED_DT: sqlDateTimeOf(now) };
      const key = noteKey(acctId, isin, stmtDt);
      const current = reconNotes().find(r => rowKey(r) === key);
      const row: ReconNoteRow = current
        ? { ...current, ...set }
        : { ACCT_ID: acctId, ISIN: fit('ISIN', 12, isin).padEnd(12), STMT_DT: sqlDateTime(stmtDt), ...set };
      const rows = written().filter(r => rowKey(r) !== key);
      storage.setItem(STORE_KEYS.reconNotes, JSON.stringify([...rows, row]));
    },
  };
}
