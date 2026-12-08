# Retro 006: Login.aspx + APP_USER → session, auth and role gating

Spec: [spec.md](spec.md) · Plan: [plan.md](plan.md) · Tasks: [tasks.md](tasks.md)

## Outcome

| Check | Scope | Result |
|---|---|---|
| Unit tests (`src/model/pv/auth.test.ts`) | hash, user-id normalisation, 6 seed users × right/wrong/upper-cased passwords × 3 id forms, blank fields, disabled branch (test hash), last login, `PvStore` serialisation, session store (storage double), role matrix 3 roles + none × 11 screens, shell nav per role | 9 pass |
| Golden parity (`src/model/auth.parity.test.ts`) | all 22 slice-006 baseline cases (`login-*`, `role-*`, `unauth-*`, `logout`) | 22 / 22, 0 mismatches |
| Extra goldens (`capture-login.mjs` → `login.json`) | 17 cases: VARCHAR(20) truncation, tab, wildcards, password spaces/case, blanks, disabled (right/wrong password, `y` flag) and lower-case hash via temporary users 9901–9903, `ReturnUrl`, last-login write | 16 replayed, 0 mismatches; 1 not reproduced by design (below) |
| Side by side in Chrome (`compare-login.mjs`) | legacy :8080 vs modern `vite preview`: sign-in page, 13 failed sign-ins, 5 id forms × (deep link, sign in, 4 pages by URL, `err=1`, reload, Log out, 4 deep links after, Back), OPS nav clicks, Admin Last Login after a JSMITH sign-in | 95 checks, 0 differences |
| Other slices' harnesses, now signing in through the gate | `compare-clients-rendered` 341 checks, `compare-rendered` 287 pages, `compare-position-check` 298 checks, `compare-messages-rendered` 44 pages, `compare-admin` 11 checks, `compare-settlements` 734 checks | 0 differences each |
| `typecheck`, `lint`, `build`, `test:unit` (448 tests) | repo | pass |

## Discrepancies and decisions

1. **Disabled branch (spec).** The inactive seed users' (RMCKAY, DHOLT, TGARNER) passwords are unknown and were not
   guessed; with `portfolio1` they get `Invalid user ID or password.`, as legacy (hash checked first). The disabled
   message was captured live with temporary DB users 9901–9903 whose password is known (inserted and deleted by
   `capture-login.mjs`), and is unit-tested with a test hash.
2. **Signed-in user on the sign-in page (by design).** Legacy still serves `Login.aspx` to a signed-in user; the
   modern sign-in card exists only while signed out. Log out first to switch user (plan D5).
3. **`ReturnUrl` (parity).** Ignored after sign-in, as legacy: always Client Search. The modern gate keeps the deep
   link in the address bar while signed out instead of rewriting it to `Login.aspx?ReturnUrl=…`.
4. **Log out clears all of `sessionStorage` (parity).** `Session.Abandon()` also drops 002's last client search.
5. **Last Login clock.** Modern writes the browser's local time to the second (`yyyy-MM-dd HH:mm:ss`, the stored
   `DATETIME`); legacy writes the SQL Server clock. Same display format; per browser (localStorage), not shared.
6. **Other slices' harnesses.** The Stage A default session is gone, so the `compare-*.mjs` scripts sign in through
   the gate (`modern-sign-in.mjs`, one line each), `compare-admin` expects PVADMIN's own Last Login and clicks nav by
   `data-testid` (the role label "Administrator" matched `text=Admin`), and the two `positionCheck` tests use a
   constant harness user. `visual-diff` pre-seeds a PVADMIN session.
7. **Wealth workspace not gated (scope).** `?screen=workspace` is the separate Phase 1 workspace app, not a
   migrated PV screen; it stays reachable signed out. Gating it belongs to the production auth follow-up.
8. **Back after Log out (fixed).** The recorded run found that Chrome's back/forward cache could restore the
   signed-in admin page after Log out. `pageshow` (persisted) and `popstate` now re-read the session and the gate.
9. **Login card style.** Modern shell styling (same fields, button text and messages), not a pixel copy of the
   legacy page.

## Security note for the Stage C report (FR-006)

Browser-side password checking is a parity/demo mechanism only. The unsalted SHA-1 `PWD_HASH` values ship in the
bundle and the session lives in editable `sessionStorage`, so neither sign-in nor the role gates are a security
boundary. Before production: server-side sign-in or SSO, salted slow hashes, a server-issued session, and the role
check enforced on the server for every PV read and write. `login()` and `canOpen()` are the seams to replace.
