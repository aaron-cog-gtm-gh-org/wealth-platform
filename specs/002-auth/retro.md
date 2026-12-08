# Retro 002: Auth (Login, BasePage, Site.Master, Error) → PV gate

Spec: [spec.md](spec.md) · Plan: [plan.md](plan.md) · Tasks: [tasks.md](tasks.md) · Evidence: [../../docs/aidlc/WP-102/evidence.md](../../docs/aidlc/WP-102/evidence.md)

## Outcome

| Check | Scope | Result |
|---|---|---|
| Unit + render tests (`npm run test:unit`) | `users.ts`, `session.ts`, `login.ts`, screens, capture tooling | 102 pass |
| Golden parity (`src/model/auth.parity.test.ts`) | `fixtures/legacy/golden/auth.json` captured from the running legacy PV | identical |
| Side by side in Chrome (`compare-auth.mjs`) | 49 sign-in inputs + role/header/nav/`err`/log out/Error | 90 checks: 87 identical, 3 classified (D-5), 0 differences |
| Slice-001 regression (`compare-rendered.mjs`, signed in) | 10 accounts, 287 pages, 2,799 rows | 0 differences |
| Recorded walkthrough, legacy left / modern right | 8 journeys | 8/8 pass |

## Discrepancies and classes

| # | Difference | Class |
|---|---|---|
| D-1 | Landing after sign-in / `err=1` is `portfolio`, not `ClientSearch.aspx` (until WP-103) | intentional |
| D-2 | Nav links for unmigrated screens are modelled and tested but not rendered | intentional |
| D-3 | Per-tab `sessionStorage` instead of a shared cookie (same 20-min idle) | intentional |
| D-4 | Re-sign-in keeps the previous user's session values | legacy defect (modern replaces the session) |
| D-5 | Mono accepts `</`, `<?`; .NET 4.8 rule rejects them (the 3 classified compare-auth cases) | legacy defect (runtime artifact) |
| D-6 | `?screen=login` instead of `Login.aspx?ReturnUrl=…` (legacy never honours ReturnUrl) | intentional |
| D-7 | Failed sign-in echoes the server-decoded User ID (`U+FFFD` for non-ASCII) | legacy defect |
| D-8 | `Request["err"]` also reads form/cookie values; modern reads only the query string | intentional |
| — | Holdings Back button: legacy dropdown disagrees with the grid (from slice 001) | legacy defect |
| — | Muted chrome text below AA contrast on sign-in/Error (axe), raised to `.72` | port bug fixed |

No data discrepancy was found: messages, user names, roles, access decisions, nav entries and last-login writes
matched the golden capture on every case.

## Legacy quirks worth knowing for later slices

- `usp_GetUserByName` takes `VARCHAR(20)`: input is cut at 20 characters before `UPPER(LTRIM(RTRIM()))`, which trims
  ASCII spaces only (tab and NBSP are not trimmed).
- Password is compared before `ACTIVE_FLAG`, so a disabled user with a wrong password sees "Invalid user ID or
  password."; only the exact flag `Y` is active.
- `RequiredRoles` checks are exact and case-sensitive; `err` is access-denied only when the decoded value is exactly
  `1` (key name case-insensitive; `01` and repeated `err` are not).
- Login.aspx has no charset, so non-ASCII input is decoded as Windows-1252 bytes read as UTF-8; the port reproduces
  that for lookup and hash (`serverReceived`).

## What was easy / hard

- **Easy**: the role matrix and messages are tiny and fully observable; the golden capture covered every branch.
- **Easy**: `PvStore.setLastLogin` with an explicit `now` made the last-login write deterministic in tests.
- **Hard**: request validation and request decoding differ between Mono (local legacy) and .NET 4.8 (production);
  each difference needed a capture and a classification.
- **Hard**: gating `portfolio` broke every harness that opened it signed out; `pvSignIn` in `visual-diff.mjs` and
  sign-in in `compare-rendered.mjs` fixed that. Later slices get this for free.
- **Hard**: the changed-line coverage gate counts harness scripts; `capture-auth.mjs` had to become injectable
  (fake legacy server test) to keep the gate above 80%.

## For the next slices

Add the screen to `PV_SCREENS` with its legacy page name (roles come from `PV_PAGES`), use
`getSessionItem`/`setSessionItem` for legacy `Session[...]` values, and switch `PV_LANDING` to Client Search in
WP-103 (removes D-1, and renders the D-2 nav links as screens arrive). See `src/model/pv/README.md`.
