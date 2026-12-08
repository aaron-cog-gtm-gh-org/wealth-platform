// Captures what the running legacy MessageBrowser.aspx renders into fixtures/legacy/golden/message-browser.json:
// query strings, List form inputs, pager clicks and multi-step sequences (ViewState/Session carry-over).
// Each case is a list of steps from a fresh GET; the page after every step is stored.
// With --full it also captures every list the archive can produce (all pages of All/MT535/MT54x, every day
// folder, every safe code) and every ?file= view as a SHA-256 of the raw text, for check-message-browser.ts.
// Read-only. Needs PV up (legacy-portfolio-viewer skill).
// usage: node scripts/legacy-parity/capture-message-browser.mjs [--full <legacy checkout>] [--out file]
import { createHash } from 'node:crypto';
import { mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { Session } from './capture-baseline.mjs';

const PV = process.env.PV_URL ?? 'http://localhost:8080';
const args = process.argv.slice(2);
const full = args.includes('--full') ? args[args.indexOf('--full') + 1] : null;
const OUT = args.includes('--out') ? args[args.indexOf('--out') + 1] : full ? 'fixtures/legacy/golden/message-browser-full.json' : 'fixtures/legacy/golden/message-browser.json';
const M = 'ctl00$MainContent$';
const PAGE = 'MessageBrowser.aspx';

/** The part of a parsed page this slice owns (nav, title and lblUser belong to the shell, slice 006). */
const view = r => {
  if (r.status !== 200) return { status: r.status, location: r.location };
  const p = { ...r.page };
  delete p.title; delete p.nav;
  return p;
};

/** Steps: `{ get: '<query>' }` (navigation), `{ list: { type, date, safe } }` (List button), `{ page: n }` (pager link, 1-based). */
async function step(s, st) {
  if ('get' in st) return s.get(PAGE + (st.get ? '?' + st.get : ''));
  if ('list' in st) return s.post(PAGE, { [M + 'ddlType']: st.list.type, [M + 'txtDate']: st.list.date, [M + 'txtSafe']: st.list.safe, [M + 'btnList']: 'List' });
  return s.post(PAGE, { __EVENTTARGET: M + 'gv', __EVENTARGUMENT: 'Page$' + st.page });
}

async function runCase(s, id, steps) {
  const pages = [];
  for (const st of steps) pages.push(view(await step(s, st)));
  process.stdout.write('.');
  return { id, steps, pages };
}

const L = (type, date = '', safe = '') => ({ list: { type, date, safe } });
const G = q => ({ get: q });
const P = n => ({ page: n });
const F1 = 'MT545_10049_20260715_001.txt';

const QUERIES = ['', 'type=535', 'type=54x', 'type=xyz', 'type=', 'type=MT535', 'TYPE=535', 'Type=54x', 'type=535&type=54x', 'type=54X',
  'date=15/07/2026', 'date=bad', 'date=', 'date=%2015/07/2026%20', 'date=15/7/2026', 'date=31/02/2026', 'date=09/10/2026', 'date=15-07-2026',
  'type=535&date=09/10/2026', 'type=535&date=bad', 'type=xyz&date=bad', 'type=54x&date=31/12/2025', 'safe=16558', 'date=15/07/2026&safe=16558',
  `file=${F1}`, 'file=MT535_16558_20261009_001.txt', `file=${F1}&date=15/07/2026`, `type=535&file=${F1}`, `type=54x&date=bad&file=${F1}`,
  'file', 'file=', 'file=nope.txt', 'file=..%2F..%2FWeb.config', 'file=..%5C..%5CWeb.config', `file=mt54x%2F20260715%2F${F1}`,
  `file=${F1.toLowerCase()}`, `file=%20${F1}`, `file=${F1}%20`, 'file=MT535_16558_20261009_001', 'FILE=MT535_16558_20261009_001.txt',
  'file=MT544_11397_20260916_001.txt'];

const FORMS = [['', '', ''], ['MT535', '', ''], ['MT54x', '', ''], ['', '15/07/2026', ''], ['MT54x', '15/07/2026', ''], ['MT535', '15/07/2026', ''],
  ['MT535', '09/10/2026', ''], ['', ' 15/07/2026 ', ''], ['', '15/7/2026', ''], ['', '15-07-2026', ''], ['', '2026-07-15', ''], ['', '31/02/2026', ''],
  ['', '00/07/2026', ''], ['', 'bad', ''], ['', '31/12/2025', ''], ['', '', '16558'], ['', '', '0016558'], ['', '', ' 16558 '], ['MT535', '', '10554'],
  ['MT54x', '', '10554'], ['', '', '00010554'], ['', '', '11397'], ['', '', '0011397'], ['', '', 'zz'], ['', '', '0'], ['', '', '0000'], ['', '', '1655'],
  ['', '15/07/2026', '16056'], ['MT54x', '16/09/2026', '11397'], ['', 'bad', 'zz'], ['', '15/07/026', ''], ['', '15/07/20260', ''],
  ['', '+5/07/2026', ''], ['', '15/07/2026x', ''], ['', '01/01/0001', ''], ['', '29/02/2028', ''], ['', '29/02/2026', ''], ['', '15/07/2026 10:00', ''],
  ['', ' 15 /07/2026', ''], ['', '15/07/2026\t', ''], ['', '00/00/0000', ''], ['', '31/12/9999', ''], ['', '15//07/2026', ''], ['', '', ' 0016558'],
  ['', '', '16558 x'], ['', '', '016558\t']];

const SEQUENCES = [
  ['page-3', [G(''), L(''), P(3)]],
  ['pages-edge', [G(''), L(''), P(10), P(11), P(12), P(21), P(120), P(121), P(1)]],
  ['page-then-relist-smaller', [G(''), L(''), P(5), L('MT54x', '15/07/2026')]],
  ['page-then-relist-type', [G(''), L(''), P(3), L('MT535')]],
  ['page-then-relist-safe', [G(''), L(''), P(2), L('', '', '16558')]],
  ['page-then-nomatch-then-list', [G(''), L(''), P(4), L('', '', 'zz'), L('')]],
  ['list-then-bad-date', [G(''), L(''), L('', 'bad'), P(2)]],
  ['list-then-bad-date-relist', [G(''), L('MT535'), P(2), L('', 'bad'), L('MT54x')]],
  ['bad-date-then-list', [G(''), L('', 'bad'), L('MT535')]],
  ['file-then-list', [G(`file=${F1}`), L(''), P(2)]],
  ['file-then-bad-date', [G(`file=${F1}`), L('', 'bad')]],
  ['notfound-then-list', [G('file=nope.txt'), L('MT54x', '15/07/2026')]],
  ['query-list-then-page', [G('type=535'), P(2)]],
  ['query-date-then-list', [G('date=15/07/2026'), L('MT535', '15/07/2026')]],
  ['query-bad-date-then-list', [G('date=bad'), L('', '')]],
  ['page-then-get', [G(''), L(''), P(3), G('type=54x')]],
  ['pager-back', [G(''), L(''), P(10), P(11), P(10), P(11), P(21), P(20), P(19)]],
  ['pager-last-block', [G(''), L('MT535'), P(11), P(21), P(31), P(41), P(51), P(61), P(62), P(52), P(61), P(62), P(53)]],
  ['clamp-two-pages', [G(''), L(''), P(5), L('', '', '16558')]],
  ['keep-page-3-of-3', [G(''), L(''), P(3), L('', '09/10/2026')]],
  ['clamp-three-pages', [G(''), L(''), P(5), L('', '09/10/2026')]],
  ['clamp-then-relist', [G(''), L(''), P(3), L('', '', '16558'), L('')]],
  ['one-page-then-relist', [G(''), L(''), P(2), L('', '15/07/2026'), L('')]],
  ['bad-date-keeps-page', [G(''), L(''), P(3), L('', 'bad'), L('MT54x')]],
  ['file-then-notfound', [G(`file=${F1}`), G('file=nope.txt')]],
  ['nomatch-then-page-list', [G(''), L('', '31/12/2025'), L('', '', '16558')]],
];

/** Full capture keeps each page's grid rows (as `parsePage` reads them) and each raw view as SHA-256 digests. */
const sha = x => createHash('sha256').update(typeof x === 'string' ? x : JSON.stringify(x)).digest('hex');
async function fullCapture(s, legacy) {
  const days = readdirSync(join(legacy, 'archive/mt54x')).sort();
  const safes = [...new Set(readdirSync(join(legacy, 'archive/mt535')).map(f => f.split('_')[1]))].sort();
  const pagesOf = async (type, date, safe) => {
    await s.get(PAGE);
    const first = view(await step(s, L(type, date, safe)));
    const out = [first];
    if (first.grids?.gv?.rows.some(r => !Array.isArray(r))) {
      for (let n = 2; ; n++) {
        const p = view(await step(s, P(n)));
        const cur = p.grids?.gv?.rows.find(r => !Array.isArray(r))?.pager.find(x => x.current)?.text;
        if (cur !== String(n)) break;
        out.push(p);
      }
    }
    process.stdout.write('.');
    const pages = out.map(p => p.grids.gv?.rows ?? null);
    return { list: { type, date, safe }, rows: pages.reduce((n, r) => n + (r?.filter(Array.isArray).length ?? 0), 0), pages: pages.map(sha) };
  };
  const lists = [];
  for (const t of ['', 'MT535', 'MT54x']) lists.push(await pagesOf(t, '', ''));
  for (const d of days) for (const t of ['', 'MT54x']) lists.push(await pagesOf(t, `${d.slice(6)}/${d.slice(4, 6)}/${d.slice(0, 4)}`, ''));
  for (const sc of safes) lists.push(await pagesOf('', '', sc));
  const names = [...readdirSync(join(legacy, 'archive/mt535')), ...days.flatMap(d => readdirSync(join(legacy, 'archive/mt54x', d)))];
  const files = [];
  for (const name of names) {
    const r = await s.get(`${PAGE}?file=${encodeURIComponent(name)}`);
    const p = r.page;
    files.push({ name, lblMsg: p.labels.lblMsg, lblPath: p.labels.lblPath.replace(/^.*?\/archive\//, 'archive/'), rawSha256: createHash('sha256').update(p.raw ?? '').digest('hex'), rawLength: (p.raw ?? '').length });
    if (files.length % 200 === 0) process.stdout.write('f');
  }
  return { lists, files };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const s = new Session();
  if ((await s.login('PVADMIN')).status !== 302) throw new Error('PV login failed');
  let out;
  if (full) out = { source: `${PV}/${PAGE}`, capturedBy: 'scripts/legacy-parity/capture-message-browser.mjs --full', ...(await fullCapture(s, full)) };
  else {
    const cases = [];
    for (const q of QUERIES) cases.push(await runCase(s, `query-${q || 'none'}`, [G(q)]));
    for (const [t, d, sf] of FORMS) cases.push(await runCase(s, `list-${t || 'all'}-${d || '_'}-${sf || '_'}`, [G(''), L(t, d, sf)]));
    for (const [id, steps] of SEQUENCES) cases.push(await runCase(s, `seq-${id}`, steps));
    out = { source: `${PV}/${PAGE}`, capturedBy: 'scripts/legacy-parity/capture-message-browser.mjs', archiveRoot: s.archiveRoot, cases };
  }
  mkdirSync(dirname(OUT), { recursive: true });
  writeFileSync(OUT, JSON.stringify(out, null, full ? 0 : 1) + '\n');
  console.log(`\n-> ${OUT}`);
}
