// Side-by-side parity for slice 003: drives the running legacy Settlements.aspx and the running modern
// exceptions + activity screens in Chrome for every seeded account (default window, full year 2026, a
// malformed query bound) and replays the page's flows (Show with good/bad/blank/inverted dates, account
// switch, browser Back, row → detail). Rows that differ only in the order of equal settle dates are counted
// separately (folder enumeration order, see specs/003-settlements/plan.md D3); anything else exits 1.
// Needs: legacy PV on :8080 (legacy-portfolio-viewer skill) and the modern app with its API (APP_URL).
// usage: node scripts/legacy-parity/compare-settlements.mjs   (env: PV_URL, APP_URL, CHROME)
import { readFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { chromium } from 'playwright-core';
import { signInModern } from './modern-sign-in.mjs';

const PV = process.env.PV_URL ?? 'http://localhost:8080';
const APP = process.env.APP_URL ?? 'http://localhost:4173';
const CHROME = process.env.CHROME ?? 'google-chrome';
const ids = JSON.parse(readFileSync('fixtures/legacy/seed/ACCOUNT.json', 'utf8')).map(a => a.ACCT_ID);

const browser = await chromium.launch({ executablePath: CHROME, args: ['--headless=new'] });
const legacy = await (await browser.newContext()).newPage(), modern = await (await browser.newContext()).newPage();
modern.on('pageerror', e => console.log('modern pageerror', modern.url(), e.message));

await legacy.goto(`${PV}/Login.aspx`);
await legacy.fill('#txtUser', process.env.PV_USER ?? 'PVADMIN');
await legacy.fill('#txtPwd', process.env.PV_PWD ?? 'portfolio1');
await Promise.all([legacy.waitForNavigation(), legacy.click('#btnLogin')]);
await signInModern(modern, APP);

const COLS = ['trade-date', 'settle-date', 'msg', 'dir', 'isin', 'instrument', 'qty', 'amount', 'ccy', 'ref'];
const scrapeLegacy = () => legacy.evaluate(() => {
  const t = id => (document.getElementById('ctl00_MainContent_' + id)?.textContent ?? '').replace(/\u00a0/g, ' ').trim();
  const v = id => document.getElementById('ctl00_MainContent_' + id)?.value ?? '';
  return {
    acctNo: t('lblAcct'), client: t('lblClient'), safeCode: t('lblSafe'), from: v('txtFrom'), to: v('txtTo'), message: t('lblMsg'),
    rows: [...document.querySelectorAll('table.grid tr')].filter(r => r.querySelector('td')).map(r => [...r.querySelectorAll('td')].map(c => c.textContent.replace(/\u00a0/g, ' ').trim())),
  };
});
const scrapeModern = async (pre = 'settle') => {
  await modern.waitForSelector(`[data-testid=${pre === 'settle' ? 'settlements' : 'activity-settlements'}]`, { timeout: 60000 });
  return modern.evaluate(([pre, COLS]) => {
    const t = id => (document.querySelector(`[data-testid=${pre}-${id}]`)?.textContent ?? '').trim();
    const v = id => { const e = document.querySelector(`[data-testid=${pre}-${id}]`); return e ? (e.value ?? e.textContent).trim() : ''; };
    return {
      acctNo: t('acct-no'), client: t('client'), safeCode: pre === 'settle' ? t('safe-code') : null, from: v('from'), to: v('to'), message: t('message'),
      rows: [...document.querySelectorAll(`[data-testid=${pre}-row]`)].map(r => COLS.map(c => r.querySelector(`[data-testid=${pre}-${c}]`).textContent.trim())),
    };
  }, [pre, COLS]);
};

let checks = 0, rows = 0;
const diffs = [], tieOnly = [];
const sorted = r => r.map(x => x.join('|')).sort();
const compare = (label, l, m) => {
  checks++; rows += l.rows.length;
  if (isDeepStrictEqual(l, m)) return;
  if (isDeepStrictEqual({ ...l, rows: sorted(l.rows) }, { ...m, rows: sorted(m.rows) }) && isDeepStrictEqual(l.rows.map(r => r[1]), m.rows.map(r => r[1]))) tieOnly.push(label);
  else diffs.push({ label, legacy: l, modern: m });
};
const both = async (label, q) => {
  await legacy.goto(`${PV}/Settlements.aspx?${q}`);
  const l = await scrapeLegacy();
  await modern.goto(`${APP}/?screen=exceptions&${q}`);
  compare(`exceptions ${label}`, l, await scrapeModern());
  await modern.goto(`${APP}/?screen=activity&${q}`);
  compare(`activity ${label}`, { ...l, safeCode: null }, await scrapeModern('activity'));
};
const show = async (label, from, to) => {
  await legacy.fill('#ctl00_MainContent_txtFrom', from); await legacy.fill('#ctl00_MainContent_txtTo', to);
  await Promise.all([legacy.waitForNavigation(), legacy.click('#ctl00_MainContent_btnShow')]);
  await modern.fill('[data-testid=settle-from]', from); await modern.fill('[data-testid=settle-to]', to);
  await modern.click('[data-testid=settle-show]');
  await modern.waitForTimeout(50);
  compare(`flow: show ${label}`, await scrapeLegacy(), await scrapeModern());
};

for (const id of ids) {
  await both(`${id} default`, `acct=${id}`);
  await both(`${id} 2026`, `acct=${id}&from=01/01/2026&to=31/12/2026`);
  await both(`${id} from=bad`, `acct=${id}&from=bad&to=31/07/2026`);
}

// Redirects: legacy → ClientSearch.aspx, modern → client search stand-in (c360 until 002).
for (const q of ['acct=9999', 'acct=x']) {
  await legacy.goto(`${PV}/Settlements.aspx?${q}`);
  await modern.goto(`${APP}/?screen=exceptions&${q}`);
  await modern.waitForTimeout(300);
  const l = new URL(legacy.url()).pathname, m = new URL(modern.url()).searchParams.get('screen');
  checks++;
  if (l !== '/ClientSearch.aspx' || m !== 'c360') diffs.push({ label: `redirect ${q}`, legacy: l, modern: m });
}

// Flows on 01028-01: Show (good, bad formats keep the old grid, blank, inverted, same day), Back, switch account.
await legacy.goto(`${PV}/Settlements.aspx?acct=2038`);
await modern.goto(`${APP}/?screen=exceptions&acct=2038`);
compare('flow: open 2038', await scrapeLegacy(), await scrapeModern());
await show('01/07–31/07', '01/07/2026', '31/07/2026');
await show('2026-07-01 (bad)', '2026-07-01', '31/07/2026');
await show('blank to (bad)', '01/07/2026', '');
await show('1/7/2026 (bad)', '1/7/2026', '31/7/2026');
await show('full year', '01/01/2026', '31/12/2026');
await show('inverted', '31/07/2026', '01/07/2026');
await show('same day', '15/07/2026', '15/07/2026');
await show('2026 again', '01/01/2026', '31/12/2026');

// Row → detail: every value equals the clicked row.
{
  const r = modern.locator('[data-testid=settle-row]').nth(2);
  const cells = await r.locator('span').allTextContents();
  await r.click();
  const d = await modern.evaluate(() => Object.fromEntries([...document.querySelectorAll('[data-testid^=settle-detail-]')].map(e => [e.dataset.testid.slice(14), e.textContent.trim()])));
  checks++;
  const want = { ref: cells[9], 'trade-date': cells[0], 'settle-date': cells[1], isin: cells[4], quantity: cells[6] };
  for (const [k, v] of Object.entries(want)) if (d[k] !== v) diffs.push({ label: `detail ${k}`, legacy: v, modern: d[k] });
  if (!d.file || !d['day-folder'] || !d.function) diffs.push({ label: 'detail file/folder/function', legacy: 'present', modern: d });
  console.log('detail of row 3:', JSON.stringify(d));
}

await legacy.goto(`${PV}/Settlements.aspx?acct=2001`);
await modern.selectOption('[data-testid=settlements] select[aria-label=Account]', '2001');
compare('flow: switch to 2001', await scrapeLegacy(), await scrapeModern());
// Legacy Show is a postback (URL unchanged); modern pushes ?from=&to=, so Back returns to the last shown window.
await modern.goBack();
await legacy.goto(`${PV}/Settlements.aspx?acct=2038&from=01/01/2026&to=31/12/2026`);
compare('flow: back to 2038 2026 (modern history)', await scrapeLegacy(), await scrapeModern());

await browser.close();
for (const d of diffs.slice(0, 10)) {
  const keys = d.legacy && d.modern && typeof d.legacy === 'object' && typeof d.modern === 'object' ? Object.keys(d.legacy).filter(k => !isDeepStrictEqual(d.legacy[k], d.modern?.[k])) : [null];
  for (const k of keys) console.log('DIFF', d.label, k ?? '', '\n legacy', String(JSON.stringify(k ? d.legacy[k] : d.legacy)).slice(0, 300), '\n modern', String(JSON.stringify(k ? d.modern?.[k] : d.modern)).slice(0, 300));
}
console.log(`tie order only (equal settle dates): ${tieOnly.length}${tieOnly.length ? ' — ' + tieOnly.slice(0, 6).join(', ') + (tieOnly.length > 6 ? ', …' : '') : ''}`);
console.log(`${ids.length} accounts, ${checks} side-by-side checks, ${rows} legacy rows: ${diffs.length} differences`);
process.exit(diffs.length ? 1 : 0);
