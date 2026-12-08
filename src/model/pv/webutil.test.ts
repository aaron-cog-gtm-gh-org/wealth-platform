import assert from 'node:assert/strict';
import test from 'node:test';
import { parseSqlDateTime, sqlDateTime, sqlDateTimeOf } from './sql';
import { FmtDt, StatusText, TryParseUkDate } from './webutil';

test('FmtDt: dd/MM/yyyy from DATETIME strings and local Dates; null -> ""', () => {
  assert.equal(FmtDt('2016-03-11 15:20:00.000'), '11/03/2016');
  assert.equal(FmtDt('2013-06-03'), '03/06/2013');
  assert.equal(FmtDt(new Date(2026, 5, 26, 23, 59)), '26/06/2026');
  assert.equal(FmtDt('0001-01-01 00:00:00.000'), '01/01/0001');
  const min = new Date(2000, 0, 1); min.setFullYear(1);
  assert.equal(FmtDt(min), '01/01/0001');
  assert.equal(FmtDt(null), '');
  assert.equal(FmtDt(undefined), '');
  assert.throws(() => FmtDt('11/03/2016'), /not a DATETIME/);
});

test('TryParseUkDate: exact dd/MM/yyyy after .NET Trim()', () => {
  assert.equal(TryParseUkDate('26/06/2026'), '2026-06-26');
  assert.equal(TryParseUkDate(' \t26/06/2026\r\n'), '2026-06-26');
  assert.equal(TryParseUkDate('\u008529/02/2024\u3000'), '2024-02-29');
  assert.equal(TryParseUkDate('01/01/0001'), '0001-01-01');
  assert.equal(TryParseUkDate('31/12/9999'), '9999-12-31');
  for (const bad of ['', '6/06/2026', '26/6/2026', '26/06/26', '26-06-2026', '2026-06-26', '26/06/2026 10:00', '26 /06/2026',
    '29/02/2023', '29/02/1900', '31/04/2026', '00/01/2026', '01/00/2026', '01/13/2026', '01/01/0000', '\uFEFF26/06/2026', '２6/06/2026'])
    assert.equal(TryParseUkDate(bad), null, JSON.stringify(bad));
  assert.equal(TryParseUkDate('29/02/2000'), '2000-02-29');
});

test('StatusText: A/D/C mapped, other codes (and null) passed through', () => {
  assert.deepEqual(['A', 'D', 'C', 'X', 'a', ''].map(StatusText), ['Active', 'Dormant', 'Closed', 'X', 'a', '']);
  assert.equal(StatusText(null), null);
});

test('sql DATETIME helpers', () => {
  assert.equal(sqlDateTime('2016-03-11 15:20'), '2016-03-11 15:20:00.000');
  assert.equal(sqlDateTime('2016-03-11T15:20:07.5'), '2016-03-11 15:20:07.500');
  assert.equal(sqlDateTime('2024-02-29'), '2024-02-29 00:00:00.000');
  for (const bad of ['2023-02-29', '2016-13-01', '2016-04-31', '2016-01-01 24:00', '2016-01-01 10:60', '2016-01-01 10:00:60', '1752-12-31', '20160311', 'x'])
    assert.throws(() => sqlDateTime(bad), /not a DATETIME/, bad);
  assert.equal(parseSqlDateTime('0001-01-01'), null);
  assert.deepEqual(parseSqlDateTime('0001-01-01', 1), { y: 1, mo: 1, d: 1, h: 0, mi: 0, s: 0, ms: 0 });
  assert.equal(sqlDateTimeOf(new Date(2026, 11, 8, 9, 5, 3, 7)), '2026-12-08 09:05:03.007');
});
