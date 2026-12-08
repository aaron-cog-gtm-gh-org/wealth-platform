// Side-by-side parity for slice 004: drives the running legacy PositionCheck.aspx and the running modern recon
// screen in Chrome. Pages: every statement date with breaks, each account's newest and first (no previous)
// statement, malformed/unknown/missing `stmt`, Check All for every date (clicked), Run Check, account switch,
// and the inline edit flows (Edit, Cancel, Update existing note, blank note, insert on a NEW row, reload).
// Exits 1 on any difference. The edit flows write RECON_NOTE: re-run pv-up.sh afterwards to restore the seed.
// Needs: legacy PV on :8080 (legacy-portfolio-viewer skill) and the modern app with its API (APP_URL).
// usage: node scripts/legacy-parity/compare-position-check.mjs   (env: PV_URL, APP_URL, CHROME)
import { readFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { chromium } from 'playwright-core';
import { signInModern } from './modern-sign-in.mjs';

const PV = process.env.PV_URL ?? 'http://localhost:8080';
const APP = process.env.APP_URL ?? 'http://localhost:4173';
const CHROME = process.env.CHROME ?? 'google-chrome';
const golden = JSON.parse(readFileSync('fixtures/legacy/golden/position-check.json', 'utf8'));

const browser = await chromium.launch({ executablePath: CHROME, args: ['--headless=new'] });
const legacy = await (await browser.newContext()).newPage(), modern = await (await browser.newContext()).newPage();
modern.on('pageerror', e => console.log('modern pageerror', modern.url(), e.message));

await legacy.goto(`${PV}/Login.aspx`);
await legacy.fill('#txtUser', process.env.PV_USER ?? 'PVADMIN');
await legacy.fill('#txtPwd', process.env.PV_PWD ?? 'portfolio1');
await Promise.all([legacy.waitForNavigation(), legacy.click('#btnLogin')]);
await signInModern(modern, APP);

const scrapeLegacy = () => legacy.evaluate(() => {
  const el = id => document.getElementById('ctl00_MainContent_' + id);
  const txt = e => (e?.textContent ?? '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
  const sel = id => { const s = el(id); return s ? { value: s.value, options: s.options.length } : null; };
  const grid = (id, map) => { const t = el(id); return t ? [...t.querySelectorAll('tr')].filter(r => r.querySelector('td')).map(r => [...r.querySelectorAll('td')].map(map)) : null; };
  return {
    message: txt(el('lblMsg')), acct: sel('ddlAcct'), date: sel('ddlDate'), allDate: sel('ddlAllDate'),
    gv: grid('gv', c => { const s = c.querySelector('select'), a = c.querySelector('textarea'); return s ? `select:${[...s.options].map(o => o.value).join('|')}=${s.value}` : a ? `textarea:${a.value.replace(/\r\n/g, '\n')}` : c.querySelector('img') ? '!' : c.querySelector('input') ? '' : txt(c); })?.map(r => r.slice(0, 12)) ?? null,
    gvAll: grid('gvAll', c => { const a = c.querySelector('a'); return a ? `View:${new URL(a.href).searchParams.get('acct')}/${new URL(a.href).searchParams.get('stmt')}` : txt(c); }),
  };
});
const scrapeModern = async () => {
  await modern.waitForSelector('[data-testid=recon]', { timeout: 60000 });
  return modern.evaluate(() => {
    const q = (id, root = document) => root.querySelector(`[data-testid=${id}]`);
    const txt = e => (e?.textContent ?? '').replace(/\s+/g, ' ').trim();
    const sel = id => { const s = q(id); return s ? { value: s.value, options: s.options.length } : null; };
    const COLS = ['isin', 'instrument', 'prev-qty', 'net-settled', 'expected', 'stmt-qty', 'diff'];
    const rows = [...document.querySelectorAll('[data-testid=recon-row]')].map(r => {
      const s = q('recon-status-select', r), a = q('recon-note-input', r);
      return ['!', ...COLS.map(c => txt(q('recon-' + c, r))), s ? `select:${[...s.options].map(o => o.value).join('|')}=${s.value}` : txt(q('recon-status', r)), a ? `textarea:${a.value}` : txt(q('recon-note', r)), txt(q('recon-updated-by', r)), txt(q('recon-updated', r))];
    });
    const all = [...document.querySelectorAll('[data-testid=recon-all-row]')].map(r => { const u = new URL(q('recon-all-view', r).href); return [txt(q('recon-all-acct-no', r)), txt(q('recon-all-client', r)), txt(q('recon-all-diffs', r)), `View:${u.searchParams.get('acct')}/${u.searchParams.get('stmt')}`]; });
    return { message: txt(q('recon-message')), acct: sel('recon-acct'), date: sel('recon-date'), allDate: sel('recon-all-date'), gv: q('recon-grid') ? rows : null, gvAll: q('recon-all-grid') ? all : null };
  });
};

// Mono's HtmlTextWriter indents the multiline TextBox content ("\r\n\t\t\t" + note); the browser drops only the
// newline, so the editor opens with leading tabs (and an untouched Update saves them). Counted, not a difference.
const stripIndent = l => ({ ...l, gv: l.gv?.map(r => r.map(c => c.replace(/^textarea:\t+/, 'textarea:'))) ?? null });
let checks = 0, diffs = 0, legacyRows = 0, monoIndent = 0;
function compare(label, l, m) {
  checks++;
  legacyRows += (l.gv?.length ?? 0) + (l.gvAll?.length ?? 0);
  if (isDeepStrictEqual(l, m)) return;
  if (isDeepStrictEqual(stripIndent(l), m)) { monoIndent++; return; }
  diffs++;
  console.log(`DIFF ${label}\n  legacy ${JSON.stringify(l)}\n  modern ${JSON.stringify(m)}`);
}
async function get(query) {
  await legacy.goto(`${PV}/PositionCheck.aspx${query ? '?' + query : ''}`);
  await modern.goto(`${APP}/?screen=recon${query ? '&' + query : ''}`);
  compare(`GET ${query}`, await scrapeLegacy(), await scrapeModern());
}

// GET pages
const pages = [];
for (const c of golden.checks) {
  const dates = c.dates.map(d => d.value);
  for (const d of dates) if (c.pages[d].rows || d === dates[0] || d === dates[dates.length - 1]) pages.push(`acct=${c.acctId}&stmt=${d}`);
}
for (const q of ['', 'acct=2038', 'acct=2038&stmt=bad', 'acct=2038&stmt=20990101', 'acct=nope&stmt=20260626', ...new Set(pages)]) await get(q);

// Check All for every date, clicked on both apps
for (const d of golden.allDates.map(o => o.value)) {
  await legacy.goto(`${PV}/PositionCheck.aspx`);
  await legacy.selectOption('#ctl00_MainContent_ddlAllDate', d);
  await Promise.all([legacy.waitForNavigation(), legacy.click('#ctl00_MainContent_btnAll')]);
  await modern.goto(`${APP}/?screen=recon`);
  await modern.selectOption('[data-testid=recon-all-date]', d);
  await modern.click('[data-testid=recon-all]');
  compare(`Check All ${d}`, await scrapeLegacy(), await scrapeModern());
}

// Account switch then Run Check on a chosen date, then the View link of Check All
async function both(label, onLegacy, onModern) {
  await onLegacy();
  await onModern();
  compare(label, await scrapeLegacy(), await scrapeModern());
}
const postback = fn => Promise.all([legacy.waitForNavigation(), fn()]);
await get('acct=2001&stmt=20261009');
await both('switch account to 2038', () => postback(() => legacy.selectOption('#ctl00_MainContent_ddlAcct', '2038')), () => modern.selectOption('[data-testid=recon-acct]', '2038'));
await both('Run Check 26-JUN-2026', async () => { await legacy.selectOption('#ctl00_MainContent_ddlDate', '20260626'); await postback(() => legacy.click('#ctl00_MainContent_btnRun')); },
  async () => { await modern.selectOption('[data-testid=recon-date]', '20260626'); await modern.click('[data-testid=recon-run]'); });
await both('Check All 26-JUN-2026 then View 2038', async () => { await legacy.selectOption('#ctl00_MainContent_ddlAllDate', '20260626'); await postback(() => legacy.click('#ctl00_MainContent_btnAll')); await legacy.click('a[href*="acct=2038&"]'); await legacy.waitForLoadState(); },
  async () => { await modern.selectOption('[data-testid=recon-all-date]', '20260626'); await modern.click('[data-testid=recon-all]'); await modern.click('[data-testid=recon-all-row]:has-text("Foxley") [data-testid=recon-all-view], a[href*="acct=2038&"]'); });

// Inline edit flows
const L = (i, ctl) => `#ctl00_MainContent_gv_ctl${String(i + 2).padStart(2, '0')}_${ctl}_${i}`;
const modernRow = i => modern.locator('[data-testid=recon-row]').nth(i);
async function edit(i) { await both(`Edit row ${i}`, () => postback(() => legacy.click(`#ctl00_MainContent_gv input[value=Edit] >> nth=${i}`)), () => modernRow(i).locator('[data-testid=recon-edit]').click()); }
async function update(i, status, note) {
  await both(`Update row ${i} ${status ?? '(untouched)'} ${JSON.stringify(note)}`, async () => {
    if (status) await legacy.selectOption(L(i, 'ddlStatus'), status);
    if (note != null) await legacy.fill(L(i, 'txtNote'), note);
    await postback(() => legacy.click('#ctl00_MainContent_gv input[value=Update]'));
  }, async () => {
    if (status) await modernRow(i).locator('[data-testid=recon-status-select]').selectOption(status);
    if (note != null) await modernRow(i).locator('[data-testid=recon-note-input]').fill(note);
    await modernRow(i).locator('[data-testid=recon-update]').click();
  });
}
async function cancel(i, note) {
  await both(`Cancel row ${i} after typing`, async () => { await legacy.fill(L(i, 'txtNote'), note); await postback(() => legacy.click('#ctl00_MainContent_gv input[value=Cancel]')); },
    async () => { await modernRow(i).locator('[data-testid=recon-note-input]').fill(note); await modernRow(i).locator('[data-testid=recon-cancel]').click(); });
}
await get('acct=2038&stmt=20260626');
await edit(0); await cancel(0, 'typed but cancelled');
await edit(0); await update(0, 'CHASED', 'Chased KSS again, awaiting corrected statement');
await get('acct=2038&stmt=20260626');
await edit(0); await update(0, null, null);
await edit(0); await update(0, 'WRITEOFF', '');
await get('acct=2038&stmt=20260626');
await get('acct=2038&stmt=20260703');
await edit(0); await update(0, 'RESOLVED', 'Late MT545 & contract note agree\nno action');
await get('acct=2038&stmt=20260703');
await get('acct=2038&stmt=20260626');

await browser.close();
console.log(`${checks} side-by-side checks, ${legacyRows} legacy grid rows: ${diffs} differences; ${monoIndent} editors differ only by Mono's textarea indent`);
process.exit(diffs ? 1 : 0);
