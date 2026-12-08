# Feature Specification: Admin (archive status and users)

**Feature Branch**: `007-admin`
**Created**: 2026-12-08
**Status**: Draft
**Input**: Migrate legacy `Admin.aspx` ("user maintenance": archive statistics, archive reload, user list) to a new
`admin` screen (`src/screens/Admin.tsx`). **Lowest priority** (D7).
**Shared decisions**: `specs/phase2-architecture.md`. Depends on 003 (confirm parsing for counts). Gate `ADMIN` by 006.

## Legacy behaviour (source of truth)

- Archive panel from `ArchiveIndex.Current`: Root (archive path), MT535 files, MT54x files, statements parsed,
  confirmations parsed, parse errors, Loaded (`dd/MM/yyyy HH:mm:ss`), load time (`<n> ms`). No index →
  `Archive not loaded.`
- Reload button: rebuilds the index, resets the instrument-name cache, re-shows stats, `Archive reloaded.`
- Users grid: `SELECT … FROM APP_USER ORDER BY USERNAME`: User ID (`USERNAME`), Name, Role, Active (`ACTIVE_FLG`
  as stored), Last Login (`dd/MM/yyyy HH:mm`, blank if never).
- **Legacy has no add, edit, disable or password-reset of users.** "User maintenance" in Phase 2 is therefore the
  read-only list; anything more is a new feature needing a decision (see Assumptions).

## User Scenarios & Testing

### User Story 1 - Archive status (Priority: P2)

**Independent Test**: `buildAdminPage(archive, seed, store, loadedAt, ms)` vs. baseline case `admin`.

**Acceptance Scenarios**:
1. **Given** the Stage A archive, **Then** `admin` shows the same output as legacy `Admin.aspx`: `3073`, `2971`,
   `3073`, `2971`, `0`; Loaded and ms present (volatile, D4); Root ends in `archive`.
2. **Given** Reload, **Then** the counts are unchanged, Loaded updates, and `Archive reloaded.`, as legacy.

### User Story 2 - User list (Priority: P2)

**Acceptance Scenarios**:
1. **Given** the seed, **Then** the grid equals legacy: `DHOLT, JSMITH, LBRENNAN, PVADMIN, RMCKAY, TGARNER` with names,
   roles and `Y`/`N`; Last Login blank for users who never signed in.
2. **Given** a user signed in (006), **Then** their Last Login shows that time to the minute, as legacy after the
   same sign-in.

### Edge Cases

- Counts: statements = MT535 files that parse (resends counted separately); confirmations = MT54x files that parse;
  parse errors = files that throw. A deliberately broken fixture in a unit test must increase parse errors, not
  crash.
- Load time and Loaded depend on the clock/machine: compared by format only.
- Reload in the modern app re-runs the in-memory index build from `virtual:pv-archive` (no new files can appear
  without a rebuild); the message and counts still match legacy.

## Requirements

### Functional Requirements

- **FR-001**: `archiveStats()` returns the five counts using Phase 1 `parseStatement` and 003 `parseConfirm` with
  per-file error counting; Loaded/ms from an injected clock.
- **FR-002**: Reload rebuilds the custody and confirmation indexes and resets instrument names; `Archive reloaded.`
- **FR-003**: `listUsers()` = `APP_USER` ordered by `USERNAME` ordinal (all upper case), last login from `PvStore`.
- **FR-004**: New `admin` `Screen` id under Operations, `ADMIN` only once 006 lands.

### Key Entities

- **ArchiveStats**: root, mt535Count, mt54xCount, statements, confirmations, parseErrors, loadedAt, loadMs.
- **AppUser** (read-only view).

## Success Criteria

- **SC-001**: Baseline case `admin` matches except the volatile fields (D4).
- **SC-002**: Counts equal legacy after Reload in both systems (Stage C flow "admin user maintenance").

## Assumptions

- Open question for Aaron: should Phase 2 add user add/edit/disable (not in legacy)? Default: **no**, parity only;
  if wanted it becomes a separate spec (`008`) because it has no legacy output to compare against.
