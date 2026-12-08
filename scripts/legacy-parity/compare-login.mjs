// Side by side in Chrome (slice 006): legacy Login.aspx / BasePage / Site.Master vs the modern sign-in gate, role
// gates, nav and Log out. Failed sign-ins (baseline + capture-login inputs), sign-in per role, every gated page by
// link and URL, ?err=1, reload, Log out, deep links after Log out, ReturnUrl, Last Login on Admin.
// The disabled branch needs a user whose password is known: it is covered by capture-login.mjs + auth.parity.test.ts.
// usage: node scripts/legacy-parity/compare-login.mjs   (env: PV_URL, APP_URL, CHROME, PV_PWD)
import { isDeepStrictEqual } from 'node:util';
import { chromium } from 'playwright-core';

const PV = process.env.PV_URL ?? 'http://localhost:8080';
const APP = process.env.APP_URL ?? 'http://localhost:4173';
const PWD = process.env.PV_PWD ?? 'portfolio1';
const browser = await chromium.launch({ executablePath: process.env.CHROME ?? 'google-chrome', args: ['--headless=new'] });
let checks = 0;
const diffs = [];
const same = (what, l, m) => { checks++; if (!isDeepStrictEqual(l, m)) diffs.push({ what, legacy: l, modern: m }); };

const PAGES = { c360: 'ClientSearch.aspx', recon: 'PositionCheck.aspx', messages: 'MessageBrowser.aspx', admin: 'Admin.aspx' };
const NAV = { navClients: 'c360', navCheck: 'recon', navBrowser: 'messages', navAdmin: 'admin' };

const L = {
  /** Where the page is: login | the modern screen id of a PV page; err label; signed-in user; nav entries. */
  async state(p) {
    const path = new URL(p.url()).pathname.slice(1);
    const where = path === 'Login.aspx' ? 'login' : Object.keys(PAGES).find(k => PAGES[k] === path) ?? path;
    return p.evaluate(where => ({
      where,
      err: where === 'login' ? document.getElementById('lblErr')?.textContent ?? '' : document.getElementById('ctl00_MainContent_lblErr')?.textContent ?? '',
      user: document.getElementById('ctl00_lblUser')?.textContent ?? null,
      nav: [...document.querySelectorAll('a[id^=ctl00_nav]')].map(a => a.id.replace('ctl00_', '')),
      fields: where === 'login' ? [document.getElementById('txtUser').value, document.getElementById('txtPwd').value] : null,
    }), where).then(s => ({ ...s, nav: s.nav.map(n => NAV[n]) }));
  },
  async login(p, user, pwd) {
    if (!new URL(p.url()).pathname.endsWith('Login.aspx')) await p.goto(`${PV}/Login.aspx`);
    await p.fill('#txtUser', user); await p.fill('#txtPwd', pwd);
    await Promise.all([p.waitForNavigation(), p.click('#btnLogin')]);
  },
  open: (p, screen) => p.goto(`${PV}/${PAGES[screen]}`),
  logout: p => Promise.all([p.waitForNavigation(), p.click('#ctl00_lnkLogout')]),
};

const M = {
  async state(p) {
    await p.waitForSelector('[data-testid=login], [data-testid=shell-user]', { timeout: 60000 });
    const q = new URLSearchParams(new URL(p.url()).search);
    if (await p.$('[data-testid=login]')) {
      return { where: 'login', err: await p.textContent('[data-testid=login-error]'), user: null, nav: [], fields: [await p.inputValue('[data-testid=login-user]'), await p.inputValue('[data-testid=login-pwd]')] };
    }
    const where = q.get('screen') ?? 'c360';
    if (where === 'c360') await p.waitForSelector('[data-testid=c360-search]', { timeout: 60000 });
    const nav = await p.$$eval('[data-testid^=nav-]', els => els.map(e => e.dataset.testid.slice(4)));
    return { where, err: where === 'c360' ? (await (await p.$('[data-testid=c360-search-err]'))?.textContent()) ?? '' : '', user: await p.textContent('[data-testid=shell-user]'), nav: nav.filter(n => Object.keys(PAGES).includes(n)), fields: null };
  },
  async login(p, user, pwd) {
    if (!(await p.$('[data-testid=login]'))) await p.goto(`${APP}/?screen=c360`);
    await p.fill('[data-testid=login-user]', user); await p.fill('[data-testid=login-pwd]', pwd);
    const before = await p.textContent('[data-testid=login-error]');
    await p.click('[data-testid=login-submit]');
    await p.waitForFunction(b => !document.querySelector('[data-testid=login]') || document.querySelector('[data-testid=login-error]').textContent !== b || document.querySelector('[data-testid=login-pwd]').value === '', before);
    await p.waitForTimeout(150);
  },
  open: (p, screen) => p.goto(`${APP}/?screen=${screen}`),
  logout: p => p.click('[data-testid=shell-logout]'),
};

const fresh = async () => [await (await browser.newContext()).newPage(), await (await browser.newContext()).newPage()];
const both = async (what, [l, m], act) => { if (act) { await act(L, l); await act(M, m); } same(what, await L.state(l), await M.state(m)); };

// 1. sign-in page and failed sign-ins
let pages = await fresh();
await both('login page', pages, (A, p) => p.goto(A === L ? `${PV}/Login.aspx` : `${APP}/`));
const BAD = [['PVADMIN', 'wrong'], ['NOBODY', PWD], ['RMCKAY', PWD], ['DHOLT', 'wrong'], ['', ''], ['PVADMIN', 'PORTFOLIO1'], ['PVADMIN', PWD + ' '], ['PVADMIN', ' ' + PWD],
  ['PVADMIN', ''], ['', PWD], ['PVADMINXXXXXXXXXXXXXXX', PWD], ['PVADMI_', PWD], ['PVADMIN%', PWD]];
for (const [u, pw] of BAD) await both(`login ${JSON.stringify(u)}/${pw === PWD ? '<seed>' : JSON.stringify(pw)}`, pages, (A, p) => A.login(p, u, pw));

// 2. per role: sign in (with odd user-id forms), nav, every PV page by URL, ?err=1, reload, Log out, deep link after
for (const user of [' pvadmin ', 'jsmith', 'LBRENNAN', 'pvAdmin', 'PVADMIN' + ' '.repeat(13) + 'x']) {
  pages = await fresh();
  await both(`${user} deep link before sign-in`, pages, (A, p) => A.open(p, 'admin'));
  await both(`${JSON.stringify(user)} sign in from the deep link`, pages, (A, p) => A.login(p, user, PWD));
  for (const s of Object.keys(PAGES)) await both(`${user} GET ${s}`, pages, (A, p) => A.open(p, s));
  await both(`${user} GET c360 err=1`, pages, (A, p) => p.goto(A === L ? `${PV}/ClientSearch.aspx?err=1` : `${APP}/?screen=c360&err=1`));
  await both(`${user} reload`, pages, (A, p) => p.reload());
  await both(`${user} Client Search after err=1`, pages, (A, p) => A.open(p, 'c360'));
  await both(`${user} Log out`, pages, (A, p) => A.logout(p));
  for (const s of Object.keys(PAGES)) await both(`${user} after Log out GET ${s}`, pages, (A, p) => A.open(p, s));
  await both(`${user} Back after Log out`, pages, (A, p) => p.goBack());
}

// 3. nav links for the roles that see them (click, not URL)
pages = await fresh();
await both('LBRENNAN sign in', pages, (A, p) => A.login(p, 'LBRENNAN', PWD));
for (const [s, legacyId] of [['recon', 'navCheck'], ['messages', 'navBrowser'], ['c360', 'navClients']])
  await both(`LBRENNAN nav ${s}`, pages, (A, p) => (A === L ? Promise.all([p.waitForNavigation(), p.click(`#ctl00_${legacyId}`)]) : p.click(`[data-testid=nav-${s}]`)));

// 4. Last Login: JSMITH signs in, then PVADMIN opens Admin (same browser profile: legacy DB / modern localStorage)
const [lc, mc] = [await browser.newContext(), await browser.newContext()];
const [lp, mp] = [await lc.newPage(), await mc.newPage()];
await L.login(lp, 'JSMITH', PWD); await M.login(mp, 'JSMITH', PWD);
const signedAt = new Date();
await L.logout(lp); await M.logout(mp);
await L.login(lp, 'PVADMIN', PWD); await M.login(mp, 'PVADMIN', PWD);
await L.open(lp, 'admin'); await M.open(mp, 'admin');
await mp.waitForSelector('[data-testid=admin-user-row]', { timeout: 60000 });
const lastLogin = async (p, legacy) => (legacy
  ? p.$$eval('#ctl00_MainContent_gvUsers tr', rs => rs.map(r => [...r.querySelectorAll('td')].map(c => c.textContent.trim())).filter(c => c[0] === 'JSMITH')[0][4])
  : p.$$eval('[data-testid=admin-user-row]', rs => rs.map(r => [r.querySelector('[data-testid=admin-user-id]').textContent, r.querySelector('[data-testid=admin-user-last-login]').textContent]).filter(c => c[0] === 'JSMITH')[0][1]));
const fmt = /^\d\d\/\d\d\/\d{4} \d\d:\d\d$/;
const [ll, ml] = [await lastLogin(lp, true), await lastLogin(mp, false)];
const pad = n => String(n).padStart(2, '0');
const localMin = d => `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
same('Admin JSMITH Last Login format', fmt.test(ll), fmt.test(ml));
same('Admin JSMITH Last Login = sign-in minute (modern, browser local time)', localMin(signedAt), ml);
console.log(`legacy JSMITH Last Login ${ll} (PV server clock), modern ${ml}`);

await browser.close();
console.log(`${checks} checks, ${diffs.length} differences`);
for (const d of diffs) console.log(JSON.stringify(d));
process.exit(diffs.length ? 1 : 0);
