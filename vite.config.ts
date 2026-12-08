import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { defineConfig } from 'vite';
import type { Plugin } from 'vite';
import react from '@vitejs/plugin-react';

const ARCHIVE = 'fixtures/legacy/archive';

/** `virtual:pv-archive`: every file of the legacy SWIFT archive fixture as one module (see specs/phase2-architecture.md). */
function pvArchive(): Plugin {
  const id = 'virtual:pv-archive', resolved = '\0' + id, url = '/@pv-archive.json';
  const walk = (dir: string): string[] => readdirSync(dir).sort().flatMap(f => (statSync(join(dir, f)).isDirectory() ? walk(join(dir, f)) : [join(dir, f)]));
  const files = () => walk(ARCHIVE).filter(f => f.endsWith('.txt')).map(f => {
    const path = relative(ARCHIVE, f).split('\\').join('/');
    return { file: f, path, name: path.slice(path.lastIndexOf('/') + 1), size: statSync(f).size, text: readFileSync(f, 'utf8') };
  });
  const json = (rows: ReturnType<typeof files>) => JSON.stringify(rows.map(({ file: _, ...row }) => row));
  // The dev server runs out of heap transforming a ~60 MB module, so in dev the browser fetches the archive as JSON instead.
  let dev = false;
  return {
    name: 'pv-archive',
    configResolved: c => { dev = c.command === 'serve' && !process.env.VITEST; },
    configureServer: server => {
      server.middlewares.use(url, (_req, res) => { res.setHeader('Content-Type', 'application/json'); res.end(json(files())); });
    },
    resolveId: s => (s === id ? resolved : null),
    load(s) {
      if (s !== resolved) return null;
      if (dev) return `export default await (await fetch(${JSON.stringify(url)})).json();`;
      const rows = files();
      rows.forEach(r => this.addWatchFile(r.file));
      return `export default JSON.parse(${JSON.stringify(json(rows))});`;
    },
  };
}

export default defineConfig({
  plugins: [react(), pvArchive()],
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
    proxy: { '/api': `http://127.0.0.1:${process.env.API_PORT ?? 3001}` },
  },
});
