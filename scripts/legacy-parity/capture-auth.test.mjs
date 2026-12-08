import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import test from 'node:test';
import { LOGIN_CASES, PWD_TOKEN, browserEncode, browserForm, capture, outcome, parseMaster, realPwd, signIn } from './capture-auth.mjs';
import { createPvSession } from './pv-session.mjs';

test('browserEncode matches what Chrome posts from a windows-1252 page', () => {
  assert.equal(browserEncode('PV ADMIN'), 'PV+ADMIN');
  assert.equal(browserEncode('a<b&c#%_*-.'), 'a%3Cb%26c%23%25_*-.');
  assert.equal(browserEncode('\t\u00a0\u00e9\u20ac'), '%09%A0%E9%80');
  assert.equal(browserEncode('\u0142'), '%26%23322%3B');
  assert.equal(browserEncode('\u{1F600}'), '%26%23128512%3B');
  assert.equal(browserForm({ txtUser: 'a b', btnLogin: 'Log In' }), 'txtUser=a+b&btnLogin=Log+In');
});

test('realPwd swaps the token for the capture password and keeps the rest', () => {
  assert.equal(realPwd(`${PWD_TOKEN}<b`, 'p'), 'p<b');
  assert.equal(realPwd('wrong', 'p'), 'wrong');
});

test('parseMaster reads Logged in as, Log out and the visible nav links', () => {
  const html = `<span id="ctl00_lblUser">JSMITH</span><a id="ctl00_lnkLogout" href="javascript:__doPostBack('ctl00$lnkLogout','')">Log out</a>
<div class="navrow"><a href="ClientSearch.aspx">Client Search</a> <a href="Admin.aspx"> Admin </a></div>`;
  assert.deepEqual(parseMaster(html), { userLabel: 'JSMITH', hasLogout: true, nav: [{ label: 'Client Search', href: 'ClientSearch.aspx' }, { label: 'Admin', href: 'Admin.aspx' }] });
  assert.deepEqual(parseMaster('<p></p>'), { userLabel: '', hasLogout: false, nav: [] });
});

test('outcome classifies sign-in responses', () => {
  assert.equal(outcome({ status: 302, location: '/ClientSearch.aspx' }), 'ok');
  assert.equal(outcome({ status: 302, location: '/Error.aspx?aspxerrorpath=/Login.aspx' }), 'error');
  assert.equal(outcome({ status: 200 }), 'message');
});

test('signIn posts the browser-encoded boxes and reads the message back', async () => {
  const bodies = [];
  const server = createServer((req, res) => {
    let body = '';
    req.on('data', c => { body += c; });
    req.on('end', () => {
      if (req.method === 'GET') return res.end('<input type="hidden" name="__VIEWSTATE" id="__VIEWSTATE" value="v" />');
      bodies.push(body);
      if (body.includes('txtUser=OK')) { res.writeHead(302, { location: 'http://pv/ClientSearch.aspx' }); return res.end(); }
      res.end('<input name="txtUser" type="text" value="NO" /><input name="txtPwd" type="password" /><span id="lblErr">Invalid user ID or password.</span>');
    });
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  try {
    const s = createPvSession({ url: `http://127.0.0.1:${server.address().port}` });
    assert.deepEqual(await signIn(s, 'OK', PWD_TOKEN), { status: 302, location: '/ClientSearch.aspx', outcome: 'ok' });
    assert.deepEqual(await signIn(s, 'NO', 'x\u00e9'), { status: 200, location: '', outcome: 'message', message: 'Invalid user ID or password.', userBox: 'NO', pwdBox: '' });
    assert.match(bodies[0], /^__VIEWSTATE=v&txtUser=OK&txtPwd=[^&]+&btnLogin=Log\+In$/);
    assert.ok(bodies[1].includes('txtPwd=x%E9'));
  } finally { server.close(); }
});

test('capture drives every case against a fake legacy PV and never records the password', async () => {
  const pwd = realPwd(PWD_TOKEN);
  const master = '<span id="ctl00_lblUser">PVADMIN</span><a href="javascript:__doPostBack(\'ctl00$lnkLogout\',\'\')">Log out</a><div class="navrow"><a href="ClientSearch.aspx">Client Search</a></div>';
  const page = (body = '') => `<input type="hidden" name="__VIEWSTATE" id="__VIEWSTATE" value="v" /><input name="txtUser" type="text" value="" />${master}${body}`;
  const server = createServer((req, res) => {
    let body = '';
    req.on('data', c => { body += c; });
    req.on('end', () => {
      const url = new URL(req.url, 'http://pv'), signed = /ASP\.NET_SessionId=s/.test(req.headers.cookie ?? '');
      const go = (loc, cookie) => { res.writeHead(302, { location: loc, ...(cookie ? { 'set-cookie': cookie } : {}) }); res.end(); };
      if (url.pathname === '/Login.aspx' && req.method === 'POST') {
        const f = new URLSearchParams(body);
        if (/<b/.test(f.get('txtUser'))) return go('/Error.aspx?aspxerrorpath=/Login.aspx');
        if (f.get('txtPwd') === pwd && f.get('txtUser').trim().toUpperCase() !== 'NOBODY') return go('/ClientSearch.aspx', 'ASP.NET_SessionId=s; path=/');
        return res.end(page('<span id="lblErr">Invalid user ID or password.</span>'));
      }
      if (url.pathname === '/Login.aspx' || url.pathname === '/Error.aspx') return res.end(page('<span id="lblErr">An error has occurred.</span>'));
      if (!signed) return go(`/Login.aspx?ReturnUrl=${encodeURIComponent(url.pathname)}`);
      if (req.method === 'POST' && body.includes('lnkLogout')) return go('/Login.aspx', 'ASP.NET_SessionId=; path=/');
      if (url.pathname === '/Admin.aspx') return go('/ClientSearch.aspx?err=1');
      res.end(page(`<span id="ctl00_MainContent_lblErr">${url.searchParams.get('err') === '1' ? 'You do not have access to that page.' : ''}</span><table class="grid"><tr><td>1</td></tr></table>`));
    });
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const queries = [];
  let n = 0;
  const sql = q => { queries.push(q); return q.startsWith('SELECT') ? `1|2026-01-0${(n++ % 9) + 1}\n7|NULL` : ''; };
  const write = process.stdout.write;
  process.stdout.write = () => true;
  try {
    const url = `http://127.0.0.1:${server.address().port}`;
    const data = await capture({ newSession: () => createPvSession({ url }), sql });
    const json = JSON.stringify(data);
    assert.equal(data.login.length, LOGIN_CASES.length);
    assert.ok(!json.includes(pwd));
    assert.deepEqual(data.login[0], { user: 'PVADMIN', pwd: PWD_TOKEN, status: 302, location: '/ClientSearch.aspx', outcome: 'ok', landed: { status: 200, ...parseMaster(master) }, lastLoginChanged: [1] });
    assert.equal(data.login.find(c => c.user === '<b').outcome, 'error');
    assert.equal(data.disabled.length, 5);
    assert.equal(queries.at(-1), "UPDATE APP_USER SET ACTIVE_FLG = 'Y' WHERE USER_ID = 7");
    assert.deepEqual(data.access.find(a => a.user === null && a.page === 'Holdings'), { user: null, page: 'Holdings', status: 302, location: '/Login.aspx?ReturnUrl=%2FHoldings.aspx' });
    assert.equal(data.access.find(a => a.user === 'JSMITH' && a.page === 'Admin').location, '/ClientSearch.aspx?err=1');
    assert.deepEqual(data.expiredSession, { status: 302, location: '/Login.aspx?ReturnUrl=%2FHoldings.aspx' });
    assert.equal(data.err.find(e => e.query === '?err=1').message, 'You do not have access to that page.');
    assert.deepEqual(data.logout, { status: 302, location: '/Login.aspx', after: { status: 302, location: '/Login.aspx?ReturnUrl=%2FClientSearch.aspx' }, login: 200 });
    assert.equal(data.relogin.firstSearchRows, 1);
    assert.equal(data.returnUrl.outcome, 'ok');
    assert.deepEqual((await capture({ useSql: false, newSession: () => createPvSession({ url }) })).disabled, []);
  } finally { process.stdout.write = write; server.close(); }
});
