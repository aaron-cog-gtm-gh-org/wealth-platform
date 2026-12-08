// Browser side of the shared archive loader: fetches the asset built by archive-vite.ts.
import archiveUrl from 'virtual:pv-archive';
import { fetchArchive } from './archive';
import type { LegacyArchive } from './archive';

let archive: Promise<LegacyArchive> | null = null;
/** The archive, fetched once per page load (retried on the next call after a failure). */
export const loadBundledArchive = () => (archive ??= fetchArchive(archiveUrl).catch(e => { archive = null; throw e; }));
