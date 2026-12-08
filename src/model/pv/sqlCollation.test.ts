// Replays fixtures/legacy/golden/sql-collation.json (captured from the legacy SQL Server by
// scripts/legacy-parity/capture-sql-collation.mjs): LIKE, ORDER BY and usp_ClientSearch itself.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { clientSearch } from './clientData';
import { compareSql, likeVarchar, toVarchar } from './sqlCollation';
import { ACCOUNT, APP_USER, CLIENT } from './seed';

const golden: { like: { pattern: string; matches: string[] }[]; order: string[]; search: { text: string; clientIds: number[] }[] } =
  JSON.parse(readFileSync('fixtures/legacy/golden/sql-collation.json', 'utf8'));
/** The LIKE battery's value list: `%` matches every value. */
const values = golden.like.find(c => c.pattern === '%')!.matches;
const seed = { APP_USER, CLIENT, ACCOUNT };

test(`LIKE: ${golden.like.length} patterns x ${values.length} values match SQL Server`, () => {
  for (const c of golden.like) {
    const ours = values.filter(v => likeVarchar(toVarchar(v), toVarchar(c.pattern)));
    assert.deepEqual(ours.sort(), [...c.matches].sort(), `pattern ${JSON.stringify(c.pattern)}`);
  }
});

test(`ORDER BY: ${golden.order.length} strings sort as SQL Server (ties by insertion order)`, () => {
  const ours = [...golden.order].reverse().sort((a, b) => compareSql(a, b) || golden.order.indexOf(a) - golden.order.indexOf(b));
  assert.deepEqual(ours, golden.order);
});

test(`usp_ClientSearch: ${golden.search.length} texts return the same clients in the same order`, () => {
  for (const c of golden.search) assert.deepEqual(clientSearch(c.text, seed).map(r => r.CLIENT_ID), c.clientIds, JSON.stringify(c.text));
});

test('NVARCHAR → VARCHAR: best fit, ? for the rest, astral characters are two ?, truncation to the parameter length', () => {
  assert.deepEqual(toVarchar('é€ł\u4e2d\u{1F600}'), [0xe9, 0x80, 0x6c, 0x3f, 0x3f, 0x3f]);
  assert.equal(toVarchar('x'.repeat(150), 100).length, 100);
});
