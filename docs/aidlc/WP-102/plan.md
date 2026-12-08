---
ticket: WP-102
title: "Auth: login, session, role gating, navigation and logout (legacy Portfolio Viewer → wealth-platform)"
status: approved
author: Devin (AI-assisted)
approved_by: Aaron Diamond-Reivich (aarondr77)
approved_at: 2026-12-08T20:44:00+05:30
risk: medium
---

# WP-102: Auth — login, session, role gating, navigation and logout

## Context
Sub-ticket of WP-101 (epic plan `docs/aidlc/WP-101/plan.md`, Task 3; approved). Ports the legacy Portfolio Viewer's
sign-in and access control into wealth-platform: `Login.aspx(.cs)`, `App_Code/BasePage.cs` (session +
`RequiredRoles`), `Site.Master(.cs)` (user name, role-based nav, log out), `Error.aspx(.cs)`, `PV.Data/UserData.cs`,
`usp_GetUserByName` / `usp_SetLastLogin`, `Web.config` (forms auth, `customErrors`, `SupportExt`), the `APP_USER`
seed. It gates the existing slice-001 holdings screen and provides the gate WP-103…WP-107 use for their routes.
No Jira (WP-101 answer 7); WP-102 is a working key.

Architecture is fixed by the epic (answer 4, A2): pure TypeScript in the browser over the foundation (`SEED`,
`PvStore`, `webutil`, `sql`), session in `sessionStorage`, last-login write through `PvStore`. Sign-in is a
**functional port, not a security boundary**.

## Discovery (legacy, read + probed on the running PV :8080, Mono/xsp)
| Legacy | Behaviour (each line becomes an FR below) |
|---|---|
| `Web.config` | Forms auth `loginUrl=Login.aspx`, `deny users="?"` everywhere except `Login.aspx` and `Error.aspx`; `customErrors mode=On defaultRedirect=Error.aspx`; `sessionState InProc` (default 20 min sliding timeout); `SupportExt=4417`. Unauthenticated request to any other URL → `302 Login.aspx?ReturnUrl=<path>` (probed: `/`, `/Holdings.aspx?acct=2038`, `/Nope.aspx`). |
| `Login.aspx.cs` `btnLogin_Click` | Clears `lblErr`; `GetUserByName(txtUser.Text)`; user missing **or** `PWD_HASH` ≠ `HashPassword(txtPwd.Text)` (OrdinalIgnoreCase) → `Invalid user ID or password.`; else `ACTIVE_FLG <> 'Y'` → `Your account has been disabled. Please contact Support (ext. 4417).`; else Session `UserId`/`UserName` (= DB `USERNAME`)/`Role` (= `ROLE_CD`), `SetLastLogin(USER_ID)`, auth cookie, `302 ClientSearch.aspx`. Password is checked **before** the active flag. `ReturnUrl` is ignored (probed). On failure the user box keeps the typed text, the password box is empty (probed). Login.aspx does not inherit BasePage: signed-in users still get the form; signing in again overwrites `UserId/UserName/Role` but **keeps every other session key** (probed: JSMITH sees PVADMIN's `LastClientSearch` grid). |
| `UserData` + `usp_GetUserByName` | `@Username VARCHAR(20)`: input truncated to 20 chars, then `USERNAME = UPPER(LTRIM(RTRIM(@Username)))` (CI_AS). Probed: `pvadmin` ✓, `  PVADMIN  ` ✓, `PVADMIN`+13 spaces+`X` ✓ (truncation drops `X`), `\tPVADMIN` ✗ (only spaces trimmed), `PV%ADMIN` ✗ (`=`, not LIKE). `HashPassword` = SHA-1 of the UTF-8 password, upper hex (`FormsAuthentication.HashPasswordForStoringInConfigFile`). `portfolio1 ` (trailing space) ✗. |
| `usp_SetLastLogin` | `UPDATE APP_USER SET LAST_LOGIN_DT = GETDATE() WHERE USER_ID = @UserId` (shown later on Admin, WP-107). |
| ASP.NET request validation | Form values that look like markup throw before the click handler → `customErrors` → `302 Error.aspx?aspxerrorpath=/Login.aspx`. Running PV (Mono): `<` + letter, `<!`, `&#` reject; `a<1`, `< `, `a<`, `a&b`, `</`, `<?` pass. IIS / .NET 4.8 also rejects `</` and `<?` (Q6). Chrome posts characters outside windows-1252 as `&#NNN;` (pages have no charset), so e.g. `ł` in either box lands on Error.aspx (epic memory; re-verified in Chrome during capture). |
| `BasePage.OnInit` | No `Session["UserName"]` → `302 Login.aspx` (probed with the auth cookie still valid: no `ReturnUrl`). `RequiredRoles` non-empty and `Session["Role"]` not in it (exact, case-sensitive) → `302 ClientSearch.aspx?err=1`. Pages: Admin `ADMIN`; PositionCheck, MessageBrowser `OPS`,`ADMIN`; ClientSearch, ClientSummary, Holdings, Settlements: any signed-in role. Probed matrix: JSMITH (ADVISER) → Admin/PositionCheck/MessageBrowser `?err=1`, Holdings 200; LBRENNAN (OPS) → Admin `?err=1`, PositionCheck/MessageBrowser/Holdings 200; PVADMIN all 200. |
| `ClientSearch.aspx.cs` (gate output only) | `Request["err"] == "1"` → `You do not have access to that page.` (probed: `ERR=1` also shows it; `err=01` does not). The rest of ClientSearch is WP-103. |
| `Site.Master(.cs)` | `Logged in as: <UserName>` + `Log out` (hidden when no session; unreachable because BasePage redirects first). Nav: `Client Search` always; `Position Check`, `Message Browser` when Role is `OPS` or `ADMIN`; `Admin` when Role is `ADMIN` (probed for all three roles). Log out: `FormsAuthentication.SignOut()`, `Session.Abandon()`, `302 Login.aspx`; afterwards any page → `Login.aspx?ReturnUrl=…` (probed). |
| `Error.aspx(.cs)` | Anonymous; always `An error has occurred. Please contact Support (ext. 4417).` whatever the `aspxerrorpath`. Signed-in unknown page `/Nope.aspx` → `302 Error.aspx?aspxerrorpath=/Nope.aspx` (probed). |
| `APP_USER` seed | 6 users: PVADMIN ADMIN Y, JSMITH ADVISER Y, LBRENNAN OPS Y (all `portfolio1`); RMCKAY, DHOLT ADVISER N, TGARNER OPS N (passwords unknown, hashes differ). `LAST_LOGIN_DT` NULL for all. |

## Acceptance criteria
- [ ] AC1 For the same inputs (user text, password text, signed-in role, requested PV route) the modern sign-in and
      gate produce exactly the legacy outcome: same message text, same signed-in user name and role, same
      redirect/access decision, same nav entries, same last-login write (FR-001…FR-052).
- [ ] AC2 The slice-001 portfolio holdings screen requires a PV session (any role), like `Holdings.aspx`; its
      `holdings.parity.test.ts` and `compare-rendered.mjs` stay green (after signing in).
- [ ] AC3 Later slices gate a route with one call (`requirePvPage(route)` + an entry in `PV_PAGES` with its
      `RequiredRoles`), documented in `src/model/pv/README.md`.
- [ ] AC4 Golden test over pages captured from the running legacy PV (`capture-auth.mjs` → `fixtures/legacy/golden/auth.json`),
      unit tests per FR, side-by-side Chrome harness `compare-auth.mjs` with 0 untriaged differences, and a recorded
      walkthrough (legacy left, modern right) on the final commit.
- [ ] AC5 `PWD_HASH` and passwords are never logged, rendered or stored (session holds `UserId`, `UserName`, `Role` only).
- [ ] AC6 Typecheck, lint, build, `test:unit`, `test:backend`, coverage gate (≥ 80 % changed lines) pass; visual-diff
      vs the base branch shows no change on ungated screens.

## Functional requirements
Login (`Login.aspx`, `UserData`, procs)
- FR-001 Sign-in form: `User ID` text, `Password` (masked), `Log In`. Open to everyone, also when signed in.
- FR-002 User lookup = `usp_GetUserByName`: take the first 20 characters of the typed text, trim leading/trailing
  **spaces only**, upper-case, exact (case-insensitive) match on `APP_USER.USERNAME`, read through `PvStore.appUsers()`.
- FR-003 Password check: upper-hex SHA-1 of the UTF-8 bytes of the typed password (Web Crypto), compared
  case-insensitively with `PWD_HASH` (`CHAR(40)`); no trimming of the password.
- FR-004 Unknown user or wrong password → `Invalid user ID or password.`; user box keeps the typed text, password
  box is cleared; no session change.
- FR-005 Right password but `ACTIVE_FLG` ≠ `Y` → `Your account has been disabled. Please contact Support (ext. 4417).`
  (same box behaviour). Wrong password for a disabled user → FR-004 (password first).
- FR-006 Success → session `{UserId, UserName: USERNAME as stored, Role: ROLE_CD}`; `PvStore.setLastLogin(USER_ID, now)`;
  navigate to the landing route (Q2). A `ReturnUrl`-style target is never honoured.
- FR-007 Previous session state on re-sign-in: per Q5.
- FR-008 Request validation: a value in either box that ASP.NET rejects (rule per Q6, plus characters outside
  windows-1252, which the browser sends as `&#NNN;`) → Error page (FR-040); no lookup, no session change.
- FR-009 Non-ASCII windows-1252 characters reach the hash/lookup as the running PV receives them (verified in Chrome
  during capture; outcome must match legacy for the captured inputs).

Session and gate (`BasePage`, `Web.config`)
- FR-010 Session lives in `sessionStorage` (`pv.session.v1`: `UserId`, `UserName`, `Role`, last-activity time). A
  malformed or tampered value counts as no session.
- FR-011 Idle expiry per Q4 (recommended: 20 min sliding, refreshed on each gated navigation, like InProc).
- FR-012 `requirePvPage(route, session, now)`: no session → Login (no return target); route has `RequiredRoles` and
  `Role` is not one of them (exact, case-sensitive) → landing route with `err=1`; else allowed.
- FR-013 `PV_PAGES` registry with the legacy `RequiredRoles`: ClientSearch, ClientSummary, Holdings, Settlements —
  any role; PositionCheck, MessageBrowser — `OPS`,`ADMIN`; Admin — `ADMIN`. Only `portfolio` (Holdings) is wired in
  WP-102; later slices map their screen to their entry.
- FR-014 Access-denied message `You do not have access to that page.` shown when the landing route has `err`
  (parameter name case-insensitive) equal to exactly `1`.
- FR-015 Gate is evaluated on load, on every in-app navigation and on browser Back/Forward (`popstate`), so Back
  after Log out shows Login, not the gated screen.

Site.Master
- FR-020 Signed in: header shows `Logged in as: <UserName>` and `Log out` (Q7).
- FR-021 PV nav entries by role: `Client Search` always; `Position Check`, `Message Browser` for `OPS`/`ADMIN`; `Admin`
  for `ADMIN` (exact role strings). Model returns all four with visibility; rendering per Q3.
- FR-022 Log out: remove the whole PV session (Abandon) and go to Login.

Error page
- FR-040 Error screen, open without a session: `An error has occurred. Please contact Support (ext. 4417).`
  (`SupportExt` from `Web.config`). Used for FR-008 and for exceptions thrown while building a PV screen (error
  boundary, `customErrors`). Unknown `?screen=` values keep today's fallback (not PV routes).

Last login
- FR-050 `LAST_LOGIN_DT` written via `PvStore.setLastLogin` with `now` passed in (GETDATE stand-in), only on success.
- FR-051 Failed or validation-rejected sign-ins write nothing.
- FR-052 The golden capture checks the legacy DB value changes on success and not on failure (`sqlcmd`).

## Questions and answers
Standing answers already settle: architecture (browser port, no server change), parity bar (data exact, visuals may
differ), no Jira, ticket key. Open decisions, each with my recommendation:

| # | Question | Recommended answer | Answer | Answered by |
|---|---|---|---|---|
| 1 | **Gate scope.** Legacy gates every PV page; the modern app also has mockup screens (c360, orders, alts, exceptions, client portal) and the Workspace that are not PV pages. Which screens require a PV sign-in? | Only PV-migrated screens: today the `portfolio` screen (slice-001 holdings), later each slice's screen. Mockup screens and Workspace stay open, so `qa/` suites keep working; `visual-diff.mjs` and `compare-rendered.mjs` sign in first for `portfolio`. | Recommended answer accepted: "approved" | Aaron |
| 2 | **Landing / access-denied target.** Legacy sends successful sign-ins and `?err=1` to `ClientSearch.aspx`, which arrives in WP-103. Where should they go until then? | One `PV_LANDING` constant = `portfolio` (the only gated screen), with the access-denied message as a banner there; WP-103 changes the constant to client search and moves the message into it. | Recommended answer accepted: "approved" | Aaron |
| 3 | **Nav entries for screens not migrated yet** (Client Search, Position Check, Message Browser, Admin don't exist yet). | The nav model is complete and golden-tested for all roles now; an entry renders once its screen exists (each slice switches its own on). Until then the missing links are listed as *intentional (pending slice)* in the discrepancy table. Alternative: render all four now as links that open the legacy PV. | Recommended answer accepted: "approved" | Aaron |
| 4 | **Session expiry.** Legacy InProc session expires after 20 min idle (and on browser close). `sessionStorage` ends with the tab but never times out, and is per tab (legacy cookie is shared by tabs). | Add the 20-min sliding idle expiry; accept per-tab sessions (record as intentional). | Recommended answer accepted: "approved" | Aaron |
| 5 | **Legacy defect: re-sign-in keeps the previous user's session data** (probed: JSMITH sees PVADMIN's last client search). Keep or fix? | Fix: a successful sign-in replaces the whole PV session (classed *legacy defect*, legacy behaviour recorded in the harness). | Recommended answer accepted: "approved" | Aaron |
| 6 | **Request-validation rule.** The running PV (Mono) accepts `</` and `<?`; IIS/.NET 4.8 (the production runtime, `targetFramework 4.8`) rejects them. Which wins? | .NET 4.8 rule (`<` followed by a letter, `!`, `/`, `?`; or `&#`); the two Mono-only inputs are recorded as *legacy runtime artifact*. Alternative: match Mono exactly. | Recommended answer accepted: "approved" | Aaron |
| 7 | **Header identity.** The modern header shows a mock persona (Aaron Diamond / A. Nguyen). | When a PV session exists, the header shows `Logged in as: <USERNAME>` and `Log out` on every screen; with no session, today's persona stays (ungated screens unchanged in visual-diff). | Recommended answer accepted: "approved" | Aaron |

Assumptions (accepted with the plan approval, "approved", Aaron):
- A1 Disabled-account branch: no password is known for the disabled seed users, so the capture temporarily sets
  JSMITH `ACTIVE_FLG='N'` in the disposable `pvsql` container, captures, then resets the DB (`pv-down.sh` + `pv-up.sh`).
  Modern tests use the same override through a test `PvStore` seed.
- A2 Specs follow slice 001: `specs/002-auth/{spec,plan,tasks,retro}.md` are written after approval (spec = the FRs above).
- A3 Signed-in sign-in screen, Error screen and access-denied banner use the existing RBC design tokens (header blue
  `#005daa`, yellow `#ffd200`, Inter); copy is the legacy text verbatim.

## Approach
- `src/model/pv/users.ts`: `getUserByName(store, text)` (FR-002), `hashPassword(pwd)` (async Web Crypto SHA-1,
  FR-003), `isDangerousRequestValue(v)` (FR-008).
- `src/model/pv/session.ts`: `PvSession`, `readSession/writeSession/abandonSession(storage, now)` with validation and
  idle expiry (FR-010, FR-011); `requirePvPage`, `PV_PAGES`, `PV_LANDING` (FR-012…FR-015); `siteMaster(session)`
  (FR-020, FR-021).
- `src/model/login.ts`: `submitLogin(store, storage, {user, pwd}, now)` → `{ kind: 'error', message, userText } |
  { kind: 'fail' } (Error page) | { kind: 'ok', session, to }` (FR-004…FR-009, FR-050/051); `ERROR_MESSAGE` (FR-040).
- UI: `src/screens/SignIn.tsx`, `src/screens/PvError.tsx`; `App.tsx` routes `?screen=login|error`, runs the gate for
  gated screens before rendering, re-runs on `popstate`; header identity + Log out; access-denied banner; error
  boundary around gated screens. `data-testid` on every compared value. `src/data.ts` and `server/` untouched.
- Harness: `scripts/legacy-parity/capture-auth.mjs` (fetch, `pv-session.mjs`) → `fixtures/legacy/golden/auth.json`;
  `src/model/auth.parity.test.ts`; `scripts/legacy-parity/compare-auth.mjs` (Chrome, both apps, Login/nav/gate/Log
  out/Back flows); `compare-rendered.mjs` and `visual-diff.mjs` sign in on the modern side.
- Alternatives considered: server-side session/auth (rejected, epic answer 4); gating the whole app (Q1).

## Impacted components
| Component / file | Change |
|---|---|
| `src/model/pv/users.ts`, `session.ts` (new) + tests | Ports of `UserData`/procs, `BasePage`, `Site.Master` |
| `src/model/login.ts`, `src/model/auth.parity.test.ts` (new) | `Login.aspx`, `Error.aspx`; golden test |
| `src/model/pv/README.md` | How later slices gate a route |
| `src/App.tsx`, `src/types.ts`, `src/model/shell.ts` | Routes `login`/`error`, gate, header identity, nav visibility, banner |
| `src/screens/SignIn.tsx`, `PvError.tsx` (new) + render tests | Sign-in and error screens |
| `scripts/legacy-parity/capture-auth.mjs`, `compare-auth.mjs` (new); `compare-rendered.mjs`, `scripts/visual-diff.mjs` | Golden capture, side-by-side harness; sign in on modern side |
| `fixtures/legacy/golden/auth.json` (new) | Captured legacy outcomes (no passwords or hashes stored) |
| `package.json` | New test files in `test:unit` |
| `specs/002-auth/*`, `docs/aidlc/WP-102/*` | Spec/tasks/retro, plan, evidence |
| `server/`, `src/data.ts`, fixtures seed/archive | Unchanged |

## Risks and controls
- **Security.** Browser-side sign-in is not a security boundary (epic A2): anyone can edit `sessionStorage` or read
  the bundled seed. Controls: stated in code, README and PR; demo users only; the session stores no password or
  hash; `PWD_HASH` only compared, never logged/rendered; inputs rendered as React text (no
  `dangerouslySetInnerHTML`); tampered session JSON is rejected; no open redirect (no return URL honoured); no new
  dependencies. The golden fixture writes the real demo password as the placeholder `$PV_PWD` (capture reads it
  from the env), never the value or any hash. `secure-coding` scan.
- **Data handling.** Synthetic legacy demo data only; nothing leaves the browser; `sessionStorage` holds
  `UserId/UserName/Role/last activity`; `localStorage` (PvStore) holds last-login times. `data-handling` scan.
- **Compatibility.** Gating `portfolio` changes its first paint for signed-out users and the harnesses that open it
  (visual-diff, compare-rendered): updated to sign in; ungated screens unchanged (visual-diff vs base branch).
  Slice-001 parity tests unchanged.
- **Legacy quirks are requirements**: 20-char truncation, spaces-only trim, password-before-active order, ignored
  `ReturnUrl`, `err` value exact `1`, request validation, Error page text. Legacy defects only fixed per Q5.

## Test strategy
- Unit (`node --test`): one test per FR against `users.ts`, `session.ts`, `login.ts` with `SEED` + `memoryStorage`
  (incl. disabled-user override, tampered session, expiry boundary at 20 min, each role × each `PV_PAGES` entry).
- Golden parity: `auth.parity.test.ts` deep-equals every captured legacy outcome: ~25 login inputs (each FR-002…009
  case), 3 roles × 7 pages access matrix, nav + user label per role, `err` variants, Error page text, Log out,
  disabled account, last-login write.
- Screen render tests (`react-dom/server`): SignIn (error/disabled/kept user text), PvError, header identity, banner.
- End-to-end (local stack, `e2e-local-validation`): legacy PV :8080 and modern `vite preview` :4173 (+ API :3001,
  Postgres) side by side; `compare-auth.mjs` exits 0; `compare-rendered.mjs` green; recorded walkthrough legacy
  left / modern right: bad password, disabled, each role's nav, denied page → message, holdings gated, Log out, Back.
- Coverage target: changed lines ≥ 80 % (`.aidlc/config.yml`).

## Verification skills
- [ ] test-coverage
- [ ] secure-coding
- [ ] data-handling
- [ ] design-system (UI only)
- [ ] e2e-local-validation

## Tasks
- [x] 1. `specs/002-auth/` spec, plan, tasks (FRs above, answers to Q1–Q7).
- [x] 2. Golden capture `capture-auth.mjs` + `fixtures/legacy/golden/auth.json` (incl. A1 disabled override, last-login check).
- [x] 3. `users.ts` (lookup, hash, request validation) test-first.
- [x] 4. `session.ts` (session store, expiry, `requirePvPage`, `PV_PAGES`, `siteMaster`) test-first.
- [x] 5. `login.ts` (`submitLogin`, Error message, last-login write) test-first; `auth.parity.test.ts` green.
- [ ] 6. UI: sign-in + error screens, gate on `portfolio`, header identity + Log out, nav, banner, error boundary; render tests.
- [ ] 7. Harnesses: `compare-auth.mjs`; sign-in in `compare-rendered.mjs` and `visual-diff.mjs`; README for later slices.
- [ ] 8. Verification: typecheck, lint, build, tests, coverage gate, secure-coding, data-handling, design-system,
      e2e-local-validation (side-by-side compare + recorded walkthrough on the final commit), visual-diff vs base.
- [ ] 9. `retro.md`, `docs/aidlc/WP-102/evidence.md`, PR into `feature/WP-101-legacy-pv-migration` (not merged).

## Rollback
Revert the WP-102 merge commit on the integration branch: removes the gate, sign-in/error screens and harness
changes; the portfolio screen is open again. No schema or server change; stored `pv.session.v1` / last-login keys
are ignored by the previous build.

## Plan changes
| Date | Change | Reason | Re-approved by |
|---|---|---|---|
| 2026-12-08 | Golden capture found two more differences, recorded as D-7 (failed sign-in echoes the server-decoded User ID, legacy defect) and D-8 (`Request["err"]` also reads form/cookies, intentional) in `specs/002-auth/spec.md`. | Internal parity detail; no change to scope, interfaces, data handling or risk. | n/a (recorded) |
