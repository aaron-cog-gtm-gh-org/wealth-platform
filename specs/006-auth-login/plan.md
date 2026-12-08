# Plan 006: Login.aspx + APP_USER → session, auth and role gating

Spec: [spec.md](spec.md) · Tasks: [tasks.md](tasks.md) · Retro: [retro.md](retro.md) ·
Shared decisions: [../phase2-architecture.md](../phase2-architecture.md)

## Technical context

- Modern: React 18 + TypeScript + Vite. `APP_USER` comes from the static seed (`src/model/pv/seed.ts`, phase2 D2);
  no API, no `server/` change (D1). Lands last (D7) on `devin/1796707400-phase2-integration` (002–005, 007).
- Legacy: `Login.aspx(.cs)`, `PV.Data/UserData` (`GetUserByName`, `HashPassword`, `SetLastLogin`),
  `db/schema/02_procs.sql` `usp_GetUserByName` (`@username VARCHAR(20)`, `UPPER(LTRIM(RTRIM(@username)))`),
  `App_Code/BasePage.cs` (`RequiredRoles`, `OnInit` redirects), `Site.Master(.cs)` (nav visibility, `lnkLogout`),
  `Web.config` (Forms auth, `loginUrl="Login.aspx"`). Run with the pv-migration `pv-up.sh` (:8080).
- Constitution: `.specify/memory/constitution.md` is the unfilled template, so the gates are phase2 D8 and the
  `migrate-slice` definition of done.

## Decisions

### D1. Files (phase2 D6 ownership)

| File | What |
|---|---|
| `src/model/pv/auth.ts` (new) | `normalizeUserName`, `getUserByName`, `hashPassword`, `login` (decision order, messages), `REQUIRED_ROLES`, `canOpen`, `SIGNED_IN_LANDING`, `DENIED_SEARCH` |
| `src/model/pv/session.ts` (Stage A, 006 replaces `currentSession`) | `createSessionStore(storage)` over `sessionStorage` key `pv.session.v1`; `currentSession`, `startSession`, `endSession` |
| `src/model/pv/store.ts` (004, 006 adds `lastLogin`) | `PvStore.lastLogin(userId)` / `setLastLogin(userId, now)`, persisted beside `reconNotes` in `pv.store.v1`; `sqlDateTimeSec` |
| `src/model/adminSource.ts` (007) | `adminUsers()` passes `browserStore()` as the `LastLoginSource` 007 left |
| `src/screens/Login.tsx` (new) | the sign-in card (`txtUser`, `txtPwd`, Log In, `lblErr`) |
| `src/App.tsx` | sign-in gate, gate on every navigation / URL / popstate, sign in → c360, Log out |
| `src/model/shell.ts`, `src/model/index.ts` (appended) | nav filtered by `canOpen`; user name, role and `logout` from the session |
| `src/model/screens.ts` (appended) | recon `UPDATED_BY` from the nullable session |
| `package.json` (appended) | two test files in `test:unit` |
| `src/model/pv/positionCheck*.test.ts` (004) | the Stage A default session is gone; the harness user is a constant `PVADMIN` |
| `scripts/legacy-parity/capture-login.mjs`, `compare-login.mjs`, `modern-sign-in.mjs`; `fixtures/legacy/golden/login.json` | extra goldens, side-by-side harness, sign-in helper for every other `compare-*.mjs` |

### D2. Port (FR-001)

- `normalizeUserName`: the typed id is bound to `VARCHAR(20)` (truncated to 20 characters), then `LTRIM/RTRIM`
  (spaces only: a tab does not match) and `UPPER`. Exact match on `USERNAME`; no wildcard semantics.
- `hashPassword`: Web Crypto `SHA-1` over UTF-8, upper-case hex (`BitConverter.ToString(...).Replace("-", "")`).
  The password is not trimmed and is case-sensitive.
- Decision order as `btnLogin_Click`: no user, or `!hash.Equals(PWD_HASH, OrdinalIgnoreCase)` → `Invalid user ID
  or password.`; then `ACTIVE_FLG != "Y"` (ordinal: `y` is disabled) → `Your account has been disabled. Please
  contact Support (ext. 4417).`; else `SetLastLogin(USER_ID)`, session `UserId`/`UserName`/`Role`, redirect to
  Client Search. `ReturnUrl` is ignored (legacy never reads it): sign-in always lands on `?screen=c360`.
- Blank fields reach the same branches (no validators on `Login.aspx`): both blank → invalid.

### D3. Session (FR-002)

- `PvSession { userId, userName, role }` in `sessionStorage['pv.session.v1']`: survives reload, gone with the tab,
  as the ASP.NET session cookie. Malformed or partial JSON reads as no session.
- Log out = `FormsAuthentication.SignOut()` + `Session.Abandon()`: `sessionStorage.clear()`, which also drops
  002's `pv.LastClientSearch` (legacy keeps `LastClientSearch` in the same session). `PvStore` (localStorage)
  is untouched, as the DB is.
- Kept outside `UiState` (phase2 D6).

### D4. Role gates and shell (FR-003, FR-004)

- `REQUIRED_ROLES`: `recon` (PositionCheck) and `messages` (MessageBrowser) = `OPS`, `ADMIN`; `admin` = `ADMIN`.
  Every other screen needs only a session (BasePage with no `RequiredRoles`). Roles compared ordinally.
- No session → the sign-in card replaces the legacy-viewer app for every screen and every URL (legacy redirects to
  `Login.aspx?ReturnUrl=…`; the modern gate keeps the URL but ignores it after sign-in, like legacy).
- Signed in without the role → `?screen=c360&err=1`, so 002's client search shows `You do not have access to that
  page.` (on URL load, nav click and Back/Forward).
- Nav shows only screens `canOpen` allows (Site.Master hides `navCheck`/`navBrowser` for ADVISER, `navAdmin` for
  non-ADMIN); empty groups are dropped. The shell shows `userName`, the role label and Log out.
- `?cid=` client home (002) is unchanged: it reads `cid` after the gate.
- Scope: the gate wraps `LegacyApp` (every `SCREENS` entry). `?screen=workspace` is the separate Wealth workspace
  (`src/workspace`, Phase 1 connected workflows over the API), not a migrated PV page, and is not gated here.

### D5. Not reproduced, by design

- Legacy serves `Login.aspx` to an already signed-in user (and a new sign-in replaces the session). The modern
  sign-in card exists only while signed out; to switch user, Log out first.
- No lockout, password change, user creation (legacy has none).

### D6. Security (FR-006)

Browser-side hash checking is a **parity/demo mechanism only**: the seed `PWD_HASH` values (unsalted SHA-1) ship in
the bundle and `sessionStorage` can be edited, so this is not a security boundary. Production must move sign-in
server-side (or to SSO) with salted, slow hashes and a server-issued session; `login()`/`canOpen()` are the seams
to replace. Repeated for the Stage C report in `retro.md`.

## Validation

- `src/model/pv/auth.test.ts`: hash, normalisation, all six seed users × right/wrong/upper-cased passwords and
  padded ids, blank fields, the disabled branch with a test hash, last login, store serialisation, session store
  with a storage double, the role matrix (3 roles + no session × every screen), shell nav per role.
- `src/model/auth.parity.test.ts`: all 22 slice-006 baseline cases, and the 17 `capture-login.mjs` cases
  (temporary DB users 9901–9903 with a known password give the disabled branch a live capture; they are removed
  after capture). Inactive seed users' passwords stay unknown and are not guessed.
- `scripts/legacy-parity/compare-login.mjs`: both apps in Chrome. Every other `compare-*.mjs` signs in to the
  modern app through the gate (`modern-sign-in.mjs`) and is re-run.
- `npm run typecheck`, `lint`, `build`, `test:unit`.
