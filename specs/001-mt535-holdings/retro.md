# Retro 001: MT535 holdings statement → portfolio screen

Spec: [spec.md](spec.md) · Plan: [plan.md](plan.md) · Tasks: [tasks.md](tasks.md)

## Outcome

| Check | Scope | Result |
|---|---|---|
| Unit tests (`src/model/mt535.test.ts`) | parser, selection, decimals, names | 15 pass |
| Golden parity (`src/model/holdings.parity.test.ts`) | 10 fixture accounts, 282 legacy pages | identical |
| Full-archive replay (`scripts/legacy-parity/check-archive.ts`) | 3,073 files, 120 accounts, 3,425 pages, 33,551 rows | 0 mismatches, 0 parse errors |
| Side by side in Chrome (`scripts/legacy-parity/compare-rendered.mjs`) | legacy :8080 vs modern, 287 pages + select/back/switch flows | 0 differences (1 legacy defect, below); manual walk-through found 1 layout difference, fixed |
| `typecheck`, `lint`, `build`, `test:unit` | repo | pass |
| `visual-diff` | all screens vs. base branch | only the portfolio holdings card changes |

## Discrepancies found and how they were resolved

1. **Back button (legacy defect, modern kept correct).** In legacy, after choosing a statement date and
   pressing Back, the grid shows the previous date but Chrome restores the dropdown's last value, so
   the dropdown and the grid disagree. Modern keeps the dropdown on the shown date. The harness checks
   the grid against legacy and the dropdown against the URL.
2. **Account entry (intentional).** Legacy reaches Holdings from client search and redirects there when
   `acct` is missing or unknown. Client search is not in this slice, so the modern card has an account
   selector and falls back to the first fixture account. To be revisited by the c360 slice.
3. **Holdings card columns (intentional).** The static fixture card had asset-class chips, weight,
   unrealized and day change. MT535 has none of these, so the card now shows the legacy columns, and three
   `visual-diff` flows that clicked chips/holding names (`Bonds 6`, `Alternatives 2`,
   `Royal Bank of Canada`) now only drive the period buttons and allocation hover.
4. **Empty total label (fixed).** The UI walk-through found that legacy keeps the
   `Total Mkt Val (GBP):` label, with an empty value, on "No holdings" / "No statement" pages. Modern hid
   it. Modern now always shows the total row (FR-053). The text-based harness could not catch this
   because both values were `''`.
5. **Harness tooling, not product.** With both apps open in one Chrome, the Vite dev server's HMR
   websocket dropped after ~150 reloads and the page stayed blank. The rendered harness therefore runs
   against the production bundle (`vite preview`), which is also what ships.

No data discrepancy was found: every ISIN, name, quantity, price, currency, market value, GBP value,
total, date list and message matched on the first parity run.

## Parsing edge cases found in the archive

- **Decimals** use `,` and often end with it (`63,`, `2111,`); `.` never appears. Legacy replaces `,` by `.`
  and parses invariant, so `1.250,50` (the format its own comment mentions) would actually be a parse error.
- **Rounding** is two different rules: `Math.Round` (banker's) when parsing quantities (4 dp) and market
  values (2 dp), and half away from zero when formatting `#,##0.####` / `#,##0.0000` / `#,##0.00`. The
  port uses exact bigint decimals so both are reproduced; floats would have drifted on totals.
- **Price** is the text after the last `/` with a 3-letter currency stripped: `ACTU/GBP14,094` (unit
  price) and `PRCT/102,648` (percent of face) are shown the same way and never multiplied.
- **35B** has 2 or 3 lines (`/GB/<sedol>` optional); the description is the last line but is never shown:
  names come from the `INSTRUMENT` table, so four ISINs show `UNKNOWN INSTRUMENT {isin}` even though the
  message carries a perfectly good name.
- **Empty statements**: `10024` has statements with `ACTI//N` and no FIN blocks → `No holdings on statement.`
- **Line endings**: 2,914 of 3,073 files are CRLF, the rest LF; block 4 ends at `\n-}`. Fixtures are
  marked `-text` in `.gitattributes` so git does not normalize them.
- **Dates**: `98A` must be an exact `yyyyMMdd`; a missing `98A` silently becomes `01-JAN-0001` (not seen in
  the archive). `stmt=` that is a valid date but not on file shows "No statement on file", while a
  malformed `stmt` silently shows the latest statement.
- **Safekeeping codes**: statements carry 7-digit zero-padded `97A::SAFE//0016558`, accounts store `16558`;
  `TrimStart('0')` on both sides joins them (a code of all zeros would map to the empty key).

## FileSeq / resend rule

Seven account-days in the fixture (and the full archive) have more than one file. Legacy keeps them
all and shows the one with the highest `_NNN` file-name suffix, **ignoring `23G`**: a later plain
`NEWM` (`13483`/`20260814`), an `RPLC`, or a `NEWM/DUPL` (`16558`/`20260626` `_003`, which differs from
the `_002` RPLC) all win by sequence alone. Equal sequences fall back to file-system order (none in the
archive). The rule depends on the archive's naming convention, not on SWIFT linkage (`20C::PREV`), which
matters once files arrive from a gateway (plan D1 open question).

## GBP conversion assumptions

- PV never converts: the GBP value is the custodian's second `19A::HOLD//GBP…` (or the first, when the
  holding is in GBP). `92B::EXCH` rates are ignored.
- A non-GBP line without a GBP HOLD would contribute 0 to the total, silently. The archive has none.
- The total is the sum of the rounded per-line GBP values, so it can differ by pennies from converting
  the EUR total.
- The modern platform is CAD based; the holdings card shows GBP as legacy does, and the rest of the
  portfolio screen stays in CAD. Reconciling custody GBP with advisory CAD is out of scope.

## What was easy / hard to port

- **Easy**: the parser and selection are ~300 lines of pure C# with no framework coupling; a line-by-line
  port with the same names was quick to write and to review against the original. Pure functions made
  the same code usable in the browser, in `node --test` and in the replay script.
- **Easy**: capturing legacy output. Holdings.aspx is server-rendered with stable control IDs, so a
  ~60-line fetch scraper produced a golden file for every account and date in about two seconds.
- **Hard**: .NET `decimal` semantics (banker's rounding at parse, away-from-zero at format, comma
  replacement) are invisible in the C# and only show up as penny or 4th-decimal differences.
- **Hard**: page-level behaviour lives in `Holdings.aspx.cs` (`stmt` validation, "selected" only when
  listed, messages, redirect on change), not in PV.Core. It had to be ported as its own function to get
  messages and date lists identical.
- **Hard**: the modern screen had no concept for custody data (asset classes, CAD, cost basis), so the
  holdings card had to change shape; fixtures for the rest of the screen were left alone.

## Reusable slice template

Use this for the next child sessions.

1. **Spec** (`specs/NNN-<slice>/spec.md`): read the legacy page code-behind and the PV.Core/PV.Data code
   it calls; write FRs per field and rule, list legacy quirks as requirements, and write acceptance
   criteria as "same output as `<Page>.aspx` for the same input".
2. **Fixtures**: extend `scripts/legacy-parity/import-fixtures.mjs` to copy real archive files and seed rows
   for a handful of accounts chosen for their edge cases (never generated data). Keep CRLF.
3. **Golden capture**: with PV up (`plugins/pv-migration/skills/legacy-portfolio-viewer/pv-up.sh`), scrape every page ×
   parameter combination of the legacy page into `fixtures/legacy/golden/<page>.json`
   (`capture-holdings.mjs` is the pattern: login, then `parse<Page>(html)` by control ID).
4. **Port**: pure TypeScript in `src/model/<domain>.ts` with legacy names, exact decimals and the legacy
   page as a pure `build<Page>(…)` function returning exactly the golden shape.
5. **Fixture validation**: unit tests per FR plus a golden test that deep-equals every captured page; then
   replay the whole legacy archive against an all-accounts capture.
6. **Screen wiring**: a view-model field in `src/model/screens.ts`, UI state in `UiState` seeded from the
   legacy query string, only the affected card in the screen; `data-testid`s for the harness.
7. **Side by side**: extend `compare-rendered.mjs` with the page's flows; run against `vite preview`.
   Triage each difference as port bug (fix), legacy defect (keep modern, assert separately) or
   intentional (document in spec FR-06x).
8. **Regression**: `typecheck`, `lint`, `build`, `test:unit`, `visual-diff` compared with the base branch.

### Next slices

| Slice | Legacy source | Modern target | Notes from this slice |
|---|---|---|---|
| Client/account master → c360 | `PV.Data/ClientData`, `AccountData`, `ClientSearch.aspx`, `db/seed/02_CLIENT`, `03_ACCOUNT` | `c360` screen | Replaces `accounts.json`; becomes the account entry point and removes discrepancy 2. Keep `SAFE_CODE` normalization. |
| MT54x settlements → exceptions/activity | `SwiftParser.ParseConfirm`, `SettlementReader`, `archive/mt54x/*` | `exceptions`, `activity` | Reuse `parseMessage`, `parseDecimal`, `fieldQualifier`; `20C::PREV` linkage instead of FileSeq. |
| PositionCheck + RECON_NOTE → recon | `PV.Core/PositionCheck.cs`, `RECON_NOTE` table | recon (new) | Uses `getStatement`/`getPrevious` from this slice; needs settlements first. |
| Auth/roles | `Login.aspx`, users/roles tables, `Web.config` | app shell | Removes the PVADMIN login from harnesses; decide on SSO. |
