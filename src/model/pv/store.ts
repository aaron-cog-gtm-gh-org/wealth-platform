/**
 * PvStore (phase2-architecture D1): the write seam for PV tables. RECON_NOTE is the seed JSON overlaid with
 * rows saved in the browser (`localStorage` key `pv.store.v1`); `ReconNoteData.GetNotes/SaveNote` semantics.
 * 006 adds `lastLogin`/`setLastLogin`.
 */
import { RECON_NOTE } from './seed';
import type { ReconNoteRow } from './seed';

export interface PvStore {
  /** Seed rows overlaid with saved rows for (ACCT_ID, STMT_DT = yyyyMMdd). */
  reconNotes(acctId: number, stmtYmd: string): ReconNoteRow[];
  /** SaveNote: UPDATE the row with the same key (ISIN compared as CHAR(12), case-insensitive), else INSERT. */
  saveReconNote(row: Omit<ReconNoteRow, 'UPDATED_DT'>, now: Date): void;
}

export const STORE_KEY = 'pv.store.v1';

export type KeyValueStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
interface Saved { reconNotes: ReconNoteRow[] }

/** yyyyMMdd → the seed's DATETIME form `yyyy-MM-dd`. */
export const sqlDate = (ymd: string) => `${ymd.slice(0, 4)}-${ymd.slice(4, 6)}-${ymd.slice(6, 8)}`;
const pad = (n: number) => String(n).padStart(2, '0');
/** GETDATE() as the seed stores DATETIME values: local `yyyy-MM-dd HH:mm`. */
export const sqlDateTime = (d: Date) => `${String(d.getFullYear()).padStart(4, '0')}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
/** Primary key (ACCT_ID, ISIN, STMT_DT) under SQL Server's CHAR padding and case-insensitive collation. */
const noteKey = (r: Pick<ReconNoteRow, 'ACCT_ID' | 'ISIN' | 'STMT_DT'>) => `${r.ACCT_ID}|${r.STMT_DT.slice(0, 10)}|${r.ISIN.replace(/ +$/, '').toUpperCase()}`;

export function createStore(storage: KeyValueStorage | null, seed: readonly ReconNoteRow[] = RECON_NOTE): PvStore & { reset(): void } {
  let memory: Saved = { reconNotes: [] };
  const read = (): Saved => {
    if (!storage) return memory;
    try {
      const v = JSON.parse(storage.getItem(STORE_KEY) ?? 'null') as Partial<Saved> | null;
      return { reconNotes: Array.isArray(v?.reconNotes) ? v.reconNotes : [] };
    } catch {
      return { reconNotes: [] };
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
      write({ reconNotes: [...s.reconNotes.filter(r => noteKey(r) !== key), next] });
    },
    reset() { memory = { reconNotes: [] }; storage?.removeItem(STORE_KEY); },
  };
}

let browser: ReturnType<typeof createStore> | null = null;
/** The Phase 2 store: seed JSON overlaid with `localStorage` (memory only where there is none). */
export const browserStore = () => (browser ??= createStore(typeof localStorage === 'undefined' ? null : localStorage));
/** Clears saved rows (tests, and before every Stage C flow). */
export const resetStore = () => browserStore().reset();
