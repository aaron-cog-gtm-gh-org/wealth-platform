// Side-by-side parity: drives the running legacy Holdings.aspx and the running modern portfolio
// screen in Chrome for every fixture account and statement date (plus default, a date with no
// statement and a malformed date), then replays the user flows (statement dropdown, account switch,
// browser back) in both apps. Exits 1 on any difference.
// Needs: legacy PV on :8080 (plugins/pv-migration/skills/legacy-portfolio-viewer/pv-up.sh) and `npm run dev:full`.
// usage: node scripts/legacy-parity/compare-rendered.mjs   (env: PV_URL, APP_URL, CHROME)
import { readFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { chromium } from 'playwright-core';

const PV = process.env.PV_URL ?? 'http://localhost:8080';
const APP = process.env.APP_URL ?? 'http://localhost:5173';
const CHROME = process.env.CHROME ?? 'google-chrome';
const accounts = JSON.parse(readFileSync('fixtures/legacy/reference/accounts.json', 'utf8'));

const browser = await chromium.launch({ executablePath: CHROME, args: ['--headless=new', '--disable-renderer-backgrounding', '--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows'] });
const legacy = await (await browser.newContext()).newPage(), modern = await (await browser.newContext()).newPage();
modern.on('pageerror', e => console.log('modern pageerror', modern.url(), e.message));
const pending = new Set();
const consoleLog = [];
modern.on('console', m => { consoleLog.push(m.type() + ' ' + m.text().slice(0, 200)); if (consoleLog.length > 20) consoleLog.shift(); });
modern.on('request', r => pending.add(r.url())); modern.on('requestfinished', r => pending.delete(r.url())); modern.on('requestfailed', r => { pending.delete(r.url()); console.log('modern requestfailed', r.url(), r.failure()?.errorText); });

await legacy.goto(`${PV}/Login.aspx`);
await legacy.fill('#txtUser', process.env.PV_USER ?? 'PVADMIN');
await legacy.fill('#txtPwd', process.env.PV_PWD ?? 'portfolio1');
await Promise.all([legacy.waitForNavigation(), legacy.click('#btnLogin')]);
// Modern portfolio is behind the PV sign-in (WP-102): same user, same tab for the whole run.
await modern.goto(`${APP}/?screen=login`);
await modern.fill('[data-testid=pv-login-user]', process.env.PV_USER ?? 'PVADMIN');
await modern.fill('[data-testid=pv-login-pwd]', process.env.PV_PWD ?? 'portfolio1');
await Promise.all([modern.waitForURL(u => !u.search.includes('screen=login')), modern.click('[data-testid=pv-login-submit]')]);

const scrapeLegacy = () => legacy.evaluate(() => {
  const t = id => (document.getElementById('ctl00_MainContent_' + id)?.textContent ?? '').replace(/\u00a0/g, ' ').trim();
  const sel = document.getElementById('ctl00_MainContent_ddlDate');
  return {
    acctNo: t('lblAcct'), client: t('lblClient'), safeCode: t('lblSafe'),
    dates: [...(sel?.options ?? [])].map(o => o.textContent.trim()), shown: sel?.value ?? '',
    message: t('lblMsg'), total: t('lblTotal'),
    rows: [...document.querySelectorAll('table.grid tr')].filter(r => r.querySelector('td')).map(r => [...r.querySelectorAll('td')].map(c => c.textContent.replace(/\u00a0/g, ' ').trim())),
  };
});
const scrapeModern = async () => {
  await modern.bringToFront();
  await modern.waitForSelector('[data-testid=custody-holdings]', { timeout: 60000 }).catch(async e => { console.log('modern did not render', modern.url(), [...pending].slice(0, 8), consoleLog, await modern.evaluate(() => document.readyState + ' ' + document.documentElement.outerHTML.length + ' ' + document.getElementById('root')?.innerHTML.length), (await modern.textContent('body')).slice(0, 300)); throw e; });
  return modern.evaluate(() => {
    const t = id => (document.querySelector(`[data-testid=${id}]`)?.textContent ?? '').trim();
    const sel = document.querySelector('[data-testid=custody-stmt]');
    return {
      acctNo: t('custody-acct-no'), client: t('custody-client'), safeCode: t('custody-safe-code'),
      dates: [...sel.options].map(o => o.textContent.trim()), shown: sel.value,
      message: t('custody-message'), total: t('custody-total'),
      rows: [...document.querySelectorAll('[data-testid=custody-row]')].map(r => ['isin', 'instrument', 'qty', 'px', 'ccy', 'mv', 'mvGbp'].map(c => r.querySelector(`[data-col=${c}]`).textContent.trim())),
    };
  });
};

let checks = 0, rows = 0;
const diffs = [];
const compare = (label, l, m) => {
  checks++; rows += l.rows.length;
  if (!isDeepStrictEqual(l, m)) diffs.push({ label, legacy: l, modern: m });
};
const both = async (label, q) => {
  await legacy.goto(`${PV}/Holdings.aspx?${q}`);
  await modern.goto(`${APP}/?screen=portfolio&${q}`);
  compare(label, await scrapeLegacy(), await scrapeModern());
};

for (const a of accounts) {
  await both(`${a.acctNo} default`, `acct=${a.acctId}`);
  const dates = await legacy.$$eval('#ctl00_MainContent_ddlDate option', os => os.map(o => o.value));
  for (const d of dates) await both(`${a.acctNo} ${d}`, `acct=${a.acctId}&stmt=${d}`);
  for (const d of ['20260101', 'notadate']) await both(`${a.acctNo} ${d}`, `acct=${a.acctId}&stmt=${d}`);
}

// Flows: pick statement dates from the dropdown, switch account, go back.
const a = accounts.find(x => x.acctId === 2038) ?? accounts[0], b = accounts.find(x => x.acctId !== a.acctId);
await legacy.goto(`${PV}/Holdings.aspx?acct=${a.acctId}`);
await modern.goto(`${APP}/?screen=portfolio&acct=${a.acctId}`);
await modern.waitForSelector('[data-testid=custody-holdings]');
for (const d of ['20260626', '20260515', '20261009']) {
  await Promise.all([legacy.waitForNavigation(), legacy.selectOption('#ctl00_MainContent_ddlDate', d)]);
  await modern.selectOption('[data-testid=custody-stmt]', d);
  compare(`flow: select ${d}`, await scrapeLegacy(), await scrapeModern());
  if (!modern.url().includes(`stmt=${d}`) || !legacy.url().includes(`stmt=${d}`)) diffs.push({ label: `flow: url ${d}`, legacy: legacy.url(), modern: modern.url() });
}
await legacy.goBack(); await modern.goBack();
// Known legacy defect (spec FR-056, retro): after Back, Chrome restores the dropdown's last value, so
// legacy shows the 20261009 option above the 20260515 grid. Modern keeps the select on the shown date.
{
  const l = await scrapeLegacy(), m = await scrapeModern(), stmt = new URL(modern.url()).searchParams.get('stmt');
  compare('flow: back (grid)', { ...l, shown: null }, { ...m, shown: null });
  if (m.shown !== stmt) diffs.push({ label: 'flow: back select', legacy: stmt, modern: m.shown });
  console.log(`after back: legacy select ${l.shown} over ${stmt} grid (legacy defect); modern select ${m.shown}`);
}
await legacy.goto(`${PV}/Holdings.aspx?acct=${b.acctId}`);
await modern.selectOption('select[aria-label=Account]', String(b.acctId));
compare(`flow: switch to ${b.acctNo}`, await scrapeLegacy(), await scrapeModern());

await browser.close();
for (const d of diffs.slice(0, 10)) {
  const keys = typeof d.legacy === 'object' ? Object.keys(d.legacy).filter(k => !isDeepStrictEqual(d.legacy[k], d.modern[k])) : [null];
  for (const k of keys) console.log('DIFF', d.label, k ?? '', '\n legacy', JSON.stringify(k ? d.legacy[k] : d.legacy).slice(0, 300), '\n modern', JSON.stringify(k ? d.modern[k] : d.modern).slice(0, 300));
}
console.log(`${accounts.length} accounts, ${checks} side-by-side pages, ${rows} legacy rows: ${diffs.length} differences`);
process.exit(diffs.length ? 1 : 0);
