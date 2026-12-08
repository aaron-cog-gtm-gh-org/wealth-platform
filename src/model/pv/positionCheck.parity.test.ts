// Parity with legacy PositionCheck.aspx: the slice-004 baseline cases and every page captured by
// scripts/legacy-parity/capture-position-check.mjs (all accounts × statement dates, Check All for every
// date, inline edit flows) must be reproduced exactly from the copied archive and seed.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';
import { buildArchiveIndex } from '../mt535';
import { resolveSettlementsAccount } from '../settlements';
import type { SettlementsAccount, SettlementsSource } from '../settlements';
import { buildConfirmIndex } from './mt54x';
import { buildPositionCheckPage, saveReconNote } from './positionCheck';
import type { PositionCheckPage, PositionCheckState } from './positionCheck';
import { createStore } from './store';

/** The user the legacy captures sign in as (slice 006 gives the screen the signed-in session). */
const HARNESS_USER = 'PVADMIN';

const ROOT = 'fixtures/legacy/archive';
const json = (p: string) => JSON.parse(readFileSync(p, 'utf8'));
const ACCOUNT = json('fixtures/legacy/seed/ACCOUNT.json'), CLIENT = json('fixtures/legacy/seed/CLIENT.json');
const src: SettlementsSource = {
  confirms: buildConfirmIndex(readdirSync(`${ROOT}/mt54x`).flatMap(d => readdirSync(`${ROOT}/mt54x/${d}`).map(n => ({ path: `mt54x/${d}/${n}`, text: readFileSync(`${ROOT}/mt54x/${d}/${n}`, 'latin1') })))),
  statements: buildArchiveIndex(readdirSync(`${ROOT}/mt535`).map(name => ({ name, text: readFileSync(`${ROOT}/mt535/${name}`, 'latin1') }))),
  names: Object.fromEntries(json('fixtures/legacy/seed/INSTRUMENT.json').map((r: { ISIN: string; INSTR_NAME: string }) => [r.ISIN, r.INSTR_NAME])),
};
// AccountData.GetAllAccounts: ACCOUNT JOIN CLIENT ORDER BY ACCT_NO
const accounts: SettlementsAccount[] = ACCOUNT.map((a: { ACCT_ID: number }) => resolveSettlementsAccount(ACCOUNT, CLIENT, String(a.ACCT_ID))!).sort((a: SettlementsAccount, b: SettlementsAccount) => (a.acctNo < b.acctNo ? -1 : a.acctNo > b.acctNo ? 1 : 0));
const NOW = new Date(2026, 11, 8, 10, 30);
const state = (p: Partial<PositionCheckState>): PositionCheckState => ({ acct: null, stmt: null, allDate: null, edit: null, saved: false, ...p });

type Cell = string | { text: string; options?: string[]; selected?: string | null; value?: string; href?: string };
interface Option { value: string; label: string; selected?: boolean }
interface Golden {
  header: string[]; allHeader: string[]; accounts: Option[]; allDates: Option[];
  checks: { acctId: number; dates: Option[]; pages: Record<string, { message: string; rows: Cell[][] | null }> }[];
  checkAll: { date: string; message: string; rows: Cell[][] | null }[];
  flows: { id: string; acct: number; stmt: string; steps: ({ step: 'GET' | { op: string; row?: number; status?: string; note?: string } } & PageView)[] }[];
}
interface PageView { message: string; acct: string | null; date: string | null; allDate: string | null; gv: Cell[][] | null; gvAll: Cell[][] | null }
const golden: Golden = json('fixtures/legacy/golden/position-check.json');

/** One comparable string per legacy cell: edit controls by their options/effective value, links by href. */
const norm = (c: Cell) => typeof c === 'string' ? c : c.options ? `select:${c.options.join('|')}=${c.selected ?? c.options[0]}` : c.value !== undefined ? `textarea:${c.value}` : c.href !== undefined ? `${c.text}->${c.href}` : c.text;
const gvCells = (p: PositionCheckPage) => p.rows?.map(r => ['', r.isin, r.instrument, r.prevQty, r.netSettled, r.expected, r.stmtQty, r.diff,
  r.edit ? `select:${r.edit.options.join('|')}=${r.edit.status}` : r.status, r.edit ? `textarea:${r.edit.note}` : r.note, r.updatedBy, r.updated, '']) ?? null;
const allCells = (p: PositionCheckPage) => p.allRows?.map(r => [r.acctNo, r.client, r.diffs, `View->PositionCheck.aspx?acct=${r.acctId}&stmt=${r.stmt}`]) ?? null;
const legacyRows = (rows: Cell[][] | null | undefined) => rows?.map(r => r.map(norm)) ?? null;
const first = (opts: Option[]) => opts.find(o => o.selected)?.value ?? opts[0]?.value ?? null;
const opts = (o: Option[]) => o.map(({ value, label }) => ({ value, label }));

test('golden capture covers every account, statement date and Check All date', () => {
  assert.equal(golden.checks.length, 120);
  assert.equal(golden.checks.reduce((n, c) => n + c.dates.length, 0), 3065);
  assert.equal(golden.checkAll.length, 26);
  assert.deepEqual(golden.header, ['', 'ISIN', 'Instrument', 'Prev Qty', 'Net Settled', 'Expected', 'Stmt Qty', 'Diff', 'Status', 'Note', 'Updated By', 'Updated', '']);
  assert.deepEqual(golden.allHeader, ['Acct No', 'Client', 'Differences', '']);
});

test('slice-004 baseline cases (SC-001)', () => {
  const cases: { id: string; steps: string; page: { labels: Record<string, string>; selects: Record<string, Option[]>; grids: Record<string, { header: string[]; rows: Cell[][] }> } }[] =
    json('fixtures/legacy/golden/baseline.json').cases.filter((c: { slice: string }) => c.slice === '004');
  const flow: Record<string, Partial<PositionCheckState>> = {
    'check-initial': {}, 'check-run-button': { acct: '2038', stmt: '20260626' }, 'check-edit-row-0': { acct: '2038', stmt: '20260626', edit: 0 },
    'check-cancel-edit': { acct: '2038', stmt: '20260626' }, 'check-acct-change': { acct: '2001' },
  };
  assert.equal(cases.length, 15);
  for (const c of cases) {
    const get = c.steps.match(/^GET PositionCheck\.aspx(\?.*)?$/), all = c.id.match(/^check-all-(\d{8})$/);
    const q = new URLSearchParams(get?.[1] ?? '');
    const st = state(all ? { acct: '2001', allDate: all[1] } : flow[c.id] ?? { acct: q.get('acct'), stmt: q.get('stmt') });
    assert.ok(get || all || flow[c.id], c.id);
    const p = buildPositionCheckPage(src, accounts, createStore(null), st), l = c.page;
    assert.equal(l.labels.lblUser, HARNESS_USER, c.id);
    assert.deepEqual(
      { message: p.message, accounts: p.accounts, acct: p.acct, dates: p.dates, date: p.date, allDates: p.allDates, allDate: p.allDate, gv: gvCells(p), gvAll: allCells(p) },
      { message: l.labels.lblMsg, accounts: opts(l.selects.ddlAcct), acct: first(l.selects.ddlAcct), dates: opts(l.selects.ddlDate), date: first(l.selects.ddlDate), allDates: opts(l.selects.ddlAllDate), allDate: first(l.selects.ddlAllDate), gv: legacyRows(l.grids.gv?.rows), gvAll: legacyRows(l.grids.gvAll?.rows) },
      c.id);
  }
});

test('every account × statement date (SC-002)', () => {
  const store = createStore(null);
  let pages = 0, rows = 0;
  for (const c of golden.checks) {
    const base = buildPositionCheckPage(src, accounts, store, state({ acct: String(c.acctId) }));
    assert.deepEqual(base.accounts, opts(golden.accounts), String(c.acctId));
    assert.deepEqual(base.allDates, opts(golden.allDates), String(c.acctId));
    assert.deepEqual(base.dates, opts(c.dates), String(c.acctId));
    for (const d of c.dates) {
      const p = buildPositionCheckPage(src, accounts, store, state({ acct: String(c.acctId), stmt: d.value }));
      assert.deepEqual({ message: p.message, rows: gvCells(p) }, { message: c.pages[d.value].message, rows: legacyRows(c.pages[d.value].rows) }, `${c.acctId}/${d.value}`);
      pages++; rows += p.rows?.length ?? 0;
    }
  }
  assert.equal(pages, 3065);
  assert.equal(rows, 7);
});

test('Check All for every statement date (SC-002)', () => {
  for (const g of golden.checkAll) {
    const p = buildPositionCheckPage(src, accounts, createStore(null), state({ allDate: g.date }));
    assert.deepEqual({ message: p.message, rows: allCells(p), gv: p.rows, allDate: p.allDate }, { message: g.message, rows: legacyRows(g.rows), gv: null, allDate: g.date }, g.date);
  }
});

test('inline edit flows: update, untouched status, blank note, cancel, insert (SC-003)', () => {
  const store = createStore(null);
  assert.deepEqual(golden.flows.map(f => f.id), ['update-existing', 'update-untouched-status', 'update-blank-note', 'cancel-after-typing', 'insert-new']);
  for (const f of golden.flows) {
    let st = state({ acct: String(f.acct), stmt: f.stmt }), page = buildPositionCheckPage(src, accounts, store, st);
    for (const [i, s] of f.steps.entries()) {
      const step = s.step;
      if (step !== 'GET') {
        if (step.op === 'edit') st = { ...st, edit: step.row!, saved: false };
        else if (step.op === 'cancel') st = { ...st, edit: null, saved: false };
        else if (step.op === 'get') st = { ...st, edit: null, saved: false };
        else if (step.op === 'update') {
          const r = page.rows![step.row!];
          // the browser posts the editor's values: OPEN unless picked, the note as shown unless typed
          saveReconNote(store, page.run!.acctId, r.isin, page.run!.stmt, step.status ?? r.edit!.status, step.note ?? r.edit!.note, HARNESS_USER, NOW);
          st = { ...st, edit: null, saved: true };
        }
      }
      page = buildPositionCheckPage(src, accounts, store, st);
      assert.deepEqual(
        { message: page.message, acct: page.acct, date: page.date, gv: gvCells(page) },
        { message: s.message, acct: s.acct ?? golden.accounts[0].value, date: s.date ?? page.dates[0].value, gv: legacyRows(s.gv) },
        `${f.id} step ${i}`);
    }
  }
});
