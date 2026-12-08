import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import test from 'node:test';
import { PWD_TOKEN, browserEncode, browserForm, outcome, parseMaster, realPwd, signIn } from './capture-auth.mjs';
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
