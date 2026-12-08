# Tasks 007: Admin.aspx (archive stats, reload, users) → admin screen

Ordered by dependency; `[P]` tasks can run in parallel with the previous task. Ticked only after the check ran.

## Phase 1: Setup
- [x] T001 Legacy PV on :8080 (`pv-up.sh`), modern app on `vite preview` :4173 with the API.
- [x] T002 `scripts/legacy-parity/capture-admin.mjs`: first GET, Reload, GET after Reload, after a JSMITH sign-in into `fixtures/legacy/golden/admin.json`.

## Phase 2: Port (US1–US2)
- [x] T010 `src/model/pv/archive.ts` `buildPvArchiveIndex` (reuses `buildArchiveIndex` + 003 `buildConfirmIndex`, counters, injected clock). (FR-001)
- [x] T011 `archiveStats` (statement / confirmation sums). (FR-001)
- [x] T012 [P] `src/model/pv/users.ts` `listUsers` + `LastLoginSource` seam. (FR-003)
- [x] T013 `src/model/admin.ts` `buildAdminPage`, `fmtLoaded`, `fmtLastLogin`, not-loaded / reloaded messages. (FR-001…003)

## Phase 3: Tests
- [x] T020 `src/model/admin.test.ts` (8 tests, one per FR / edge case, incl. broken files).
- [x] T021 `src/model/admin.parity.test.ts`: full archive, 2 baseline + 4 captured pages, capture coverage; both added to `test:unit`. (SC-001, SC-002)

## Phase 4: Screen wiring (US1–US3)
- [x] T030 `src/model/adminSource.ts`: cached index over `virtual:pv-archive`, `reloadAdminIndex`, seed users.
- [x] T031 `'admin'` in `SCREENS`, `UiState.adminMsg` (`src/types.ts`); cleared on navigation / popstate in `src/App.tsx`. (FR-002)
- [x] T032 `src/model/shell.ts`: Operations nav "Admin", META / EMPTY / ERR, ops chrome. (FR-004)
- [x] T033 `src/model/screens.ts` `admin` thunk: page + Reload with the legacy confirm. (FR-002, FR-004)
- [x] T034 `src/screens/Admin.tsx` with a `data-testid` on every compared value. (FR-004)

## Phase 5: Validation
- [x] T040 `scripts/legacy-parity/compare-admin.mjs`: both apps in Chrome, first GET, Reload, Cancel, GET after, navigation, Back.
- [x] T041 `npm run typecheck`, `lint`, `build`, `test:unit`; `visual-diff` vs. the base branch.
- [x] T042 `retro.md`.
