# Tasks 004: Position check (`PositionCheck.aspx` + `RECON_NOTE`) → recon

Ordered by dependency; `[P]` tasks can run in parallel with the previous task. Ticked only after the check ran.

## Phase 1: Setup
- [x] T001 Legacy PV on :8080 (`pv-up.sh`), modern app on `vite preview` :4173 with the API.
- [x] T002 `scripts/legacy-parity/capture-position-check.mjs`: 120 accounts × every statement date, Check All × 26 dates, 5 edit flows into `fixtures/legacy/golden/position-check.json`. (plan D5)

## Phase 2: Port (US1, US2)
- [x] T010 `src/model/pv/store.ts`: `PvStore` seed + `localStorage` overlay, update-first save, reset. (FR-002)
- [x] T011 `src/model/pv/positionCheck.ts` `runPositionCheck` on 003's `getSettlements` and Phase 1's MT535 port. (FR-001, plan D2)
- [x] T012 `saveReconNote` (blank → NULL, session user, injected now). (FR-002, FR-006)
- [x] T013 `buildPositionCheckPage`: selectors, GET rules, Run Check, Check All, edit row. (FR-003, FR-005, plan D3)

## Phase 3: Tests
- [x] T020 `src/model/pv/store.test.ts`.
- [x] T021 [P] `src/model/pv/positionCheck.test.ts` (one test per FR / edge case).
- [x] T022 `src/model/pv/positionCheck.parity.test.ts`: 15 baseline cases, 3,065 pages, 26 Check All dates, 5 edit flows; added to `test:unit`. (SC-001…003)

## Phase 4: Screen wiring (US1–US3)
- [x] T030 `src/model/reconSource.ts`: `?acct=&stmt=` read/push.
- [x] T031 `Screen` `recon`, `UiState.recon*` (`src/types.ts`); Operations nav + copy (`src/model/shell.ts`); seed/popstate + render (`src/App.tsx`). (FR-004)
- [x] T032 `src/model/screens.ts` `recon` block: page, account switch, Run/Check All, rows with Edit/Update/Cancel, View links. (plan D4)
- [x] T033 `src/screens/Reconciliation.tsx`. (FR-004, FR-005)

## Phase 5: Validation
- [x] T040 `scripts/legacy-parity/compare-position-check.mjs`: both apps in Chrome. (SC-003)
- [x] T041 `npm run typecheck`, `lint`, `build`, `test:unit`.
- [x] T042 `retro.md`.
