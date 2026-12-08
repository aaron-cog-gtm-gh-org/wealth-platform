/**
 * TypeScript port of legacy PV.Core ArchiveIndex.Build/Reload as the Admin page sees it (slice 007): the MT535
 * statements via Phase 1 `buildArchiveIndex` and the MT54x day folders via slice 003 `buildConfirmIndex`, with
 * the file and parse-error counters, the archive root, LoadedAt and the Stopwatch load time. The clock is
 * injected so tests can pin it.
 */
import { buildArchiveIndex } from '../mt535';
import type { ArchiveIndex } from '../mt535';
import { buildConfirmIndex } from './mt54x';
import type { ConfirmIndex } from './mt54x';

/** One archive file, `path` relative to the archive root (`mt535/…`, `mt54x/<yyyyMMdd>/…`), as `virtual:pv-archive` gives it. */
export interface PvArchiveFile { path: string; text: string }

export interface PvClock { now: () => Date; ms: () => number }
export const systemClock: PvClock = { now: () => new Date(), ms: () => (typeof performance !== 'undefined' ? performance.now() : Date.now()) };

export interface PvArchiveIndex {
  root: string;
  statements: ArchiveIndex;
  confirms: ConfirmIndex;
  mt535Count: number;
  mt54xCount: number;
  parseErrors: number;
  loadedAt: Date;
  loadMs: number;
}

/** `Directory.GetFiles(root/mt535, "*.txt")`: files directly in `mt535/`, not in subfolders. */
const isMt535 = (p: string) => /^mt535\/[^/]+\.txt$/i.test(p);

/** ArchiveIndex.Build(root) */
export function buildPvArchiveIndex(files: readonly PvArchiveFile[], root: string, clock: PvClock = systemClock): PvArchiveIndex {
  const t0 = clock.ms();
  const statements = buildArchiveIndex(files.filter(f => isMt535(f.path)).map(f => ({ name: f.path.slice('mt535/'.length), text: f.text })));
  const confirms = buildConfirmIndex(files.filter(f => f.path.startsWith('mt54x/')));
  const loadedAt = clock.now();
  return {
    root, statements, confirms,
    mt535Count: statements.mt535Count,
    mt54xCount: confirms.mt54xCount,
    parseErrors: statements.parseErrors.length + confirms.parseErrors.length,
    loadedAt,
    loadMs: Math.max(0, Math.floor(clock.ms() - t0)),
  };
}

export interface ArchiveStats {
  root: string;
  mt535Count: number;
  mt54xCount: number;
  /** MT535 files that parsed (resends counted separately): sum of every account/date list. */
  statements: number;
  /** MT54x files that parsed: sum of every day folder. */
  confirmations: number;
  parseErrors: number;
  loadedAt: Date;
  loadMs: number;
}

/** Admin.BindStats counters over ArchiveIndex.Current. */
export function archiveStats(idx: PvArchiveIndex): ArchiveStats {
  let statements = 0, confirmations = 0;
  for (const byDate of idx.statements.statements.values()) for (const day of byDate.values()) statements += day.length;
  for (const confs of idx.confirms.folders.values()) confirmations += confs.length;
  return { root: idx.root, mt535Count: idx.mt535Count, mt54xCount: idx.mt54xCount, statements, confirmations, parseErrors: idx.parseErrors, loadedAt: idx.loadedAt, loadMs: idx.loadMs };
}
