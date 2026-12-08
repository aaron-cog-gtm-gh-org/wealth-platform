import assert from 'node:assert/strict';
import test from 'node:test';
import { fmtDt, statusText, toYmd, tryParseInt, tryParseUkDate } from './webutil';

test('statusText: A/D/C mapped, anything else shown as stored', () => {
  assert.deepEqual(['A', 'D', 'C', 'X', '', 'a'].map(statusText), ['Active', 'Dormant', 'Closed', 'X', '', 'a']);
});

test('fmtDt: dd/MM/yyyy from seed DATETIME or yyyyMMdd, blank for NULL', () => {
  assert.deepEqual([fmtDt('2014-11-19'), fmtDt('2026-10-09 07:15'), fmtDt('20160310'), fmtDt(null), fmtDt(undefined)], ['19/11/2014', '09/10/2026', '10/03/2016', '', '']);
  assert.equal(toYmd('2014-11-19 00:00'), '20141119');
  assert.throws(() => toYmd('19/11/2014'));
});

test('tryParseUkDate: exact dd/MM/yyyy after Trim, real calendar dates only', () => {
  assert.equal(tryParseUkDate('09/10/2026'), '20261009');
  assert.equal(tryParseUkDate('  29/02/2024 \t'), '20240229');
  for (const s of ['9/10/2026', '09/10/26', '29/02/2026', '31/04/2026', '00/01/2026', '01/13/2026', '01/01/0000', '2026-10-09', '09-10-2026', '09/10/2026x', '09 /10/2026', ''])
    assert.equal(tryParseUkDate(s), null, s);
});

test('tryParseInt: int.TryParse NumberStyles.Integer, as captured for ClientSummary.aspx?cid=', () => {
  const ok: [string, number][] = [['1028', 1028], [' 1028', 1028], ['1028 ', 1028], ['\t1028', 1028], ['+1028', 1028], ['01028', 1028], ['-1', -1], ['2147483647', 2147483647], ['-2147483648', -2147483648]];
  for (const [s, n] of ok) assert.equal(tryParseInt(s), n, JSON.stringify(s));
  for (const s of ['', ' ', 'abc', '1028.0', '1,028', '1e3', '2147483648', '-2147483649', '\uff11\uff10\uff12\uff18', '1028,1029', '+-1', '1 028', '\u00a01028', null, undefined])
    assert.equal(tryParseInt(s), null, JSON.stringify(s));
});
