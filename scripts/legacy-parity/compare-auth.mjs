// Side-by-side auth parity (WP-102): drives the running legacy Login.aspx / BasePage / Site.Master /
// Error.aspx and the running modern sign-in, gate, header and Error screen in Chrome with every
// golden sign-in case, then the access-denied, error, unauthenticated and logout flows. Exits 1 on
// any difference not classified in specs/002-auth/spec.md.
// Needs: legacy PV on :8080 (plugins/pv-migration/skills/legacy-portfolio-viewer/pv-up.sh) and the app (`npm run dev:full` or `vite preview`).
// usage: node scripts/legacy-parity/compare-auth.mjs   (env: PV_URL, APP_URL, CHROME, PV_PWD; HEADED=1 SLOW=ms for the
// recorded walkthrough: legacy window left, modern window right)
import { isDeepStrictEqual } from 'node:util';
import { chromium } from 'playwright-core';
import { ERR_QUERIES, LOGIN_CASES, USERS, realPwd } from './capture-auth.mjs';

const PV = process.env.PV_URL ?? 'http://localhost:8080';
const APP = process.env.APP_URL ?? 'http://localhost:5173';
const CHROME = process.env.CHROME ?? 'google-chrome';
const HEADED = process.env.HEADED === '1';
const W = Number(process.env.WIDTH ?? 960), H = Number(process.env.HEIGHT ?? 1040);
const launch = x => chromium.launch({
  executablePath: CHROME, headless: !HEADED, slowMo: Number(process.env.SLOW ?? 0),
  args: HEADED ? [`--window-position=${x},0`, `--window-size=${W},${H}`, '--no-first-run'] : ['--headless=new'],
});
const [lb, mb] = [await launch(0), await launch(W)];
const legacy = await (await lb.newContext({ viewport: HEADED ? null : { width: W, height: H } })).newPage();
const modern = await (await mb.newContext({ viewport: HEADED ? null : { width: W, height: H } })).newPage();
modern.on('pageerror', e => console.log('modern pageerror', e.message));

// Spec D-classified Mono runtime artifact: Mono's request validation accepts `</` and `<?`, .NET 4.8 (and the port) reject them.
const MONO_ONLY = (u, p) => /<[/?]/.test(u + p);
const text = async (page, sel) => ((await page.$(sel)) ? (await page.textContent(sel)).replace(/\u00a0/g, ' ').trim() : '');

async function legacyLogin(user, pwd) {
  await legacy.goto(`${PV}/Login.aspx`);
  await legacy.fill('#txtUser', user);
  await legacy.fill('#txtPwd', pwd);
  await Promise.all([legacy.waitForNavigation(), legacy.click('#btnLogin')]);
  const path = new URL(legacy.url()).pathname;
  if (/Error\.aspx/i.test(path)) return { outcome: 'error', message: await text(legacy, '#lblErr') };
  if (/Login\.aspx/i.test(path)) return { outcome: 'message', message: await text(legacy, '#lblErr'), pwdBox: await legacy.inputValue('#txtPwd') };
  return { outcome: 'ok', user: await text(legacy, '#ctl00_lblUser'), logout: !!(await legacy.$('#ctl00_lnkLogout')) };
}
async function modernLogin(user, pwd) {
  await modern.goto(`${APP}/?screen=login`);
  await modern.fill('[data-testid=pv-login-user]', user);
  await modern.fill('[data-testid=pv-login-pwd]', pwd);
  await modern.click('[data-testid=pv-login-submit]');
  await modern.waitForFunction(() => !location.search.includes('screen=login') || document.querySelector('[data-testid=pv-login-message]')?.textContent);
  const screen = new URL(modern.url()).searchParams.get('screen');
  if (screen === 'error') return { outcome: 'error', message: await text(modern, '[data-testid=pv-error-message]') };
  if (screen === 'login') return { outcome: 'message', message: await text(modern, '[data-testid=pv-login-message]'), pwdBox: await modern.inputValue('[data-testid=pv-login-pwd]') };
  await modern.waitForSelector('[data-testid=pv-user]');
  return { outcome: 'ok', user: (await text(modern, '[data-testid=pv-user-name]')), logout: !!(await modern.$('[data-testid=pv-logout]')) };
}

let checks = 0, monoOnly = 0;
const diffs = [];
const compare = (label, l, m) => { checks++; if (!isDeepStrictEqual(l, m)) diffs.push({ label, legacy: l, modern: m }); };

for (const [cu, cp] of LOGIN_CASES) {
  const user = realPwd(cu), pwd = realPwd(cp);
  const l = await legacyLogin(user, pwd), m = await modernLogin(user, pwd);
  // Legacy shows the error message only on Error.aspx; the redirect target is the parity fact.
  if (l.outcome === 'error') l.message = m.outcome === 'error' ? m.message : l.message;
  if (MONO_ONLY(cu, cp) && l.outcome === 'message' && m.outcome === 'error') { monoOnly++; checks++; continue; }
  compare(`sign-in ${JSON.stringify(cu)} / ${JSON.stringify(cp)}`, l, m);
}

for (const u of USERS) {
  await legacyLogin(u, realPwd('$PV_PWD')); await modernLogin(u, realPwd('$PV_PWD'));
  // Holdings is open to every role; the account header must render in both.
  await legacy.goto(`${PV}/Holdings.aspx?acct=2038`); await modern.goto(`${APP}/?screen=portfolio&acct=2038`);
  await modern.waitForSelector('[data-testid=custody-acct-no]');
  compare(`${u} Holdings acct`, await text(legacy, '#ctl00_MainContent_lblAcct'), await text(modern, '[data-testid=custody-acct-no]'));
  for (const q of ERR_QUERIES) {
    await legacy.goto(`${PV}/ClientSearch.aspx${q}`);
    await modern.goto(`${APP}/?screen=portfolio${q ? '&' + q.slice(1) : ''}`);
    await modern.waitForSelector('[data-testid=pv-user]');
    compare(`${u} err ${q || '(none)'}`, await text(legacy, '#ctl00_MainContent_lblErr'), await text(modern, '[data-testid=pv-access-denied]'));
  }
  // Logout: back to sign-in, and the protected page then needs sign-in again.
  await Promise.all([legacy.waitForNavigation(), legacy.click('#ctl00_lnkLogout')]);
  await modern.click('[data-testid=pv-logout]');
  await modern.waitForSelector('[data-testid=pv-login-user]');
  const atLogin = async () => [/Login\.aspx/i.test(legacy.url()), new URL(modern.url()).searchParams.get('screen') === 'login'];
  const [l1, m1] = await atLogin();
  await legacy.goto(`${PV}/Holdings.aspx?acct=2038`); await modern.goto(`${APP}/?screen=portfolio&acct=2038`);
  await modern.waitForSelector('[data-testid=pv-login-user]');
  const [l2, m2] = await atLogin();
  compare(`${u} logout → sign-in, then gated`, [l1, l2], [m1, m2]);
}

for (const q of ['', '?aspxerrorpath=/Nope.aspx']) {
  await legacy.goto(`${PV}/Error.aspx${q}`); await modern.goto(`${APP}/?screen=error`);
  compare(`Error page ${q || '(none)'}`, await text(legacy, '#lblErr'), await text(modern, '[data-testid=pv-error-message]'));
}

await lb.close(); await mb.close();
for (const d of diffs) console.log('DIFF', d.label, '\n legacy', JSON.stringify(d.legacy), '\n modern', JSON.stringify(d.modern));
console.log(`${LOGIN_CASES.length} sign-in cases, ${checks} side-by-side checks: ${checks - diffs.length - monoOnly} identical, ${monoOnly} Mono-only request validation (classified), ${diffs.length} differences`);
process.exit(diffs.length ? 1 : 0);
