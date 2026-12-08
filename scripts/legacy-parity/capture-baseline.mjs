// Captures what the running legacy Portfolio Viewer renders for the Phase 2 pages (Login, ClientSearch,
// ClientSummary, Settlements, PositionCheck, MessageBrowser, Admin) into fixtures/legacy/golden/baseline.json:
// the expected-output fixtures Stage B slices test against and Stage C falls back to if PV can't run.
// Read-only: never saves a RECON_NOTE or reloads the archive. Needs PV up (legacy-portfolio-viewer skill).
// usage: node scripts/legacy-parity/capture-baseline.mjs [--out file]
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

const PV = process.env.PV_URL ?? 'http://localhost:8080';
const PWD = process.env.PV_PWD ?? 'portfolio1';
const args = process.argv.slice(2);
const OUT = args.includes('--out') ? args[args.indexOf('--out') + 1] : 'fixtures/legacy/golden/baseline.json';

const decode = s => s.replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').trim();
const attr = (tag, a) => tag.match(new RegExp(`\\b${a}="([^"]*)"`))?.[1];

/** Top-level <tag>…</tag> blocks of `html`, honouring nesting (GridView pagers nest tables). */
function blocks(html, tag) {
  const out = [], re = new RegExp(`<(/?)${tag}\\b[^>]*>`, 'gi');
  let depth = 0, start = -1, m;
  while ((m = re.exec(html))) {
    if (!m[1]) { if (depth++ === 0) start = m.index; }
    else if (--depth === 0) out.push(html.slice(start, re.lastIndex));
  }
  return out;
}
const inner = (block, tag) => block.replace(new RegExp(`^<${tag}\\b[^>]*>`, 'i'), '').replace(new RegExp(`</${tag}>$`, 'i'), '');

function cell(td) {
  const c = { text: decode(td) };
  const links = [...td.matchAll(/<a [^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/g)].map(a => ({ text: decode(a[2]), href: decode(a[1]) }));
  if (links.length === 1) c.href = links[0].href; else if (links.length) c.links = links;
  const opts = [...td.matchAll(/<option( selected="selected")? value="([^"]*)">/g)]; if (opts.length) c.options = opts.map(o => o[2]);
  const img = td.match(/<img [^>]*src="([^"]*)"/)?.[1]; if (img) c.img = img;
  const sel = td.match(/<option selected="selected" value="([^"]*)"/)?.[1]; if (sel !== undefined) c.selected = sel; else if (opts.length) c.selected = null;
  const ta = td.match(/<textarea[^>]*>([\s\S]*?)<\/textarea>/)?.[1]; if (ta !== undefined) c.value = decode(ta);
  const btns = [...td.matchAll(/<input type="submit" [^>]*value="([^"]*)"/g)].map(b => b[1]); if (btns.length) c.buttons = btns;
  return c;
}

function grid(table) {
  const rows = blocks(inner(table, 'table'), 'tr').map(tr => {
    const tds = blocks(inner(tr, 'tr'), 't[dh]');
    if (tds.length === 1 && /<table/i.test(tds[0])) return { pager: [...tds[0].matchAll(/<td>([\s\S]*?)<\/td>/g)].map(p => ({ text: decode(p[1]), current: !/<a /.test(p[1]) })) };
    return tds.map(cell);
  });
  const header = Array.isArray(rows[0]) && /<th/i.test(blocks(inner(table, 'table'), 'tr')[0]) ? rows.shift().map(c => c.text) : null;
  return { header, rows };
}

/** Field-level view of a PV page: labels, form fields, grids, nav, raw message. */
export function parsePage(html) {
  const p = { title: decode(html.match(/<title>([\s\S]*?)<\/title>/)?.[1] ?? ''), heading: decode(html.match(/<h3>([\s\S]*?)<\/h3>/)?.[1] ?? ''), labels: {}, inputs: {}, selects: {}, grids: {}, nav: [] };
  for (const m of html.matchAll(/<span id="ctl00_(?:MainContent_)?(\w+)"[^>]*>([\s\S]*?)<\/span>/g)) p.labels[m[1]] = decode(m[2]);
  for (const m of html.matchAll(/<input [^>]*type="(?:text|password)"[^>]*>/g)) p.inputs[attr(m[0], 'name').replace(/^ctl00\$MainContent\$/, '')] = decode(attr(m[0], 'value') ?? '');
  for (const m of html.matchAll(/<select name="ctl00\$MainContent\$(\w+)"[^>]*>([\s\S]*?)<\/select>/g))
    p.selects[m[1]] = [...m[2].matchAll(/<option( selected="selected")? value="([^"]*)">([^<]*)<\/option>/g)].map(o => ({ value: decode(o[2]), label: decode(o[3]), selected: !!o[1] }));
  for (const t of blocks(html, 'table')) { const id = attr(t.slice(0, t.indexOf('>')), 'id')?.replace(/^ctl00_MainContent_/, ''); if (id) p.grids[id] = grid(t); }
  for (const m of html.matchAll(/<a id="ctl00_(nav\w+|lnkLogout)"[^>]*>([\s\S]*?)<\/a>/g)) p.nav.push({ id: m[1], text: decode(m[2]), href: attr(m[0], 'href') && decode(attr(m[0], 'href')) });
  const raw = html.match(/<pre class="rawmsg">([\s\S]*?)<\/pre>/); if (raw) p.raw = raw[1] === '' ? '' : decode(raw[1].replace(/<br\s*\/?>/g, '&lt;br&gt;'));
  const err = html.match(/<span id="lblErr"[^>]*>([\s\S]*?)<\/span>/); if (err) p.labels.lblErr = decode(err[1]);
  return p;
}

export class Session {
  cookie = ''; html = '';
  async req(path, init = {}) {
    const res = await fetch(PV + '/' + path.replace(/^\//, ''), { ...init, redirect: 'manual', headers: { ...(init.headers ?? {}), cookie: this.cookie } });
    for (const c of res.headers.getSetCookie()) this.cookie = [...this.cookie.split('; ').filter(x => x && !x.startsWith(c.split('=')[0] + '=')), c.split(';')[0]].join('; ');
    const html = await res.text();
    if (res.status === 200) this.html = html;
    return { status: res.status, location: res.headers.get('location') && decodeURIComponent(res.headers.get('location')), page: res.status === 200 ? parsePage(html) : null };
  }
  get = path => this.req(path);
  /** WebForms postback against the last 200 page: keeps hidden + current form state, overrides `fields`. */
  async post(path, fields) {
    const form = {};
    for (const m of this.html.matchAll(/<input type="hidden" name="([^"]+)" id="[^"]+" value="([^"]*)"/g)) form[m[1]] = decode(m[2]);
    for (const m of this.html.matchAll(/<input [^>]*type="text"[^>]*>/g)) form[attr(m[0], 'name')] = decode(attr(m[0], 'value') ?? '');
    for (const m of this.html.matchAll(/<select name="([^"]+)"[^>]*>([\s\S]*?)<\/select>/g)) { const o = m[2].match(/<option selected="selected" value="([^"]*)"/) ?? m[2].match(/<option value="([^"]*)"/); if (o) form[m[1]] = decode(o[1]); }
    for (const m of this.html.matchAll(/<textarea name="([^"]+)"[^>]*>([\s\S]*?)<\/textarea>/g)) form[m[1]] = decode(m[2]);
    Object.assign(form, { __EVENTTARGET: '', __EVENTARGUMENT: '' }, fields);
    return this.req(path, { method: 'POST', body: new URLSearchParams(form), headers: { 'content-type': 'application/x-www-form-urlencoded' } });
  }
  async login(user, pwd = PWD) {
    await this.get('Login.aspx');
    return this.post('Login.aspx', { txtUser: user, txtPwd: pwd, btnLogin: 'Log In' });
  }
}

const M = 'ctl00$MainContent$';
const cases = [];
const run = async (slice, id, steps, fn) => { cases.push({ slice, id, steps, ...(await fn()) }); process.stdout.write('.'); };

async function login() {
  const s = new Session();
  await run('006', 'login-page', 'GET Login.aspx', () => s.get('Login.aspx'));
  await run('006', 'unauth-redirect', 'GET ClientSearch.aspx with no session', () => new Session().get('ClientSearch.aspx'));
  await run('006', 'unauth-redirect-admin', 'GET Admin.aspx with no session', () => new Session().get('Admin.aspx'));
  for (const [id, user, pwd] of [['bad-password', 'PVADMIN', 'wrong'], ['unknown-user', 'NOBODY', PWD], ['inactive-user', 'RMCKAY', PWD], ['blank', '', ''], ['bad-password-case', 'PVADMIN', 'PORTFOLIO1']])
    await run('006', 'login-' + id, `POST Login.aspx user=${JSON.stringify(user)} pwd=${pwd === PWD ? '<seed pwd>' : JSON.stringify(pwd)}`, async () => { const t = new Session(); await t.get('Login.aspx'); return t.post('Login.aspx', { txtUser: user, txtPwd: pwd, btnLogin: 'Log In' }); });
  for (const [user, role] of [[' pvadmin ', 'ADMIN'], ['jsmith', 'ADVISER'], ['LBRENNAN', 'OPS']]) {
    const t = new Session();
    await run('006', `login-ok-${role.toLowerCase()}`, `POST Login.aspx user=${JSON.stringify(user)} (${role}) then follow`, async () => { const r = await t.login(user); return { ...r, then: await t.get(r.location ?? 'ClientSearch.aspx') }; });
    for (const page of ['PositionCheck.aspx', 'MessageBrowser.aspx', 'Admin.aspx'])
      await run('006', `role-${role.toLowerCase()}-${page.replace('.aspx', '').toLowerCase()}`, `${role} GET ${page}`, () => t.get(page));
    if (role === 'ADVISER') await run('006', 'role-denied-landing', 'ADVISER GET ClientSearch.aspx?err=1', () => t.get('ClientSearch.aspx?err=1'));
    if (role === 'OPS') {
      await t.get('ClientSearch.aspx');
      await run('006', 'logout', 'OPS click Log out, then GET ClientSearch.aspx', async () => { const r = await t.post('ClientSearch.aspx', { __EVENTTARGET: 'ctl00$lnkLogout' }); return { ...r, then: await t.get('ClientSearch.aspx') }; });
    }
  }
}

async function clients(s) {
  await run('002', 'search-initial', 'GET ClientSearch.aspx', () => s.get('ClientSearch.aspx'));
  for (const q of ['', 'whit', 'PV20', 'PV2027', 'c2017', 'trust', ' smith ', 'MRS', '%', '_', "o'", 'zzzz'])
    await run('002', `search-${JSON.stringify(q)}`, `ClientSearch txtSearch=${JSON.stringify(q)} + Search`, async () => { await s.get('ClientSearch.aspx'); return s.post('ClientSearch.aspx', { [M + 'txtSearch']: q, [M + 'btnSearch']: 'Search' }); });
  await s.get('ClientSearch.aspx'); await s.post('ClientSearch.aspx', { [M + 'txtSearch']: '', [M + 'btnSearch']: 'Search' });
  await run('002', 'search-page-2', 'ClientSearch blank search then pager Page$2', () => s.post('ClientSearch.aspx', { __EVENTTARGET: M + 'gv', __EVENTARGUMENT: 'Page$2' }));
  for (const cid of ['1028', '1001', '1030', '1032', '1077', '1050', '9999', 'abc', ''])
    await run('002', `summary-${cid || 'blank'}`, `GET ClientSummary.aspx?cid=${cid}`, () => s.get(`ClientSummary.aspx?cid=${cid}`));
}

async function settlements(s) {
  for (const acct of ['2038', '2001', '2071', '2120', '9999', 'x'])
    await run('003', `settlements-${acct}`, `GET Settlements.aspx?acct=${acct}`, () => s.get(`Settlements.aspx?acct=${acct}`));
  await run('003', 'settlements-2038-query-range', 'GET Settlements.aspx?acct=2038&from=01/07/2026&to=31/07/2026', () => s.get('Settlements.aspx?acct=2038&from=01/07/2026&to=31/07/2026'));
  await run('003', 'settlements-2038-query-bad', 'GET Settlements.aspx?acct=2038&from=bad&to=31/07/2026', () => s.get('Settlements.aspx?acct=2038&from=bad&to=31/07/2026'));
  for (const [from, to] of [['01/07/2026', '31/07/2026'], ['01/01/2026', '31/12/2026'], ['15/07/2026', '15/07/2026'], ['31/07/2026', '01/07/2026'], ['2026-07-01', '31/07/2026'], ['01/07/2026', ''], ['1/7/2026', '31/7/2026']])
    await run('003', `settlements-2038-${from}-${to}`, `Settlements acct=2038 txtFrom=${from} txtTo=${to} + Show`, async () => { await s.get('Settlements.aspx?acct=2038'); return s.post('Settlements.aspx?acct=2038', { [M + 'txtFrom']: from, [M + 'txtTo']: to, [M + 'btnShow']: 'Show' }); });
}

async function recon(s) {
  await run('004', 'check-initial', 'GET PositionCheck.aspx', () => s.get('PositionCheck.aspx'));
  for (const [acct, stmt] of [['2038', '20260626'], ['2038', '20261009'], ['2001', '20261009'], ['2038', '20260417'], ['2038', '20990101'], ['2038', 'bad'], ['2038', null]])
    await run('004', `check-${acct}-${stmt}`, `GET PositionCheck.aspx?acct=${acct}${stmt ? '&stmt=' + stmt : ''}`, () => s.get(`PositionCheck.aspx?acct=${acct}${stmt ? '&stmt=' + stmt : ''}`));
  await s.get('PositionCheck.aspx?acct=2038');
  await run('004', 'check-run-button', 'PositionCheck acct=2038, Stmt Date 26-Jun-2026, Run Check', () => s.post('PositionCheck.aspx?acct=2038', { [M + 'ddlDate']: '20260626', [M + 'btnRun']: 'Run Check' }));
  await run('004', 'check-edit-row-0', 'then Edit first row (inline status/note editor)', () => s.post('PositionCheck.aspx?acct=2038', { __EVENTTARGET: M + 'gv', __EVENTARGUMENT: 'Edit$0' }));
  await run('004', 'check-cancel-edit', 'then Cancel', () => s.post('PositionCheck.aspx?acct=2038', { __EVENTTARGET: M + 'gv', __EVENTARGUMENT: 'Cancel$0' }));
  await s.get('PositionCheck.aspx');
  await run('004', 'check-acct-change', 'PositionCheck change Account to 2001 (autopostback)', () => s.post('PositionCheck.aspx', { __EVENTTARGET: M + 'ddlAcct', [M + 'ddlAcct']: '2001' }));
  for (const d of ['20261009', '20260626', '20260417'])
    await run('004', `check-all-${d}`, `PositionCheck Check All for ${d}`, async () => { await s.get('PositionCheck.aspx'); return s.post('PositionCheck.aspx', { [M + 'ddlAllDate']: d, [M + 'btnAll']: 'Check All' }); });
}

async function browser(s) {
  await run('005', 'browser-initial', 'GET MessageBrowser.aspx', () => s.get('MessageBrowser.aspx'));
  for (const [type, date, safe] of [['', '', ''], ['MT535', '', ''], ['MT54x', '', ''], ['', '15/07/2026', ''], ['MT54x', '15/07/2026', ''], ['', '', '16558'], ['', '', '0016558'], ['MT535', '', '10554'], ['', '', '00010554'], ['', 'bad', ''], ['', '31/12/2025', ''], ['', '', 'zz']])
    await run('005', `browser-list-${type || 'all'}-${date || '_'}-${safe || '_'}`, `MessageBrowser Type=${type || 'All'} Date=${date} Safe=${safe} + List`, async () => { await s.get('MessageBrowser.aspx'); return s.post('MessageBrowser.aspx', { [M + 'ddlType']: type, [M + 'txtDate']: date, [M + 'txtSafe']: safe, [M + 'btnList']: 'List' }); });
  for (const q of ['type=535', 'type=54x', 'type=54x&date=15/07/2026', 'date=15/07/2026', 'date=bad', 'type=xyz'])
    await run('005', `browser-query-${q}`, `GET MessageBrowser.aspx?${q}`, () => s.get(`MessageBrowser.aspx?${q}`));
  await s.get('MessageBrowser.aspx'); await s.post('MessageBrowser.aspx', { [M + 'ddlType']: '', [M + 'txtDate']: '', [M + 'txtSafe']: '', [M + 'btnList']: 'List' });
  await run('005', 'browser-page-3', 'MessageBrowser All + List then pager Page$3', () => s.post('MessageBrowser.aspx', { __EVENTTARGET: M + 'gv', __EVENTARGUMENT: 'Page$3' }));
  const first = cases.find(c => c.id === 'browser-list-MT54x-15/07/2026-_')?.page?.grids.gv?.rows.find(Array.isArray)?.[0]?.text;
  for (const f of [first, 'MT535_16558_20261009_001.txt', '..\\..\\Web.config', '../../Web.config', 'nope.txt', ''])
    if (f !== undefined) await run('005', `browser-file-${f || 'blank'}`, `GET MessageBrowser.aspx?file=${f}`, () => s.get(`MessageBrowser.aspx?file=${encodeURIComponent(f)}`));
}

async function admin(s) {
  await run('007', 'admin', 'GET Admin.aspx', () => s.get('Admin.aspx'));
}

if (import.meta.url === `file://${process.argv[1]}`) {
  await login();
  const s = new Session();
  if ((await s.login('PVADMIN')).status !== 302) throw new Error('PV login failed');
  await clients(s); await settlements(s); await recon(s); await browser(s); await admin(s);
  mkdirSync(dirname(OUT), { recursive: true });
  writeFileSync(OUT, JSON.stringify({ source: PV, capturedBy: 'scripts/legacy-parity/capture-baseline.mjs', volatile: ['Admin gvUsers Last Login', 'lblLoaded', 'lblMs'], cases }, null, 1) + '\n');
  console.log(`\n${cases.length} cases -> ${OUT}`);
}
