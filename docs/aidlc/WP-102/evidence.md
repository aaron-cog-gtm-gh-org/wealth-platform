# Evidence: WP-102 Auth: login, session, role gating, navigation and logout

## Summary
Ports legacy `Login.aspx`, `BasePage` (session + `RequiredRoles`), `Site.Master` (user name, role nav, Log out),
`Error.aspx` and `UserData`/`usp_GetUserByName`/`usp_SetLastLogin` to browser TypeScript (no server/API change).
The slice-001 portfolio holdings screen is now gated like `Holdings.aspx`, and later slices gate their routes with one
`PV_SCREENS` entry. Sign-in outcomes, access decisions, nav and messages match the running legacy PV on every captured case.

## Traceability
| Item | Value |
|---|---|
| Ticket | WP-102 (sub-ticket of WP-101; Jira not used per Aaron) |
| Plan | `docs/aidlc/WP-102/plan.md` (approved by Aaron Diamond-Reivich, 2026-12-08), spec `specs/002-auth/` |
| Plan changes after approval | D-7, D-8 recorded (plan "Plan changes"); no scope change |
| Branch / head commit | `feature/WP-102-auth` / `aafb410` (final code commit); this file is the following docs commit |
| Risk rating | medium |

## Acceptance criteria
| Criterion | Proven by |
|---|---|
| AC1 same outcome as legacy for same inputs | `users.test.ts`, `session.test.ts`, `login.test.ts` (per FR); `auth.parity.test.ts` vs golden; `compare-auth.mjs` 90 checks, 0 differences; walkthrough J1–J8 |
| AC2 portfolio gated, slice-001 green | `session.test.ts` (`resolvePvRoute`), `holdings.parity.test.ts`; `compare-rendered.mjs` signed in: 10 accounts, 287 pages, 2,799 rows, 0 differences; walkthrough J4, J6, J7 |
| AC3 one-call gate for later slices | `PV_PAGES`/`PV_SCREENS`/`requirePvPage` tests; `src/model/pv/README.md` (auth gate section) |
| AC4 golden, harness, recording | `capture-auth.mjs` → `fixtures/legacy/golden/auth.json` (49 sign-in inputs, role × page matrix, nav, `err`, Error, Log out, disabled, last login); `compare-auth.mjs`; recording below |
| AC5 no password/hash logged, rendered or stored | session holds `UserId`/`UserName`/`Role` (+ activity); `login.test.ts`; capture test asserts the password never appears; golden uses `$PV_PWD`; data-handling scan |
| AC6 checks + visual-diff | Verification table; visual-diff below |

## Verification
| Check | Result | Detail |
|---|---|---|
| Unit and integration tests | pass (102 unit, 9 + 17 backend, 75 QA; 0 failed) | `npm run test:unit`, `npm run test:backend`, `npm run qa:test` |
| Typecheck / lint / build | pass | `npm run typecheck`, `npm run lint`, `npm run build` |
| Changed-line coverage | 80.9% (required 80%) | below |
| Security scan | 0 critical/high/medium/low | below |
| Data-handling scan | clean | below |
| Design system / accessibility | 0 violations on changed surfaces | below |
| Legacy parity (side by side) | auth 90 checks: 87 identical + 3 classified, 0 differences; holdings 287 pages, 0 differences | below |
| End-to-end (local stack) | 8/8 journeys passed | below |

## Coverage
### Coverage gate

| Result | Changed-line coverage | Required | Overall line coverage | Base |
|---|---|---|---|---|
| PASS | 80.9% (959/1186) | 80% | 97.9% | `origin/main` |

| File | Covered | Uncovered lines |
|---|---|---|
| `scripts/legacy-parity/capture-auth.mjs` | 172/183 | 74-78,178-183 |
| `scripts/legacy-parity/capture-holdings.mjs` | 13/23 | 30-36,39-41 |
| `scripts/legacy-parity/compare-auth.mjs` | 0/69 | 12-19,21-24,27-28,30-38,40-50,53-55,57-59,61-63,66-67,69-76,79-87,90-92,95-98 |
| `scripts/legacy-parity/compare-rendered.mjs` | 0/4 | 29-32 |
| `scripts/legacy-parity/import-fixtures.mjs` | 105/109 | 111-114 |
| `scripts/legacy-parity/pv-session.mjs` | 90/90 | - |
| `scripts/visual-diff.mjs` | 0/7 | 49-54,60 |
| `src/App.tsx` | 0/48 | 30,37-40,43,50-54,67-68,83-87,92-94,96-101,103-106,108-109,112,114-115,117-118,136,141,157-161,163-164,185 |
| `src/model/custody.ts` | 12/12 | - |
| `src/model/login.ts` | 29/31 | 1-2 |
| `src/model/pv/archive-fs.ts` | 20/22 | 1-2 |
| `src/model/pv/archive-vite.ts` | 28/31 | 1-3 |
| `src/model/pv/archive.ts` | 22/34 | 1-4,6,8-9,11-15 |
| `src/model/pv/bundled-archive.ts` | 0/2 | 6,8 |
| `src/model/pv/seed.ts` | 40/43 | 1-3 |
| `src/model/pv/session.ts` | 136/144 | 1-5,7-8,130 |
| `src/model/pv/sql.ts` | 31/34 | 1-2,4 |
| `src/model/pv/store.ts` | 94/98 | 1-4 |
| `src/model/pv/users.ts` | 41/48 | 1-6,8 |
| `src/model/pv/virtual-pv-archive.d.ts` | 0/3 | 1-3 |
| `src/model/pv/webutil.ts` | 43/45 | 1-2 |
| `src/screens/PvChrome.tsx` | 38/42 | 1-3,5 |
| `src/screens/PvError.tsx` | 19/24 | 1-5 |
| `src/screens/SignIn.tsx` | 26/39 | 1-4,6-7,9,17-22 |
| `vite.config.ts` | 0/1 | 6 |

Reports: `coverage/lcov.info`

Uncovered lines are `compare-auth.mjs` / `compare-rendered.mjs` / `visual-diff.mjs` (browser harnesses, exercised by
the runs below), `App.tsx` wiring (exercised by the walkthrough and harnesses) and import lines.

## Security
| Scanner | Version | Critical | High | Medium | Low |
|---|---|---|---|---|---|
| Semgrep (p/owasp-top-ten, p/secrets, p/javascript, p/typescript) on all changed source | 1.188.0 | 0 | 0 | 0 | 0 |
| Gitleaks, commits `feature/WP-101-legacy-pv-migration..HEAD` (9 commits) | 8.21.2 | 0 | 0 | 0 | 0 |
| `npm audit --omit=dev` (no dependency changes) | npm 10 | 0 | 0 | 0 | 0 |

Browser sign-in is a functional port, not a security boundary (epic A2; stated in code, README and PR): seed and
`sessionStorage` are user-visible. Controls: no password or hash in session, logs, DOM or fixtures; `PWD_HASH`
compared only (Web Crypto SHA-1); user input rendered as React text; tampered/expired session JSON rejected; no
return URL honoured (no open redirect); request-validation rule of .NET 4.8 ported.

## Data handling
Data classes: synthetic legacy demo users only (`APP_USER` seed: user name, role, active flag, demo SHA-1).
`sessionStorage` `pv.session.v1` holds `UserId`, `UserName`, `Role`, last activity; `localStorage` (PvStore) holds
last-login times. Nothing leaves the browser. The golden fixture stores the password as `$PV_PWD`; screenshots and
the recording show demo user names only (password field masked).

```
data-handling scan: clean (base origin/feature/WP-101-legacy-pv-migration)
```

## Design system / accessibility
axe-core (`@axe-core/playwright`) on the `vite preview` build at 1440 and 390 px, scoped to the changed UI
(sign-in, Error, signed-in header, access-denied banner) and on the full page:

| Surface | 1440 scoped / full | 390 scoped / full |
|---|---|---|
| Sign-in | 0 / 0 | 0 / 0 |
| Error | 0 / 0 | 0 / 0 |
| Portfolio (header + Log out) | 0 / 56 color-contrast | 0 / 49 color-contrast, 1 scrollable-region |
| Access denied banner | 0 / 56 color-contrast | 0 / 49 color-contrast, 1 scrollable-region |

The full-page portfolio counts are pre-existing: the base branch (`faad1b1`, ungated portfolio) reports the same
56 / 49 + 1. The first run found serious contrast on sign-in/Error muted text; fixed in `aafb410` (`.56` → `.72`).
Keyboard: User ID → Password → Log In, Enter signs in. visual-diff vs base: 45 cases, only `portfolio-*` changed
(0.279% → 0.383%, the added header identity); all ungated screens unchanged within noise (worst 2.089% vs 2.039%).

![Sign-in 1440](evidence/screens/login-1440.png)
![Sign-in 390](evidence/screens/login-390.png)
![Portfolio signed in](evidence/screens/portfolio-1440.png)
![Access denied](evidence/screens/denied-1440.png)
![Error](evidence/screens/error-1440.png)

## End-to-end validation
| Service | SHA | How it ran |
|---|---|---|
| wealth-platform (this branch) | `aafb410` | `vite preview` :4173 (production bundle) |
| wealth-platform (base) | `faad1b1` | `vite preview` :4174 (visual-diff and axe baseline) |
| legacy Portfolio Viewer | legacy `main` | Mono/xsp :8080 + PostgreSQL (`pv-up.sh`) |

| Journey | Steps | Result |
|---|---|---|
| J1 wrong password | PVADMIN + wrong password, both apps | pass: "Invalid user ID or password.", password cleared |
| J2 inactive user, demo password | RMCKAY | pass: "Invalid user ID or password." (password checked before active flag) |
| J3 padded lower-case ID | ` jsmith ` | pass: "Logged in as: JSMITH", Log out (D-1/D-2 landing/nav) |
| J4 signed-out protected page | Holdings / `?screen=portfolio` | pass: `Login.aspx?ReturnUrl=…` / `?screen=login` (D-6) |
| J5 role denial | JSMITH → Admin.aspx; modern `err=1` | pass: "You do not have access to that page." |
| J6 admin + holdings data | PVADMIN, account `01016-01`, `09-OCT-2026` | pass: 12 rows × 7 columns identical, total GBP 247,909.81 |
| J7 log out | both apps, then reopen Holdings | pass: sign-in required again |
| J8 Error page | `Error.aspx` / `?screen=error` | pass: "An error has occurred. Please contact Support (ext. 4417)." |
| compare-auth | 49 sign-in inputs + role/header/nav/`err`/log out/Error | 90 checks: 87 identical, 3 Mono-only request validation (D-5), 0 differences |
| compare-rendered | signed in, 10 accounts | 287 pages, 2,799 legacy rows: 0 differences (Back button legacy defect asserted separately) |

The disabled-account message (needs a disabled user with a known password) is covered by the golden capture
(JSMITH temporarily disabled in the throwaway DB, then reset) and `auth.parity.test.ts`, not the recording.

Recording: 86.8 s annotated walkthrough, legacy left / modern right, on `aafb410` — attached to the PR.

![J1 invalid sign-in](evidence/screens/j1-invalid-sign-in.png)
![J6 holdings parity](evidence/screens/j6-holdings-parity.png)
![J8 support message](evidence/screens/j8-support-message.png)

## Discrepancies
| # | Difference | Class |
|---|---|---|
| D-1 | Landing after sign-in / `err=1` is `portfolio` until WP-103 (legacy `ClientSearch.aspx`) | intentional |
| D-2 | Nav links for unmigrated screens modelled and tested, rendered when each slice ships | intentional |
| D-3 | Per-tab `sessionStorage`, same 20-min idle (legacy shared cookie) | intentional |
| D-4 | Re-sign-in keeps the previous user's session values | legacy defect |
| D-5 | Mono accepts `</`, `<?` (3 compare-auth cases); .NET 4.8 rule rejects them | legacy defect (runtime artifact) |
| D-6 | `?screen=login` instead of `Login.aspx?ReturnUrl=…` | intentional |
| D-7 | Failed sign-in echoes the server-decoded User ID | legacy defect |
| D-8 | `err` read from query string only (legacy also form/cookie) | intentional |
| — | Holdings Back button dropdown/grid mismatch (slice 001) | legacy defect |
| — | Sign-in/Error muted text below AA contrast | port bug fixed (`aafb410`) |

## Risk and rollback
Risks: browser auth is not a security boundary (documented; demo data only); gating `portfolio` changes its first
paint for signed-out users (harnesses updated to sign in). Rollback: revert the WP-102 merge commit on
`feature/WP-101-legacy-pv-migration`; no schema, server or data migration; stored `pv.session.v1` and last-login
keys are ignored by the previous build.

## AI disclosure
This change was authored by Devin (AI) following the AIDLC workflow. The plan was approved by Aaron Diamond-Reivich
before implementation. Human code review is required before merge.
