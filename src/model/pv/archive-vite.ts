// Vite plugin behind `virtual:pv-archive`: the module's default export is the URL of the archive JSON.
// `vite build` emits it as a hashed asset (kept out of the JS chunks); `vite` dev serves it from memory.
import type { Plugin } from 'vite';
import { ARCHIVE_ROOT, readArchive } from './archive-fs';

export const VIRTUAL_ID = 'virtual:pv-archive';
const RESOLVED = '\0' + VIRTUAL_ID;
export const DEV_PATH = '/@pv-archive.json';

export function pvArchive(root = ARCHIVE_ROOT): Plugin {
  let build = false, base = '/';
  let json: string | null = null;
  const source = () => (json ??= JSON.stringify(readArchive(root)));
  return {
    name: 'pv-archive',
    configResolved(c) { build = c.command === 'build'; base = c.base; },
    resolveId(id) { return id === VIRTUAL_ID ? RESOLVED : null; },
    load(id) {
      if (id !== RESOLVED) return null;
      if (!build) return `export default ${JSON.stringify(base.replace(/\/$/, '') + DEV_PATH)};`;
      const ref = this.emitFile({ type: 'asset', name: 'pv-archive.json', source: source() });
      return `export default import.meta.ROLLUP_FILE_URL_${ref};`;
    },
    configureServer(server) {
      server.middlewares.use(DEV_PATH, (_req, res) => {
        res.setHeader('content-type', 'application/json');
        res.end(source());
      });
    },
  };
}
