// Captures what the running legacy Admin.aspx renders (slice 007) into fixtures/legacy/golden/admin.json:
// the first GET, the Reload archive postback, the GET after it (message cleared), and the users grid after
// JSMITH signs in (Last Login to the minute). Reload only rebuilds PV's in-memory index; signing in writes
// APP_USER.LAST_LOGIN_DT, as any legacy login does. Needs PV up (legacy-portfolio-viewer skill).
// usage: node scripts/legacy-parity/capture-admin.mjs [--out file]
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { Session } from './capture-baseline.mjs';

const args = process.argv.slice(2);
const OUT = args.includes('--out') ? args[args.indexOf('--out') + 1] : 'fixtures/legacy/golden/admin.json';
const M = 'ctl00$MainContent$';
const cases = [];
const run = async (id, steps, fn) => { const t0 = new Date().toISOString(); cases.push({ id, steps, startedAt: t0, ...(await fn()), endedAt: new Date().toISOString() }); process.stdout.write('.'); };

const s = new Session();
if ((await s.login('PVADMIN')).status !== 302) throw new Error('PV login failed');
await run('admin-get', 'GET Admin.aspx', () => s.get('Admin.aspx'));
await run('admin-reload', 'Admin.aspx Reload archive (confirm OK)', () => s.post('Admin.aspx', { [M + 'btnReload']: 'Reload archive' }));
await run('admin-get-after-reload', 'GET Admin.aspx after the reload', () => s.get('Admin.aspx'));
await run('admin-after-jsmith-login', 'JSMITH signs in, then PVADMIN GET Admin.aspx', async () => {
  const j = new Session();
  if ((await j.login('JSMITH')).status !== 302) throw new Error('JSMITH login failed');
  return s.get('Admin.aspx');
});
mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, JSON.stringify({ source: (process.env.PV_URL ?? 'http://localhost:8080') + '/Admin.aspx', capturedBy: 'scripts/legacy-parity/capture-admin.mjs', volatile: ['lblLoaded', 'lblMs', 'lblRoot (absolute)', 'gvUsers Last Login'], cases }, null, 1) + '\n');
