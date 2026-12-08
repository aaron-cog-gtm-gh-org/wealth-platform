import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';
import { fmtMoney, fmtQty } from '../mt535';
import { buildConfirmIndex, getSettlements, listSort, parseConfirm, toAmount } from './mt54x';

const DIR = 'fixtures/legacy/archive/mt54x';
const file = (p: string) => ({ path: `mt54x/${p}`, text: readFileSync(`${DIR}/${p}`, 'latin1') });
const confirm = (p: string) => { const f = file(p); return parseConfirm(f.text, f.path); };
const all = readdirSync(DIR).flatMap(d => readdirSync(`${DIR}/${d}`).map(n => file(`${d}/${n}`)));
const idx = buildConfirmIndex(all);

test('parseConfirm: every field of a real MT545', () => {
  const c = confirm('20260714/MT545_16056_20260714_001.txt');
  assert.deepEqual({ ...c, qty: fmtQty(c.qty) }, {
    mtType: 545, seme: 'KS5400060882', prev: null, fn: 'NEWM', tradeDate: '20260710', settleDate: '20260714', isin: 'GB00ZZ001500',
    qty: '210', custAcct: '0016056', amountRaw: 'GBP2237,55', ccy: 'GBP', direction: 'REC',
    filePath: 'mt54x/20260714/MT545_16056_20260714_001.txt', fileName: 'MT545_16056_20260714_001.txt', folder: '20260714',
  });
});

test('parseConfirm: CANC keeps its own SEME, takes 20C::PREV; 546/547 are DEL', () => {
  const c = confirm('20260428/MT547_14397_20260428_004.txt');
  assert.deepEqual([c.mtType, c.fn, c.seme, c.prev, c.direction], [547, 'CANC', 'SETT20260428638', 'SETT20260428637', 'DEL']);
  assert.equal(confirm('20260420/MT544_17220_20260420_001.txt').direction, 'REC');
});

test('parseConfirm: 36B qty after the first slash, not rounded; 97A kept as sent (8 digits)', () => {
  assert.equal(fmtQty(confirm('20260420/MT544_17220_20260420_001.txt').qty), '2,924.9');
  const c = confirm('20260916/MT544_11397_20260916_001.txt');
  assert.deepEqual([fmtQty(c.qty), c.custAcct], ['2,775.949', '00011397']);
});

test('parseConfirm: no 19A::ESTT leaves amount and currency null', () => {
  const c = confirm('20260420/MT544_17220_20260420_001.txt');
  assert.deepEqual([c.amountRaw, c.ccy], [null, null]);
});

test('toAmount: fraction digits are an integer over 100, like SettlementReader.ToAmount', () => {
  assert.equal(fmtMoney(toAmount('GBP4303,01')), '4,303.01');
  assert.equal(fmtMoney(toAmount('GBP21637,5')), '21,637.05');
  assert.equal(fmtMoney(toAmount('GBP21168,5')), '21,168.05');
  assert.equal(fmtMoney(toAmount('GBP23139,')), '23,139.00');
  assert.equal(fmtMoney(toAmount('EUR12')), '12.00');
  assert.equal(fmtMoney(toAmount('GBP1,123')), '2.23');
  assert.throws(() => toAmount('GBP1.5,0'));
});

test('buildConfirmIndex: whole archive, 122 day folders in name order, files in ordinal order, no parse errors', () => {
  assert.deepEqual([idx.mt54xCount, idx.folders.size, idx.parseErrors.length], [2971, 122, 0]);
  const folders = [...idx.folders.keys()];
  assert.deepEqual(folders, [...folders].sort());
  for (const confs of idx.folders.values()) assert.deepEqual(confs.map(c => c.fileName), confs.map(c => c.fileName).sort());
  const counts: Record<number, number> = {};
  for (const confs of idx.folders.values()) for (const c of confs) counts[c.mtType] = (counts[c.mtType] ?? 0) + 1;
  assert.deepEqual(counts, { 544: 112, 545: 1496, 546: 65, 547: 1298 });
});

test('buildConfirmIndex: folderOrder reproduces another directory enumeration, unknown folders appended', () => {
  const order = buildConfirmIndex(all, ['20260715', '20260420']);
  assert.deepEqual([...order.folders.keys()].slice(0, 3), ['20260715', '20260420', '20260421']);
  assert.equal(order.folders.size, 122);
});

test('getSettlements: a CANC removes its PREV in the same folder; neither is listed', () => {
  const rows = getSettlements(idx, '0014397', '20260428', '20260428');
  assert.ok(!rows.some(c => c.seme === 'SETT20260428637' || c.seme === 'SETT20260428638'));
});

test('getSettlements: a CANC in a later folder does not remove the earlier confirm', () => {
  const rows = getSettlements(idx, '0016056', '20260714', '20260714');
  assert.deepEqual(rows.map(c => [c.seme, c.folder]), [['KS5400060882', '20260714']]);
});

test('getSettlements: plain string match on the 7-digit padded safe code; 8-digit 97A never matches', () => {
  assert.equal(getSettlements(idx, '0011397', '20260916', '20260916').some(c => c.seme === 'KS5400063562'), false);
  assert.equal(getSettlements(idx, '00011397', '20260916', '20260916').some(c => c.seme === 'KS5400063562'), true);
  assert.equal(getSettlements(idx, '16558', '20260101', '20261231').length, 0);
});

test('getSettlements: inclusive settle-date window, newest first, inverted window empty', () => {
  const rows = getSettlements(idx, '0016558', '20260701', '20260731');
  assert.ok(rows.length > 0 && rows.every(c => c.settleDate >= '20260701' && c.settleDate <= '20260731'));
  assert.deepEqual(rows.map(c => c.settleDate), rows.map(c => c.settleDate).sort().reverse());
  const edge = rows[rows.length - 1].settleDate;
  assert.ok(getSettlements(idx, '0016558', edge, edge).length > 0);
  assert.equal(getSettlements(idx, '0016558', '20260731', '20260701').length, 0);
});

test('listSort: ≤16 items is an insertion sort (equal keys keep order); larger lists use introsort and may swap them', () => {
  const tag = (n: number) => Array.from({ length: n }, (_, i) => ({ k: i % 2, i }));
  const small = tag(16);
  listSort(small, (a, b) => a.k - b.k);
  assert.deepEqual(small.map(x => x.i), [0, 2, 4, 6, 8, 10, 12, 14, 1, 3, 5, 7, 9, 11, 13, 15]);
  const big = tag(20);
  listSort(big, (a, b) => a.k - b.k);
  assert.deepEqual(big.map(x => x.k), [...Array(10).fill(0), ...Array(10).fill(1)]);
  assert.notDeepEqual(big.map(x => x.i), [0, 2, 4, 6, 8, 10, 12, 14, 16, 18, 1, 3, 5, 7, 9, 11, 13, 15, 17, 19]);
  const nums = Array.from({ length: 200 }, (_, i) => (i * 7919) % 211);
  listSort(nums, (a, b) => a - b);
  assert.deepEqual(nums, [...nums].sort((a, b) => a - b));
});
