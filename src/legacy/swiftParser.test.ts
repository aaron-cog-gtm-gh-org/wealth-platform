import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  buildArchiveIndex,
  getLatestStatement,
  getSettlements,
  parseConfirm,
  parseDecimal,
  parseStatement,
  runPositionCheck,
  safeKey,
  toAmount,
} from './swiftParser';
import type { Account, Instrument, ReconNote } from './types';

// Captured directly from legacy-wealth-platform/src/PV.Tests/SwiftParserTests.cs
const MT535_SAMPLE = [
  '{1:F01BRKWGB2LAXXX8176100240}{2:O5350911181115KSTLGB2LAXXX99501002331811150911N}{4:',
  ':16R:GENL',
  ':28E:1/ONLY',
  ':20C::SEME//STMT20181115221',
  ':23G:NEWM',
  ':98A::STAT//20181115',
  ':22F::STTY//CUST',
  ':97A::SAFE//0010042',
  ':17B::ACTI//Y',
  ':16S:GENL',
  ':16R:FIN',
  ':35B:ISIN GB00ZZ000486',
  'Draycott Systems PLC Ord',
  ':90B::MRKT//ACTU/GBP34,553',
  ':93B::AGGR//UNIT/1660,',
  ':19A::HOLD//GBP57357,98',
  ':16S:FIN',
  ':16R:FIN',
  ':35B:ISIN FR00ZZ000406',
  'Tavistock Shipping SA',
  ':90B::MRKT//ACTU/EUR109,556',
  ':93B::AGGR//UNIT/230,',
  ':19A::HOLD//EUR25197,88',
  ':19A::HOLD//GBP21433,64',
  ':92B::EXCH//EUR/GBP/0,850613',
  ':16S:FIN',
  '-}{5:{CHK:E5A896544EC0}}',
].join('\r\n');

const MT545_SAMPLE = [
  '{1:F01BRKWGB2LAXXX3820107925}{2:O5451732260420KSTLGB2LAXXX44541079182604201732N}{4:',
  ':16R:GENL',
  ':20C::SEME//SETT20260420211',
  ':23G:NEWM',
  ':16S:GENL',
  ':16R:TRADDET',
  ':98A::TRAD//20260415',
  ':98A::SETT//20260420',
  ':90B::DEAL//ACTU/GBP33,990',
  ':35B:ISIN LU00ZZ012622',
  'Elmhurst UK Equity Income Fund Acc',
  ':16S:TRADDET',
  ':16R:FIAC',
  ':36B::ESTT//UNIT/941,8671',
  ':97A::SAFE//0011521',
  ':16S:FIAC',
  ':16R:SETDET',
  ':22F::SETR//TRAD',
  ':16R:AMT',
  ':19A::ESTT//GBP4303,01',
  ':16S:AMT',
  ':16S:SETDET',
  '-}{5:{CHK:E83F1E4429FC}}',
].join('\r\n');

test('parseDecimal handles continental comma decimals and trailing commas', () => {
  assert.equal(parseDecimal('12345,67'), 12345.67);
  assert.equal(parseDecimal('1250,'), 1250);
  assert.equal(parseDecimal('0,5'), 0.5);
});

test('toAmount parses 19A::ESTT amounts with and without decimals', () => {
  assert.equal(toAmount('GBP4303,01'), 4303.01);
  assert.equal(toAmount('USD192,'), 192);
});

test('parseStatement reads MT535 header and multi-currency FIN blocks', () => {
  const st = parseStatement(MT535_SAMPLE, 'MT535_0010042_20181115_001.txt');
  assert.equal(st.Function, 'NEWM');
  assert.equal(st.StatementDate, '2018-11-15');
  assert.equal(st.SafekeepingAcct, '0010042');
  assert.equal(st.FileSeq, 1);
  assert.equal(st.Lines.length, 2);

  assert.equal(st.Lines[0].Isin, 'GB00ZZ000486');
  assert.equal(st.Lines[0].MsgDescription, 'Draycott Systems PLC Ord');
  assert.equal(st.Lines[0].Price, 34.553);
  assert.equal(st.Lines[0].Qty, 1660);
  assert.equal(st.Lines[0].MktValGbp, 57357.98);

  assert.equal(st.Lines[1].Ccy, 'EUR');
  assert.equal(st.Lines[1].MktVal, 25197.88);
  assert.equal(st.Lines[1].MktValGbp, 21433.64);
});

test('parseConfirm reads MT545 settlement confirmation and REC/DEL direction', () => {
  const c = parseConfirm(MT545_SAMPLE, 'mt54x/20260420/MT545_11521_20260420_001.txt');
  assert.equal(c.MtType, 545);
  assert.equal(c.Seme, 'SETT20260420211');
  assert.equal(c.Function, 'NEWM');
  assert.equal(c.TradeDate, '2026-04-15');
  assert.equal(c.SettleDate, '2026-04-20');
  assert.equal(c.Isin, 'LU00ZZ012622');
  assert.equal(c.Qty, 941.8671);
  assert.equal(c.custAcct, '0011521');
  assert.equal(c.AmountRaw, 'GBP4303,01');
  assert.equal(c.Ccy, 'GBP');
  assert.equal(c.Direction, 'REC');
  assert.equal(safeKey(c.custAcct), '11521');
});

test('archive index picks latest fileSeq, applies CANC messages, and runs position check', () => {
  const prevStmt = MT535_SAMPLE;
  const currStmt = MT535_SAMPLE.replace('20181115', '20181122').replace('20181115', '20181122').replace('UNIT/1660,', 'UNIT/1700,');
  const cancSample = MT545_SAMPLE
    .replace('SETT20260420211', 'CANC20260420999')
    .replace(':23G:NEWM', ':23G:CANC\r\n:20C::PREV//SETT20260420211');

  const index = buildArchiveIndex(
    [
      { path: 'mt535/MT535_10042_20181115_001.txt', text: prevStmt },
      { path: 'mt535/MT535_10042_20181122_001.txt', text: currStmt },
    ],
    [
      { path: 'mt54x/20260420/MT545_11521_20260420_001.txt', text: MT545_SAMPLE },
      { path: 'mt54x/20260420/MT545_11521_20260420_002.txt', text: cancSample },
    ],
  );

  assert.equal(getLatestStatement(index, '0010042')?.StatementDate, '2018-11-22');
  assert.equal(getSettlements(index, '0011521', '2026-04-01', '2026-04-30').length, 0);

  const acct: Account = {
    ACCT_ID: 2001,
    ACCT_NO: '01001-01',
    CLIENT_ID: 1001,
    ACCT_TYPE: 'SIPP',
    BASE_CCY: 'GBP',
    SAFE_CODE: '10042',
    OPEN_DT: '2018-01-01',
    CLOSE_DT: null,
    STATUS_CD: 'O',
  };
  const instruments = new Map<string, Instrument>([
    ['GB00ZZ000486', { ISIN: 'GB00ZZ000486', INSTR_NAME: 'Draycott Systems PLC Ord', ASSET_CLASS_CD: 'EQ', CCY: 'GBP', SEDOL: '5270944', ADDED_DT: '2014-09-28' }],
  ]);
  const notes: ReconNote[] = [
    { ACCT_ID: 2001, ISIN: 'GB00ZZ000486', STMT_DT: '2018-11-22', STATUS_CD: 'CHASED', NOTE_TXT: 'Chased KSS ops', UPDATED_BY: 'LBRENNAN', UPDATED_DT: '2018-11-23' },
  ];

  const check = runPositionCheck(index, acct, '2018-11-22', instruments, notes);
  assert.equal(check.PrevStmtDate, '2018-11-15');
  assert.equal(check.Rows.length, 1);
  assert.equal(check.Rows[0].Diff, 40);
  assert.equal(check.Rows[0].Status, 'CHASED');
  assert.equal(check.Rows[0].Note, 'Chased KSS ops');
});
