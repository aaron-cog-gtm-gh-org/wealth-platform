# Plan 007: Admin.aspx (archive stats, reload, users) → admin screen

Spec: [spec.md](spec.md) · Tasks: [tasks.md](tasks.md) · Retro: [retro.md](retro.md) ·
Shared decisions: [../phase2-architecture.md](../phase2-architecture.md)

## Technical context

- Modern: React 18 + TypeScript + Vite. PV data comes from static fixtures only (phase2 D1–D3): the full archive
  through `virtual:pv-archive`, `APP_USER` through `src/model/pv/seed.ts`. No API, no `server/` change.
- Legacy: `Admin.aspx(.cs)`, `PV.Core/ArchiveIndex` (`Build`, `Reload`, counters, `LoadedAt`, `LoadMs`),
  `PV.Data/UserData.GetAllUsers`, `InstrumentData.ResetCache`, `WebUtil.FmtDt`.
  Run with `plugins/pv-migration/skills/legacy-portfolio-viewer/pv-up.sh` (:8080, `PVADMIN`).
- Stacked on slice 003: MT54x counts reuse `src/model/pv/mt54x.ts` (`buildConfirmIndex`), MT535 counts reuse
  Phase 1 `buildArchiveIndex` (`src/model/mt535.ts`). Nothing is re-ported.
- Constitution: `.specify/memory/constitution.md` is the unfilled template, so the gates are phase2-architecture D8
  and the `migrate-slice` definition of done.

## Decisions

### D1. Files (phase2 D6 ownership)

| File | What |
|---|---|
| `src/model/pv/archive.ts` | `ArchiveIndex.Build` as the admin page sees it: `buildPvArchiveIndex(files, root, clock)` over both folders, `archiveStats` |
| `src/model/pv/users.ts` | `UserData.GetAllUsers` as spec FR-003 `listUsers(rows, lastLogin)`, ordered by USERNAME; read only |
| `src/model/admin.ts` | `Admin.aspx` as pure functions: `buildAdminPage`, `fmtLoaded`, `fmtLastLogin`, message/confirm constants |
| `src/model/adminSource.ts` | browser binding: cached index over `virtual:pv-archive`, `reloadAdminIndex`, seed users |
| `src/screens/Admin.tsx` | the new `admin` screen (Archive card + Reload, Users grid) |
| `src/model/screens.ts`, `src/types.ts`, `src/model/shell.ts`, `package.json` (shared, appended) | `admin` view model thunk; `'admin'` in `SCREENS`, `UiState.adminMsg`; Operations nav + META/EMPTY/ERR; two test files in `test:unit` |
| `src/App.tsx` | renders `Admin`; clears `adminMsg` on navigation / popstate |
| `scripts/legacy-parity/capture-admin.mjs`, `compare-admin.mjs`; `fixtures/legacy/golden/admin.json` | golden capture and side-by-side harness |

`PvStore` (004) is not touched. `listUsers` takes a `LastLoginSource` (`lastLogin(userId)`), which is the
method 006 adds to `PvStore`; until then the seed has no `LAST_LOGIN_DT`, so Last Login is blank.
`WebUtil.FmtDt` would belong in 002's `src/model/pv/webutil.ts` (not on this branch); the two admin formats are
local in `admin.ts` until 002 lands.

### D2. Port

- `buildPvArchiveIndex`: `mt535Count` = `*.txt` directly in `mt535/`; `mt54xCount` = files in `mt54x/<day>/`;
  each file parsed independently, a parse exception counts in `parseErrors` (sum of both folders) and the file is
  skipped. `statements` = sum over every account/date list (resends count separately), `confirmations` = sum over
  every day folder (CANC files included), as `BindStats`.
- Clock injected (`PvClock { now, ms }`): `loadedAt` = end of the build, `loadMs` = whole milliseconds.
- `fmtLoaded` = `dd/MM/yyyy HH:mm:ss` local time; Load Time = `<n> ms`; no index → `Archive not loaded.`, blank stats.
- `listUsers`: `ORDER BY USERNAME` ordinal (usernames are upper case, so SQL Server's order), all
  six seeded users; Last Login `dd/MM/yyyy HH:mm`, blank when null. Active as stored (`Y`/`N`).
- Reload = `ArchiveIndex.Reload`: rebuild the admin index (MT535 + MT54x) from the archive, new `LoadedAt`/`LoadMs`, message
  `Archive reloaded.`. `InstrumentData.ResetCache` has no modern counterpart: instrument names are the static
  seed (`INSTRUMENT_NAMES`, settlements `names`), so there is no cache to reset.
  The custody (Phase 1) and settlements (003) caches are not rebuilt: they are outside this slice's files and the static archive cannot change without a rebuild, so a
  rebuilt index would be identical (retro, decision 2).

### D3. View model and screen

| Legacy | `AdminPage` | `data-testid` |
|---|---|---|
| `lblRoot` … `lblMs` | `root`, `mt535`, `mt54x`, `statements`, `confirmations`, `parseErrors`, `loaded`, `loadTime` | `admin-root`, `admin-mt535`, `admin-mt54x`, `admin-statements`, `admin-confirmations`, `admin-parse-errors`, `admin-loaded`, `admin-load-time` |
| `btnReload` (+ `confirm('Reload the archive index?')`) | `onReload` | `admin-reload` |
| `lblMsg` | `message` | `admin-message` |
| `gvUsers` (User ID, Name, Role, Active, Last Login) | `users[]` | `admin-user-row` › `admin-user-id`, `-name`, `-role`, `-active`, `-last-login` |

- `?screen=admin`, Operations nav "Admin", ops user chrome (no client context bar).
- `UiState.adminMsg` holds `Archive reloaded.` until the next navigation (legacy: the next GET clears lblMsg).
- `m.admin` is a thunk so the ~6,000-file index is only built when the admin screen renders.
- Archive Root shows the fixture root `fixtures/legacy/archive` (legacy shows its absolute path).
- No role gate (006) and no user maintenance (legacy has none).

## Validation strategy

1. Unit tests per FR (`src/model/admin.test.ts`): counts with resends/CANCs and injected clock, broken MT535 +
   broken MT54x → parse errors without throwing, file filter, label formats, not-loaded, Reload, user order,
   Last Login format.
2. Golden parity (`src/model/admin.parity.test.ts`): baseline cases `admin` and `role-admin-admin` plus the four
   `capture-admin.mjs` cases (first GET, Reload, GET after Reload, after a JSMITH sign-in); Last Login replayed
   from the capture, volatile fields by format (phase2 D4).
3. Full archive: the same test builds the index over all 3,073 + 2,971 fixture files: 3073/2971/3073/2971/0.
4. Side by side in Chrome (`compare-admin.mjs`): labels, users, confirm text, Reload, Cancel, message clearing.
5. `typecheck`, `lint`, `build`, `test:unit`; `visual-diff` compared with the base branch.
