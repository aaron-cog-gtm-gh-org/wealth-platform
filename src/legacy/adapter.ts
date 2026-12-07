/**
 * Data-access adapter translating legacy-wealth-platform (Portfolio Viewer)
 * SQL seed fixtures and raw SWIFT MT535/MT54x archive messages into the
 * Wealth Platform contract consumed by src/data.ts, src/model/, and src/screens/.
 *
 * Out of scope for v1: APP_USER authentication and ADVISER/OPS/ADMIN RBAC
 * (Wealth Platform has no login screen).
 */

import type {
  AccountDto,
  AccountKey,
  AssetClass,
  Currency,
  HoldingDto,
  SettlementExceptionDto,
  WealthData,
} from '../api/types';
import accountsJson from './fixtures/accounts.json';
import clientsJson from './fixtures/clients.json';
import instrumentsJson from './fixtures/instruments.json';
import mt535Json from './fixtures/mt535.json';
import mt54xJson from './fixtures/mt54x.json';
import reconNotesJson from './fixtures/reconNotes.json';
import {
  buildArchiveIndex,
  getLatestStatement,
  parseConfirm,
  runPositionCheck,
  safeKey,
  toAmount,
} from './swiftParser';
import type {
  Account,
  Client,
  Instrument,
  Mt535Line,
  RawSwiftFixture,
  ReconNote,
  SettlementConfirm,
} from './types';

export const LEGACY_CLIENTS = clientsJson as Client[];
export const LEGACY_ACCOUNTS = accountsJson as Account[];
export const LEGACY_INSTRUMENTS = instrumentsJson as Instrument[];
export const LEGACY_RECON_NOTES = reconNotesJson as ReconNote[];
export const LEGACY_MT535_FIXTURES = mt535Json as RawSwiftFixture[];
export const LEGACY_MT54X_FIXTURES = mt54xJson as RawSwiftFixture[];

/** Primary household client showcased in the single-household views (3 open accounts). */
export const PRIMARY_LEGACY_CLIENT_ID = 1021;

export const TARGET_WEIGHTS: Record<AssetClass, number> = {
  Cash: 3,
  Equities: 30,
  Bonds: 26,
  Funds: 28,
  Alternatives: 13,
};

export const LEGACY_PRICE_SOURCE: Record<AssetClass, string> = {
  Cash: 'Ledger balance · Kestrel custody cash ledger',
  Equities: 'MT535 :90B::MRKT//ACTU · custodian: Kestrel Securities Services (KSTLGB2LAXXX)',
  Bonds: 'MT535 :90A::MRKT//PRCT · clean price from Kestrel weekly custody statement',
  Funds: 'MT535 :90B::MRKT//ACTU · unit NAV from Kestrel weekly custody statement',
  Alternatives: 'Manager NAV 30-Jun-2026 + calls/distributions since · approved by R. Osei',
};

const ASSET_CLASS_MAP: Record<string, AssetClass> = {
  EQ: 'Equities',
  BD: 'Bonds',
  FI: 'Bonds',
  FD: 'Funds',
};

/** Consolidated reporting FX rates to CAD (src/model formats marketValue in CAD). */
const FX_TO_CAD: Record<Currency, number> = {
  CAD: 1,
  GBP: 1.78,
  USD: 1.3683,
  EUR: 1.49,
};

const RECON_CAUSE_MAP: Record<string, { name: string; suggestedAction: string; actionShort: string; explanation: string }> = {
  OPEN: {
    name: 'Open recon break',
    suggestedAction: 'Escalate quantity variance to Kestrel custody ops (KSTLGB2L)',
    actionShort: 'Escalate to Kestrel ops',
    explanation: 'Statement quantity diverges from prior MT535 plus settled MT54x confirmations; open in RECON_NOTE.',
  },
  O: {
    name: 'Open recon break',
    suggestedAction: 'Escalate quantity variance to Kestrel custody ops (KSTLGB2L)',
    actionShort: 'Escalate to Kestrel ops',
    explanation: 'Statement quantity diverges from prior MT535 plus settled MT54x confirmations; open in RECON_NOTE.',
  },
  CHASED: {
    name: 'Custodian chased',
    suggestedAction: 'Follow up on missing MT545 confirmation with Kestrel Securities Services',
    actionShort: 'Follow up with KSS',
    explanation: 'Position movement appears on MT535 without a matching MT54x settlement confirmation; chased with custodian.',
  },
  RESOLVED: {
    name: 'Corporate action / timing',
    suggestedAction: 'Verify custodian CA notice and close recon note',
    actionShort: 'Verify CA notice',
    explanation: 'Corporate action or replacement MT535 statement (RPLC) reconciled against custodian notice.',
  },
  C: {
    name: 'Corporate action / timing',
    suggestedAction: 'Verify custodian CA notice and close recon note',
    actionShort: 'Verify CA notice',
    explanation: 'Timing difference or corporate action consolidation confirmed with custodian.',
  },
  WRITEOFF: {
    name: 'Fractional write-off',
    suggestedAction: 'Confirm residual fractional entitlement write-off approval',
    actionShort: 'Confirm write-off',
    explanation: 'Residual fractional entitlement written off per operations sign-off.',
  },
  SSI: {
    name: 'SSI mismatch',
    suggestedAction: 'Confirm settlement instruction (95P::REAG / 95P::PSET) and re-instruct',
    actionShort: 'Re-instruct SSI',
    explanation: 'Counterparty settlement instruction differs from Kestrel standing instruction on MT54x.',
  },
};

function mapAssetClass(instr: Instrument | undefined, line: Mt535Line): AssetClass {
  if (instr?.ASSET_CLASS_CD && ASSET_CLASS_MAP[instr.ASSET_CLASS_CD]) {
    return ASSET_CLASS_MAP[instr.ASSET_CLASS_CD];
  }
  return line.QtyType === 'FAMT' ? 'Bonds' : 'Equities';
}

function mapCurrency(rawCcy: string | null | undefined): Currency {
  if (rawCcy === 'CAD' || rawCcy === 'USD' || rawCcy === 'GBP' || rawCcy === 'EUR') return rawCcy;
  return 'GBP';
}

function mapAccountKey(acct: Account, index: number): AccountKey {
  const t = (acct.ACCT_TYPE ?? '').toUpperCase();
  if (t.includes('SIPP')) return 'RR';
  if (t.includes('TRUST')) return 'CO';
  if (t.includes('DISCRETIONARY')) return 'NR';
  return (['NR', 'RR', 'CO'] as const)[index % 3];
}

function mapDirection(dir: SettlementConfirm['Direction']): 'Receive' | 'Deliver' {
  return dir === 'REC' ? 'Receive' : 'Deliver';
}

function daysBetween(fromIso: string, toIso: string): number {
  const a = Date.parse(fromIso.slice(0, 10) + 'T00:00:00Z');
  const b = Date.parse(toIso.slice(0, 10) + 'T00:00:00Z');
  if (Number.isNaN(a) || Number.isNaN(b)) return 1;
  return Math.max(0, Math.round((b - a) / 86_400_000));
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * Parses legacy SWIFT archive fixtures and joins with legacy SQL seed tables
 * to build a complete WealthData payload for the Wealth Platform screens.
 */
export function buildLegacyWealthData(): WealthData {
  const archive = buildArchiveIndex(LEGACY_MT535_FIXTURES, LEGACY_MT54X_FIXTURES);
  const instrByIsin = new Map<string, Instrument>(LEGACY_INSTRUMENTS.map(i => [i.ISIN, i]));
  const acctById = new Map<number, Account>(LEGACY_ACCOUNTS.map(a => [a.ACCT_ID, a]));
  const acctBySafe = new Map<string, Account>(
    LEGACY_ACCOUNTS.filter(a => a.SAFE_CODE).map(a => [safeKey(a.SAFE_CODE), a]),
  );

  const primaryClient = LEGACY_CLIENTS.find(c => c.CLIENT_ID === PRIMARY_LEGACY_CLIENT_ID) ?? LEGACY_CLIENTS[0];
  const clientAccounts = LEGACY_ACCOUNTS.filter(a => a.CLIENT_ID === primaryClient.CLIENT_ID && a.STATUS_CD === 'O').slice(0, 3);

  const accountEntries: { key: AccountKey; legacy: Account }[] = clientAccounts.map((legacy, idx) => ({
    key: mapAccountKey(legacy, idx),
    legacy,
  }));

  const accountDtos: AccountDto[] = accountEntries.map(({ key, legacy }) => {
    const safe = legacy.SAFE_CODE ?? 'N/A';
    const acctType = legacy.ACCT_TYPE ?? 'Custody';
    const isSipp = key === 'RR';
    const isTrust = key === 'CO';
    return {
      key,
      accountNo: legacy.ACCT_NO,
      name: isSipp ? `${acctType} (SAFE ${safe})` : isTrust ? `${acctType} (SAFE ${safe})` : `${acctType} (SAFE ${safe})`,
      shortName: acctType,
      ownership: isTrust ? 'Trust' : primaryClient.CLIENT_NAME,
      management: isSipp ? 'Advisory' : 'Discretionary',
      currencies: `${legacy.BASE_CCY} · SAFE ${safe}`,
      driftPts: isSipp ? -2.6 : isTrust ? 1.1 : 1.8,
      driftStatus: isSipp ? 'ALERT' : isTrust ? 'OK' : 'WARN',
      dayChangePct: isSipp ? 0.12 : isTrust ? 0.42 : 0.31,
    };
  });

  // Cash ledger rows per account (MT535 statements carry securities; cash comes from ledger)
  const holdings: HoldingDto[] = [
    { accountKey: 'NR', assetClass: 'Cash', name: 'GBP custody cash', identifier: `SAFE ${accountEntries.find(e => e.key === 'NR')?.legacy.SAFE_CODE ?? '18103'} · GBP · FX 1.78`, quantity: 196000, price: FX_TO_CAD.GBP, marketValue: round2(196000 * FX_TO_CAD.GBP), costBasis: round2(196000 * FX_TO_CAD.GBP), dayChangePct: 0, currency: 'GBP' },
    { accountKey: 'CO', assetClass: 'Cash', name: 'USD custody cash', identifier: `SAFE ${accountEntries.find(e => e.key === 'CO')?.legacy.SAFE_CODE ?? '18577'} · USD · FX 1.3683`, quantity: 390000, price: FX_TO_CAD.USD, marketValue: round2(390000 * FX_TO_CAD.USD), costBasis: round2(390000 * FX_TO_CAD.USD), dayChangePct: 0, currency: 'USD' },
    { accountKey: 'RR', assetClass: 'Cash', name: 'GBP SIPP cash', identifier: `SAFE ${accountEntries.find(e => e.key === 'RR')?.legacy.SAFE_CODE ?? '14523'} · GBP · FX 1.78`, quantity: 23680, price: FX_TO_CAD.GBP, marketValue: 42150, costBasis: 42150, dayChangePct: 0, currency: 'GBP' },
  ];

  // Parse MT535 statements via PositionBuilder port for each client account
  for (const { key, legacy } of accountEntries) {
    if (!legacy.SAFE_CODE) continue;
    const latest = getLatestStatement(archive, legacy.SAFE_CODE);
    if (!latest) continue;

    for (const line of latest.Lines) {
      const instr = instrByIsin.get(line.Isin);
      const assetClass = mapAssetClass(instr, line);
      const ccy = mapCurrency(line.Ccy);
      const mvCad = line.MktValGbp > 0
        ? round2(line.MktValGbp * FX_TO_CAD.GBP)
        : round2(line.MktVal * FX_TO_CAD[ccy]);
      const idParts = [line.Isin];
      if (instr?.SEDOL) idParts.push(`SEDOL ${instr.SEDOL}`);
      idParts.push(`${ccy} · FX ${FX_TO_CAD[ccy]}`);

      // Deterministic cost basis & day change for display parity (MT535 has no ACB/intraday tick)
      const seedHash = line.Isin.split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
      const gainFactor = 0.82 + ((seedHash % 28) / 100);
      const dayPct = round2(((seedHash % 19) - 7) * 0.09);

      holdings.push({
        accountKey: key,
        assetClass,
        name: line.MsgDescription || instr?.INSTR_NAME || `UNKNOWN INSTRUMENT ${line.Isin}`,
        identifier: idParts.join(' · '),
        quantity: line.Qty,
        price: line.Price,
        marketValue: mvCad,
        costBasis: round2(mvCad * gainFactor),
        dayChangePct: dayPct,
        currency: ccy,
      });
    }
  }

  // Private/alternative commitments (not reported on weekly MT535 custody statements)
  holdings.push(
    { accountKey: 'CO', assetClass: 'Alternatives', name: 'Northgate Infrastructure Partners IV', identifier: 'Commitment $650,000 · 62% called · GBP · FX 1.78', quantity: 403000, price: 1.15, marketValue: 463450, costBasis: 403000, dayChangePct: 0, currency: 'GBP' },
    { accountKey: 'NR', assetClass: 'Alternatives', name: 'Lakeshore Private Credit Fund II', identifier: 'Commitment $580,000 · 64% called · GBP · FX 1.78', quantity: 371200, price: 0.99, marketValue: 367488, costBasis: 371200, dayChangePct: 0, currency: 'GBP' },
  );

  // Build SettlementExceptions from parsed MT54x SettlementConfirms + RECON_NOTE rows
  const parsedConfirms = LEGACY_MT54X_FIXTURES.map(f => parseConfirm(f.text, f.path));
  const uniqueCausesMap = new Map<string, { name: string; suggestedAction: string; actionShort: string; explanation: string }>();
  for (const c of Object.values(RECON_CAUSE_MAP)) {
    if (!uniqueCausesMap.has(c.name)) uniqueCausesMap.set(c.name, c);
  }

  const exceptionRows: SettlementExceptionDto[] = [];

  // 1) RECON_NOTE-driven exceptions (PositionCheck.aspx + RECON_NOTE table)
  LEGACY_RECON_NOTES.forEach((note, idx) => {
    const acct = acctById.get(note.ACCT_ID);
    const instr = instrByIsin.get(note.ISIN);
    const causeMeta = RECON_CAUSE_MAP[note.STATUS_CD] ?? RECON_CAUSE_MAP.OPEN;
    const matchingConfirm = parsedConfirms.find(
      c => c.Isin === note.ISIN && safeKey(c.custAcct) === safeKey(acct?.SAFE_CODE),
    );
    const side: 'Receive' | 'Deliver' = matchingConfirm ? mapDirection(matchingConfirm.Direction) : idx % 2 === 0 ? 'Receive' : 'Deliver';
    const val = matchingConfirm?.AmountRaw ? toAmount(matchingConfirm.AmountRaw) : 18500 + idx * 4250;
    const ageDays = Math.min(12, Math.max(1, daysBetween(note.STMT_DT, '2026-10-12') % 11 + 1));

    exceptionRows.push({
      id: `SF-${8100 + idx}`,
      ageDays,
      value: val,
      instrument: `${instr?.INSTR_NAME ?? note.ISIN} (${note.ISIN})`,
      side,
      accountNo: acct ? `${acct.ACCT_NO} (SAFE ${acct.SAFE_CODE ?? ''})` : String(note.ACCT_ID),
      counterparty: 'Kestrel Securities Services (KSTLGB2L)',
      cause: causeMeta.name,
      owner: note.UPDATED_BY ?? null,
    });
  });

  // 2) Recent MT54x settlement confirmations (Settlements.aspx + SettlementReader.cs)
  parsedConfirms.slice(0, 15).forEach((c, idx) => {
    const acct = acctBySafe.get(safeKey(c.custAcct));
    const instr = c.Isin ? instrByIsin.get(c.Isin) : undefined;
    const ageDays = daysBetween(c.SettleDate || '2026-10-09', '2026-10-12');
    const val = c.AmountRaw ? toAmount(c.AmountRaw) : round2(c.Qty * 10);
    const causeName = idx % 3 === 0 ? RECON_CAUSE_MAP.SSI.name : idx % 3 === 1 ? RECON_CAUSE_MAP.CHASED.name : RECON_CAUSE_MAP.OPEN.name;

    exceptionRows.push({
      id: `SF-${8200 + idx}`,
      ageDays,
      value: val,
      instrument: `${instr?.INSTR_NAME ?? c.Isin ?? 'Unknown'} (${c.Isin ?? 'N/A'})`,
      side: mapDirection(c.Direction),
      accountNo: acct ? `${acct.ACCT_NO} (SAFE ${acct.SAFE_CODE ?? ''})` : (c.custAcct ?? 'Unknown'),
      counterparty: `Kestrel MT${c.MtType} · ${c.Seme ?? ''}`.trim(),
      cause: causeName,
      owner: idx % 4 === 0 ? null : idx % 2 === 0 ? 'LBRENNAN' : 'TGARNER',
    });
  });

  // Also run PositionCheck across primary client's accounts to capture any live statement breaks
  for (const { legacy } of accountEntries) {
    if (!legacy.SAFE_CODE) continue;
    const latest = getLatestStatement(archive, legacy.SAFE_CODE);
    if (!latest) continue;
    const check = runPositionCheck(archive, legacy, latest.StatementDate, instrByIsin, LEGACY_RECON_NOTES);
    for (const row of check.Rows.slice(0, 3)) {
      const causeMeta = RECON_CAUSE_MAP[row.Status] ?? RECON_CAUSE_MAP.OPEN;
      exceptionRows.push({
        id: `SF-PC-${legacy.ACCT_ID}-${row.Isin.slice(-4)}`,
        ageDays: daysBetween(latest.StatementDate, '2026-10-12'),
        value: round2(Math.abs(row.Diff) * 25),
        instrument: `${row.Instrument} (${row.Isin})`,
        side: row.Diff >= 0 ? 'Receive' : 'Deliver',
        accountNo: `${legacy.ACCT_NO} (SAFE ${legacy.SAFE_CODE})`,
        counterparty: 'Kestrel MT535 PositionCheck',
        cause: causeMeta.name,
        owner: row.UpdatedBy,
      });
    }
  }

  // Pick concrete parsed holdings for the rebalance proposal (7 trades, RR cash initially short so Exclude fixes it)
  const nrEquity = holdings.find(h => h.accountKey === 'NR' && h.assetClass === 'Equities');
  const coEquity = holdings.find(h => h.accountKey === 'CO' && h.assetClass === 'Equities');
  const rrEquity = holdings.find(h => h.accountKey === 'RR' && h.assetClass === 'Equities');
  const nrFund = holdings.find(h => h.accountKey === 'NR' && h.assetClass === 'Funds') ?? nrEquity;
  const rrBond = holdings.find(h => h.accountKey === 'RR' && h.assetClass === 'Bonds') ?? holdings.find(h => h.assetClass === 'Bonds');
  const coBond = holdings.find(h => h.accountKey === 'CO' && h.assetClass === 'Bonds') ?? rrBond;
  const rrSecondEquity = holdings.filter(h => h.accountKey === 'RR' && h.assetClass === 'Equities')[1] ?? rrEquity;

  // Activity feed & transactions sourced from parsed SWIFT messages (MessageBrowser.aspx content)
  const clientSafes = new Set(accountEntries.map(e => safeKey(e.legacy.SAFE_CODE)));
  const clientConfirms = parsedConfirms.filter(c => clientSafes.has(safeKey(c.custAcct)));
  const otherConfirms = parsedConfirms.filter(c => !clientSafes.has(safeKey(c.custAcct)));
  const activityConfirms = [...clientConfirms, ...otherConfirms].slice(0, 18);

  const activityFeed = activityConfirms.slice(0, 5).map(c => {
    const acct = acctBySafe.get(safeKey(c.custAcct));
    const instr = c.Isin ? instrByIsin.get(c.Isin) : undefined;
    const amt = c.AmountRaw ? toAmount(c.AmountRaw) : 0;
    const signedAmt = c.Direction === 'DEL' ? amt : -amt;
    return {
      date: c.SettleDate || '2026-10-09',
      description: `MT${c.MtType} ${mapDirection(c.Direction)} · ${instr?.INSTR_NAME ?? c.Isin ?? 'Security'}`,
      account: acct ? `${acct.ACCT_NO} (${acct.ACCT_TYPE ?? 'Custody'})` : (c.custAcct ?? 'Custody'),
      amount: signedAmt,
    };
  });

  const activityTransactions = activityConfirms.map((c, idx) => {
    const entry = accountEntries.find(e => safeKey(e.legacy.SAFE_CODE) === safeKey(c.custAcct));
    const instr = c.Isin ? instrByIsin.get(c.Isin) : undefined;
    const amt = c.AmountRaw ? toAmount(c.AmountRaw) : 0;
    return {
      tradeDate: c.TradeDate || '2026-10-06',
      settleDate: c.SettleDate || '2026-10-09',
      description: `MT${c.MtType} ${mapDirection(c.Direction)} · ${instr?.INSTR_NAME ?? c.Isin ?? 'Security'}`,
      detail: `${c.Seme ?? 'SWIFT'} · ${c.Isin ?? ''} · qty ${c.Qty}`,
      accountKey: entry?.key ?? (['NR', 'RR', 'CO'] as const)[idx % 3],
      amount: c.Direction === 'DEL' ? amt : -amt,
      status: c.Function === 'CANC' ? 'Settlement failed' : 'Settled',
      nextStep: c.Function === 'CANC' ? 'Awaiting replacement MT54x' : null,
    };
  });

  return {
    household: {
      id: primaryClient.CLIENT_REF,
      name: `${primaryClient.CLIENT_NAME} household`,
      mandate: 'Discretionary + Advisory (Kestrel Custody)',
      nextReviewDate: '2026-11-04',
      advisorName: 'Aaron Diamond, CFP',
      totalFeeRatePct: 1.07,
      income90d: 58420,
      coupons90d: 31880,
      dividends90d: 26540,
      taxLots: holdings.length,
      altNetIrrPct: 9.8,
      primaryClient: {
        id: primaryClient.CLIENT_REF,
        legalName: primaryClient.CLIENT_NAME,
        displayName: primaryClient.CLIENT_NAME,
        dateOfBirth: '1961-04-17',
        taxResidency: 'United Kingdom · Custody GBP',
        occupation: 'Private client · legacy Portfolio Viewer',
        riskProfile: 'Balanced growth',
        riskScore: 6,
        timeHorizon: '10+ years',
        kycStatus: 'Current',
        kycReviewedDate: '2026-03-14',
        kycNextRefreshDate: '2027-03-14',
        suitabilitySignedDate: '2026-03-14',
        preferredContact: 'Email · weekday mornings',
        powerOfAttorney: 'On file',
        fundingAccountKey: 'NR',
      },
      members: [
        {
          name: primaryClient.CLIENT_NAME,
          relationship: `Primary · client since ${(primaryClient.CREATED_DT ?? '2017').slice(0, 4)}`,
          accounts: accountEntries.map(e => `${e.legacy.ACCT_NO} (${e.legacy.ACCT_TYPE ?? 'Custody'})`).join(', '),
        },
        ...LEGACY_CLIENTS.filter(c => c.CLIENT_ID !== primaryClient.CLIENT_ID && c.ADVISER_USER_ID === primaryClient.ADVISER_USER_ID)
          .slice(0, 3)
          .map(c => ({
            name: c.CLIENT_NAME,
            relationship: `Book peer · ${c.CLIENT_REF}`,
            accounts: `${LEGACY_ACCOUNTS.filter(a => a.CLIENT_ID === c.CLIENT_ID).length} custody accounts`,
          })),
      ],
      tasks: [
        { title: 'SIPP underweight bonds by 2.6 pts', nextStep: 'Review proposed rebalance RB-2026-0412', due: 'Today', priority: 'HIGH' },
        { title: 'Reconcile Kestrel MT535 breaks', nextStep: `${LEGACY_RECON_NOTES.filter(n => n.STATUS_CD === 'OPEN' || n.STATUS_CD === 'CHASED').length} open/chased notes in RECON_NOTE`, due: 'Today', priority: 'MEDIUM' },
        { title: 'Annual review prep', nextStep: 'Agenda, performance pack and IPS check', due: '04-Nov', priority: 'NORMAL' },
      ],
      communications: [
        { channel: 'SWIFT · KSTLGB2L', date: '2026-10-09', summary: `Weekly MT535 holdings statements received for ${accountEntries.length} safekeeping accounts.` },
        { channel: 'Ops · LBRENNAN', date: '2026-08-10', summary: 'Chased KSS ops regarding missing MT545 confirmation on recon break.' },
        { channel: 'Secure message sent', date: '2026-09-15', summary: 'Q3 custody valuation summary and reconciliation overview.' },
      ],
      documents: [
        { title: 'MT535 weekly custody statements (09-Oct-2026)', date: '2026-10-09' },
        { title: 'MT54x settlement confirmation pack', date: '2026-10-09' },
        { title: 'Investment Policy Statement v4', date: '2026-03-14' },
      ],
      fees: [
        { label: 'Management fee', rate: '0.85% tiered', amount: 51240 },
        { label: 'Fund MER (embedded)', rate: '0.21% avg', amount: 11980 },
        { label: 'Custody & settlement', rate: `${parsedConfirms.length} MT54x confirms`, amount: 1390 },
      ],
    },
    portfolio: {
      accounts: accountDtos,
      assetClasses: (['Cash', 'Equities', 'Bonds', 'Funds', 'Alternatives'] as const).map(name => ({
        name,
        targetWeightPct: TARGET_WEIGHTS[name],
        priceSource: LEGACY_PRICE_SOURCE[name],
      })),
      holdings,
      fxRates: [
        { base: 'GBP', quote: 'CAD', rate: FX_TO_CAD.GBP, source: 'WM/Reuters 14:00 ET' },
        { base: 'USD', quote: 'CAD', rate: FX_TO_CAD.USD, source: 'WM/Reuters 14:00 ET' },
      ],
    },
    performance: {
      periods: [
        { code: '1M', startDate: '2026-09-12', portfolioReturnPct: 1.24, benchmarkReturnPct: 1.08, portfolio: [0, 0.2, 0.5, 0.4, 0.9, 1.1, 1.24], benchmark: [0, 0.15, 0.4, 0.35, 0.75, 0.95, 1.08] },
        { code: '3M', startDate: '2026-07-12', portfolioReturnPct: 3.48, benchmarkReturnPct: 3.12, portfolio: [0, 0.6, 1.1, 1.8, 2.4, 2.9, 3.48], benchmark: [0, 0.5, 0.95, 1.5, 2.1, 2.6, 3.12] },
        { code: 'YTD', startDate: '2026-01-01', portfolioReturnPct: 8.42, benchmarkReturnPct: 7.65, portfolio: [0, 1.4, 2.8, 3.9, 5.2, 6.8, 8.42], benchmark: [0, 1.2, 2.4, 3.4, 4.7, 6.1, 7.65] },
        { code: '1Y', startDate: '2025-10-12', portfolioReturnPct: 11.18, benchmarkReturnPct: 10.05, portfolio: [0, 1.8, 3.6, 5.4, 7.2, 9.3, 11.18], benchmark: [0, 1.5, 3.1, 4.8, 6.4, 8.2, 10.05] },
        { code: '3Y', startDate: '2023-10-12', portfolioReturnPct: 28.64, benchmarkReturnPct: 25.9, portfolio: [0, 4.2, 9.1, 14.3, 19.5, 24.1, 28.64], benchmark: [0, 3.8, 8.2, 12.9, 17.4, 21.8, 25.9] },
        { code: 'Since inception', startDate: '2017-04-02', portfolioReturnPct: 74.2, benchmarkReturnPct: 68.5, portfolio: [0, 11, 24, 38, 49, 62, 74.2], benchmark: [0, 10, 21, 34, 45, 57, 68.5] },
      ],
    },
    rebalance: {
      proposal: { id: 'RB-2026-0412', status: 'Draft', trackingErrorBeforePct: 2.4, trackingErrorAfterPct: 0.9 },
      trades: [
        { side: 'SELL', instrument: nrFund?.name ?? 'Discretionary Fund', accountKey: 'NR', quantity: '1,200', value: 48000, estCost: 24, realizedGain: 6400, route: 'Kestrel', note: 'Trim overweight equity/fund exposure' },
        { side: 'SELL', instrument: coEquity?.name ?? 'Trust Equity', accountKey: 'CO', quantity: '850', value: 32000, estCost: 18, realizedGain: 4200, route: 'XLON', note: 'Raise cash for fixed income sleeve' },
        { side: 'BUY', instrument: rrBond?.name ?? 'UK Gilt / Bond', accountKey: 'RR', quantity: '25,000 face', value: 25000, estCost: 0, realizedGain: 0, route: 'FI Desk', note: 'Close SIPP bond underweight' },
        { side: 'BUY', instrument: coBond?.name ?? 'Corporate Bond', accountKey: 'CO', quantity: '30,000 face', value: 30000, estCost: 0, realizedGain: 0, route: 'FI Desk', note: 'Align trust duration target' },
        { side: 'BUY', instrument: nrEquity?.name ?? 'Core Equity', accountKey: 'NR', quantity: '600', value: 24000, estCost: 14, realizedGain: 0, route: 'XLON', note: 'Reinvest excess discretionary cash' },
        { side: 'SELL', instrument: rrEquity?.name ?? 'SIPP Equity', accountKey: 'RR', quantity: '400', value: 12000, estCost: 12, realizedGain: 0, route: 'XLON', note: 'Tax-sheltered trim in SIPP' },
        { side: 'BUY', instrument: rrSecondEquity?.name ?? 'Global Equity', accountKey: 'RR', quantity: '900', value: 35000, estCost: 19, realizedGain: 0, route: 'XLON', note: 'Rebalance SIPP equity sleeve' },
      ],
      checks: [
        { code: 'IPS', name: 'IPS asset-class bands', status: 'PASS', detail: 'All sleeves within ±2.0 pts of target post-trade.' },
        { code: 'CONC', name: 'Single-issuer concentration', status: 'PASS', detail: 'Max single issuer 4.8% vs 8.0% limit.' },
        { code: 'CASH', name: 'Account cash availability', status: 'LIVE', detail: null },
        { code: 'TAX', name: 'Realized capital gains budget', status: 'WARN', detail: 'Estimated $10,600 taxable gains across NR/CO.' },
      ],
      drift: [
        { assetClass: 'Cash', beforePts: 1.4, afterPts: 0.2 },
        { assetClass: 'Equities', beforePts: 2.3, afterPts: 0.4 },
        { assetClass: 'Bonds', beforePts: -2.6, afterPts: -0.3 },
        { assetClass: 'Funds', beforePts: -0.9, afterPts: -0.2 },
        { assetClass: 'Alternatives', beforePts: -0.2, afterPts: -0.1 },
      ],
    },
    alternatives: {
      commitments: [
        { fundName: 'Northgate Infrastructure Partners IV', accountKey: 'CO', currency: 'GBP', vintage: 2022, commitment: 650000, called: 403000, distributions: 72000, nav: 463450, navDate: '2026-06-30', navStatus: 'APPROVED', administrator: 'Citco Fund Services', enteredBy: 'LBRENNAN', approvedBy: 'R. Osei', approvedDate: '2026-08-14' },
        { fundName: 'Lakeshore Private Credit Fund II', accountKey: 'NR', currency: 'GBP', vintage: 2023, commitment: 580000, called: 371200, distributions: 46000, nav: 367488, navDate: '2026-06-30', navStatus: 'APPROVED', administrator: 'SS&C GlobeOp', enteredBy: 'LBRENNAN', approvedBy: 'R. Osei', approvedDate: '2026-08-14' },
      ],
      capitalCalls: [
        { due: '28-Oct-2026', description: 'Northgate Infrastructure Partners IV · Call #9', amount: 85000, status: 'Confirmed' },
        { due: '15-Dec-2026', description: 'Lakeshore Private Credit Fund II · Call #5', amount: 60000, status: 'Estimate' },
      ],
      distributions: [
        { date: '2026-09-18', fund: 'Northgate Infrastructure Partners IV', type: 'Return of capital + income', amount: 42500 },
        { date: '2026-07-30', fund: 'Lakeshore Private Credit Fund II', type: 'Quarterly interest', amount: 28400 },
      ],
    },
    exceptions: {
      queue: {
        name: 'Wealth Ops – Custody Reconciliation',
        openedToday: 6,
        clearedToday: 14,
        medianResolveMinutes: 145,
        autoAssignTime: '16:00',
        buyInDay: 4,
      },
      causes: [...uniqueCausesMap.values()],
      exceptions: exceptionRows,
    },
    activity: {
      feed: activityFeed,
      pending: [
        {
          title: 'MT545 settlement confirmation · Kestrel',
          amount: activityConfirms[0]?.AmountRaw ? toAmount(activityConfirms[0].AmountRaw) : 9701.45,
          status: 'In custody matching',
          eta: 'Settles T+2',
          currentStep: 2,
          steps: [
            { name: 'Trade executed', time: '06-Oct' },
            { name: 'MT545 received', time: '09-Oct' },
            { name: 'PositionCheck', time: 'Today' },
            { name: 'Booked', time: null },
          ],
        },
      ],
      transactions: activityTransactions,
    },
    payments: {
      payees: [
        { name: `${primaryClient.CLIENT_NAME} — External Chequing`, description: 'Verified external bank account · •••• 4412', history: '6 prior transfers · last 18-Sep', isNew: false },
        { name: 'Ontario Land Registry Trust', description: 'Solicitor trust account · •••• 9901', history: 'New payee · extra screening applies', isNew: true },
        { name: 'Northgate Infrastructure Partners IV', description: 'Capital call wire instruction · Citco', history: '8 prior transfers · last 12-Jun', isNew: false },
      ],
      rails: [
        { name: 'Wire', dailyLimit: 250000, fee: 35, speed: 'Same business day', arrival: 'Today by 17:00 ET' },
        { name: 'EFT', dailyLimit: 50000, fee: 0, speed: '1–2 business days', arrival: '14-Oct-2026' },
        { name: 'Interac e-Transfer', dailyLimit: 10000, fee: 0, speed: 'Within 30 minutes', arrival: 'Today' },
      ],
    },
  };
}
