/**
 * PvStore (phase2-architecture D1): the write seam for PV tables. RECON_NOTE is the seed JSON overlaid with
 * rows saved in the browser (`localStorage` key `pv.store.v1`); `ReconNoteData.GetNotes/SaveNote` semantics.
 * 006: `APP_USER.LAST_LOGIN_DT`, the seed value overlaid with sign-ins made in this browser (`usp_SetLastLogin`).
 */
import { APP_USER, RECON_NOTE } from './seed';
import type { AppUserRow, ReconNoteRow } from './seed';

export interface PvStore {
  /** Seed rows overlaid with saved rows for (ACCT_ID, STMT_DT = yyyyMMdd). */
  reconNotes(acctId: number, stmtYmd: string): ReconNoteRow[];
  /** SaveNote: UPDATE the row with the same key (ISIN compared as CHAR(12), case-insensitive), else INSERT. */
  saveReconNote(row: Omit<ReconNoteRow, 'UPDATED_DT'>, now: Date): void;
  /** APP_USER.LAST_LOGIN_DT (`yyyy-MM-dd HH:mm:ss`), null if the user never signed in. */
  lastLogin(userId: number): string | null;
  /** usp_SetLastLogin: `LAST_LOGIN_DT = GETDATE()`. */
  setLastLogin(userId: number, now: Date): void;
}

export const STORE_KEY = 'pv.store.v1';

export type KeyValueStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
interface Saved { reconNotes: ReconNoteRow[]; lastLogin: Record<string, string> }
const EMPTY: Saved = { reconNotes: [], lastLogin: {} };

/** yyyyMMdd → the seed's DATETIME form `yyyy-MM-dd`. */
export const sqlDate = (ymd: string) => `${ymd.slice(0, 4)}-${ymd.slice(4, 6)}-${ymd.slice(6, 8)}`;
const pad = (n: number) => String(n).padStart(2, '0');
/** GETDATE() as the seed stores DATETIME values: local `yyyy-MM-dd HH:mm`. */
export const sqlDateTime = (d: Date) => `${String(d.getFullYear()).padStart(4, '0')}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
/** GETDATE() to the second, as `usp_SetLastLogin` stores LAST_LOGIN_DT: local `yyyy-MM-dd HH:mm:ss`. */
export const sqlDateTimeSec = (d: Date) => `${sqlDateTime(d)}:${pad(d.getSeconds())}`;
/** Primary key (ACCT_ID, ISIN, STMT_DT) under SQL Server's CHAR padding and case-insensitive collation. */
const noteKey = (r: Pick<ReconNoteRow, 'ACCT_ID' | 'ISIN' | 'STMT_DT'>) => `${r.ACCT_ID}|${r.STMT_DT.slice(0, 10)}|${r.ISIN.replace(/ +$/, '').toUpperCase()}`;

export function createStore(storage: KeyValueStorage | null, seed: readonly ReconNoteRow[] = RECON_NOTE, users: readonly AppUserRow[] = APP_USER): PvStore & { reset(): void } {
  let memory: Saved = EMPTY;
  const read = (): Saved => {
    if (!storage) return memory;
    try {
      const v = JSON.parse(storage.getItem(STORE_KEY) ?? 'null') as Partial<Saved> | null;
      const logins = v?.lastLogin && typeof v.lastLogin === 'object' && !Array.isArray(v.lastLogin) ? v.lastLogin : {};
      return { reconNotes: Array.isArray(v?.reconNotes) ? v.reconNotes : [], lastLogin: logins };
    } catch {
      return EMPTY;
    }
  };
  const write = (s: Saved) => { memory = s; storage?.setItem(STORE_KEY, JSON.stringify(s)); };
  const allNotes = (s: Saved) => {
    const saved = new Set(s.reconNotes.map(noteKey));
    return [...seed.filter(r => !saved.has(noteKey(r))), ...s.reconNotes];
  };
  return {
    reconNotes: (acctId, stmtYmd) => allNotes(read()).filter(r => r.ACCT_ID === acctId && r.STMT_DT.slice(0, 10) === sqlDate(stmtYmd)),
    saveReconNote(row, now) {
      const s = read(), key = noteKey(row);
      const existing = allNotes(s).find(r => noteKey(r) === key);
      const next: ReconNoteRow = existing
        ? { ...existing, STATUS_CD: row.STATUS_CD, NOTE_TXT: row.NOTE_TXT, UPDATED_BY: row.UPDATED_BY, UPDATED_DT: sqlDateTime(now) }
        : { ...row, UPDATED_DT: sqlDateTime(now) };
      write({ ...s, reconNotes: [...s.reconNotes.filter(r => noteKey(r) !== key), next] });
    },
    lastLogin(userId) {
      const saved = read().lastLogin[String(userId)];
      return typeof saved === 'string' ? saved : users.find(u => u.USER_ID === userId)?.LAST_LOGIN_DT ?? null;
    },
    setLastLogin(userId, now) {
      const s = read();
      write({ ...s, lastLogin: { ...s.lastLogin, [String(userId)]: sqlDateTimeSec(now) } });
    },
    reset() { memory = EMPTY; storage?.removeItem(STORE_KEY); },
  };
}

let browser: ReturnType<typeof createStore> | null = null;
/** The Phase 2 store: seed JSON overlaid with `localStorage` (memory only where there is none). */
export const browserStore = () => (browser ??= createStore(typeof localStorage === 'undefined' ? null : localStorage));
/** Clears saved rows (tests, and before every Stage C flow). */
export const resetStore = () => browserStore().reset();
