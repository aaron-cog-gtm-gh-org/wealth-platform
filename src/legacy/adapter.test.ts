import assert from 'node:assert/strict';
import { test } from 'node:test';
import { deriveData } from '../data';
import { buildLegacyWealthData, TARGET_WEIGHTS } from './adapter';

test('buildLegacyWealthData derives holdings, accounts, exceptions, and activity from SWIFT/SQL fixtures', () => {
  const raw = buildLegacyWealthData();
  const derived = deriveData(raw);

  // 3 open accounts for Dr H Northcott (1021) with legacy ACCT_NO and SAFE_CODE in meta
  assert.equal(derived.accounts.length, 3);
  assert.ok(derived.accounts.every(a => a.no.startsWith('01021-')));
  assert.ok(derived.accounts.every(a => a.meta.includes('SAFE ')));

  // Holdings include parsed MT535 positions across Equities, Bonds, Funds plus Cash & Alternatives
  assert.ok(derived.holdings.length > 30);
  assert.ok(derived.holdings.some(h => h.cls === 'Equities' && h.id.includes('GB00ZZ')));
  assert.ok(derived.holdings.some(h => h.cls === 'Bonds'));
  assert.ok(derived.holdings.some(h => h.cls === 'Funds'));
  assert.ok(derived.holdings.some(h => h.ccy === 'GBP'));

  // Settlement exceptions include REC/DEL -> Receive/Deliver and RECON_NOTE causes
  assert.ok(derived.settlementExceptions.rows.length >= 13);
  assert.ok(derived.settlementExceptions.rows.some(r => r.side === 'Receive'));
  assert.ok(derived.settlementExceptions.rows.some(r => r.side === 'Deliver'));
  assert.ok(derived.settlementExceptions.causes.includes('Custodian chased'));

  // Activity feed and transactions populated from parsed MT54x confirmations
  assert.ok(raw.activity.feed.length > 0);
  assert.equal(raw.activity.transactions.length, 18);
  assert.ok(raw.activity.transactions.some(t => t.description.startsWith('MT54')));

  // Every asset-class actual weight stays within the 35% drift-bar track cap
  assert.ok(derived.allocation.every(a => a.a <= 35), `Expected all weights <= 35%, got ${JSON.stringify(derived.allocation.map(a => [a.cls, a.a]))}`);

  // GBP MT535 holdings convert market value into consolidated CAD reporting currency
  const gbpBond = derived.holdings.find(h => h.id.includes('XS00ZZ014842'));
  assert.ok(gbpBond);
  assert.equal(gbpBond.ccy, 'GBP');
  assert.ok(Math.abs(gbpBond.mv - 8350.24 * 1.78) < 1, `Expected CAD-converted mv ~14863.43, got ${gbpBond.mv}`);

  // Target weights sum to 100
  const weightSum = Object.values(TARGET_WEIGHTS).reduce((s, w) => s + w, 0);
  assert.equal(weightSum, 100);
});
