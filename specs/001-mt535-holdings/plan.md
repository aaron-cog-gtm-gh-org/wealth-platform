# Plan 001: MT535 holdings statement → portfolio screen

Spec: [spec.md](spec.md) · Tasks: [tasks.md](tasks.md) · Retro: [retro.md](retro.md)

## Technical context

- Modern app: React 18 + TypeScript + Vite; legacy screens (`?screen=…`) render view models built in
  `src/model/*` from `Data` (`src/data.ts`, loaded from the Express API). Unit tests: `node --test` via `tsx`.
- Legacy: .NET 4 WebForms under Mono/xsp, SQL Server for reference data, MT535 text files on disk.
  Run with `plugins/pv-migration/skills/legacy-portfolio-viewer/pv-up.sh` (http://localhost:8080, `PVADMIN`).

## Decisions

### D1. Where MT535 parsing lives (phase 1)

A dependency-free TypeScript port in **`src/model/mt535.ts`** (`SwiftMessage` + `SwiftParser` +
`ArchiveIndex` + `PositionBuilder` + `DateUtil` + `WebUtil` formatting), and **`src/model/holdings.ts`**
(`Holdings.aspx` as a pure function `buildHoldingsPage(index, names, account, stmt)`). The port keeps
legacy names and quirks so each function can be checked against its C# original.

- Amounts are exact decimals (`{ units: bigint, scale }`) with C# `Math.Round` banker's rounding at parse
  time and .NET custom-format (half away from zero) rounding at display time. `number` is never used for
  money, so GBP totals cannot drift.
- Pure functions only; the code runs unchanged in the browser, in `node --test` and in a future server.

**Open question (deferred): backend/API ownership.** Phase 1 parses in the browser from bundled fixtures
because the portfolio screen has no custody API. Before production the parser should move behind the
Express API (`server/`), e.g. `GET /api/custody/accounts/:id/holdings?stmt=yyyyMMdd`, fed by a custodian
file drop or SWIFT gateway, with statements persisted to PostgreSQL (raw message + parsed lines +
`file_seq`) and the instrument master and account→safekeeping mapping coming from the
client/account master slice. Open points: who owns the ingest (batch vs. on-read), retention of
superseded resends, audit of which file was shown, and whether `FileSeq` stays the resend rule once
files come from a gateway (SWIFT `20C::PREV`/`23G` linkage would be the standard alternative).
`src/model/mt535.ts` moves to the server unchanged; the screen keeps consuming `HoldingsPage`.

### D2. How archive files are supplied

- `scripts/legacy-parity/import-fixtures.mjs <legacy checkout>` copies, byte for byte, every MT535 file
  for ten safekeeping accounts into `fixtures/legacy/archive/mt535/` (259 files, ~1 MB) and extracts their
  `ACCOUNT`+`CLIENT` rows (`fixtures/legacy/reference/accounts.json`) and the full `INSTRUMENT` master
  (`instruments.json`, 302 rows) from `db/seed`. `.gitattributes` marks the archive `-text` so CRLF files
  stay CRLF.
- The ten accounts cover every edge case in the archive: `16558` (NEWM → RPLC → NEWM/DUPL on one day,
  EUR line with GBP conversion, FAMT bond), `13483` (NEWM resend), `10925`/`13398`/`17862` (RPLC),
  `11848` (NEWM/DUPL), `10024` (statements with no holdings), `10548`/`10925`/`15116` (unknown ISINs),
  `10226` (22 lines).
- The browser bundle loads them with `import.meta.glob('…/*.txt', { query: '?raw', eager: true })` in
  `src/model/custody.ts`; tests read them with `fs`.
- `scripts/legacy-parity/capture-holdings.mjs` logs into the running legacy app and stores what
  `Holdings.aspx` renders for every fixture account × (default, every date, a date with no statement,
  a malformed date) as `fixtures/legacy/golden/holdings.json` (282 pages). With `--all-accounts` it
  captures all 120 accounts for `check-archive.ts`, which replays the full legacy archive.

### D3. Mapping to the portfolio view model

`PortfolioDetail.tsx`'s "Holdings" card is the only consumer that changes. `buildScreens`
(`src/model/screens.ts`) now builds `custody` instead of `holdCount`/`clsChips`/`holdings`:

| `Mt535Line` / statement | `HoldingsRow` (view model) | Card column |
|---|---|---|
| `isin` | `isin` | ISIN |
| `instrumentName(names, isin)` | `instrument` | Instrument |
| `qty` (4 dp) | `qty` = `#,##0.####` | Qty |
| `price` | `px` = `#,##0.0000` | Px |
| `ccy` | `ccy` | Ccy |
| `mktVal` | `mv` = `#,##0.00` | Mkt Val |
| `mktValGbp` | `mvGbp` = `#,##0.00` | Mkt Val (GBP) |
| Σ `mktValGbp` | `total` | Total Mkt Val (GBP) |
| `StatementDate` list | `dates[{value: yyyyMMdd, label: dd-MMM-yyyy}]`, `stmtValue` | Statement date select |
| `ACCOUNT` row | `acctNo`, `client`, `safeCode`, `accounts[]` | header, Account select |
| messages | `message` | notice line |

- The legacy holding concepts that the static fixture had (asset class chips, weight, ACB/unrealized,
  day change, CAD) do not exist in MT535, so the card shows the legacy columns instead.
- State: `UiState.custodyAcct` / `custodyStmt`, initialised from `?acct=&stmt=` (the legacy query
  string) and pushed to history on change, so deep links and back behave like `Holdings.aspx`.
- Unchanged: KPIs, performance, allocation and fees on the portfolio screen, and all other screens,
  still come from `src/data.ts`/the API. `src/data.ts` is not modified.

## Validation strategy

1. Unit tests (`src/model/mt535.test.ts`) per spec FR, using real archive files plus single-field edits.
2. Golden parity (`src/model/holdings.parity.test.ts`): `buildHoldingsPage` deep-equals all 282 captured
   legacy pages.
3. Full-archive replay (`scripts/legacy-parity/check-archive.ts`): 3,073 files, 120 accounts.
4. Side by side in Chrome (`scripts/legacy-parity/compare-rendered.mjs`): both apps running, every fixture
   page plus the date-select / back / account-switch flows compared on rendered text.
5. `npm run typecheck`, `lint`, `build`, `test:unit`, `visual-diff` (compared with the base branch).

## Risks

- Legacy load order for equal `FileSeq` is file-system order; the archive has no ties, the port uses name order.
- The fixture is a snapshot; re-run `import-fixtures.mjs` and `capture-holdings.mjs` if the legacy archive or seed changes.
