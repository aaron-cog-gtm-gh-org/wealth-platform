import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { captureAccount, parseHoldings } from './capture-holdings.mjs';
import { MAIN, arg, createPvSession, decode, gridRows, hiddenFields, inputValue, selectOptions, span, writeGolden } from './pv-session.mjs';

const PAGE = `<form><input type="hidden" name="__VIEWSTATE" id="__VIEWSTATE" value="vs&amp;1" />
<input type="hidden" name="__EVENTVALIDATION" id="__EVENTVALIDATION" value="ev" />
<span id="${MAIN}lblAcct">01028-01</span><span id="${MAIN}lblClient">O&#39;Neil &amp; Sons&nbsp;</span>
<input name="ctl00$MainContent$txtName" type="text" value="smith &quot;j&quot;" id="${MAIN}txtName" /><input name="bare" type="text" />
<select name="ctl00$MainContent$ddlDate" id="${MAIN}ddlDate">
<option value="20260626">26-JUN-2026</option>
<option selected="selected" value="20260625">25-JUN-2026</option>
</select>
<table class="grid"><tr><th>ISIN</th></tr><tr class="r"><td>GB00ZZ1</td><td><a href="#">Acme &lt;B&gt;</a></td></tr><tr><td>&#163;</td><td></td></tr></table></form>`;

test('page parsers: spans, hidden fields, selects, inputs and grid rows, decoded as the user reads them', () => {
  assert.equal(span(PAGE, 'lblAcct'), '01028-01');
  assert.equal(span(PAGE, 'lblClient'), "O'Neil & Sons");
  assert.equal(span(PAGE, 'missing'), '');
  assert.deepEqual(hiddenFields(PAGE), { __VIEWSTATE: 'vs&1', __EVENTVALIDATION: 'ev' });
  assert.deepEqual(selectOptions(PAGE, 'ctl00$MainContent$ddlDate'), [
    { value: '20260626', label: '26-JUN-2026', selected: false }, { value: '20260625', label: '25-JUN-2026', selected: true }]);
  assert.deepEqual(selectOptions(PAGE, 'none'), []);
  assert.equal(inputValue(PAGE, 'ctl00$MainContent$txtName'), 'smith "j"');
  assert.equal(inputValue(PAGE, 'bare'), '');
  assert.equal(inputValue(PAGE, 'none'), null);
  assert.deepEqual(gridRows(PAGE), [['GB00ZZ1', 'Acme <B>'], ['£', '']]);
  assert.deepEqual(gridRows(PAGE, 'other'), []);
  assert.equal(decode('  a&nbsp;&gt;&#65; '), 'a >A');
});

test('arg and writeGolden', () => {
  assert.equal(arg(['--out', 'x.json'], '--out', 'd'), 'x.json');
  assert.equal(arg([], '--out', 'd'), 'd');
  const out = join(mkdtempSync(join(tmpdir(), 'pv-golden-')), 'nested/g.json');
  writeGolden(out, 'http://pv/X.aspx', { pages: [1] });
  assert.equal(readFileSync(out, 'utf8'), '{\n "source": "http://pv/X.aspx",\n "pages": [\n  1\n ]\n}\n');
});

const HOLDINGS = stmt => `<span id="${MAIN}lblAcct">01028-01</span><span id="${MAIN}lblClient">Mrs A</span><span id="${MAIN}lblSafe">16558</span>
<select name="ctl00$MainContent$ddlDate"><option ${stmt === '20260626' ? '' : 'selected="selected" '}value="20260625">25-JUN-2026</option><option ${stmt === '20260626' ? 'selected="selected" ' : ''}value="20260626">26-JUN-2026</option></select>
<span id="${MAIN}lblMsg">${stmt === 'notadate' ? 'Invalid date' : ''}</span>
<table class="grid"><tr><th>h</th></tr><tr><td>GB1</td><td>One</td><td>1</td><td>2.0000</td><td>GBP</td><td>2.00</td><td>2.00</td></tr></table><span id="${MAIN}lblTotal">2.00</span>`;

// Minimal stand-in for the legacy app: forms auth on Login.aspx, a protected Holdings.aspx and a sign-out.
function fakePv() {
  const seen = [];
  const server = createServer((req, res) => {
    let body = '';
    req.on('data', c => { body += c; });
    req.on('end', () => {
      const url = new URL(req.url, 'http://x');
      seen.push({ method: req.method, path: url.pathname + url.search, cookie: req.headers.cookie ?? '', body });
      const authed = /\.ASPXAUTH=t1/.test(req.headers.cookie ?? '');
      if (url.pathname === '/Login.aspx' && req.method === 'GET') {
        res.setHeader('set-cookie', 'ASP.NET_SessionId=s1; path=/; HttpOnly');
        return res.end('<input type="hidden" name="__VIEWSTATE" id="__VIEWSTATE" value="v1" />');
      }
      if (url.pathname === '/Login.aspx') {
        const f = new URLSearchParams(body);
        if (f.get('__VIEWSTATE') !== 'v1' || f.get('txtUser') !== 'PVADMIN' || f.get('txtPwd') !== 'portfolio1') { res.statusCode = 200; return res.end('bad'); }
        res.writeHead(302, { location: '/ClientSearch.aspx', 'set-cookie': ['.ASPXAUTH=t1; path=/; HttpOnly', 'ASP.NET_SessionId=s1; path=/'] });
        return res.end();
      }
      if (url.pathname === '/Logout.aspx') {
        res.writeHead(302, { location: '/Login.aspx', 'set-cookie': '.ASPXAUTH=; expires=Tue, 12-Oct-1999 04:00:00 GMT; path=/' });
        return res.end();
      }
      if (!authed) { res.writeHead(302, { location: '/Login.aspx' }); return res.end(); }
      if (url.pathname === '/Holdings.aspx' && url.searchParams.get('acct') === '2038') return res.end(HOLDINGS(url.searchParams.get('stmt')));
      res.statusCode = 500;
      res.end('error');
    });
  });
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve({ server, seen, url: `http://127.0.0.1:${server.address().port}` })));
}

test('PvSession: login posts back the view state, keeps cookies, sees redirects; sign-out drops the auth cookie', async t => {
  const pv = await fakePv();
  t.after(() => pv.server.close());
  const s = createPvSession({ url: pv.url });
  await assert.rejects(s.login('PVADMIN', 'wrong'), /PV login failed for PVADMIN: HTTP 200/);
  assert.equal(await s.login('PVADMIN', 'portfolio1'), '/ClientSearch.aspx');
  const post = pv.seen.findLast(r => r.method === 'POST');
  assert.equal(post.cookie, 'ASP.NET_SessionId=s1');
  assert.deepEqual(Object.fromEntries(new URLSearchParams(post.body)), { __VIEWSTATE: 'v1', txtUser: 'PVADMIN', txtPwd: 'portfolio1', btnLogin: 'Log In' });
  assert.equal((await s.get('/Holdings.aspx?acct=2038')).status, 200);
  assert.deepEqual(await s.post('/Logout.aspx', { a: '1' }), { status: 302, location: '/Login.aspx', html: '' });
  assert.deepEqual([...s.cookies.keys()], ['ASP.NET_SessionId']);
  assert.equal((await s.get('/Holdings.aspx?acct=2038')).location, '/Login.aspx');
});

test('capture-holdings on the shared session: default, every date, no-statement and malformed dates', async t => {
  const pv = await fakePv();
  t.after(() => pv.server.close());
  const s = createPvSession({ url: pv.url });
  await s.login('PVADMIN', 'portfolio1');
  const acct = await captureAccount(s, 2038);
  assert.deepEqual(acct.cases.map(c => c.stmt), [null, '20260625', '20260626', '20260101', 'notadate']);
  assert.deepEqual(acct.cases[2].page, parseHoldings(HOLDINGS('20260626')));
  assert.deepEqual(acct.cases[0].page.rows, [{ isin: 'GB1', instrument: 'One', qty: '1', px: '2.0000', ccy: 'GBP', mv: '2.00', mvGbp: '2.00' }]);
  assert.equal(acct.cases[4].page.message, 'Invalid date');
  await assert.rejects(captureAccount(s, 1), /Holdings acct=1 stmt=undefined: HTTP 500/);
});
