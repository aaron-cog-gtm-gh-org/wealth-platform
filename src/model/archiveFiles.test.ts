import assert from 'node:assert/strict';
import test from 'node:test';
import { MIN_DATE, buildArchiveFiles, dotnetTrim, fmtDt, makeEntry, parseYyyymmdd, trimStartZeros, tryParseUkDate } from './pv/archiveFiles';

const src = (path: string, size = 1, text = 'x') => ({ path, name: path.slice(path.lastIndexOf('/') + 1), size, text });

test('FR-001 MakeEntry: type from the folder, safe code and yyyyMMdd date from the name, size on disk', () => {
  assert.deepEqual(makeEntry(src('mt54x/20260715/MT545_10049_20260715_001.txt', 609, 'abc'), 'MT54x'),
    { path: 'mt54x/20260715/MT545_10049_20260715_001.txt', fileName: 'MT545_10049_20260715_001.txt', msgType: 'MT54x', date: 20260715, safeCode: '10049', size: 609, text: 'abc' });
});

test('FR-001 MakeEntry quirks: fewer than 3 parts → no safe code, unparsable date → DateTime.MinValue', () => {
  assert.deepEqual([makeEntry(src('mt535/README.txt'), 'MT535').safeCode, makeEntry(src('mt535/README.txt'), 'MT535').date], [null, MIN_DATE]);
  assert.equal(makeEntry(src('mt535/MT535_1_2026x_001.txt'), 'MT535').date, MIN_DATE);
  assert.equal(makeEntry(src('mt535/MT535_0016558_20261009_001.txt'), 'MT535').safeCode, '0016558');
  assert.equal(fmtDt(MIN_DATE), '01/01/0001');
});

test('FR-001 Build: only mt535/*.txt and mt54x/<day>/*.txt, ordinal full-path order', () => {
  const files = buildArchiveFiles([
    src('mt54x/20260716/MT545_1_20260716_001.txt'), src('mt535/b.txt'), src('mt535/B.txt'), src('mt54x/20260715/MT544_1_20260715_001.txt'),
    src('mt535/x/deep.txt'), src('mt54x/flat.txt'), src('mt535/notes.md'), src('other/MT535_1_20260101_001.txt'),
  ]);
  assert.deepEqual(files.map(f => f.path), ['mt535/B.txt', 'mt535/b.txt', 'mt54x/20260715/MT544_1_20260715_001.txt', 'mt54x/20260716/MT545_1_20260716_001.txt']);
  assert.deepEqual(files.map(f => f.msgType), ['MT535', 'MT535', 'MT54x', 'MT54x']);
});

test('WebUtil.TryParseUkDate: exact dd/MM/yyyy after .NET Trim, real calendar dates only', () => {
  assert.equal(tryParseUkDate('15/07/2026'), 20260715);
  assert.equal(tryParseUkDate(' 15/07/2026\t'), 20260715);
  assert.equal(tryParseUkDate('29/02/2028'), 20280229);
  assert.equal(tryParseUkDate('01/01/0001'), 10101);
  for (const bad of ['15/7/2026', '15-07-2026', '2026-07-15', '31/02/2026', '29/02/2026', '00/07/2026', '15/07/026', '15/07/20260', '+5/07/2026', '15/07/2026 10:00', ' 15 /07/2026', '00/00/0000', 'bad'])
    assert.equal(tryParseUkDate(bad), null, bad);
  assert.equal(parseYyyymmdd('20261009'), 20261009);
  assert.equal(parseYyyymmdd('2026109'), null);
});

test('.NET Trim and TrimStart(\'0\')', () => {
  assert.equal(dotnetTrim('\u00a0 16558\u3000'), '16558');
  assert.equal(trimStartZeros('0016558'), '16558');
  assert.equal(trimStartZeros('0000'), '');
});
