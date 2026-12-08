# Plan 003: Settlements (MT54x confirmations) → exceptions / activity

Spec: [spec.md](spec.md) · Tasks: [tasks.md](tasks.md) · Retro: [retro.md](retro.md) ·
Shared decisions: [../phase2-architecture.md](../phase2-architecture.md)

## Technical context

- Modern: React 18 + TypeScript + Vite. PV data comes from static fixtures only (phase2 D1–D3): the full archive
  through `virtual:pv-archive`, the seed tables through `src/model/pv/seed.ts`. No API, no `server/` change,
  `src/data.ts` untouched.
- Legacy: `Settlements.aspx(.cs)`, `PV.Core/SwiftParser.ParseConfirm`, `ArchiveIndex` (mt54x folders),
  `SettlementReader`, `DateUtil.FormatDate`, `WebUtil.TryParseUkDate/FmtQty/FmtMoney`, `AccountData.GetAccount`.
  Run with `plugins/pv-migration/skills/legacy-portfolio-viewer/pv-up.sh` (:8080, `PVADMIN`).
- Constitution: `.specify/memory/constitution.md` is the unfilled template, so the gates are phase2-architecture D8
  and the `migrate-slice` definition of done.

## Decisions

### D1. Files (phase2 D6 ownership)

| File | What |
|---|---|
| `src/model/pv/mt54x.ts` (owned, reused by 004/005/007) | `parseConfirm`, `buildConfirmIndex`, `getSettlements`, `toAmount`, `listSort` |
| `src/model/settlements.ts` | `Settlements.aspx` as pure functions: `resolveSettlementsAccount`, `parseUkDate`, `buildSettlementsPage`, `showSettlements` |
| `src/model/settlementSource.ts` | browser binding: `virtual:pv-archive` mt54x files, Phase 1 `custodyIndex()` for MT535 dates, seed `ACCOUNT`/`CLIENT`/`INSTRUMENT`; `?from=&to=` read/push; redirect check |
| `src/model/screens.ts`, `src/types.ts`, `package.json` (shared, appended) | `settlements` view model block; `UiState.settleFrom/settleTo/settleTyped/settleSel`; three test files in `test:unit` |
| `src/App.tsx` | seeds `UiState` from the query string, redirect for a bad `acct` (same place Phase 1 reads `?acct=&stmt=`) |
| `src/screens/SettlementExceptions.tsx`, `src/screens/ActivityStatus.tsx` | one new card each, above the unchanged existing content |
| `scripts/legacy-parity/capture-settlements.mjs`, `compare-settlements.mjs`; `fixtures/legacy/golden/settlements.json` | golden capture and side-by-side harness |

`TryParseUkDate` would belong in `src/model/pv/webutil.ts` (owned by 002, not on this branch). It is a local
`parseUkDate` in `settlements.ts` for now; when 002 merges, `settlements.ts` imports 002's version instead.

### D2. Port

- `parseConfirm` reuses Phase 1's `parseMessage`, `fieldContent`, `fieldQualifier`, `parseDecimal`, `isValidYmd`
  and keeps `ParseConfirm`'s choices: first `20C` = SEME, the last `20C::PREV`, `23G` raw trimmed, only the
  first `19A` and only if `ESTT`, quantity not rounded, `97A` as sent.
- `buildConfirmIndex` groups `mt54x/<day>/*.txt` by day folder, files sorted ordinally inside a folder (as
  `ArchiveIndex.Build`), parse errors counted and skipped.
- `getSettlements` is `SettlementReader.GetSettlements`: per folder, CANCs remove active confirms whose SEME is
  their PREV (same folder only, so a cross-folder CANC leaves the original visible), plain string compare on the
  7-digit padded safe code, inclusive settle-date window.
- `toAmount`: `int(whole) + int(frac)/100` as an exact decimal (`GBP21637,5` → 21,637.05). Money and quantities
  stay `Dec` (bigint) end to end.
- `Settlements.aspx` defaults: `to` = latest MT535 statement date (`getLatest`), else injected `today`;
  `from` = `to − 90 days`; each `?from=`/`?to=` overrides only if it parses as exact `dd/MM/yyyy`.
  `showSettlements` requires both boxes to parse, otherwise sets `Enter dates as dd/MM/yyyy.` and keeps the rows.

### D3. Equal settle dates (the unstable sort)

`List<T>.Sort(Comparison)` is .NET's introsort (insertion sort ≤ 16 items, else median-of-three quicksort with a
depth limit from the list's capacity, then heapsort). `listSort` ports it line for line, so the port reproduces
legacy tie order **given the same input order**. The input order is the order `Directory.GetDirectories`
enumerates the day folders: raw `readdir` order under Mono on Linux, name order on NTFS.

- `buildConfirmIndex(files, folderOrder?)` defaults to name order (deterministic; what Windows/IIS production
  enumerates). `capture-settlements.mjs` records the PV run's raw enumeration as `folderOrder` in the golden.
- With the recorded order every captured page is identical. With name order every page has the same rows, header
  and settle-date sequence; on 79 of 240 captured pages rows with the same settle date appear in another order.
- Choosing a tie-break is left to the user (retro, open decision): keep name order, ship the recorded order, or
  add an explicit secondary key (a deliberate change from legacy).

### D4. View model and screens

| Legacy | `SettlementsPage` | exceptions `data-testid` | activity `data-testid` |
|---|---|---|---|
| `lblAcct`, `lblClient`, `lblSafe` | `acctNo`, `client`, `safeCode` | `settle-acct-no`, `settle-client`, `settle-safe-code` | `activity-acct-no`, `activity-client` |
| `txtFrom`, `txtTo` | `from`, `to` | `settle-from`, `settle-to` (inputs) | `activity-from`, `activity-to` |
| `lblMsg` | `message` | `settle-message` | `activity-message` |
| grid columns | `rows[].tradeDate … ref` | `settle-row` › `settle-trade-date` … `settle-ref` | `activity-row` › `activity-trade-date` … `activity-ref` |
| (none) | `confirms[]` | `settle-detail` › `settle-detail-*`, link `?screen=messages&file=` | — |

- State: account = `UiState.custodyAcct` (`?acct=`, shared with 001); applied window = `settleFrom/settleTo`
  (`?from=&to=`, pushed on a valid Show, so deep links and Back work); `settleTyped` = the text of a Show whose
  dates did not parse (keeps the old grid, as legacy's postback does); `settleSel` = file name of the open
  confirmation. `settleTyped` is one field beyond the D6 reservation, slice-prefixed.
- `?screen=exceptions|activity&acct=` with a non-int or unknown account replaces the URL with `?screen=c360`
  (client search stand-in until 002), mirroring `Response.Redirect("ClientSearch.aspx")`. With no `acct` the
  screens open the first Phase 1 fixture account and offer an account select (intentional, as 001).
- Activity is the client view of the same `buildSettlementsPage` result (type = `Msg Dir`), read-only.
- Existing synthetic KPIs, exception queue, pending cards and transactions stay below the new cards.

## Validation strategy

1. Unit tests per FR: `src/model/pv/mt54x.test.ts` (parse fields, CANC, qty, 8-digit 97A, missing 19A,
   `toAmount`, index, cancellation scope, window, `listSort`), `src/model/settlements.test.ts` (account,
   dates, default window, query overrides, Show validation, unknown instrument, cross-folder CANC).
2. Golden parity `src/model/settlements.parity.test.ts`: 120 accounts × (default, full-year 2026) = 240 pages
   from `capture-settlements.mjs`, all 15 `settlements-*` baseline cases, and the name-order tie check.
3. Full archive: the golden already reads the full 2,971-file archive (fixture identical to `~/pv-run/archive`).
4. Side by side in Chrome: `compare-settlements.mjs`, both apps, every account × 3 queries on both screens,
   redirects, Show flows, account switch, Back, row → detail.
5. `typecheck`, `lint`, `build`, `test:unit`; `visual-diff` compared with the base branch.
