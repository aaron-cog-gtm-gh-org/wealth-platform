# Spec 002: Auth — sign-in, session, role gating, navigation and log out

**Status:** in progress · **Ticket:** WP-102 (sub-ticket of WP-101) · **AIDLC plan:** [docs/aidlc/WP-102/plan.md](../../docs/aidlc/WP-102/plan.md)
**Legacy code:** `src/PV.Web/{Login.aspx(.cs),Error.aspx(.cs),Site.Master(.cs),App_Code/BasePage.cs,Web.config}`,
`src/PV.Data/UserData.cs`, `db/schema/02_procs.sql` (`usp_GetUserByName`, `usp_SetLastLogin`), `db/seed/01_APP_USER.sql`

## Summary

Every Portfolio Viewer (PV) page except `Login.aspx` and `Error.aspx` requires a signed-in user; some pages
also require a role. The modern app reproduces the same decisions in the browser for the screens migrated from PV
(today the `portfolio` holdings screen), and gives later slices one call to gate their screen. Sign-in is a
functional port, not a security boundary (WP-101 plan, A2). Data and decisions must match legacy exactly; visuals
may differ. Legacy quirks are requirements unless marked otherwise.

## User stories

- **US1 (P1)** As a PV user I sign in with my user ID and password and land on the PV start screen.
- **US2 (P1)** I see who I am signed in as, the PV pages my role may open, and I can log out.
- **US3 (P1)** A screen I may not open sends me back with "You do not have access to that page."; signed out, any
  PV screen sends me to sign-in.

## Functional requirements

### Sign-in (`Login.aspx`, `UserData`, `usp_GetUserByName`)

- **FR-001** Sign-in screen (`?screen=login`): `User ID`, `Password` (masked), `Log In`. Open to everyone, also
  when signed in (legacy `Login.aspx` does not inherit `BasePage`).
- **FR-002** Lookup: first 20 characters of the user text (`@Username VARCHAR(20)`), leading/trailing **spaces
  only** removed, upper-cased, equal to `APP_USER.USERNAME` (CI_AS; `=`, not `LIKE`).
- **FR-003** Password: SHA-1 of the UTF-8 bytes of the password, upper hex, compared case-insensitively with
  `PWD_HASH`. The password is not trimmed.
- **FR-004** No user, or wrong password → `Invalid user ID or password.`; user text kept, password cleared, session
  unchanged.
- **FR-005** Right password and `ACTIVE_FLG` ≠ `Y` → `Your account has been disabled. Please contact Support (ext. 4417).`
  Password is checked first: a wrong password for a disabled user gives FR-004.
- **FR-006** Success → session `{UserId: USER_ID, UserName: USERNAME, Role: ROLE_CD}`, last login written (FR-050),
  go to the PV landing screen. A requested target (`ReturnUrl`) is never used.
- **FR-007** A successful sign-in replaces the whole PV session, including values stored by PV screens
  (Q5: legacy keeps them — *legacy defect*).
- **FR-008** ASP.NET request validation (.NET 4.8, Q6): either value containing `<` followed by a letter, `!`, `/`
  or `?`, or `&#`, or a character the browser cannot send in windows-1252 (Chrome posts it as `&#N;`), goes to the
  Error screen without lookup or session change.
- **FR-009** Other characters are passed through as typed; non-ASCII windows-1252 characters never match a user or
  the password (all seed values are ASCII), as in legacy.

### Session and gate (`BasePage`, `Web.config`)

- **FR-010** Session in `sessionStorage` key `pv.session.v1`: `UserId`, `UserName`, `Role`, last activity, and the
  per-session values of PV screens (`items`). Malformed or tampered JSON counts as no session.
- **FR-011** 20-minute sliding idle expiry (InProc default), refreshed by each gated screen open (Q4).
- **FR-012** `requirePvPage(page, session)`: no session → sign-in (no return target); `RequiredRoles` set and
  `Role` not in it (exact, case-sensitive) → landing screen with `err=1`; else allowed.
- **FR-013** `PV_PAGES` keeps the legacy `RequiredRoles`: ClientSearch, ClientSummary, Holdings, Settlements — none;
  PositionCheck, MessageBrowser — `OPS`, `ADMIN`; Admin — `ADMIN`. `PV_SCREENS` maps a modern screen to its page
  (`portfolio` → Holdings).
- **FR-014** `You do not have access to that page.` on the landing screen when `Request["err"]` is exactly `1`:
  query key case-insensitive, URL-decoded, repeated keys joined with `,`.
- **FR-015** The gate runs on load, on in-app navigation and on Back/Forward.

### Site.Master

- **FR-020** Signed in: `Logged in as: <UserName>` and `Log out` in the header on every screen (Q7).
- **FR-021** PV nav: `Client Search` always; `Position Check`, `Message Browser` for `OPS`/`ADMIN`; `Admin` for
  `ADMIN`. Each entry renders once its screen is migrated (Q3); the model returns all four.
- **FR-022** Log out removes the whole PV session and opens sign-in.

### Error page

- **FR-040** Error screen (`?screen=error`), open without a session:
  `An error has occurred. Please contact Support (ext. 4417).` (`SupportExt` 4417). Shown for FR-008 and for an
  exception while rendering the app (`customErrors`).

### Last login

- **FR-050** `PvStore.setLastLogin(USER_ID, now)` on success only (`usp_SetLastLogin`, `now` = `GETDATE()`).
- **FR-051** Failed and rejected sign-ins write nothing.

## Discrepancies accepted with the plan

| # | Legacy | Modern | Class |
|---|---|---|---|
| D-1 | Landing after sign-in / `err=1` is `ClientSearch.aspx` | `portfolio` until WP-103 (Q2) | intentional (pending slice) |
| D-2 | Nav shows Client Search, Position Check, Message Browser, Admin by role | Model exact; links render when the screen exists (Q3) | intentional (pending slice) |
| D-3 | Session cookie shared by tabs, ends after 20 min idle | Per-tab `sessionStorage`, 20 min idle (Q4) | intentional |
| D-4 | Re-sign-in keeps the previous user's session values | Session replaced (Q5) | legacy defect |
| D-5 | Mono runtime accepts `</`, `<?` | .NET 4.8 rule rejects them (Q6) | legacy defect (runtime artifact) |
| D-6 | Anonymous request → `Login.aspx?ReturnUrl=…` | `?screen=login` (ReturnUrl unused by legacy sign-in) | intentional |
| D-7 | After a failed sign-in the User ID box shows the value as the server decoded it (non-ASCII → `U+FFFD`, Login.aspx has no charset) | The box keeps what was typed; lookup and hash use the server-decoded value, so outcomes match | legacy defect |
| D-8 | `Request["err"]` also reads form fields and cookies named `err` | Only the query string (nothing in the app sets an `err` form field or cookie) | intentional |
