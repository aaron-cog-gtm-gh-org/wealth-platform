import assert from 'node:assert/strict';
import test from 'node:test';
import { INITIAL_MESSAGE_STATE, MSG, PAGE_SIZE, buildMessageBrowserPage, listArchiveFiles, listMessages, loadMessages, pageMessages, pagerItems, requestParam, showArchiveFile } from './messageBrowser';
import { archiveFiles } from './messageBrowser.testkit';

const files = archiveFiles();
const names = (form: Parameters<typeof listArchiveFiles>[1]) => listArchiveFiles(files, form)!.rows.map(r => r.fileName);
const page = (search: string) => buildMessageBrowserPage(files, loadMessages(files, search));

test('FR-001 archive: 6,044 files (3,073 MT535 + 2,971 MT54x), sizes are bytes on disk', () => {
  assert.equal(files.length, 6044);
  const f = files.find(x => x.fileName === 'MT535_10024_20260417_001.txt')!;
  assert.deepEqual([f.msgType, f.date, f.safeCode, f.size], ['MT535', 20260417, '10024', 260]);
  assert.ok(files.every(x => x.size === Buffer.byteLength(x.text)));
});

test('FR-002 type filter: All, MT535, MT54x', () => {
  assert.equal(names({ type: '', date: '', safe: '' }).length, 6044);
  assert.equal(names({ type: 'MT535', date: '', safe: '' }).length, 3073);
  assert.equal(names({ type: 'MT54x', date: '', safe: '' }).length, 2971);
});

test('FR-002 date filter: exact dd/MM/yyyy against the file-name date; malformed → message, nothing rebound', () => {
  assert.equal(names({ type: '', date: '15/07/2026', safe: '' }).length, 24);
  assert.deepEqual(names({ type: 'MT535', date: '15/07/2026', safe: '' }), []);
  assert.equal(listArchiveFiles(files, { type: '', date: '15/7/2026', safe: '' }), null);
  const listed = listMessages(files, INITIAL_MESSAGE_STATE, { type: '', date: '', safe: '' });
  const bad = listMessages(files, { ...listed, msgPage: 3 }, { type: 'MT54x', date: 'bad', safe: '' });
  assert.equal(bad.msgNote, MSG.badDate);
  assert.deepEqual([bad.msgList, bad.msgPage], [listed.msgList, 3]);
});

test('FR-002 safe filter: Trim then TrimStart(\'0\') on both sides, exact match', () => {
  const a = names({ type: '', date: '', safe: '16558' });
  assert.ok(a.length > 0 && a.every(n => n.split('_')[1] === '16558'));
  assert.deepEqual(names({ type: '', date: '', safe: ' 0016558\t' }), a);
  assert.deepEqual(names({ type: '', date: '', safe: '1655' }), []);
  assert.equal(names({ type: '', date: '', safe: '0000' }).length, 6044);
  assert.equal(listMessages(files, INITIAL_MESSAGE_STATE, { type: '', date: '', safe: 'zz' }).msgNote, MSG.noMatch);
});

test('FR-002 paging: 50 per page, PageIndex kept and clamped on relist, pager blocks of ten', () => {
  let st = listMessages(files, INITIAL_MESSAGE_STATE, { type: '', date: '', safe: '' });
  st = pageMessages(files, st, { type: '', date: '', safe: '' }, 3);
  const p = buildMessageBrowserPage(files, st).grid!;
  assert.deepEqual([p.rows.length, p.rows[0].fileName, p.page, p.pageCount], [PAGE_SIZE, 'MT535_10314_20260918_001.txt', 3, 121]);
  assert.equal(listMessages(files, st, { type: '', date: '', safe: '16558' }).msgPage, 2);
  assert.deepEqual(pagerItems(1, 1), null);
  assert.deepEqual(pagerItems(11, 121)!.map(i => i.label), ['...', '11', '12', '13', '14', '15', '16', '17', '18', '19', '20', '...']);
  assert.deepEqual(pagerItems(121, 121)!.map(i => i.label), ['...', '112', '113', '114', '115', '116', '117', '118', '119', '120', '121']);
  assert.deepEqual(pagerItems(121, 121)![0].page, 111);
});

test('FR-003 ShowFile: exact index name only; traversal, case, blanks and unknown names are not found', () => {
  const ok = showArchiveFile(files, 'MT545_10049_20260715_001.txt');
  assert.deepEqual([ok.note, ok.path, ok.raw.length], ['', 'fixtures/legacy/archive/mt54x/20260715/MT545_10049_20260715_001.txt', 609]);
  assert.equal(showArchiveFile(files, 'MT535_16558_20261009_001.txt').raw.length, 3508);
  for (const bad of ['', 'nope.txt', '../../Web.config', '..\\..\\Web.config', 'mt54x/20260715/MT545_10049_20260715_001.txt', 'mt545_10049_20260715_001.txt', ' MT545_10049_20260715_001.txt', 'MT535_16558_20261009_001'])
    assert.deepEqual(showArchiveFile(files, bad), { note: MSG.notFound, path: '', raw: '' }, bad);
});

test('FR-003 raw text is kept verbatim (the screen renders it as text, never HTML)', () => {
  const p = page('?file=MT535_16558_20261009_001.txt');
  assert.ok(p.raw.startsWith('{1:') && p.raw.includes(':16R:GENL'));
  assert.equal(p.note, '');
  assert.equal(p.grid, null);
});

test('FR-004 query string: type=535|54x, date fills the box and lists, file wins, keys case-insensitive', () => {
  assert.equal(page('').grid, null);
  assert.equal(page('?type=535').grid!.total, 3073);
  assert.equal(page('?type=54x').grid!.total, 2971);
  assert.equal(page('?type=xyz').grid!.total, 6044);
  assert.deepEqual([page('').form.type, page('?type=xyz').form.type, page('?type=535').form.type], [null, '', 'MT535']);
  assert.deepEqual([page('?date=15/07/2026').form.date, page('?date=15/07/2026').grid!.total], ['15/07/2026', 24]);
  assert.equal(page('?date=bad').note, MSG.badDate);
  assert.equal(page('?safe=16558').grid, null);
  assert.equal(page('?type=535&file=MT545_10049_20260715_001.txt').grid, null);
  assert.equal(page('?file').note, '');
  assert.equal(page('?file=').note, MSG.notFound);
  assert.equal(requestParam('?TYPE=535&type=54x', 'type'), '535,54x');
  assert.equal(page('?FILE=MT535_16558_20261009_001.txt').raw.length, 3508);
});

test('FR-005 path label: archive root + relative path', () => {
  assert.equal(page('?file=MT535_16558_20261009_001.txt').path, 'fixtures/legacy/archive/mt535/MT535_16558_20261009_001.txt');
});
