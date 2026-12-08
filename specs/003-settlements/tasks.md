# Tasks 003: Settlements (MT54x confirmations) → exceptions / activity

Ordered by dependency; `[P]` tasks can run in parallel with the previous task. Ticked only after the check ran.

## Phase 1: Setup
- [x] T001 Legacy PV on :8080 (`pv-up.sh`), modern app on `vite preview` :4173 with the API.
- [x] T002 `scripts/legacy-parity/capture-settlements.mjs`: 120 accounts × (default, `01/01/2026–31/12/2026`) into `fixtures/legacy/golden/settlements.json`, with the PV run's `folderOrder`. (plan D3)

## Phase 2: Port (US1)
- [x] T010 `src/model/pv/mt54x.ts` `parseConfirm`. (FR-001)
- [x] T011 `buildConfirmIndex` (day folders, ordinal file order, parse errors, `folderOrder`). (FR-001)
- [x] T012 `getSettlements` (folder-local CANC, padded account match, inclusive window) + `listSort` introsort. (FR-001, plan D3)
- [x] T013 `toAmount`. (FR-001)
- [x] T014 `src/model/settlements.ts`: `resolveSettlementsAccount`, `parseUkDate`, `buildSettlementsPage`, `showSettlements`. (FR-002, FR-003, FR-007)

## Phase 3: Tests
- [x] T020 `src/model/pv/mt54x.test.ts` (12 tests).
- [x] T021 [P] `src/model/settlements.test.ts` (8 tests, one per FR / edge case).
- [x] T022 `src/model/settlements.parity.test.ts`: 240 golden pages, 15 baseline cases, name-order tie check; added to `test:unit`. (SC-001…003)

## Phase 4: Screen wiring (US1–US3)
- [x] T030 `src/model/settlementSource.ts`: archive/seed binding, `?from=&to=` read/push, redirect check.
- [x] T031 `UiState.settleFrom/settleTo/settleTyped/settleSel` (`src/types.ts`), seeded and synced on popstate in `src/App.tsx`. (FR-004)
- [x] T032 `src/model/screens.ts` `settlements` block: page, Show, account select, rows, detail. (plan D4)
- [x] T033 `SettlementExceptions.tsx`: settlements card + confirmation detail with message link. (FR-004, FR-005)
- [x] T034 [P] `ActivityStatus.tsx`: settlements card from the same page. (FR-006)

## Phase 5: Validation
- [x] T040 `scripts/legacy-parity/compare-settlements.mjs`: both apps in Chrome, all accounts, redirects, Show/switch/Back/detail flows.
- [x] T041 `npm run typecheck`, `lint`, `build`, `test:unit`; `visual-diff` vs. the base branch.
- [x] T042 Recorded side-by-side walkthrough (testing agent) on the final commit.
- [x] T043 `retro.md`.
