import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { SEED_TABLES, importFixtures, parseInserts, parseSchema, seedRows, sqlDateTime } from './import-fixtures.mjs';

const SCHEMA = `CREATE TABLE APP_USER (
    USER_ID         INT             NOT NULL,
    USERNAME        VARCHAR(20)     NOT NULL,
    FULL_NAME       VARCHAR(60)     NULL,
    ACTIVE_FLG      CHAR(1)         NOT NULL CONSTRAINT DF_X DEFAULT ('Y'),
    LAST_LOGIN_DT   DATETIME        NULL,
    CONSTRAINT PK_APP_USER PRIMARY KEY (USER_ID)
)
GO
`;
const cols = parseSchema(SCHEMA).APP_USER;

test('parseSchema: columns in order with type, length, nullability and DEFAULT', () => {
  assert.deepEqual(cols.map(c => [c.name, c.type, c.length, c.nullable, c.hasDefault]), [
    ['USER_ID', 'INT', null, false, false], ['USERNAME', 'VARCHAR', 20, false, false], ['FULL_NAME', 'VARCHAR', 60, true, false],
    ['ACTIVE_FLG', 'CHAR', 1, false, true], ['LAST_LOGIN_DT', 'DATETIME', null, true, false]]);
});

test('parseInserts: literals, doubled quotes, NULL, numbers; other lines ignored', () => {
  assert.deepEqual(parseInserts("USE X\r\nINSERT INTO T (A, B, C, D) VALUES (1, 'O''Brien, J', NULL, -2.5)\r\nGO\n"),
    [{ table: 'T', columns: ['A', 'B', 'C', 'D'], values: [1, "O'Brien, J", null, -2.5] }]);
});

test('sqlDateTime canonicalises DATETIME literals', () => {
  assert.equal(sqlDateTime('2013-06-03'), '2013-06-03 00:00:00.000');
  assert.equal(sqlDateTime('2016-03-11 15:20'), '2016-03-11 15:20:00.000');
  assert.equal(sqlDateTime('2016-03-11T15:20:01.5'), '2016-03-11 15:20:01.500');
  assert.throws(() => sqlDateTime('11/03/2016'), /not a DATETIME/);
});

const ins = values => parseInserts(`INSERT INTO APP_USER (USER_ID, USERNAME, FULL_NAME, ACTIVE_FLG) VALUES (${values})`);

test('seedRows: every schema column, omitted nullable columns NULL, CHAR padded', () => {
  assert.deepEqual(seedRows('APP_USER', cols, ins("1, 'PVADMIN', NULL, 'Y'")), [{ USER_ID: 1, USERNAME: 'PVADMIN', FULL_NAME: null, ACTIVE_FLG: 'Y', LAST_LOGIN_DT: null }]);
  const wide = parseSchema('CREATE TABLE T (\n    C CHAR(4) NOT NULL\n)\n').T;
  assert.deepEqual(seedRows('T', wide, parseInserts("INSERT INTO T (C) VALUES ('AB')")), [{ C: 'AB  ' }]);
  assert.deepEqual(seedRows('OTHER', cols, ins("1, 'A', NULL, 'Y'")), []);
});

test('seedRows rejects what SQL Server would reject', () => {
  assert.throws(() => seedRows('APP_USER', cols, ins("1, NULL, NULL, 'Y'")), /USERNAME is NOT NULL/);
  assert.throws(() => seedRows('APP_USER', cols, ins("1, 'A', NULL")), /4 columns, 3 values/);
  assert.throws(() => seedRows('APP_USER', cols, ins("1.5, 'A', NULL, 'Y'")), /not an INT/);
  assert.throws(() => seedRows('APP_USER', cols, ins(`1, '${'x'.repeat(21)}', NULL, 'Y'`)), /longer than 20/);
  assert.throws(() => seedRows('APP_USER', cols, parseInserts("INSERT INTO APP_USER (USER_ID, USERNAME) VALUES (1, 'A')")), /ACTIVE_FLG omitted but has a DEFAULT/);
  const odd = parseSchema('CREATE TABLE T (\n    M MONEY NULL\n)\n').T;
  assert.throws(() => seedRows('T', odd, parseInserts('INSERT INTO T (M) VALUES (1)')), /unsupported type MONEY/);
});

function legacyTree() {
  const root = mkdtempSync(join(tmpdir(), 'pv-legacy-'));
  mkdirSync(join(root, 'db/schema'), { recursive: true });
  mkdirSync(join(root, 'db/seed'));
  mkdirSync(join(root, 'archive/mt535'), { recursive: true });
  mkdirSync(join(root, 'archive/mt54x/20260420'), { recursive: true });
  const t = (name, body) => `CREATE TABLE ${name} (\n${body}\n)\nGO\n`;
  writeFileSync(join(root, 'db/schema/01_tables.sql'), [
    t('APP_USER', '    USER_ID INT NOT NULL,'), t('CLIENT', '    CLIENT_ID INT NOT NULL,\n    CLIENT_NAME VARCHAR(100) NOT NULL,'),
    t('ACCOUNT', '    ACCT_ID INT NOT NULL,\n    ACCT_NO VARCHAR(12) NOT NULL,\n    CLIENT_ID INT NOT NULL,\n    SAFE_CODE VARCHAR(10) NULL,'),
    t('INSTRUMENT', '    ISIN CHAR(12) NOT NULL,\n    INSTR_NAME VARCHAR(100) NOT NULL,'), t('RECON_NOTE', '    STMT_DT DATETIME NOT NULL,')].join(''));
  writeFileSync(join(root, 'db/seed/01.sql'), "INSERT INTO APP_USER (USER_ID) VALUES (1)\r\nINSERT INTO CLIENT (CLIENT_ID, CLIENT_NAME) VALUES (7, 'Mr A')\r\n");
  writeFileSync(join(root, 'db/seed/02.sql'), [
    "INSERT INTO ACCOUNT (ACCT_ID, ACCT_NO, CLIENT_ID, SAFE_CODE) VALUES (3, '01-01', 7, '0010024')",
    "INSERT INTO ACCOUNT (ACCT_ID, ACCT_NO, CLIENT_ID, SAFE_CODE) VALUES (2, '01-02', 7, '99999')",
    "INSERT INTO INSTRUMENT (ISIN, INSTR_NAME) VALUES ('GB2', 'Two')", "INSERT INTO INSTRUMENT (ISIN, INSTR_NAME) VALUES ('GB1', 'One')",
    "INSERT INTO RECON_NOTE (STMT_DT) VALUES ('2016-03-11')"].join('\n'));
  writeFileSync(join(root, 'db/seed/readme.txt'), "INSERT INTO APP_USER (USER_ID) VALUES (9)");
  writeFileSync(join(root, 'archive/mt535/S.txt'), Buffer.from([0x7b, 0x0d, 0x0a, 0xa3, 0x0a]));
  writeFileSync(join(root, 'archive/mt54x/20260420/C.txt'), 'c\r\n');
  return root;
}

test('importFixtures: whole archive byte for byte, five seed tables, slice 001 extracts', () => {
  const legacy = legacyTree(), out = mkdtempSync(join(tmpdir(), 'pv-out-'));
  mkdirSync(join(out, 'archive/mt535'), { recursive: true });
  writeFileSync(join(out, 'archive/mt535/stale.txt'), 'old');
  const r = importFixtures(legacy, out);
  assert.deepEqual(r, { archive: { mt535: 1, mt54x: 1 }, seed: { APP_USER: 1, CLIENT: 1, ACCOUNT: 2, INSTRUMENT: 2, RECON_NOTE: 1 }, accounts: 1, instruments: 2 });
  assert.deepEqual(readFileSync(join(out, 'archive/mt535/S.txt')), Buffer.from([0x7b, 0x0d, 0x0a, 0xa3, 0x0a]));
  assert.equal(readFileSync(join(out, 'archive/mt54x/20260420/C.txt'), 'latin1'), 'c\r\n');
  const json = p => JSON.parse(readFileSync(join(out, p), 'utf8'));
  assert.deepEqual(json('seed/INSTRUMENT.json'), [{ ISIN: 'GB2         ', INSTR_NAME: 'Two' }, { ISIN: 'GB1         ', INSTR_NAME: 'One' }]);
  assert.deepEqual(json('seed/RECON_NOTE.json'), [{ STMT_DT: '2016-03-11 00:00:00.000' }]);
  assert.deepEqual(json('reference/accounts.json'), [{ acctId: 3, acctNo: '01-01', clientName: 'Mr A', safeCode: '0010024' }]);
  assert.deepEqual(json('reference/instruments.json'), { GB1: 'One', GB2: 'Two' });
});

test('importFixtures fails when a seed table is missing from the schema', () => {
  const legacy = legacyTree();
  writeFileSync(join(legacy, 'db/schema/01_tables.sql'), 'CREATE TABLE APP_USER (\n    USER_ID INT NOT NULL,\n)\n');
  assert.throws(() => importFixtures(legacy, mkdtempSync(join(tmpdir(), 'pv-out-'))), /table CLIENT not in schema/);
});

test('committed seed JSON holds all five tables', () => {
  assert.deepEqual(SEED_TABLES.map(t => JSON.parse(readFileSync(`fixtures/legacy/seed/${t}.json`, 'utf8')).length), [6, 50, 120, 302, 13]);
});
