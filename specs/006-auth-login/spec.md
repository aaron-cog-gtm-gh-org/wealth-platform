# Feature Specification: Login, session and role gating

**Feature Branch**: `006-auth-login`
**Created**: 2026-12-08
**Status**: Draft
**Input**: Migrate legacy `Login.aspx` + `APP_USER`, `BasePage` role gate and `Site.Master` user/nav/log-out to a
sign-in gate and session in the modern shell (`src/screens/Login.tsx`, `src/App.tsx`, `src/model/shell.ts`).
**Shared decisions**: `specs/phase2-architecture.md` (D1 auth is a parity port, not a security boundary).
**Lands last** (D7): replaces `currentSession()` (`src/model/pv/session.ts`) and gates the screens of 002–005, 007.

## Legacy behaviour (source of truth)

- `UserData.GetUserByName` → `usp_GetUserByName`: `USERNAME = UPPER(LTRIM(RTRIM(@Username)))` (user id is
  case-insensitive and trimmed). Password: `FormsAuthentication.HashPasswordForStoringInConfigFile(pwd, "SHA1")`
  (UTF-8 SHA-1, upper-hex) compared to `PWD_HASH` ignoring case. Password is case-sensitive and not trimmed.
- Unknown user or wrong password → `Invalid user ID or password.` Checked **before** active status.
- Correct password and `ACTIVE_FLG ≠ 'Y'` → `Your account has been disabled. Please contact Support (ext. 4417).`
  (`SupportExt` in `Web.config`).
- Success: session `UserId`, `UserName` (`USERNAME` as stored, upper case), `Role` (`ROLE_CD`);
  `usp_SetLastLogin` sets `LAST_LOGIN_DT = now`; redirect to `ClientSearch.aspx` (any `ReturnUrl` ignored).
- Every page except Login: no session → `Login.aspx` (forms auth adds `?ReturnUrl=`). `RequiredRoles` not
  containing the role → `ClientSearch.aspx?err=1` → `You do not have access to that page.` Gates: PositionCheck,
  MessageBrowser `OPS`/`ADMIN`; Admin `ADMIN`; others any signed-in user.
- Master page: user name shown; nav Client Search always; Position Check + Message Browser for `OPS`/`ADMIN`;
  Admin for `ADMIN`; Log out clears the session and returns to Login.

## User Scenarios & Testing

### User Story 1 - Sign in (Priority: P1)

**Independent Test**: `login(user, pwd, seed, store, now)` vs. every `login-*` baseline case and a unit table of
all six seed users × {right, wrong, upper-cased} password.

**Acceptance Scenarios**:
1. **Given** `PVADMIN` / `portfolio1` (also `jsmith`, ` lbrennan `), **Then** the same outcome as legacy
   `Login.aspx`: signed in as the upper-case user, landed on client search (`c360`).
2. **Given** a wrong password, `PORTFOLIO1`, unknown user `NOBODY` or blank fields, **Then**
   `Invalid user ID or password.`
3. **Given** an inactive user (`RMCKAY`, `DHOLT`, `TGARNER`) with a wrong password, **Then**
   `Invalid user ID or password.`; **with** the correct password, **Then** the disabled message with ext. 4417.
   The seed passwords of inactive users are unknown: the disabled branch is verified by a unit test with a test
   hash and, for Stage C, by a temporary legacy DB user created and removed by the harness — not by guessing.
4. **Given** a successful sign-in, **Then** the user's Last Login (007) shows the sign-in time.

### User Story 2 - Role gating and navigation (Priority: P1)

**Acceptance Scenarios**:
1. **Given** ADVISER `JSMITH`, **When** opening `recon`, `messages` or `admin` (link or URL), **Then** the user is
   returned to client search with `You do not have access to that page.`, as legacy
   `ClientSearch.aspx?err=1`; the nav shows only adviser screens.
2. **Given** OPS `LBRENNAN`, **Then** `recon` and `messages` open; `admin` is denied.
3. **Given** ADMIN `PVADMIN`, **Then** every screen opens; nav shows all.
4. **Given** no session, **When** any PV screen or deep link opens, **Then** the sign-in gate is shown.

### User Story 3 - Sign out (Priority: P2)

1. **Given** a signed-in user, **When** Log out, **Then** the session is cleared and the sign-in gate is shown; a
   PV deep link then shows the gate again, as legacy.

### Edge Cases

- User id with spaces or lower case is accepted; password with trailing space is a different password.
- Hash comparison is case-insensitive (seed hashes are upper-hex).
- The session survives a page reload (`sessionStorage`) and ends when the tab closes, like the legacy non-persistent
  forms cookie; no idle timeout is ported.
- Signing in from a deep link lands on client search, not the deep link (legacy ignores `ReturnUrl`).
- Non-PV modern screens (if any are outside the Phase 2 map) keep their current behaviour.

## Requirements

### Functional Requirements

- **FR-001**: Port `GetUserByName`, `HashPassword` (Web Crypto SHA-1, upper-hex) and the login decision order to
  `src/model/pv/auth.ts`; messages exactly as legacy.
- **FR-002**: `currentSession()` returns the signed-in `PvSession` (from `sessionStorage`) or none.
- **FR-003**: `canOpen(screen, role)` with the legacy gates; denied → c360 with the access message.
- **FR-004**: Shell shows the user name and Log out; nav visibility by role (D5).
- **FR-005**: `PvStore.setLastLogin` on success (D1).
- **FR-006**: Document in `plan.md` and the Stage C report that client-side hash checking is for parity only;
  production needs server-side auth/SSO before real use.

### Key Entities

- **AppUser** (`APP_USER`): id, username, hash, full name, role, active flag, last login.
- **PvSession**: userId, userName, role.

## Success Criteria

- **SC-001**: 100% of `login-*`, `role-*`, `unauth-*`, `logout` baseline cases match legacy.
- **SC-002**: Every slice's screens are reachable exactly for the roles legacy allows (matrix test 3 roles ×
  all PV screens).

## Assumptions

- No password change, lockout, or user creation exists in legacy; none is added.
