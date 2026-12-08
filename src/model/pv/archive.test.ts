import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import type { Plugin, ResolvedConfig, ViteDevServer } from 'vite';
import { fetchArchive, isLegacyArchive } from './archive';
import type { LegacyArchive } from './archive';
import { readArchive } from './archive-fs';
import { DEV_PATH, VIRTUAL_ID, pvArchive } from './archive-vite';
import { custodyIndex, loadCustodyArchive } from '../custody';

const tree = () => {
  const root = mkdtempSync(join(tmpdir(), 'pv-archive-'));
  mkdirSync(join(root, 'mt535'));
  mkdirSync(join(root, 'mt54x/20260421'), { recursive: true });
  mkdirSync(join(root, 'mt54x/20260420'));
  writeFileSync(join(root, 'mt535/B.txt'), Buffer.from('{1:F01}\r\n:20C::SEME//\xa3B\r\n', 'latin1'));
  writeFileSync(join(root, 'mt535/A.txt'), 'a\r\n');
  writeFileSync(join(root, 'mt535/notes.md'), 'not archive');
  mkdirSync(join(root, 'mt535/sub.txt'));
  writeFileSync(join(root, 'mt54x/20260421/MT545_2.txt'), 'c');
  writeFileSync(join(root, 'mt54x/20260421/MT541_9.txt'), 'b');
  writeFileSync(join(root, 'mt54x/stray.txt'), 'x');
  return root;
};

test('readArchive: *.txt files in ordinal order, latin1 with CRLF kept, MT54x grouped by day directory', () => {
  const a = readArchive(tree());
  assert.deepEqual(a.mt535.map(f => f.name), ['A.txt', 'B.txt']);
  assert.equal(a.mt535[1].text, '{1:F01}\r\n:20C::SEME//£B\r\n');
  assert.deepEqual(a.mt54x.map(d => [d.day, d.files.map(f => f.name)]), [['20260420', []], ['20260421', ['MT541_9.txt', 'MT545_2.txt']]]);
});

test('readArchive: missing message-type directories read as empty', () => {
  assert.deepEqual(readArchive(mkdtempSync(join(tmpdir(), 'pv-empty-'))), { mt535: [], mt54x: [] });
});

test('fixture archive is the whole legacy archive, byte for byte (3,073 MT535, 2,971 MT54x in 122 days)', () => {
  const a = readArchive();
  const h = createHash('sha256');
  for (const f of a.mt535) h.update(`mt535/${f.name}\0`).update(Buffer.from(f.text, 'latin1'));
  for (const d of a.mt54x) for (const f of d.files) h.update(`mt54x/${d.day}/${f.name}\0`).update(Buffer.from(f.text, 'latin1'));
  assert.deepEqual([a.mt535.length, a.mt54x.length, a.mt54x.reduce((n, d) => n + d.files.length, 0)], [3073, 122, 2971]);
  assert.equal(h.digest('hex'), 'c0ff2decd424a3d79f1980f7d022798cfced2212e62f730578f3c7d35e035f2e');
});

test('isLegacyArchive accepts the archive shape only', () => {
  assert.equal(isLegacyArchive({ mt535: [{ name: 'a', text: '' }], mt54x: [{ day: 'd', files: [] }] }), true);
  for (const bad of [null, 'x', {}, { mt535: [], mt54x: {} }, { mt535: [{ name: 1, text: '' }], mt54x: [] }, { mt535: [], mt54x: [null] }, { mt535: [], mt54x: [{ day: 'd', files: [{ name: 'a' }] }] }])
    assert.equal(isLegacyArchive(bad), false, JSON.stringify(bad));
});

const respond = (status: number, body: unknown) => (async () => new Response(JSON.stringify(body), { status })) as typeof fetch;

test('fetchArchive returns the validated archive and rejects HTTP errors and bad bodies', async () => {
  const a: LegacyArchive = { mt535: [{ name: 'A.txt', text: 'x' }], mt54x: [] };
  let asked = '';
  assert.deepEqual(await fetchArchive('/a.json', (async (u: string) => { asked = u; return new Response(JSON.stringify(a)); }) as typeof fetch), a);
  assert.equal(asked, '/a.json');
  await assert.rejects(fetchArchive('/a.json', respond(404, {})), /HTTP 404/);
  await assert.rejects(fetchArchive('/a.json', respond(200, { mt535: 'no' })), /unexpected shape/);
});

type Hook = (this: unknown, ...a: unknown[]) => unknown;
const hook = (p: Plugin, name: keyof Plugin) => p[name] as unknown as Hook;

test('pvArchive: virtual module is the asset URL in a build and the dev path when serving', () => {
  const root = tree();
  const built = pvArchive(root);
  hook(built, 'configResolved').call(null, { command: 'build', base: '/' } as ResolvedConfig);
  const resolved = hook(built, 'resolveId').call(null, VIRTUAL_ID) as string;
  assert.equal(hook(built, 'resolveId').call(null, './other'), null);
  const emitted: { type: string; name: string; source: string }[] = [];
  const code = hook(built, 'load').call({ emitFile: (f: (typeof emitted)[0]) => { emitted.push(f); return 'ref1'; } }, resolved);
  assert.equal(code, 'export default import.meta.ROLLUP_FILE_URL_ref1;');
  assert.equal(emitted[0].name, 'pv-archive.json');
  assert.deepEqual(JSON.parse(emitted[0].source), readArchive(root));
  assert.equal(hook(built, 'load').call(null, 'other'), null);

  const served = pvArchive(root);
  hook(served, 'configResolved').call(null, { command: 'serve', base: '/app/' } as ResolvedConfig);
  assert.equal(hook(served, 'load').call(null, resolved), `export default "/app${DEV_PATH}";`);
});

test('pvArchive dev middleware serves the archive JSON', () => {
  const root = tree();
  const p = pvArchive(root);
  let path = '', handler: ((req: unknown, res: unknown) => void) | null = null;
  hook(p, 'configureServer').call(null, { middlewares: { use: (at: string, h: typeof handler) => { path = at; handler = h; } } } as unknown as ViteDevServer);
  const headers: Record<string, string> = {};
  let body = '';
  handler!({}, { setHeader: (k: string, v: string) => { headers[k] = v; }, end: (b: string) => { body = b; } });
  assert.equal(path, DEV_PATH);
  assert.equal(headers['content-type'], 'application/json');
  assert.deepEqual(JSON.parse(body), readArchive(root));
});

test('custody index: unavailable until loaded, a failed load is retried, then indexed once', async () => {
  assert.throws(() => custodyIndex(), /not loaded/);
  await assert.rejects(loadCustodyArchive(async () => { throw new Error('offline'); }), /offline/);
  let calls = 0;
  const load = async () => { calls++; return readArchive(); };
  const idx = await loadCustodyArchive(load);
  assert.equal(await loadCustodyArchive(load), idx);
  assert.equal(custodyIndex(), idx);
  assert.deepEqual([calls, idx.mt535Count, idx.parseErrors.length], [1, 3073, 0]);
});
