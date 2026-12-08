# Retro 007: Admin.aspx (archive stats, reload, users) → admin screen

Spec: [spec.md](spec.md) · Plan: [plan.md](plan.md) · Tasks: [tasks.md](tasks.md)

## Outcome

| Check | Scope | Result |
|---|---|---|
| Unit tests (`src/model/admin.test.ts`) | counts, broken MT535 + MT54x, file filter, formats, not loaded, Reload, user order, Last Login | 8 pass |
| Golden parity (`src/model/admin.parity.test.ts`) | baseline `admin`, `role-admin-admin`; 4 `capture-admin.mjs` pages (GET, Reload, GET after, after a sign-in) | identical (volatile fields by format) |
| Full archive | 3,073 MT535 + 2,971 MT54x fixture files | 3073 / 2971 / 3073 / 2971 / 0, as legacy |
| Side by side in Chrome (`compare-admin.mjs`) | legacy :8080 vs modern `vite preview`: first GET, confirm text, Reload, Cancel, GET after, navigation, Back | 10 checks, 0 differences |
| `typecheck`, `lint`, `build`, `test:unit` (207 tests) | repo | pass |
| `visual-diff` | all 48 cases vs. the base branch | every case +1,588 to +1,886 px: the new "Admin" nav row shifts the Client portal group down; nothing else changes |

## Discrepancies and decisions

1. **Archive Root (expected).** Legacy shows its absolute path (`/home/ubuntu/pv-run/archive`); modern shows the
   fixture root `fixtures/legacy/archive`. Both end in `archive` (spec US1); compared from there on.
2. **Reload scope (decision).** Reload rebuilds the admin index from `virtual:pv-archive`. Legacy's
   `ArchiveIndex.Reload` also swaps the index Holdings and Settlements read; the modern custody (Phase 1) and
   settlements (003) caches are outside this slice's files and the static archive cannot change without a
   rebuild, so they are left alone. `InstrumentData.ResetCache` has no modern counterpart (names are static seed).
   If live archive refresh is ever wanted, a shared `resetPvCaches()` belongs to the cache owners.
3. **Last Login (until 006).** The seed has no `LAST_LOGIN_DT` and nothing signs in yet, so Last Login is blank
   for everyone (legacy shows PVADMIN's own sign-in). `listUsers` takes a `lastLogin(userId)` source; 006 passes
   `PvStore.lastLogin`. The golden replays the captured times through that seam and matches to the minute.
4. **Message lifetime (equivalent).** Legacy clears `Archive reloaded.` on the next GET; modern keeps
   `UiState.adminMsg` until the next navigation or Back/Forward.
5. **Not ported (by spec).** No `ADMIN` role gate (006) and no user add/edit/disable/reset (legacy has none;
   spec Assumptions: a separate `008` if wanted).
6. **`WebUtil.FmtDt`.** The two admin date formats are local in `admin.ts`; they move to 002's
   `src/model/pv/webutil.ts` when that lands.
7. **Load Time.** Modern builds the index in the browser (~100–150 ms vs. ~950 ms in legacy Mono); compared by
   format only (phase2 D4). The index is built only when the admin screen renders.
8. **Narrow pane (fixed).** The recorded walkthrough found the Archive card unreadable at 445 CSS px (fixed label
   column left a 14 px value track, one digit per line). Each stat row now wraps its value under the label when
   the card is narrower than label + 140 px.
