// Node side of the shared archive loader: reads fixtures/legacy/archive/ into a LegacyArchive.
// Used by the tests and, through archive-vite.ts, to build the bundle's archive asset.
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import type { ArchiveFile, LegacyArchive } from './archive';

export const ARCHIVE_ROOT = 'fixtures/legacy/archive';

const ordinal = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const txtFiles = (dir: string): ArchiveFile[] =>
  readdirSync(dir).filter(n => n.endsWith('.txt') && statSync(join(dir, n)).isFile()).sort(ordinal)
    .map(name => ({ name, text: readFileSync(join(dir, name), 'latin1') }));

export function readArchive(root = ARCHIVE_ROOT): LegacyArchive {
  const d535 = join(root, 'mt535'), d54x = join(root, 'mt54x');
  return {
    mt535: existsSync(d535) ? txtFiles(d535) : [],
    mt54x: existsSync(d54x)
      ? readdirSync(d54x).filter(n => statSync(join(d54x, n)).isDirectory()).sort(ordinal).map(day => ({ day, files: txtFiles(join(d54x, day)) }))
      : [],
  };
}
