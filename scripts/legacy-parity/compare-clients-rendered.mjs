// Side-by-side parity for slice 002: drives legacy ClientSearch.aspx / ClientSummary.aspx and the modern c360
// screen in Chrome with the same inputs (baseline searches, pager, session return, every client summary,
// malformed cids, Holdings link) and compares what each renders. Exits 1 on any difference.
// Needs: legacy PV on :8080 (legacy-portfolio-viewer skill) and `npm run dev:full`.
// usage: node scripts/legacy-parity/compare-clients-rendered.mjs   (env: PV_URL, APP_URL, CHROME)
import { readFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { chromium } from 'playwright-core';
import { signInModern } from './modern-sign-in.mjs';

const PV = process.env.PV_URL ?? 'http://localhost:8080';
const APP = process.env.APP_URL ?? 'http://localhost:5173';
const CHROME = process.env.CHROME ?? 'google-chrome';
const CLIENT = JSON.parse(readFileSync('fixtures/legacy/seed/CLIENT.json', 'utf8'));

const browser = await chromium.launch({ executablePath: CHROME, args: ['--headless=new'] });
const legacy = await (await browser.newContext()).newPage(), modern = await (await browser.newContext()).newPage();
modern.on('pageerror', e => console.log('modern pageerror', modern.url(), e.message));

await legacy.goto(`${PV}/Login.aspx`);
await legacy.fill('#txtUser', process.env.PV_USER ?? 'PVADMIN');
await legacy.fill('#txtPwd', process.env.PV_PWD ?? 'portfolio1');
await Promise.all([legacy.waitForNavigation(), legacy.click('#btnLogin')]);
await signInModern(modern, APP);

const L = 'ctl00_MainContent_';
const scrapeLegacySearch = () => legacy.evaluate(L => {
  const t = id => (document.getElementById(L + id)?.textContent ?? '').replace(/\u00a0/g, ' ').trim();
  const gv = document.getElementById(L + 'gv');
  const trs = gv ? [...gv.rows].filter(r => r.parentElement.closest('table') === gv) : [];
  const pagerRow = trs.find(r => r.querySelector('table'));
  return {
    page: 'search', err: t('lblErr'), msg: t('lblMsg'), box: document.getElementById(L + 'txtSearch')?.value ?? null,
    rows: trs.filter(r => r !== pagerRow && r.querySelector('td')).map(r => [...r.cells].map(c => c.textContent.replace(/\u00a0/g, ' ').trim())),
    pager: pagerRow ? [...pagerRow.querySelectorAll('td td')].map(c => c.textContent.trim() + (c.querySelector('a') ? '' : '*')) : [],
  };
}, L);
const scrapeModernSearch = () => modern.evaluate(() => {
  const t = id => (document.querySelector(`[data-testid=${id}]`)?.textContent ?? '').trim();
  return {
    page: 'search', err: t('c360-search-err'), msg: t('c360-search-msg'), box: document.querySelector('[data-testid=c360-search-input]')?.value ?? null,
    rows: [...document.querySelectorAll('[data-testid=c360-search-row]')].map(r => ['ref', 'name', 'adviser', 'status', 'acctCount'].map(c => r.querySelector(`[data-col=${c}]`).textContent.trim())),
    pager: [...document.querySelectorAll('[data-testid=c360-search-pager] > *')].map(e => e.textContent.trim() + (e.tagName === 'A' ? '' : '*')),
  };
});
const scrapeLegacySummary = () => legacy.evaluate(L => {
  if (!location.pathname.endsWith('ClientSummary.aspx')) return { page: location.pathname.replace(/^\//, '') };
  const t = id => (document.getElementById(L + id)?.textContent ?? '').replace(/\u00a0/g, ' ').trim();
  const gv = document.getElementById(L + 'gv');
  return {
    page: 'summary', header: ['lblRef', 'lblName', 'lblAdviser', 'lblStatus', 'lblSince'].map(t), total: t('lblTotal'),
    rows: gv ? [...gv.rows].filter(r => r.querySelector('td')).map(r => [...r.cells].slice(0, 9).map(c => c.textContent.replace(/\u00a0/g, ' ').trim())
      .concat([[...r.cells[9].querySelectorAll('a')].map(a => a.textContent.trim() + ':' + a.getAttribute('href').split('acct=')[1]).join(' ')])) : [],
  };
}, L);
const scrapeModernSummary = () => modern.evaluate(() => {
  if (!document.querySelector('[data-testid=c360-summary]')) return { page: document.querySelector('[data-testid=c360-search]') ? 'ClientSearch.aspx' : 'none' };
  const t = id => (document.querySelector(`[data-testid=${id}]`)?.textContent ?? '').trim();
  const acct = new URLSearchParams(location.search).get('acct');
  return {
    page: 'summary', header: ['ref', 'name', 'adviser', 'status', 'since'].map(k => t('c360-summary-' + k)), total: t('c360-summary-total'),
    rows: [...document.querySelectorAll('[data-testid=c360-summary-row]')].map(r => ['acctNo', 'acctType', 'ccy', 'safeCode', 'status', 'opened', 'closed', 'stmtDate', 'mktVal'].map(c => r.querySelector(`[data-col=${c}]`).textContent.trim())
      .concat([[...r.querySelectorAll('[data-col=links] a')].map(a => a.textContent.trim()).join(' ')])),
    acct,
  };
});

let checks = 0;
const diffs = [];
const compare = (label, l, m) => { checks++; if (!isDeepStrictEqual(l, m)) diffs.push({ label, legacy: l, modern: m }); };
const settle = () => modern.waitForTimeout(150);

// Modern Settlements/Holdings link text carries no acct id; compare legacy hrefs against the acct the modern link opens.
const linkIds = rows => rows.map(r => r[9]);
const stripIds = s => s && s.page === 'summary' ? { ...s, rows: s.rows.map(r => [...r.slice(0, 9), r[9].replace(/:\d+/g, '')]) } : s;

async function legacySearch(text) {
  if (!(await legacy.$(`#${L}txtSearch`))) throw new Error(`legacy not on ClientSearch: ${legacy.url()} ${(await legacy.textContent('body')).replace(/\s+/g, ' ').slice(0, 200)}`);
  await legacy.fill(`#${L}txtSearch`, text); await Promise.all([legacy.waitForNavigation(), legacy.click(`#${L}btnSearch`)]); }
async function modernSearch(text) { await modern.fill('[data-testid=c360-search-input]', text); await modern.click('[data-testid=c360-search-button]'); await settle(); }
async function legacyPage(n) { if (process.env.DEBUG) console.log("page", n); await Promise.all([legacy.waitForNavigation(), legacy.click(`#${L}gv td td a:text-is("${n}")`)]); }
async function modernPage(n) { await modern.click(`[data-testid=c360-search-pager] a:text-is("${n}")`); await settle(); }
const freshModern = async (q = '') => { await modern.goto(`${APP}/?screen=c360${q}`); await modern.waitForSelector('[data-testid=c360-search]'); };

// Searches (baseline texts + SQL edge cases), each followed by every pager page. ASCII only: PV serves pages
// without a charset, so a browser posts windows-1252 and non-ASCII input hits request validation / UTF-8
// decoding (retro.md, legacy defect); the server-side semantics of non-ASCII input are covered by clients.json.
const texts = ['', 'whit', 'PV20', 'PV2027', 'c2017', 'trust', ' smith ', 'MRS', '%', '_', "o'", 'zzzz', '[a-c]%', 'm_s', '&', 'Whitlock ', ' mr', 'y'];
await legacy.goto(`${PV}/ClientSearch.aspx`); await freshModern();
for (const text of texts) {
  if (process.env.DEBUG) console.log("text", JSON.stringify(text));
  await legacySearch(text); await modernSearch(text);
  const l = await scrapeLegacySearch();
  compare(`search ${JSON.stringify(text)}`, l, await scrapeModernSearch());
  for (const p of l.pager.filter(x => !x.endsWith('*'))) {
    await legacyPage(p); await modernPage(p);
    compare(`search ${JSON.stringify(text)} page ${p}`, await scrapeLegacySearch(), await scrapeModernSearch());
  }
}

// Session flows: return to the search page (nav away and back), page index kept across a new search.
await legacySearch(''); await modernSearch(''); await legacyPage('2'); await modernPage('2');
await legacySearch('MRS'); await modernSearch('MRS');
await legacySearch(''); await modernSearch('');
compare('blank → page 2 → MRS → blank', await scrapeLegacySearch(), await scrapeModernSearch());
await legacyPage('2'); await modernPage('2');
await legacy.goto(`${PV}/ClientSearch.aspx`);
await modern.click('text=Portfolio detail'); await settle(); await modern.click('text=Client 360'); await settle();
compare('page 2 → navigate away and back', await scrapeLegacySearch(), await scrapeModernSearch());
await legacySearch('whit'); await modernSearch('whit');
await legacy.goto(`${PV}/ClientSearch.aspx`); await freshModern();
compare('whit → reload (session)', await scrapeLegacySearch(), await scrapeModernSearch());
await legacy.goto(`${PV}/ClientSearch.aspx?err=1`); await freshModern('&err=1');
compare('?err=1', await scrapeLegacySearch(), await scrapeModernSearch());

// Client name link → summary.
await legacy.goto(`${PV}/ClientSearch.aspx`); await freshModern();
await legacySearch('whit'); await modernSearch('whit');
await Promise.all([legacy.waitForNavigation(), legacy.click('text=Miss M Whitlock')]);
await modern.click('[data-testid=c360-search-row] a'); await settle();
const linked = await scrapeModernSummary();
delete linked.acct;
compare('whit → client link', stripIds(await scrapeLegacySummary()), stripIds(linked));

// Every client summary + malformed cids.
const cids = [...CLIENT.map(c => String(c.CLIENT_ID)), '9999', 'abc', '', ' 1028', '+1028', '01028', '1028.0', '2147483648'];
for (const cid of cids) {
  await legacy.goto(`${PV}/ClientSummary.aspx?cid=${encodeURIComponent(cid)}`);
  await modern.goto(`${APP}/?screen=c360&cid=${encodeURIComponent(cid)}`);
  await modern.waitForSelector('[data-testid=c360-search]');
  const l = await scrapeLegacySummary(), m = await scrapeModernSummary();
  const mm = { ...m };
  delete mm.acct;
  compare(`summary cid=${JSON.stringify(cid)}`, stripIds(l), stripIds(mm));
  if (l.page === 'summary' && m.page === 'summary') {
    // The acct each link opens.
    const ids = linkIds(l.rows);
    for (let i = 0; i < ids.length; i++) {
      for (const [kind, screen] of [['Holdings', 'portfolio'], ['Settlements', 'exceptions']]) {
        const want = ids[i].match(new RegExp(kind + ':(\\d+)'))?.[1] ?? null;
        const link = modern.locator('[data-testid=c360-summary-row]').nth(i).locator(`[data-col=links] a:text-is("${kind}")`);
        if (!(await link.count())) { compare(`summary ${cid} row ${i} ${kind}`, want, null); continue; }
        await link.click(); await settle();
        const u = new URL(modern.url());
        compare(`summary ${cid} row ${i} ${kind}`, [want, screen], [u.searchParams.get('acct'), u.searchParams.get('screen')]);
        await modern.goBack(); await modern.waitForSelector('[data-testid=c360-summary]');
      }
    }
  }
}

// Holdings link lands on the same Holdings page.
await legacy.goto(`${PV}/ClientSummary.aspx?cid=1028`);
await Promise.all([legacy.waitForNavigation(), legacy.click('text=Holdings >> nth=0')]);
await modern.goto(`${APP}/?screen=c360&cid=1028`); await modern.waitForSelector('[data-testid=c360-summary]');
await modern.click('[data-testid=c360-summary-row] >> nth=0 >> text=Holdings'); await modern.waitForSelector('[data-testid=custody-holdings]');
compare('1028 Holdings link', await legacy.evaluate(L => [document.getElementById(L + 'lblAcct').textContent.trim(), document.getElementById(L + 'lblTotal').textContent.trim()], L),
  await modern.evaluate(() => [document.querySelector('[data-testid=custody-acct-no]').textContent.trim(), document.querySelector('[data-testid=custody-total]').textContent.trim()]));

// Portal home summary for the client in context.
for (const cid of ['1028', '1077', '1032']) {
  await legacy.goto(`${PV}/ClientSummary.aspx?cid=${cid}`);
  await modern.goto(`${APP}/?screen=home&cid=${cid}`); await modern.waitForSelector('[data-testid=home-pv-summary]');
  const l = await scrapeLegacySummary();
  compare(`home cid=${cid}`, { total: l.total, rows: l.rows.map(r => [r[0], r[1], r[7], r[8]]) },
    await modern.evaluate(() => ({ total: document.querySelector('[data-testid=home-pv-total]').textContent.trim(), rows: [...document.querySelectorAll('[data-testid=home-pv-row]')].map(r => ['acctNo', 'acctType', 'stmtDate', 'mktVal'].map(c => r.querySelector(`[data-col=${c}]`).textContent.trim())) })));
}

await browser.close();
for (const d of diffs.slice(0, 10)) console.log('DIFF', d.label, '\n  legacy', JSON.stringify(d.legacy), '\n  modern', JSON.stringify(d.modern));
console.log(`${checks} side-by-side checks, ${diffs.length} differences`);
process.exit(diffs.length ? 1 : 0);
