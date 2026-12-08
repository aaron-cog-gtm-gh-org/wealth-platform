// Parity with legacy Admin.aspx: every page captured from the running legacy app (the slice-007 and
// role-admin-admin cases of baseline.json, and scripts/legacy-parity/capture-admin.mjs) must be reproduced
// from the copied archive and seed. Volatile fields (phase2 D4) are compared by format: Last Loaded, Load
// Time, the absolute Archive Root (compared from the archive folder on); Last Login is replayed from the capture.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';
import { ADMIN_RELOADED, buildAdminPage } from './admin';
import type { AdminPage } from './admin';
import { buildPvArchiveIndex } from './pv/archive';
import { listUsers } from './pv/users';
import type { AppUserRow } from './pv/seed';

const ROOT = 'fixtures/legacy/archive';
const json = (p: string) => JSON.parse(readFileSync(p, 'utf8'));
const files = [
  ...readdirSync(`${ROOT}/mt535`).map(n => `mt535/${n}`),
  ...readdirSync(`${ROOT}/mt54x`).flatMap(d => readdirSync(`${ROOT}/mt54x/${d}`).map(n => `mt54x/${d}/${n}`)),
].map(path => ({ path, text: readFileSync(`${ROOT}/${path}`, 'latin1') }));
const USERS: AppUserRow[] = json('fixtures/legacy/seed/APP_USER.json');

interface LegacyPage { heading: string; labels: Record<string, string>; grids: { gvUsers?: { header: string[]; rows: { text: string }[][] } } }
interface Case { id: string; slice?: string; status: number; page: LegacyPage }
const baseline: Case[] = json('fixtures/legacy/golden/baseline.json').cases.filter((c: Case) => c.id === 'admin' || c.id === 'role-admin-admin');
const captured: Case[] = json('fixtures/legacy/golden/admin.json').cases;
const HEADER = ['User ID', 'Name', 'Role', 'Active', 'Last Login'];

const fromLegacy = (p: LegacyPage) => ({
  root: p.labels.lblRoot, mt535: p.labels.lbl535, mt54x: p.labels.lbl54x, statements: p.labels.lblStmts, confirmations: p.labels.lblConfs,
  parseErrors: p.labels.lblErrs, loaded: p.labels.lblLoaded, loadTime: p.labels.lblMs, message: p.labels.lblMsg,
  users: (p.grids.gvUsers?.rows ?? []).map(r => { const [userName, fullName, role, active, lastLogin] = r.map(c => c.text); return { userName, fullName, role, active, lastLogin }; }),
});
/** dd/MM/yyyy HH:mm → the yyyy-MM-dd HH:mm DATETIME a store would hold */
const toDt = (s: string) => (s ? `${s.slice(6, 10)}-${s.slice(3, 5)}-${s.slice(0, 2)} ${s.slice(11)}` : null);
const fromRoot = (r: string) => r.slice(r.lastIndexOf('archive'));
const stable = (p: AdminPage) => ({ ...p, root: fromRoot(p.root), loaded: /^\d\d\/\d\d\/\d{4} \d\d:\d\d:\d\d$/.test(p.loaded), loadTime: /^\d+ ms$/.test(p.loadTime) });

const idx = buildPvArchiveIndex(files, ROOT);

test('full archive: 3073 MT535 and 2971 MT54x files, every one parses', () => {
  const p = buildAdminPage(idx, []);
  assert.deepEqual([p.mt535, p.mt54x, p.statements, p.confirmations, p.parseErrors], ['3073', '2971', '3073', '2971', '0']);
});

for (const c of [...baseline, ...captured]) {
  test(`legacy Admin.aspx ${c.slice ? 'baseline ' : 'capture '}${c.id}`, () => {
    assert.equal(c.status, 200);
    assert.equal(c.page.heading, 'Admin');
    assert.deepEqual(c.page.grids.gvUsers?.header, HEADER);
    const legacy = fromLegacy(c.page);
    const logins = new Map(legacy.users.map(u => [u.userName, toDt(u.lastLogin)]));
    const users = listUsers(USERS, { lastLogin: id => logins.get(USERS.find(u => u.USER_ID === id)!.USERNAME) ?? null });
    const modern = buildAdminPage(idx, users, legacy.message === ADMIN_RELOADED ? ADMIN_RELOADED : '');
    assert.deepEqual(stable(modern), stable(legacy as AdminPage));
  });
}

test('capture covers first GET, Reload, GET after Reload and a sign-in', () => {
  assert.deepEqual(captured.map(c => c.id), ['admin-get', 'admin-reload', 'admin-get-after-reload', 'admin-after-jsmith-login']);
  const [get, reload, after] = captured.map(c => c.page.labels);
  assert.equal(reload.lblMsg, ADMIN_RELOADED);
  assert.equal(after.lblMsg, '');
  assert.notEqual(reload.lblLoaded, get.lblLoaded);
});
