// Captures how the legacy SQL Server (pvsql container, SQL_Latin1_General_CP1_CI_AS) compares and converts
// strings, for the browser port of usp_ClientSearch (src/model/pv/sqlCollation.ts):
// - fixtures/legacy/collation/SQL_Latin1_General_CP1_CI_AS.json: the runtime tables. `weights[b]` is the
//   DENSE_RANK of code page 1252 byte b under the collation (equal rank = equal under CI_AS); `primary[b]` its
//   rank with accents ignored (comparison is primary over the whole string first, then full weights); `bestFit` maps
//   every UTF-16 code unit >= 0x80 that NVARCHAR -> VARCHAR does not turn into '?' to its code page 1252 byte.
// - fixtures/legacy/golden/sql-collation.json: expected results the unit tests replay: a LIKE battery,
//   an ORDER BY battery and usp_ClientSearch itself for a list of search texts (NVARCHAR argument, as ADO.NET
//   sends it, so the VARCHAR(100) parameter conversion is part of the capture).
// Read-only. Needs the pvsql container from the legacy-portfolio-viewer skill.
// usage: node scripts/legacy-parity/capture-sql-collation.mjs
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';

const NAME = process.env.PV_SQL_CONTAINER ?? 'pvsql', SA = process.env.PV_SA_PASS ?? 'Pv!Local2018';
const COLL = 'SQL_Latin1_General_CP1_CI_AS';
const sql = q => execFileSync('docker', ['exec', '-i', NAME, '/opt/mssql-tools18/bin/sqlcmd', '-S', 'localhost', '-U', 'sa', '-P', SA, '-C', '-b', '-d', 'PortfolioViewer', '-h', '-1', '-W', '-s', '|', '-f', '65001'],
  { input: 'SET NOCOUNT ON;\n' + q + '\nGO\n', encoding: 'utf8', maxBuffer: 1 << 28 }).split('\n').map(l => l.trim()).filter(Boolean);
const lit = s => "N'" + s.replace(/'/g, "''") + "'";
const values = (rows, cols) => `(VALUES ${rows.map((r, i) => `(${i}, ${r.map(lit).join(', ')})`).join(',\n')}) AS t(id, ${cols})`;

const weights = sql(`;WITH n AS (SELECT TOP 256 ROW_NUMBER() OVER (ORDER BY (SELECT 1)) - 1 AS c FROM sys.all_objects)
SELECT DENSE_RANK() OVER (ORDER BY CAST(CHAR(n.c) AS VARCHAR(1)) COLLATE ${COLL}) FROM n ORDER BY n.c`).map(Number);
// Adjacent weights p < q share a primary weight iff CHAR(p)+'z' sorts after CHAR(q)+'a'.
const reps = [...new Map(weights.map((w, b) => [w, b])).entries()].sort((a, b) => a[0] - b[0]).map(([, b]) => b);
const same = sql(`SELECT CASE WHEN CAST(CHAR(p) + 'z' AS VARCHAR(2)) COLLATE ${COLL} > CAST(CHAR(q) + 'a' AS VARCHAR(2)) COLLATE ${COLL} THEN 1 ELSE 0 END
FROM (VALUES ${reps.slice(1).map((q, i) => `(${i}, ${reps[i]}, ${q})`).join(', ')}) AS t(i, p, q) ORDER BY i`).map(Number);
const primaryOfWeight = new Map(); reps.forEach((b, i) => primaryOfWeight.set(weights[b], i === 0 ? 1 : primaryOfWeight.get(weights[reps[i - 1]]) + (same[i - 1] ? 0 : 1)));
const primary = weights.map(w => primaryOfWeight.get(w));
const bestFit = Object.fromEntries(sql(`;WITH n AS (SELECT TOP 65408 ROW_NUMBER() OVER (ORDER BY (SELECT 1)) + 127 AS c FROM sys.all_objects a CROSS JOIN sys.all_objects b)
SELECT n.c, ASCII(CONVERT(VARCHAR(1), NCHAR(n.c))) FROM n WHERE n.c NOT BETWEEN 0xD800 AND 0xDFFF`).map(l => l.split('|').map(Number)).filter(([, b]) => b !== 63));

const V = ['abc', 'ABC', 'Abc ', 'abc  ', ' abc', 'ab', 'abcd', 'a-b', 'ab-', 'a b', 'a\'b', 'a&b', 'a.b', 'a_b', 'a%b', 'a[b', 'a]b', 'a^b', '[x]', ']', '[', '^', '-', '', ' ',
  'e', 'E', 'é', 'É', 'è', 'ë', 'ê', 'f', 'ß', 'ss', 'SS', 'æ', 'Æ', 'ae', 'ø', 'o', 'ÿ', 'Ÿ', 'y', 'ñ', 'n', 'ç', 'c', '~', '!', '0', '1', '10', '2', '9', 'z', 'Z', 'zz',
  'Mr & Mrs G Anwar', 'Mr C Brightwell', 'Mrs A', 'Mr. A', 'Mr-A', "O'Neil", 'Oneil', 'MacKay', 'Mackay', 'Mc Kay', 'McKay', 'PV2027', 'C2017-0124', 'c2017-0124'];
const P = ['%', '_', '__', '___', '', ' ', '%%', 'a%', '%a', 'A%', '%B%', 'abc', 'ABC', 'abc ', 'abc%', 'abc %', '%c', '%c ', ' %', '% ', 'ab_', '_b_', '%b_', 'a_b',
  '[a-c]%', '[A-C]%', '[^a-c]%', '[a-c]', '[c-a]%', '[a-]%', '[-a]%', '[a-c-e]%', '[ae]%', '[]', '[]%', ']', ']%', '%]%', '[]]%', '%[]]%', '[^]', '[^]%', '[^]]%',
  '%[%]%', '%[_]%', '%[[]%', '%[', 'a[', '[', '[abc', '%[a', '[!]%', '[^^]%', '%^%', '%-%', '[-]%', '[%-]', '%[ -]%', '[0-9]%', '[1-10]%', '[a-z]%', '[a-z]', '[^a-z]',
  'e', 'é', 'E', '[e]', '[é]', '[d-f]', '[é-f]', '%ss%', 'ß', 'ae', 'æ', 'Æ', 'y', 'ÿ', 'Ÿ', 'n', 'ñ', 'o', 'ø', 'c', 'ç', 'mr%', 'Mr &%', 'mr [&]%', "o'%", 'mc%', 'pv%', 'c2017%', '%-0124'];
const like = sql(`SELECT v.id, p.id FROM ${values(V.map(v => [v]), 'v')} CROSS JOIN ${values(P.map(p => [p]), 'p').replace('t(id, p)', 'u(id, p)').replace(/AS t\(/, 'AS u(')}
WHERE CAST(t.v AS VARCHAR(100)) COLLATE ${COLL} LIKE CAST(u.p AS VARCHAR(100)) COLLATE ${COLL} ORDER BY v.id, p.id`.replace(/\bv\.id\b/g, 't.id').replace(/\bp\.id\b/g, 'u.id'))
  .map(l => l.split('|').map(Number));
const likeCases = P.map((p, pi) => ({ pattern: p, matches: like.filter(([, q]) => q === pi).map(([v]) => V[v]) }));

const O = [...new Set([...V, 'œ', 'Œ', 'oe', 'od', 'of', 'oez', 'aez', 'ssz', 'þ', 'th', 'tz', 'ð', 'd', 'dz', 'af', 'ad', 'sr', 'st', 'š', 'ž', 'ƒ', 'f', 'Ð', 'ý', '…', '..', '–', '—', '\u00ad', 'ª', 'º', '²', '½', 'µ', 'm', '™', 'tm', 'A', 'a', 'B', 'aa', 'aA', 'Aa', 'a a', 'a  a', 'a-a', 'a.a', "a'a", 'a&a', 'a,a', 'a/a', 'a(a', 'a)a', 'a+a', 'a=a', 'a@a', 'a#a', 'a$a', 'a*a', 'a:a', 'a;a', 'a?a', 'a|a', 'a{a', 'a}a', 'a`a', 'a"a', 'a<a', 'a>a',
  'Dr B Yeoman', 'Dr. B', 'Dr-B', 'DrB', 'Dr  B', 'The Gilchrist Family Trust', 'The Pemberton Family Trust', 'Iqbal Holdings Ltd', 'Miss M Whitlock', 'Mr & Mrs G Anwar', 'Mr&Mrs', 'Mr  C', 'Mr C', 'MrC', 'Mrs', 'Ms', 'Ms.', 'Prof E'])];
const order = sql(`SELECT t.id FROM ${values(O.map(o => [o]), 'v')} ORDER BY CAST(t.v AS VARCHAR(100)) COLLATE ${COLL}, t.id`).map(Number).map(i => O[i]);

const names = JSON.parse(execFileSync('cat', ['fixtures/legacy/seed/CLIENT.json'], { encoding: 'utf8' }));
const ids = new Map(names.map(c => [c.CLIENT_ID, c.CLIENT_ID]));
const S = ['', '%', '_', 'mrs', 'MRS', 'Mr ', 'mr  ', ' mr', 'whit', 'WHIT', 'Whitlock ', 'pv', 'PV2', 'pv2027', 'c20', 'C2017-', 'c2017-0124', 'c2017-0124 ', '-0124', '[a-c]%', '[^m]%', '[m]r%', 'm[a-r]%', '%trust', 'trust%', '%[', '[', ']', '[]',
  "o'", "'", '&', ' & ', 'm_s', 'm__ ', '%_%_%_%', 'é', 'e', 'ł', 'Ł', 'ł'.repeat(3), '\u2019', '\u20ac', '\u4e2d', '\u{1F600}', 'whit\u00a0', 'x'.repeat(99) + 'w', 'whit' + ' '.repeat(97), ' '.repeat(100) + 'a', 'smith', 'Smith', ' smith ', 'zzzz', 'yeoman', 'YEO', 'y', 'ÿ', 'whit' + '%'.repeat(96) + '[', 'whit' + '%'.repeat(95) + '[', '[^]]%', '[]]%', 'c[ç]', 'Ç'];
const search = S.map(text => ({ text, clientIds: sql(`EXEC dbo.usp_ClientSearch @SearchText = ${lit(text)}`).map(l => Number(l.split('|')[0])).filter(i => ids.has(i)) }));

writeFileSync('fixtures/legacy/collation/SQL_Latin1_General_CP1_CI_AS.json', JSON.stringify({ source: `${NAME} ${COLL}`, capturedBy: 'scripts/legacy-parity/capture-sql-collation.mjs', weights, primary, bestFit }) + '\n');
writeFileSync('fixtures/legacy/golden/sql-collation.json', JSON.stringify({ source: `${NAME} ${COLL}`, capturedBy: 'scripts/legacy-parity/capture-sql-collation.mjs', like: likeCases, order, search }, null, 1) + '\n');
console.log(`${weights.length} weights, ${Object.keys(bestFit).length} best-fit units, ${P.length}x${V.length} LIKE pairs, ${O.length} ordered, ${S.length} searches`);
