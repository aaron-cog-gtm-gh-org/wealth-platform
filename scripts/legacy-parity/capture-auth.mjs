// Captures what the running legacy PV does for sign-in, session, role gating, Site.Master nav, the Error page and
// log out (WP-102, specs/002-auth) into fixtures/legacy/golden/auth.json. Needs PV up
// (plugins/pv-migration/skills/legacy-portfolio-viewer/pv-up.sh) and, for the disabled-account and last-login cases,
// its disposable `pvsql` container (pass --no-sql to skip them).
// Passwords and hashes are never written: the demo password is read from PV_PWD and recorded as the token `$PV_PWD`.
// usage: node scripts/legacy-parity/capture-auth.mjs [--out file] [--no-sql]
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { arg, createPvSession, gridRows, hiddenFields, inputValue, span, writeGolden } from './pv-session.mjs';

export const PWD_TOKEN = '$PV_PWD';
const PV_PWD = process.env.PV_PWD ?? 'portfolio1';
export const realPwd = (p, pwd = PV_PWD) => p.split(PWD_TOKEN).join(pwd);

// windows-1252 bytes 0x80-0x9F (WHATWG index); 0x00-0x7F and 0xA0-0xFF map to themselves.
const C1 = '\u20ac\u0081\u201a\u0192\u201e\u2026\u2020\u2021\u02c6\u2030\u0160\u2039\u0152\u008d\u017d\u008f\u0090\u2018\u2019\u201c\u201d\u2022\u2013\u2014\u02dc\u2122\u0161\u203a\u0153\u009d\u017e\u0178';
const byteOf = ch => { const c = ch.codePointAt(0); if (c < 0x80 || (c >= 0xa0 && c <= 0xff)) return c; const i = C1.indexOf(ch); return i >= 0 ? 0x80 + i : null; };
const pct = b => (/[A-Za-z0-9*\-._]/.test(String.fromCharCode(b)) ? String.fromCharCode(b) : b === 0x20 ? '+' : '%' + b.toString(16).toUpperCase().padStart(2, '0'));
/** application/x-www-form-urlencoded value as Chrome sends it from a page without a charset (windows-1252). */
export function browserEncode(value) {
  let out = '';
  for (const ch of value) {
    const b = byteOf(ch);
    out += b === null ? [...`&#${ch.codePointAt(0)};`].map(c => pct(c.charCodeAt(0))).join('') : pct(b);
  }
  return out;
}
export const browserForm = fields => Object.entries(fields).map(([k, v]) => `${browserEncode(k)}=${browserEncode(v)}`).join('&');

const path = loc => (loc ?? '').replace(/^https?:\/\/[^/]+/, '');
/** Site.Master header and nav: `Logged in as` label and the visible nav links. */
export function parseMaster(html) {
  const row = html.match(/<div class="navrow">([\s\S]*?)<\/div>/)?.[1] ?? '';
  const nav = [...row.matchAll(/<a[^>]*href="([^"]*)"[^>]*>([^<]*)<\/a>/g)].map(m => ({ label: m[2].trim(), href: m[1] }));
  return { userLabel: span(html, 'lblUser', 'ctl00_'), hasLogout: html.includes('ctl00$lnkLogout'), nav };
}
export const outcome = r => (r.status === 302 && /Error\.aspx/i.test(r.location ?? '') ? 'error' : r.status === 302 ? 'ok' : 'message');

/** One sign-in on the given session: GET Login.aspx, post the boxes as a browser would. */
export async function signIn(session, user, pwd, loginPath = '/Login.aspx') {
  const page = await session.get(loginPath);
  const body = browserForm({ ...hiddenFields(page.html), txtUser: user, txtPwd: realPwd(pwd), btnLogin: 'Log In' });
  const r = await session.postBody(loginPath, body);
  const res = { status: r.status, location: path(r.location), outcome: outcome(r) };
  if (r.status === 200) Object.assign(res, { message: span(r.html, 'lblErr', ''), userBox: inputValue(r.html, 'txtUser'), pwdBox: inputValue(r.html, 'txtPwd') ?? '' });
  return res;
}

const S13 = ' '.repeat(13), S12 = ' '.repeat(12);
export const LOGIN_CASES = [
  ['PVADMIN', PWD_TOKEN], ['pvadmin', PWD_TOKEN], ['PvAdmin', PWD_TOKEN], ['  PVADMIN  ', PWD_TOKEN], [`PVADMIN${S13}X`, PWD_TOKEN],
  ['JSMITH', PWD_TOKEN], ['jsmith ', PWD_TOKEN], ['LBRENNAN', PWD_TOKEN],
  [`PVADMIN${S12}X`, PWD_TOKEN], ['\tPVADMIN', PWD_TOKEN], ['PVADMIN\t', PWD_TOKEN], ['PVADMIN\u00a0', PWD_TOKEN], ['PV%ADMIN', PWD_TOKEN], ['PVADMI_', PWD_TOKEN],
  ['PVADMIN', `${PWD_TOKEN} `], ['PVADMIN', ` ${PWD_TOKEN}`], ['PVADMIN', 'wrong'], ['PVADMIN', ''], ['', ''], ['', PWD_TOKEN], ['NOBODY', PWD_TOKEN],
  ['RMCKAY', PWD_TOKEN], ['DHOLT', PWD_TOKEN], ['TGARNER', PWD_TOKEN],
  ['PVADMIN\u00e9', PWD_TOKEN], ['PVADMIN', `${PWD_TOKEN}\u00e9`], ['PVADMIN\u20ac', PWD_TOKEN],
  ['a<1', PWD_TOKEN], ['< x', PWD_TOKEN], ['a<', PWD_TOKEN], ['<', PWD_TOKEN], ['a&b', PWD_TOKEN], ['&', PWD_TOKEN], ['a&b#', PWD_TOKEN],
  ['<b', PWD_TOKEN], ['<B', PWD_TOKEN], ['x<a', PWD_TOKEN], ['<!x', PWD_TOKEN], ['&#65;', PWD_TOKEN], ['x&#', PWD_TOKEN], ['PVADMIN', `${PWD_TOKEN}<b`], ['PVADMIN', '&#'],
  ['</x', PWD_TOKEN], ['<?x', PWD_TOKEN], ['PVADMIN', '</'],
  ['\u0142', PWD_TOKEN], ['PVADMIN', `${PWD_TOKEN}\u0142`], ['\uff30VADMIN', PWD_TOKEN], ['PVADMIN\u{1F600}', PWD_TOKEN],
];
export const PAGES = { ClientSearch: '', ClientSummary: '?cid=1028', Holdings: '?acct=2038', Settlements: '?acct=2038', PositionCheck: '', MessageBrowser: '', Admin: '' };
export const ERR_QUERIES = ['', '?err=1', '?ERR=1', '?Err=1', '?err=%31', '?err=01', '?err=1%20', '?err=2', '?err=', '?err=1&err=1', '?x=1&err=1'];
export const USERS = ['PVADMIN', 'JSMITH', 'LBRENNAN'];

async function signedIn(newSession, user) {
  const s = newSession();
  const r = await signIn(s, user, PWD_TOKEN);
  if (r.outcome !== 'ok') throw new Error(`sign-in failed for ${user}`);
  return s;
}

function dockerSql(query) {
  const pass = readFileSync(new URL('../../plugins/pv-migration/skills/legacy-portfolio-viewer/pv-up.sh', import.meta.url), 'utf8').match(/SA_PASS='([^']+)'/)[1];
  return execFileSync('docker', ['exec', 'pvsql', '/opt/mssql-tools18/bin/sqlcmd', '-S', 'localhost', '-U', 'sa', '-P', pass, '-C', '-b',
    '-d', 'PortfolioViewer', '-h', '-1', '-W', '-s', '|', '-Q', 'SET NOCOUNT ON; ' + query], { encoding: 'utf8' }).trim();
}
const lastLoginsOf = sql => () => Object.fromEntries(sql('SELECT USER_ID, ISNULL(CONVERT(varchar(23), LAST_LOGIN_DT, 121), \'NULL\') FROM APP_USER').split('\n').map(l => l.split('|')));
const changed = (a, b) => Object.keys(b).filter(k => a[k] !== b[k]).map(Number);

// newSession / sql are injectable for the unit test (fake legacy server); the defaults drive the real PV and pvsql.
export async function capture({ useSql = true, newSession = createPvSession, sql = dockerSql } = {}) {
  const lastLogins = lastLoginsOf(sql);
  const createPvSession = newSession;
  const login = [];
  for (const [user, pwd] of LOGIN_CASES) {
    const s = createPvSession();
    const before = useSql ? lastLogins() : null;
    const r = await signIn(s, user, pwd);
    if (r.outcome === 'ok') {
      const landed = await s.get(r.location);
      r.landed = { status: landed.status, ...parseMaster(landed.html) };
    }
    if (useSql) r.lastLoginChanged = changed(before, lastLogins());
    login.push({ user, pwd, ...r });
    process.stdout.write('.');
  }

  const disabled = [];
  if (useSql) {
    try {
      for (const [flag, user, pwd] of [['N', 'JSMITH', PWD_TOKEN], ['N', 'jsmith ', PWD_TOKEN], ['N', 'JSMITH', 'wrong'], ['y', 'JSMITH', PWD_TOKEN], [' ', 'JSMITH', PWD_TOKEN]]) {
        sql(`UPDATE APP_USER SET ACTIVE_FLG = '${flag}' WHERE USER_ID = 7`);
        const before = lastLogins();
        const r = await signIn(createPvSession(), user, pwd);
        disabled.push({ activeFlg: flag, user, pwd, ...r, lastLoginChanged: changed(before, lastLogins()) });
      }
    } finally { sql("UPDATE APP_USER SET ACTIVE_FLG = 'Y' WHERE USER_ID = 7"); }
  }

  const access = [];
  for (const user of [null, ...USERS]) {
    const s = user ? await signedIn(newSession, user) : createPvSession();
    for (const [page, q] of Object.entries(PAGES)) {
      const r = await s.get(`/${page}.aspx${q}`);
      access.push({ user, page, status: r.status, location: path(r.location) });
    }
  }
  const expired = await signedIn(newSession, 'PVADMIN');
  const sessionCookie = [...expired.cookies.keys()].find(k => /SessionId/i.test(k));
  expired.cookies.delete(sessionCookie);
  const exp = await expired.get('/Holdings.aspx?acct=2038');

  const master = [];
  for (const user of USERS) {
    const s = await signedIn(newSession, user);
    const r = await s.get('/ClientSearch.aspx');
    master.push({ user, ...parseMaster(r.html) });
  }

  const admin = await signedIn(newSession, 'PVADMIN');
  const err = [];
  for (const q of ERR_QUERIES) {
    const r = await admin.get('/ClientSearch.aspx' + q);
    err.push({ query: q, status: r.status, message: span(r.html, 'lblErr') });
  }

  const loginWhileSignedIn = await admin.get('/Login.aspx');
  const unknown = await admin.get('/Nope.aspx');
  const errorPages = [];
  for (const [who, s] of [['anonymous', createPvSession()], ['PVADMIN', admin]])
    for (const q of ['', '?aspxerrorpath=/Login.aspx', '?aspxerrorpath=/Nope.aspx']) {
      const r = await s.get('/Error.aspx' + q);
      errorPages.push({ user: who, query: q, status: r.status, message: span(r.html, 'lblErr', '') });
    }

  const anon = createPvSession();
  const deny = await anon.get('/Holdings.aspx?acct=2038');
  const returnUrl = await signIn(anon, 'PVADMIN', PWD_TOKEN, path(deny.location));

  const relogin = await signedIn(newSession, 'PVADMIN');
  const cs = await relogin.get('/ClientSearch.aspx');
  const searched = await relogin.postBack('/ClientSearch.aspx', cs, { 'ctl00$MainContent$txtSearch': 'a', 'ctl00$MainContent$btnSearch': 'Search' });
  const second = await signIn(relogin, 'JSMITH', PWD_TOKEN);
  const after = await relogin.get('/ClientSearch.aspx');

  const out = await signedIn(newSession, 'LBRENNAN');
  const page = await out.get('/ClientSearch.aspx');
  const lo = await out.postBack('/ClientSearch.aspx', page, { __EVENTTARGET: 'ctl00$lnkLogout', __EVENTARGUMENT: '' });
  const afterLogout = await out.get('/ClientSearch.aspx');
  const loginAfterLogout = await out.get('/Login.aspx');

  return {
    login, disabled, access,
    expiredSession: { status: exp.status, location: path(exp.location) },
    master, err,
    loginWhileSignedIn: { status: loginWhileSignedIn.status, form: inputValue(loginWhileSignedIn.html, 'txtUser') !== null },
    unknownPage: { status: unknown.status, location: path(unknown.location) },
    errorPages,
    returnUrl: { denied: path(deny.location), ...returnUrl },
    relogin: { firstSearchRows: gridRows(searched.html).length, second: second.outcome, after: { ...parseMaster(after.html), rows: gridRows(after.html).length } },
    logout: { status: lo.status, location: path(lo.location), after: { status: afterLogout.status, location: path(afterLogout.location) }, login: loginAfterLogout.status },
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  const outFile = arg(args, '--out', 'fixtures/legacy/golden/auth.json');
  const data = await capture({ useSql: !args.includes('--no-sql') });
  writeGolden(outFile, `${createPvSession().url} (Login.aspx, BasePage, Site.Master, Error.aspx)`, data);
  console.log(`\n${data.login.length} sign-ins, ${data.disabled.length} disabled, ${data.access.length} access checks, ${data.err.length} err queries -> ${outFile}`);
}
