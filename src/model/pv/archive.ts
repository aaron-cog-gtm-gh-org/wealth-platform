// The legacy SWIFT archive (PV.Core ArchiveIndex input) as one value, shared by the bundle and the tests:
// the bundle fetches it lazily from the asset built by archive-vite.ts, tests read it with archive-fs.ts.
// Both produce the same LegacyArchive from fixtures/legacy/archive/, so every port sees identical input.
import type { ArchiveFile } from '../mt535';

export type { ArchiveFile };

/** One `mt54x/<day>` directory (legacy confirmation folder name, usually yyyyMMdd). */
export interface Mt54xDay { day: string; files: ArchiveFile[] }

/**
 * `mt535/*.txt` and `mt54x/<day>/*.txt`, file names without directories, text decoded as latin1
 * (CRLF kept). Days and files within each list are in ordinal name order.
 */
export interface LegacyArchive { mt535: ArchiveFile[]; mt54x: Mt54xDay[] }

const isFile = (f: unknown): f is ArchiveFile =>
  typeof f === 'object' && f !== null && typeof (f as ArchiveFile).name === 'string' && typeof (f as ArchiveFile).text === 'string';

export function isLegacyArchive(x: unknown): x is LegacyArchive {
  if (typeof x !== 'object' || x === null) return false;
  const a = x as LegacyArchive;
  return Array.isArray(a.mt535) && a.mt535.every(isFile) && Array.isArray(a.mt54x)
    && a.mt54x.every(d => typeof d === 'object' && d !== null && typeof d.day === 'string' && Array.isArray(d.files) && d.files.every(isFile));
}

/** Fetches and validates the archive JSON served at `url`. */
export async function fetchArchive(url: string, fetchImpl: typeof fetch = fetch): Promise<LegacyArchive> {
  const res = await fetchImpl(url);
  if (!res.ok) throw new Error(`legacy archive: HTTP ${res.status}`);
  const body: unknown = await res.json();
  if (!isLegacyArchive(body)) throw new Error('legacy archive: unexpected shape');
  return body;
}
