// Captures what the running legacy Holdings.aspx renders for every fixture account and statement
// date (plus the default, a date with no statement and a malformed date) into
// fixtures/legacy/golden/holdings.json. Needs PV up (plugins/pv-migration/skills/legacy-portfolio-viewer).
// usage: node scripts/legacy-parity/capture-holdings.mjs [--all-accounts <legacy checkout>] [--out file]
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

const PV = process.env.PV_URL ?? 'http://localhost:8080';
const USER = process.env.PV_USER ?? 'PVADMIN', PWD = process.env.PV_PWD ?? 'portfolio1';
const args = process.argv.slice(2);
const OUT = args.includes('--out') ? args[args.indexOf('--out') + 1] : 'fixtures/legacy/golden/holdings.json';

const decode = s => s.replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim();
const span = (html, id) => decode(html.match(new RegExp(`id="ctl00_MainContent_${id}"[^>]*>([\\s\\S]*?)</span>`))?.[1] ?? '');

let cookie = '';
async function req(path, init = {}) {
  const res = await fetch(PV + path, { ...init, redirect: 'manual', headers: { ...(init.headers ?? {}), cookie } });
  for (const c of res.headers.getSetCookie()) cookie = [...cookie.split('; ').filter(x => x && !x.startsWith(c.split('=')[0] + '=')), c.split(';')[0]].join('; ');
  return res;
}

export async function login() {
  const html = await (await req('/Login.aspx')).text();
  const hidden = Object.fromEntries([...html.matchAll(/<input type="hidden" name="([^"]+)" id="[^"]+" value="([^"]*)"/g)].map(m => [m[1], decode(m[2])]));
  const body = new URLSearchParams({ ...hidden, txtUser: USER, txtPwd: PWD, btnLogin: 'Log In' });
  const res = await req('/Login.aspx', { method: 'POST', body, headers: { 'content-type': 'application/x-www-form-urlencoded' } });
  if (res.status !== 302) throw new Error('PV login failed: ' + res.status);
}

export function parseHoldings(html) {
  const sel = html.match(/<select name="ctl00\$MainContent\$ddlDate"[\s\S]*?<\/select>/)?.[0] ?? '';
  const dates = [...sel.matchAll(/<option( selected="selected")? value="(\d+)">([^<]*)<\/option>/g)].map(m => ({ value: m[2], label: m[3], selected: !!m[1] }));
  const grid = html.match(/<table class="grid"[\s\S]*?<\/table>/)?.[0] ?? '';
  const rows = [...grid.matchAll(/<tr[^>]*>\s*(<td[\s\S]*?)<\/tr>/g)].map(r => {
    const [isin, instrument, qty, px, ccy, mv, mvGbp] = [...r[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map(c => decode(c[1]));
    return { isin, instrument, qty, px, ccy, mv, mvGbp };
  });
  return { acctNo: span(html, 'lblAcct'), client: span(html, 'lblClient'), safeCode: span(html, 'lblSafe'), dates, message: span(html, 'lblMsg'), rows, total: span(html, 'lblTotal') };
}

export async function holdings(acctId, stmt) {
  const res = await req(`/Holdings.aspx?acct=${acctId}${stmt === undefined ? '' : '&stmt=' + encodeURIComponent(stmt)}`);
  if (res.status !== 200) throw new Error(`Holdings acct=${acctId} stmt=${stmt}: HTTP ${res.status}`);
  return parseHoldings(await res.text());
}

export async function captureAccount(acctId) {
  const def = await holdings(acctId);
  const cases = [{ stmt: null, page: def }];
  for (const d of def.dates) cases.push({ stmt: d.value, page: await holdings(acctId, d.value) });
  for (const stmt of ['20260101', 'notadate']) cases.push({ stmt, page: await holdings(acctId, stmt) });
  return { acctId, cases };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  await login();
  const ai = args.indexOf('--all-accounts');
  const ids = ai >= 0
    ? readFileSync(args[ai + 1] + '/db/seed/03_ACCOUNT.sql', 'utf8').match(/VALUES \((\d+),/g).map(m => Number(m.match(/\d+/)[0]))
    : JSON.parse(readFileSync('fixtures/legacy/golden/holdings.json', 'utf8')).accounts.map(a => a.acctId);
  const accounts = [];
  for (const id of ids) { accounts.push(await captureAccount(id)); process.stdout.write('.'); }
  mkdirSync(dirname(OUT), { recursive: true });
  writeFileSync(OUT, JSON.stringify({ source: `${PV}/Holdings.aspx`, accounts }, null, 1) + '\n');
  console.log(`\n${accounts.length} accounts, ${accounts.reduce((s, a) => s + a.cases.length, 0)} pages -> ${OUT}`);
}
