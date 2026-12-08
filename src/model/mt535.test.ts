import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';
import {
  buildArchiveIndex, decFrom, fileSeq, fmtMoney, fmtPx, fmtQty, formatStatementDate, getLatest, getPrevious,
  getStatement, getStatementDates, instrumentName, isValidYmd, parseDecimal, parseStatement, roundHalfEven, safeKey,
} from './mt535';
import type { Dec } from './mt535';

const DIR = 'fixtures/legacy/archive/mt535';
const read = (f: string) => readFileSync(`${DIR}/${f}`, 'latin1');
const archive = () => buildArchiveIndex(readdirSync(DIR).map(name => ({ name, text: read(name) })));
const str = (d: Dec) => fmtQty(d);

test('parseDecimal: comma decimals, trailing comma, invariant; rejects thousands-dotted input like legacy', () => {
  assert.equal(str(parseDecimal('117,424')), '117.424');
  assert.equal(str(parseDecimal('63,')), '63');
  assert.equal(str(parseDecimal(',5')), '0.5');
  assert.throws(() => parseDecimal('1.250,50'));
  assert.throws(() => parseDecimal(''));
  assert.throws(() => parseDecimal('GBP1,0'));
});

test('rounding is banker\'s (Math.Round) at parse, half away from zero at display', () => {
  assert.equal(fmtMoney(roundHalfEven(parseDecimal('10,125'), 2)), '10.12');
  assert.equal(fmtMoney(roundHalfEven(parseDecimal('10,135'), 2)), '10.14');
  assert.equal(fmtPx(parseDecimal('4,57465')), '4.5747');
  assert.equal(fmtQty(parseDecimal('5025,216')), '5,025.216');
  assert.equal(fmtMoney(parseDecimal('1234567,5')), '1,234,567.50');
});

test('multi-line statement: header fields and every FIN block of a real archive file', () => {
  const st = parseStatement(read('MT535_16558_20260626_003.txt'), `${DIR}/MT535_16558_20260626_003.txt`);
  assert.equal(st.fn, 'NEWM/DUPL');
  assert.equal(st.statementDate, '20260626');
  assert.equal(st.safekeepingAcct, '0016558');
  assert.equal(st.fileName, 'MT535_16558_20260626_003.txt');
  assert.equal(st.fileSeq, 3);
  assert.equal(st.lines.length, 9);
  const [fr, gb] = st.lines;
  assert.deepEqual([fr.isin, fr.msgDescription, fmtPx(fr.price), fr.qtyType, fmtQty(fr.qty), fr.ccy, fmtMoney(fr.mktVal), fmtMoney(fr.mktValGbp)],
    ['FR00ZZ000406', 'Tavistock Shipping SA', '117.4240', 'UNIT', '63', 'EUR', '7,397.71', '6,341.81']);
  assert.equal(gb.msgDescription, 'Quarry Property PLC Ord', '35B keeps the last line, skipping /GB/ sedol');
  assert.equal(fmtMoney(gb.mktValGbp), fmtMoney(gb.mktVal), 'GBP holding is its own GBP value');
});

test('UNIT vs FAMT quantities are both taken as the number after the slash', () => {
  const st = parseStatement(read('MT535_16558_20260626_003.txt'), 'MT535_16558_20260626_003.txt');
  const bond = st.lines.find(l => l.qtyType === 'FAMT')!;
  assert.deepEqual([bond.isin, fmtQty(bond.qty), fmtPx(bond.price), fmtMoney(bond.mktVal)], ['XS00ZZ014701', '23,000', '102.6480', '23,609.04']);
  assert.ok(st.lines.filter(l => l.qtyType === 'UNIT').length === 8);
});

test('NEWM, RPLC and NEWM/DUPL are parsed alike; function is kept verbatim', () => {
  const fns = ['MT535_16558_20260626_001.txt', 'MT535_16558_20260626_002.txt', 'MT535_16558_20260626_003.txt'].map(f => parseStatement(read(f), f).fn);
  assert.deepEqual(fns, ['NEWM', 'RPLC', 'NEWM/DUPL']);
});

test('statement with no FIN blocks has no lines', () => {
  assert.equal(parseStatement(read('MT535_10024_20260417_001.txt'), 'x').lines.length, 0);
});

test('CRLF and LF files parse identically', () => {
  const crlf = read('MT535_16558_20260626_003.txt');
  assert.ok(crlf.includes('\r\n'));
  assert.deepEqual(parseStatement(crlf.replace(/\r\n/g, '\n'), 'a').lines, parseStatement(crlf, 'a').lines);
});

test('second HOLD only overrides the GBP value; a non-GBP second HOLD is ignored', () => {
  const t = read('MT535_16558_20260626_003.txt').replace(':19A::HOLD//GBP6341,81', ':19A::HOLD//USD1,00');
  const fr = parseStatement(t, 'a').lines[0];
  assert.deepEqual([fr.ccy, fmtMoney(fr.mktVal), fmtMoney(fr.mktValGbp)], ['EUR', '7,397.71', '0.00']);
});

test('missing 98A gives DateTime.MinValue; invalid date throws (file becomes a parse error)', () => {
  const t = read('MT535_16558_20260626_003.txt');
  assert.equal(parseStatement(t.replace(/:98A::STAT\/\/\d+\r?\n/, ''), 'a').statementDate, '00010101');
  assert.throws(() => parseStatement(t.replace('20260626\r', '20261340\r'), 'a'));
  const idx = buildArchiveIndex([{ name: 'MT535_16558_20261340_001.txt', text: t.replace('STAT//20260626', 'STAT//20261340') }]);
  assert.equal(idx.mt535Count, 1);
  assert.equal(idx.parseErrors.length, 1);
});

test('fileSeq is the trailing _NNN of the file name, 0 when absent', () => {
  assert.equal(fileSeq('archive/mt535/MT535_16558_20260626_003.txt'), 3);
  assert.equal(fileSeq('MT535_16558_20260626_010.txt'), 10);
  assert.equal(fileSeq('MT535_16558_20260626.txt'), 20260626);
  assert.equal(fileSeq('MT535-16558.txt'), 0);
  assert.equal(fileSeq('MT535_16558_x.txt'), 0);
  assert.equal(fileSeq(null), 0);
});

test('resend selection: highest FileSeq wins for the same account and date, regardless of function', () => {
  const idx = archive();
  assert.equal(getStatement(idx, '16558', '20260626')!.fileName, 'MT535_16558_20260626_003.txt');
  assert.equal(getStatement(idx, '13483', '20260814')!.fileName, 'MT535_13483_20260814_002.txt', 'NEWM resend');
  assert.equal(getStatement(idx, '10925', '20260515')!.fn, 'RPLC');
  assert.equal(idx.statements.get('16558')!.get('20260626')!.length, 3);
  const t = read('MT535_16558_20260626_001.txt');
  const reordered = buildArchiveIndex([{ name: 'MT535_16558_20260626_009.txt', text: t }, { name: 'MT535_16558_20260626_002.txt', text: read('MT535_16558_20260626_002.txt') }]);
  assert.equal(getStatement(reordered, '16558', '20260626')!.fn, 'NEWM', 'seq 9 beats seq 2 even though it is the NEWM');
});

test('safekeeping key normalization: leading zeros trimmed for index and lookups', () => {
  const idx = archive();
  assert.equal(safeKey('0016558'), '16558');
  assert.equal(safeKey(null), '');
  assert.equal(safeKey('000'), '');
  assert.deepEqual(getStatementDates(idx, '0016558'), getStatementDates(idx, '16558'));
  assert.ok(idx.statements.has('10024') && !idx.statements.has('0010024'));
});

test('latest and previous statement lookup', () => {
  const idx = archive();
  const dates = getStatementDates(idx, '16558');
  assert.deepEqual([dates.length, dates[0], dates[dates.length - 1]], [26, '20261009', '20260417']);
  assert.equal(getLatest(idx, '16558')!.statementDate, '20261009');
  assert.equal(getPrevious(idx, '16558', '20260703')!.fileName, 'MT535_16558_20260626_003.txt');
  assert.equal(getPrevious(idx, '16558', '20260701')!.statementDate, '20260626', 'strictly before, not exact');
  assert.equal(getPrevious(idx, '16558', '20260417'), null);
  assert.equal(getLatest(idx, '99999'), null);
});

test('instrument name from the master, UNKNOWN INSTRUMENT fallback when the ISIN is not on file', () => {
  const names = JSON.parse(readFileSync('fixtures/legacy/reference/instruments.json', 'utf8'));
  assert.equal(instrumentName(names, 'FR00ZZ000406'), 'Tavistock Shipping SA');
  assert.equal(instrumentName(names, 'GB00ZZ004322'), 'UNKNOWN INSTRUMENT GB00ZZ004322');
  assert.equal(instrumentName(names, 'constructor'), 'UNKNOWN INSTRUMENT constructor');
});

test('date helpers', () => {
  assert.equal(formatStatementDate('20260626'), '26-JUN-2026');
  assert.ok(isValidYmd('20240229') && !isValidYmd('20250229') && !isValidYmd('2026062') && !isValidYmd(' 20260626'));
  assert.equal(fmtMoney(decFrom('6341.81')), '6,341.81');
});
