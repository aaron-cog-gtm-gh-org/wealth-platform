// Side-by-side parity for slice 007: drives the running legacy Admin.aspx and the running modern admin screen in
// Chrome. Compares the archive labels (Last Loaded / Load Time by format, Archive Root from the archive folder
// on), the users grid (Last Login only where the modern store has one: the harness's own PVADMIN sign-in), the Reload confirm text,
// Reload (counts kept, Last Loaded moves, "Archive reloaded."), Cancel on the confirm, and the message clearing
// on the next GET / navigation. Anything else exits 1.
// Needs: legacy PV on :8080 (legacy-portfolio-viewer skill) and the modern app with its API (APP_URL).
// usage: node scripts/legacy-parity/compare-admin.mjs   (env: PV_URL, APP_URL, CHROME)
import { isDeepStrictEqual } from 'node:util';
import { chromium } from 'playwright-core';
import { signInModern } from './modern-sign-in.mjs';

const PV = process.env.PV_URL ?? 'http://localhost:8080';
const APP = process.env.APP_URL ?? 'http://localhost:4173';
const CHROME = process.env.CHROME ?? 'google-chrome';
const browser = await chromium.launch({ executablePath: CHROME, args: ['--headless=new'] });
const legacy = await (await browser.newContext()).newPage(), modern = await (await browser.newContext()).newPage();
modern.on('pageerror', e => console.log('modern pageerror', e.message));
const dialogs = { legacy: [], modern: [] };
let accept = true;
for (const [k, p] of [['legacy', legacy], ['modern', modern]]) p.on('dialog', d => { dialogs[k].push(d.message()); accept ? d.accept() : d.dismiss(); });

await legacy.goto(`${PV}/Login.aspx`);
await legacy.fill('#txtUser', process.env.PV_USER ?? 'PVADMIN');
await legacy.fill('#txtPwd', process.env.PV_PWD ?? 'portfolio1');
await Promise.all([legacy.waitForNavigation(), legacy.click('#btnLogin')]);
await signInModern(modern, APP);

const LABELS = ['Root', '535', '54x', 'Stmts', 'Confs', 'Errs', 'Loaded', 'Ms', 'Msg'];
const TESTIDS = ['root', 'mt535', 'mt54x', 'statements', 'confirmations', 'parse-errors', 'loaded', 'load-time', 'message'];
const scrapeLegacy = () => legacy.evaluate(L => ({
  labels: L.map(id => (document.getElementById('ctl00_MainContent_lbl' + id)?.textContent ?? '').trim()),
  users: [...document.querySelectorAll('#ctl00_MainContent_gvUsers tr')].filter(r => r.querySelector('td')).map(r => [...r.querySelectorAll('td')].map(c => c.textContent.replace(/\u00a0/g, ' ').trim())),
}), LABELS);
const scrapeModern = async () => {
  await modern.waitForSelector('[data-testid=admin]', { timeout: 60000 });
  return modern.evaluate(T => ({
    labels: T.map(id => (document.querySelector(`[data-testid=admin-${id}]`)?.textContent ?? '').trim()),
    users: [...document.querySelectorAll('[data-testid=admin-user-row]')].map(r => ['id', 'name', 'role', 'active', 'last-login'].map(c => r.querySelector(`[data-testid=admin-user-${c}]`).textContent.trim())),
  }), TESTIDS);
};
const norm = p => ({
  labels: p.labels.map((v, i) => (i === 0 ? v.slice(v.lastIndexOf('archive')) : i === 6 ? /^\d\d\/\d\d\/\d{4} \d\d:\d\d:\d\d$/.test(v) : i === 7 ? /^\d+ ms$/.test(v) : v)),
  users: p.users.map(r => r.slice(0, 4)),
});
let checks = 0, diffs = 0;
const check = (name, a, b) => { checks++; if (!isDeepStrictEqual(a, b)) { diffs++; console.log('DIFF', name, JSON.stringify(a), JSON.stringify(b)); } };

const step = async (name, legacyAct, modernAct) => {
  await legacyAct(); await modernAct();
  const [l, m] = [await scrapeLegacy(), await scrapeModern()];
  check(name, norm(m), norm(l));
  return [l, m];
};
const getL = () => legacy.goto(`${PV}/Admin.aspx`), getM = () => modern.goto(`${APP}/?screen=admin`);
const clickL = () => Promise.all([legacy.waitForNavigation(), legacy.click('#ctl00_MainContent_btnReload')]);
const clickM = async () => { await modern.click('[data-testid=admin-reload]'); await modern.waitForTimeout(1500); };

const [l0, m0] = await step('first GET', getL, getM);
console.log('legacy', JSON.stringify(l0.labels), '\nmodern', JSON.stringify(m0.labels));
const signedIn = u => u.map(r => (r[0] === 'PVADMIN' ? /^\d\d\/\d\d\/\d{4} \d\d:\d\d$/.test(r[4]) : r[4]));
check('modern Last Login: only the harness sign-in (PVADMIN), legacy format', signedIn(m0.users), m0.users.map(r => (r[0] === 'PVADMIN' ? true : '')));
check('PVADMIN Last Login format as legacy', signedIn(m0.users).filter(v => v === true), signedIn(l0.users).filter(v => v === true));
await new Promise(r => setTimeout(r, 1100));
const [l1, m1] = await step('Reload archive', clickL, clickM);
check('confirm text', dialogs.modern, dialogs.legacy);
check('Last Loaded moves on Reload', [m1.labels[6] !== m0.labels[6], l1.labels[6] !== l0.labels[6]], [true, true]);
check('message', [m1.labels[8], l1.labels[8]], ['Archive reloaded.', 'Archive reloaded.']);
accept = false;
await legacy.click('#ctl00_MainContent_btnReload'); await legacy.waitForTimeout(800);
await modern.click('[data-testid=admin-reload]'); await modern.waitForTimeout(800);
const [l2, m2] = [await scrapeLegacy(), await scrapeModern()];
check('Cancel keeps the page', [norm(m2), m2.labels[6]], [norm(l2), m1.labels[6]]);
accept = true;
await step('GET after Reload (message cleared)', getL, getM);
await step('navigate away and back', getL, async () => { await modern.click('[data-testid=nav-exceptions]'); await modern.click('[data-testid=nav-admin]'); });
await step('Back after navigation', getL, async () => { await modern.goBack(); await modern.goForward(); });
console.log(`\n${checks} checks, ${diffs} differences; dialogs: ${JSON.stringify(dialogs)}`);
await browser.close();
process.exit(diffs ? 1 : 0);
