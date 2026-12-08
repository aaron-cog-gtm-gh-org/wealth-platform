// Reusable client for capturing golden pages from the running legacy Portfolio Viewer (ASP.NET Web Forms on
// http://localhost:8080, started with plugins/pv-migration/skills/legacy-portfolio-viewer/pv-up.sh).
// One PvSession = one browser: it keeps the ASP.NET session/forms-auth cookies, follows no redirects (the caller
// sees 302 + location, like Response.Redirect), and posts back with the page's hidden fields (__VIEWSTATE etc.).
// Credentials are the legacy demo users (see fixtures/legacy/seed/APP_USER.json); never log them.
// Form bodies are UTF-8 URL-encoded: keep captured inputs ASCII (the legacy pages decode as windows-1252).
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

export const PV_URL = process.env.PV_URL ?? 'http://localhost:8080';
/** ASP.NET control id prefix of controls inside Site.Master's MainContent placeholder. */
export const MAIN = 'ctl00_MainContent_';

const ENTITIES = { nbsp: ' ', amp: '&', quot: '"', lt: '<', gt: '>', '#39': "'" };
/** HTML-decodes the entities ASP.NET emits, then trims (what a user reads on the page). */
export const decode = s => s.replace(/&(nbsp|amp|quot|lt|gt|#39);/g, (_, e) => ENTITIES[e])
  .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n))).trim();
const raw = s => s.replace(/&(nbsp|amp|quot|lt|gt|#39);/g, (_, e) => ENTITIES[e]).replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Text of `<span id="ctl00_MainContent_<id>">` (Label controls), or '' when absent. */
export const span = (html, id, prefix = MAIN) =>
  decode(html.match(new RegExp(`<span id="${esc(prefix + id)}"[^>]*>([\\s\\S]*?)</span>`))?.[1] ?? '');

/** Every `<input type="hidden">` as name -> value (__VIEWSTATE, __EVENTVALIDATION, ...). */
export const hiddenFields = html => Object.fromEntries([...html.matchAll(/<input type="hidden" name="([^"]+)" id="[^"]*" value="([^"]*)"/g)].map(m => [m[1], raw(m[2])]));

/** Options of `<select name="...">` (ASP.NET name, e.g. ctl00$MainContent$ddlDate) as { value, label, selected }. */
export function selectOptions(html, name) {
  const sel = html.match(new RegExp(`<select name="${esc(name)}"[\\s\\S]*?</select>`))?.[0] ?? '';
  return [...sel.matchAll(/<option( selected="selected")? value="([^"]*)">([^<]*)<\/option>/g)].map(m => ({ value: raw(m[2]), label: decode(m[3]), selected: !!m[1] }));
}

/** Value of `<input name="...">` (text boxes keep their posted value across postbacks), or null. */
export const inputValue = (html, name) => {
  const tag = html.match(new RegExp(`<input[^>]*name="${esc(name)}"[^>]*>`))?.[0];
  return tag ? raw(tag.match(/value="([^"]*)"/)?.[1] ?? '') : null;
};

/** Data rows (rows with `<td>`, so not the `<th>` header) of the first `<table class="cls">`, as decoded cell text. */
export function gridRows(html, cls = 'grid') {
  const grid = html.match(new RegExp(`<table class="${esc(cls)}"[\\s\\S]*?</table>`))?.[0] ?? '';
  return [...grid.matchAll(/<tr[^>]*>\s*(<td[\s\S]*?)<\/tr>/g)].map(r => [...r[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map(c => decode(c[1].replace(/<[^>]+>/g, ''))));
}

export function createPvSession({ url = PV_URL, fetchImpl = fetch } = {}) {
  const cookies = new Map();
  async function request(path, init = {}) {
    const headers = { ...(init.headers ?? {}) };
    if (cookies.size) headers.cookie = [...cookies].map(([k, v]) => `${k}=${v}`).join('; ');
    const res = await fetchImpl(url + path, { ...init, redirect: 'manual', headers });
    for (const c of res.headers.getSetCookie()) {
      const [pair] = c.split(';');
      const at = pair.indexOf('=');
      const name = pair.slice(0, at).trim(), value = pair.slice(at + 1);
      if (value === '' || /;\s*expires=[^;]*19\d\d/i.test(c)) cookies.delete(name); else cookies.set(name, value);
    }
    return { status: res.status, location: res.headers.get('location'), html: await res.text() };
  }
  const form = fields => ({ method: 'POST', body: new URLSearchParams(fields).toString(), headers: { 'content-type': 'application/x-www-form-urlencoded' } });
  const session = {
    url,
    cookies,
    /** GET a page (path incl. query string). */
    get: path => request(path),
    /** POST raw form fields. */
    post: (path, fields) => request(path, form(fields)),
    /** POST an already URL-encoded form body (e.g. what a browser sends from a windows-1252 page). */
    postBody: (path, body) => request(path, { method: 'POST', body, headers: { 'content-type': 'application/x-www-form-urlencoded' } }),
    /** Postback of a page already fetched: its hidden fields plus `fields` (control names -> values). */
    postBack: (path, page, fields) => request(path, form({ ...hiddenFields(page.html), ...fields })),
    /** Signs in through Login.aspx; resolves to the redirect target, rejects when legacy shows the form again. */
    async login(user, pwd) {
      const page = await session.get('/Login.aspx');
      const res = await session.postBack('/Login.aspx', page, { txtUser: user, txtPwd: pwd, btnLogin: 'Log In' });
      if (res.status !== 302) throw new Error(`PV login failed for ${user}: HTTP ${res.status}`);
      return res.location;
    },
  };
  return session;
}

/** Writes a golden file `{ source, ...data }` (one JSON value per line block, newline-terminated). */
export function writeGolden(out, source, data) {
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, JSON.stringify({ source, ...data }, null, 1) + '\n');
}

/** `--name value` from argv, or the fallback. */
export const arg = (args, name, fallback) => (args.includes(name) ? args[args.indexOf(name) + 1] : fallback);
