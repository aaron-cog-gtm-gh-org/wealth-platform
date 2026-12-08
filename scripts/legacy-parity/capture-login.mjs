// Captures legacy Login.aspx / BasePage / Site.Master behaviour beyond the Stage A baseline (slice 006) into
// fixtures/legacy/golden/login.json: user-id trimming and the VARCHAR(20) proc parameter, password exactness,
// ReturnUrl, and the disabled-account branch. The seed's inactive users have unknown passwords, so that branch is
// captured with temporary APP_USER rows (known test password) inserted into the PV database before the run and
// deleted afterwards (spec 006, US1 scenario 3). Needs PV up (legacy-portfolio-viewer skill) and the `pvsql` container.
// usage: node scripts/legacy-parity/capture-login.mjs [--out file]
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { Session } from './capture-baseline.mjs';

const args = process.argv.slice(2);
const OUT = args.includes('--out') ? args[args.indexOf('--out') + 1] : 'fixtures/legacy/golden/login.json';
const PWD = process.env.PV_PWD ?? 'portfolio1';
const SQL = ['exec', '-i', process.env.PV_SQL_CONTAINER ?? 'pvsql', '/opt/mssql-tools18/bin/sqlcmd', '-S', 'localhost', '-U', 'sa', '-P', process.env.PV_SA_PASS ?? 'Pv!Local2018', '-C', '-b', '-d', 'PortfolioViewer', '-Q'];
const sql = q => execFileSync('docker', [...SQL, `SET NOCOUNT ON; ${q}`], { encoding: 'utf8' });

/** Temporary users: password `TEMP_PWD`; the hash is SHA1 upper-hex like the seed, or lower-hex to show the case-insensitive compare. */
const TEMP_PWD = 'Temp-Pwd-2018';
const sha1 = s => createHash('sha1').update(s, 'utf8').digest('hex').toUpperCase();
export const TEMP_USERS = [
  { USER_ID: 9901, USERNAME: 'ZZDISABLED', PWD_HASH: sha1(TEMP_PWD), FULL_NAME: 'Parity Disabled', ROLE_CD: 'ADVISER', ACTIVE_FLG: 'N' },
  { USER_ID: 9902, USERNAME: 'ZZLOWERFLG', PWD_HASH: sha1(TEMP_PWD), FULL_NAME: 'Parity Lower Flag', ROLE_CD: 'OPS', ACTIVE_FLG: 'y' },
  { USER_ID: 9903, USERNAME: 'ZZLOWERHASH', PWD_HASH: sha1(TEMP_PWD).toLowerCase(), FULL_NAME: 'Parity Lower Hash', ROLE_CD: 'ADVISER', ACTIVE_FLG: 'Y' },
];
const ids = TEMP_USERS.map(u => u.USER_ID).join(',');

const cases = [];
const run = async (id, steps, fn) => { cases.push({ id, steps, ...(await fn()) }); process.stdout.write('.'); };
const post = async (user, pwd, path = 'Login.aspx') => { const s = new Session(); await s.get(path); return { s, r: await s.post(path, { txtUser: user, txtPwd: pwd, btnLogin: 'Log In' }) }; };
const attempt = (id, user, pwd, label = pwd === PWD ? '<seed pwd>' : pwd === TEMP_PWD ? '<temp pwd>' : JSON.stringify(pwd)) =>
  run(id, `POST Login.aspx user=${JSON.stringify(user)} pwd=${label}`, async () => {
    const { s, r } = await post(user, pwd);
    return r.status === 302 ? { ...r, then: await s.get(r.location) } : r;
  });

sql(`DELETE FROM APP_USER WHERE USER_ID IN (${ids});`);
try {
  sql(TEMP_USERS.map(u => `INSERT INTO APP_USER (USER_ID, USERNAME, PWD_HASH, FULL_NAME, ROLE_CD, ACTIVE_FLG) VALUES (${u.USER_ID}, '${u.USERNAME}', '${u.PWD_HASH}', '${u.FULL_NAME}', '${u.ROLE_CD}', '${u.ACTIVE_FLG}');`).join(' '));

  await attempt('user-truncated-to-20', 'PVADMIN' + ' '.repeat(13) + 'x', PWD);
  await attempt('user-over-20-no-match', 'PVADMINXXXXXXXXXXXXXXX', PWD);
  await attempt('user-leading-tab', '\tPVADMIN', PWD);
  await attempt('user-mixed-case', 'pvAdmin', PWD);
  await attempt('user-like-wildcard', 'PVADMI_', PWD);
  await attempt('pwd-trailing-space', 'PVADMIN', PWD + ' ');
  await attempt('pwd-leading-space', 'PVADMIN', ' ' + PWD);
  await attempt('pwd-blank', 'PVADMIN', '');
  await attempt('user-blank', '', PWD);
  await attempt('inactive-seed-wrong-pwd', 'DHOLT', 'wrong');
  await attempt('disabled-right-pwd', 'ZZDISABLED', TEMP_PWD);
  await attempt('disabled-wrong-pwd', 'zzdisabled', 'wrong');
  await attempt('disabled-lower-flag', 'ZZLOWERFLG', TEMP_PWD);
  await attempt('lower-hash-signs-in', 'ZZLOWERHASH', TEMP_PWD);
  await run('return-url-ignored', 'GET Login.aspx?ReturnUrl=/Admin.aspx, POST PVADMIN', async () => {
    const { r } = await post('PVADMIN', PWD, 'Login.aspx?ReturnUrl=%2fAdmin.aspx');
    return r;
  });
  await run('login-page-while-signed-in', 'PVADMIN signed in, GET Login.aspx', async () => {
    const { s } = await post('PVADMIN', PWD);
    return s.get('Login.aspx');
  });
  await run('last-login-set', 'JSMITH signs in, then APP_USER.LAST_LOGIN_DT', async () => {
    const before = new Date();
    await post('JSMITH', PWD);
    const dt = sql(`SELECT CONVERT(varchar(19), LAST_LOGIN_DT, 120) FROM APP_USER WHERE USERNAME = 'JSMITH';`).trim().split(/\r?\n/).pop().trim();
    return { status: 200, location: null, page: null, lastLoginDt: dt, signedInAt: before.toISOString() };
  });
} finally {
  sql(`DELETE FROM APP_USER WHERE USER_ID IN (${ids});`);
}
mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, JSON.stringify({ source: (process.env.PV_URL ?? 'http://localhost:8080') + '/Login.aspx', capturedBy: 'scripts/legacy-parity/capture-login.mjs', tempPassword: TEMP_PWD, tempUsers: TEMP_USERS, volatile: ['last-login-set lastLoginDt'], cases }, null, 1) + '\n');
console.log(`\n${cases.length} cases -> ${OUT}`);
