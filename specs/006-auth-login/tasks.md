# Tasks 006: Login.aspx + APP_USER → session, auth and role gating

Ordered by dependency; `[P]` tasks can run in parallel with the previous task. Ticked only after the check ran.

## Phase 1: Setup
- [x] T001 Legacy PV on :8080 (`pv-up.sh`); modern app on `vite preview` :4173 and `vite` :5173 with the API.
- [x] T002 Read `Login.aspx(.cs)`, `UserData`, `usp_GetUserByName`, `BasePage`, `Site.Master(.cs)`, `Web.config`.
- [x] T003 `scripts/legacy-parity/capture-login.mjs` → `fixtures/legacy/golden/login.json` (17 cases; temporary users 9901–9903 inserted and deleted).

## Phase 2: Port (US1–US3)
- [x] T010 `src/model/pv/auth.ts`: `normalizeUserName`, `getUserByName`, `hashPassword`, `login`, messages. (FR-001)
- [x] T011 `src/model/pv/session.ts`: `createSessionStore` over `sessionStorage`; `currentSession` returns `null` signed out. (FR-002)
- [x] T012 `REQUIRED_ROLES`, `canOpen`, `SIGNED_IN_LANDING`, `DENIED_SEARCH`. (FR-003)
- [x] T013 [P] `src/model/pv/store.ts`: `lastLogin` / `setLastLogin`, saved beside `reconNotes`. (FR-005)
- [x] T014 `src/model/adminSource.ts`: admin users read `browserStore()` last login. (FR-005)

## Phase 3: Tests
- [x] T020 `src/model/pv/auth.test.ts` (9 tests). (FR-001…FR-005, SC-002)
- [x] T021 `src/model/auth.parity.test.ts`: 22 baseline + 17 captured cases; both in `test:unit`. (SC-001)
- [x] T022 `positionCheck*.test.ts`: constant harness user instead of the Stage A default session.

## Phase 4: Screen wiring (US1–US3)
- [x] T030 `src/screens/Login.tsx` with `data-testid`s (`login-user`, `login-pwd`, `login-submit`, `login-error`).
- [x] T031 `src/App.tsx`: gate, denied → c360 `err=1` on load / nav / popstate, sign in → c360, Log out. (FR-003)
- [x] T032 `src/model/shell.ts`, `index.ts`: nav by role, user, role, Log out (`shell-user`, `shell-role`, `shell-logout`). (FR-004)
- [x] T033 `src/model/screens.ts`: recon `UPDATED_BY` from the nullable session.

## Phase 5: Validation
- [x] T040 `scripts/legacy-parity/compare-login.mjs` side by side; `modern-sign-in.mjs` for every other `compare-*.mjs`; re-run them.
- [x] T041 `npm run typecheck`, `lint`, `build`, `test:unit`.
- [x] T042 `retro.md` (incl. the FR-006 security note for Stage C).
