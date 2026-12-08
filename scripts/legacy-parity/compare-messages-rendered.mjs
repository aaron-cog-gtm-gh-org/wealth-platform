// Side-by-side parity for the message browser: drives the running legacy MessageBrowser.aspx and the modern
// `messages` screen in Chrome for every query-string case and the List / pager / file-link flows, comparing
// the form, lblMsg, grid rows, pager, path (below the archive root) and raw text. Exits 1 on any difference.
// Needs: legacy PV on :8080 (plugins/pv-migration/skills/legacy-portfolio-viewer/pv-up.sh) and `npm run dev:full`.
// usage: node scripts/legacy-parity/compare-messages-rendered.mjs   (env: PV_URL, APP_URL, CHROME)
import { isDeepStrictEqual } from 'node:util';
import { chromium } from 'playwright-core';
import { signInModern } from './modern-sign-in.mjs';

const PV = process.env.PV_URL ?? 'http://localhost:8080';
const APP = process.env.APP_URL ?? 'http://localhost:5173';
const browser = await chromium.launch({ executablePath: process.env.CHROME ?? 'google-chrome', args: ['--headless=new'] });
const legacy = await (await browser.newContext()).newPage(), modern = await (await browser.newContext()).newPage();
modern.on('pageerror', e => console.log('modern pageerror', e.message));

await legacy.goto(`${PV}/Login.aspx`);
await legacy.fill('#txtUser', process.env.PV_USER ?? 'PVADMIN');
await legacy.fill('#txtPwd', process.env.PV_PWD ?? 'portfolio1');
await Promise.all([legacy.waitForNavigation(), legacy.click('#btnLogin')]);
await signInModern(modern, APP);

const norm = s => (s ?? '').replace(/\u00a0/g, ' ').trim();
const rel = s => norm(s).replace(/^.*?[\\/]archive[\\/]/, 'archive/').replace(/\\/g, '/');
const L = id => '#ctl00_MainContent_' + id, M = id => `[data-testid="${id}"]`;

const scrapeLegacy = async () => ({
  ...(await legacy.evaluate(() => {
    const g = id => document.getElementById('ctl00_MainContent_' + id);
    const trs = [...(g('gv')?.querySelectorAll(':scope > tbody > tr') ?? [])];
    const pagerRow = trs.find(r => r.querySelector('table'));
    return {
      type: g('ddlType').value, date: g('txtDate').value, safe: g('txtSafe').value, note: g('lblMsg').textContent,
      rows: trs.filter(r => r !== pagerRow && r.querySelector('td')).map(r => [...r.children].map(c => c.textContent)),
      pager: pagerRow ? [...pagerRow.querySelectorAll('td td')].map(c => (c.querySelector('a') ? '' : '*') + c.textContent) : [],
      path: g('lblPath').textContent, raw: document.querySelector('pre.rawmsg').textContent,
    };
  })),
});
const scrapeModern = async () => {
  await modern.waitForSelector(M('messages'));
  return modern.evaluate(() => {
    const q = id => document.querySelector(`[data-testid="${id}"]`);
    return {
      type: q('msg-type').value, date: q('msg-date').value, safe: q('msg-safe').value, note: q('msg-note')?.textContent ?? '',
      rows: [...document.querySelectorAll('[data-testid="msg-row"]')].map(r => [...r.children].map(c => c.textContent)),
      pager: [...(q('msg-pager')?.children ?? [])].map(c => (c.dataset.testid === 'msg-page-current' ? '*' : '') + c.textContent),
      path: q('msg-path')?.textContent ?? '', raw: q('msg-raw')?.textContent ?? '',
    };
  });
};
const clean = p => ({ ...p, note: norm(p.note), rows: p.rows.map(r => r.map(norm)), pager: p.pager.map(norm), path: rel(p.path), raw: p.raw.replace(/\r\n/g, '\n').trim() });

let n = 0, bad = 0;
async function check(label) {
  const [a, b] = [clean(await scrapeLegacy()), clean(await scrapeModern())];
  n++;
  if (!isDeepStrictEqual(a, b)) {
    bad++;
    for (const k of Object.keys(a)) if (!isDeepStrictEqual(a[k], b[k])) console.log(`DIFF ${label} ${k}\n  legacy ${JSON.stringify(a[k]).slice(0, 240)}\n  modern ${JSON.stringify(b[k]).slice(0, 240)}`);
  }
}
const nav = (p, url) => Promise.all([p.waitForLoadState('load'), p.goto(url)]);
const bothGet = async q => { await nav(legacy, `${PV}/MessageBrowser.aspx${q ? '?' + q : ''}`); await nav(modern, `${APP}/?screen=messages${q ? '&' + q : ''}`); await check('GET ?' + q); };
const list = async (type, date, safe) => {
  await legacy.selectOption(L('ddlType'), type); await legacy.fill(L('txtDate'), date); await legacy.fill(L('txtSafe'), safe);
  await Promise.all([legacy.waitForNavigation(), legacy.click(L('btnList'))]);
  await modern.selectOption(M('msg-type'), type); await modern.fill(M('msg-date'), date); await modern.fill(M('msg-safe'), safe);
  await modern.click(M('msg-list'));
  await check(`List ${type || 'All'}/${date}/${safe}`);
};
const pager = async (text, nth = 0) => {
  await Promise.all([legacy.waitForNavigation(), legacy.locator(`${L('gv')} td td a`, { hasText: new RegExp(`^${text.replace(/\./g, '\\.')}$`) }).nth(nth).click()]);
  await modern.locator(M('msg-page'), { hasText: new RegExp(`^${text.replace(/\./g, '\\.')}$`) }).nth(nth).click();
  await check(`pager ${text}#${nth}`);
};
// Legacy Back over a postback needs a form resubmission, so history is checked on the modern side only:
// Back from a file returns to the list (same page) it was opened from, Forward to the file, reload keeps it.
const same = async (label, before) => {
  const now = clean(await scrapeModern());
  n++;
  if (!isDeepStrictEqual(before, now)) { bad++; console.log(`DIFF ${label}\n  expected ${JSON.stringify(before).slice(0, 240)}\n  modern   ${JSON.stringify(now).slice(0, 240)}`); }
};
const openFirst = async () => {
  const list = clean(await scrapeModern());
  await Promise.all([legacy.waitForNavigation(), legacy.locator(`${L('gv')} tr td:first-child > a`).first().click()]);
  await modern.locator(M('msg-file')).first().click();
  await check('open first file');
  if (!modern.url().includes('file=')) { bad++; console.log('DIFF modern url not pushed', modern.url()); }
  const file = clean(await scrapeModern());
  await modern.goBack(); await same('back to list', list);
  await modern.goForward(); await same('forward to file', file);
  await modern.reload(); await same('reload file', file);
  await modern.goBack(); await modern.reload(); await same('reload list', list);
  await modern.goForward();
};
const leave = async () => {
  await modern.getByText('Settlement exceptions', { exact: true }).first().click();
  const u = new URL(modern.url());
  n++;
  if (['type', 'date', 'file'].some(k => u.searchParams.has(k))) { bad++; console.log('DIFF message params kept on', u.search); }
  await modern.getByText('Message browser', { exact: true }).first().click();
  await nav(legacy, `${PV}/MessageBrowser.aspx`);
  await check('nav back to messages');
};

for (const q of ['', 'type=', 'type=535', 'type=54x', 'type=xyz', 'date=15/07/2026', 'date=bad', 'type=54x&date=15/07/2026', 'type=535&date=09/10/2026',
  'file=MT545_10049_20260715_001.txt', 'file=MT535_16558_20261009_001.txt', 'file=MT544_11397_20260916_001.txt',
  'file=..%2F..%2FWeb.config', 'file=..%5C..%5CWeb.config', 'file=nope.txt', 'file='])
  await bothGet(q);

await bothGet('');
await list('', '', '');
await pager('3'); await pager('...', 0); await pager('20'); await pager('...', 1); await pager('...', 0);
await openFirst();
await list('MT54x', '15/07/2026', '');
await openFirst();
await leave();
await list('', 'bad', '');
await list('', '', '0016558');
await pager('2');
await list('', '31/12/2025', '');
await list('MT535', '', '10554');
await bothGet('type=54x');
await pager('2');
await list('', '15/7/2026', '');

console.log(`${n} rendered pages compared: ${bad} differences`);
await browser.close();
process.exit(bad ? 1 : 0);
