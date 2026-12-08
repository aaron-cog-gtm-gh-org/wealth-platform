import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { defineConfig } from 'vite';
import type { Plugin } from 'vite';
import react from '@vitejs/plugin-react';

const ARCHIVE = 'fixtures/legacy/archive';

/** `virtual:pv-archive`: every file of the legacy SWIFT archive fixture as one module (see specs/phase2-architecture.md). */
function pvArchive(): Plugin {
  const id = 'virtual:pv-archive', resolved = '\0' + id;
  const walk = (dir: string): string[] => readdirSync(dir).sort().flatMap(f => (statSync(join(dir, f)).isDirectory() ? walk(join(dir, f)) : [join(dir, f)]));
  return {
    name: 'pv-archive',
    resolveId: s => (s === id ? resolved : null),
    load(s) {
      if (s !== resolved) return null;
      const files = walk(ARCHIVE).filter(f => f.endsWith('.txt')).map(f => {
        this.addWatchFile(f);
        const path = relative(ARCHIVE, f).split('\\').join('/');
        return { path, name: path.slice(path.lastIndexOf('/') + 1), size: statSync(f).size, text: readFileSync(f, 'utf8') };
      });
      return `export default ${JSON.stringify(files)};`;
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
