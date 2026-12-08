// Parity with legacy MessageBrowser.aspx: every MessageBrowser case of fixtures/legacy/golden/baseline.json
// and every step of fixtures/legacy/golden/message-browser.json (capture-message-browser.mjs) is reproduced
// from the archive fixture, and every one of the 6,044 files is listed and shown byte for byte.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { ARCHIVE_ROOT, INITIAL_MESSAGE_STATE, MESSAGE_ROLES, buildMessageBrowserPage, listMessages, loadMessages, pageMessages } from './messageBrowser';
import type { TypeValue } from './messageBrowser';
import { archiveFiles, legacyView, normaliseLegacy, pagerOffers, readArchive, replay, view } from './messageBrowser.testkit';
import type { Step } from './messageBrowser.testkit';
import type { MessageBrowserState } from './messageBrowser';

const json = (p: string) => JSON.parse(readFileSync(p, 'utf8'));
type Page = { labels: Record<string, string> } & Record<string, unknown>;
const baseline: { cases: { slice: string; id: string; steps: string; status: number; location: string | null; page: Page | null }[] } = json('fixtures/legacy/golden/baseline.json');
const golden: { cases: { id: string; steps: Step[]; pages: (Page | { status: number; location: string })[] }[] } = json('fixtures/legacy/golden/message-browser.json');

/** Baseline step text → the requests capture-baseline.mjs made. */
function baselineSteps(steps: string, id: string): Step[] {
  let m;
  if ((m = /^GET MessageBrowser\.aspx(?:\?(.*))?$/.exec(steps))) return [{ get: id.startsWith('browser-file-') ? `file=${encodeURIComponent(m[1].slice(5))}` : m[1] ?? '' }];
  if ((m = /^MessageBrowser Type=(\w+) Date=(.*) Safe=(.*) \+ List$/.exec(steps))) return [{ get: '' }, { list: { type: m[1] === 'All' ? '' : (m[1] as 'MT535' | 'MT54x'), date: m[2], safe: m[3] } }];
  if (steps === 'MessageBrowser All + List then pager Page$3') return [{ get: '' }, { list: { type: '', date: '', safe: '' } }, { page: 3 }];
  throw new Error('unknown baseline step ' + steps);
}

const browserCases = baseline.cases.filter(c => c.slice === '005');
test('baseline has the 26 MessageBrowser cases', () => assert.equal(browserCases.length, 26));
for (const c of browserCases) {
  test(`baseline ${c.id}`, () => {
    let st: MessageBrowserState = INITIAL_MESSAGE_STATE;
    for (const s of baselineSteps(c.steps, c.id)) st = replay(st, s);
    assert.equal(c.status, 200);
    assert.deepEqual(view(st), normaliseLegacy(c.page!));
  });
}

test('baseline role gates: OPS and ADMIN see the page, ADVISER is sent to ClientSearch.aspx?err=1', () => {
  const roles = Object.fromEntries(baseline.cases.filter(c => /^role-\w+-messagebrowser$/.test(c.id)).map(c => [c.id.split('-')[1].toUpperCase(), c]));
  assert.deepEqual(Object.keys(roles).sort(), ['ADMIN', 'ADVISER', 'OPS']);
  for (const [role, c] of Object.entries(roles)) {
    assert.equal(MESSAGE_ROLES.includes(role as never), c.status === 200, role);
    if (c.status === 200) assert.deepEqual(view(INITIAL_MESSAGE_STATE), normaliseLegacy(c.page!));
    else assert.equal(c.location, '/ClientSearch.aspx?err=1');
  }
});

test(`golden capture: ${golden.cases.length} cases`, () => assert.ok(golden.cases.length >= 100));
for (const c of golden.cases) {
  test(`golden ${c.id}`, () => {
    let st: MessageBrowserState = INITIAL_MESSAGE_STATE;
    c.steps.forEach((s, i) => {
      const legacy = c.pages[i];
      if ('status' in legacy && legacy.status !== 200) {
        // legacy event validation rejects a Page$n the pager did not render; modern cannot issue it
        assert.ok('page' in s && !pagerOffers(buildMessageBrowserPage(archiveFiles(), st), s.page), `step ${i}`);
        return;
      }
      st = replay(st, s);
      assert.deepEqual(view(st), normaliseLegacy(legacy as Page), `step ${i}: ${JSON.stringify(s)}`);
    });
  });
}

test('every archive file is indexed once, in ordinal full-path order, MT535 before MT54x', () => {
  const src = readArchive(), files = archiveFiles();
  assert.equal(files.length, 6044);
  assert.equal(files.filter(f => f.msgType === 'MT535').length, 3073);
  assert.equal(files.filter(f => f.msgType === 'MT54x').length, 2971);
  assert.deepEqual(files.map(f => f.path), src.map(f => f.path).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)));
  assert.equal(new Set(files.map(f => f.fileName)).size, files.length);
});

test('listing All pages through all 6,044 files, 50 per page, in index order', () => {
  const files = archiveFiles();
  let st = listMessages(files, INITIAL_MESSAGE_STATE, { type: '', date: '', safe: '' });
  const seen: string[] = [];
  for (let p = 1; ; p++) {
    const page = buildMessageBrowserPage(files, { ...st, msgPage: p });
    assert.equal(page.grid!.page, Math.min(p, 121));
    if (page.grid!.page < p) break;
    seen.push(...page.grid!.rows.map(r => r.fileName));
    st = { ...st, msgPage: p };
  }
  assert.deepEqual(seen, files.map(f => f.fileName));
});

test('?file= shows every archive file exactly as on disk, with its archive path', () => {
  const files = archiveFiles(), disk = new Map(readArchive().map(f => [f.name, f]));
  for (const f of files) {
    const p = buildMessageBrowserPage(files, loadMessages(files, `?screen=messages&file=${encodeURIComponent(f.fileName)}`));
    const d = disk.get(f.fileName)!;
    assert.equal(p.raw, readFileSync(`${ARCHIVE_ROOT}/${d.path}`, 'utf8'), f.fileName);
    assert.equal(Buffer.byteLength(p.raw), d.size);
    assert.equal(p.path, `${ARCHIVE_ROOT}/${d.path}`);
    assert.equal(p.note, '');
  }
});

// Full-archive replay against `capture-message-browser.mjs --full`: every page of All/MT535/MT54x, of every
// day folder × All/MT54x and of every safe code, and the ?file= view of every file (SHA-256 of the rows/raw).
const full: { lists: { list: { type: TypeValue; date: string; safe: string }; rows: number; pages: string[] }[]; files: { name: string; lblMsg: string; lblPath: string; rawSha256: string; rawLength: number }[] } =
  json('fixtures/legacy/golden/message-browser-full.json');
const sha = (x: unknown) => createHash('sha256').update(typeof x === 'string' ? x : JSON.stringify(x)).digest('hex');

test(`full replay: ${full.lists.length} lists, every page identical to MessageBrowser.aspx`, () => {
  const files = archiveFiles(), bad: string[] = [];
  let pages = 0, rows = 0;
  for (const l of full.lists) {
    let st = listMessages(files, INITIAL_MESSAGE_STATE, l.list);
    const modern: string[] = [];
    for (let i = 0; i < Math.max(l.pages.length, buildMessageBrowserPage(files, st).grid?.pageCount ?? 1); i++) {
      if (i) st = pageMessages(files, st, l.list, i + 1);
      const v = legacyView(buildMessageBrowserPage(files, st));
      modern.push(sha(v.grids.gv?.rows ?? null));
      rows += v.grids.gv?.rows.filter(Array.isArray).length ?? 0;
    }
    pages += modern.length;
    if (modern.join() !== l.pages.join()) bad.push(JSON.stringify(l.list));
  }
  assert.deepEqual(bad, []);
  assert.equal(rows, full.lists.reduce((n, l) => n + l.rows, 0));
  assert.ok(pages >= 700 && rows > 27000, `${pages} pages, ${rows} rows`);
});

test(`full replay: ?file= for all ${full.files.length} files identical to MessageBrowser.aspx`, () => {
  const files = archiveFiles(), bad: string[] = [];
  assert.deepEqual(full.files.map(f => f.name).sort(), files.map(f => f.fileName).sort());
  for (const f of full.files) {
    const p = buildMessageBrowserPage(files, loadMessages(files, `?file=${encodeURIComponent(f.name)}`)), raw = p.raw.trim();
    const modern = { name: f.name, lblMsg: p.note, lblPath: p.path.replace(ARCHIVE_ROOT + '/', 'archive/'), rawSha256: sha(raw), rawLength: raw.length };
    if (JSON.stringify(modern) !== JSON.stringify(f)) bad.push(f.name);
  }
  assert.deepEqual(bad, []);
});
