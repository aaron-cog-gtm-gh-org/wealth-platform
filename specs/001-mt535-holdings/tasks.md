# Tasks 001: MT535 holdings statement → portfolio screen

Ordered by dependency; `[P]` tasks can run in parallel with the previous task. All done.

## Phase 1: Setup
- [x] T001 Run legacy PV side by side (`plugins/pv-migration/skills/legacy-portfolio-viewer/pv-up.sh`) and the modern app (`npm run dev:full`).
- [x] T002 `scripts/legacy-parity/import-fixtures.mjs`: copy MT535 files for the 10 edge-case accounts, account rows and instrument master into `fixtures/legacy/`; `.gitattributes` keeps CRLF. (plan D2)
- [x] T003 [P] `scripts/legacy-parity/capture-holdings.mjs`: capture legacy `Holdings.aspx` pages into `fixtures/legacy/golden/holdings.json`.

## Phase 2: Port (US1, US3)
- [x] T010 `src/model/mt535.ts` decimals: `parseDecimal`, banker's `roundHalfEven`, `formatDec`/`fmtQty`/`fmtPx`/`fmtMoney`. (FR-025, FR-054)
- [x] T011 `parseMessage`, `fieldContent`, `fieldQualifier`, `blocks`. (FR-010…013)
- [x] T012 `parseStatement`: 23G, 98A, 97A, FIN lines (35B, 90A/90B, 93B::AGGR, 19A::HOLD + GBP). (FR-020…024)
- [x] T013 `fileSeq`, `buildArchiveIndex` (parse errors skipped), `safeKey`. (FR-001…003, FR-030)
- [x] T014 `getStatementDates`, `getStatement` (highest FileSeq), `getLatest`, `getPrevious`, `instrumentName` + fallback. (FR-031…041)
- [x] T015 `src/model/holdings.ts` `buildHoldingsPage`: header, date list, `stmt` resolution, messages, rows, total. (FR-050…055)

## Phase 3: Tests
- [x] T020 `src/model/mt535.test.ts`: multi-line statement, NEWM/RPLC/NEWM-DUPL, UNIT vs FAMT, resend with higher FileSeq, unknown instrument fallback, key normalization, previous lookup, decimals/rounding, CRLF, GBP second HOLD, bad date → parse error.
- [x] T021 `src/model/holdings.parity.test.ts`: all golden pages equal; worked example AC-1/AC-3. Added to `npm run test:unit`.
- [x] T022 [P] `scripts/legacy-parity/check-archive.ts`: replay of the whole legacy archive against a 120-account capture.

## Phase 4: Screen wiring (US1, US2)
- [x] T030 `src/model/custody.ts`: bundle fixtures via `import.meta.glob`, `?acct=&stmt=` read/push.
- [x] T031 `UiState.custodyAcct/custodyStmt` (`src/types.ts`), initialised and synced on popstate in `src/App.tsx`.
- [x] T032 `src/model/screens.ts`: `custody` view model replaces `holdCount`/`clsChips`/`holdings`. (plan D3)
- [x] T033 `src/screens/PortfolioDetail.tsx`: holdings card with account + statement date selects, legacy columns, total, messages, `data-testid`s.

## Phase 5: Validation
- [x] T040 `scripts/legacy-parity/compare-rendered.mjs`: both apps in Chrome, every fixture page and the select/back/switch flows.
- [x] T041 UI walk-through of both apps side by side (testing agent), discrepancies fixed and re-tested.
- [x] T042 `npm run typecheck`, `lint`, `build`, `test:unit`; `npm run visual-diff` vs. the base branch.
- [x] T043 `retro.md`.
