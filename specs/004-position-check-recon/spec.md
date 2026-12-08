# Feature Specification: Position check reconciliation and recon notes

**Feature Branch**: `004-position-check-recon`
**Created**: 2026-12-08
**Status**: Draft
**Input**: Migrate legacy `PositionCheck.aspx` (statement-to-statement position breaks with `RECON_NOTE` status and
notes) to a new `recon` screen (`src/screens/Reconciliation.tsx`).
**Shared decisions**: `specs/phase2-architecture.md`. Depends on 003 (`src/model/pv/mt54x.ts`); owns
`src/model/pv/store.ts` (`PvStore`). Role gate `OPS`/`ADMIN` is enforced by 006; until then PVADMIN is assumed.

## Legacy behaviour (source of truth)

- Account list: `AccountData.GetAllAccounts` (`ORDER BY ACCT_NO`), label `ACCT_NO - CLIENT_NAME`, value `ACCT_ID`;
  first account selected unless `?acct=` matches. Statement dates of the selected account newest first, label
  `dd-MMM-yyyy` upper, value `yyyyMMdd`. "Check All" date list: every distinct statement date in the archive,
  newest first (26 dates).
- `?acct=&stmt=` auto-runs only if `stmt` is a valid `yyyyMMdd` **and** is one of that account's dates; otherwise
  the page shows the selectors with no grid and no message (`stmt=20990101`, `bad`, missing).
- Changing account refills the date list and clears both grids and the message.
- `PV.Core.PositionCheck.Run(acct, d)`: previous = latest statement strictly before `d` (resend rule: highest file
  seq). None → `No previous statement on file.` Settlements = `GetSettlements(pad7(SAFE_CODE), prev+1 day, d)`
  (same-folder CANC rule, 003). For every ISIN in prev ∪ current ∪ settlements: `net` = Σ REC qty − Σ DEL qty,
  `expected = prev + net`, `diff = stmt − expected`; rows only where `expected − stmt ≠ 0` (no tolerance), sorted
  by ISIN ordinal. Status/Note/Updated from `RECON_NOTE` for (`ACCT_ID`, trimmed `ISIN` case-insensitive,
  `STMT_DT = d`); no note → status `NEW`. Instrument name or `UNKNOWN INSTRUMENT <isin>`.
- Grid: warning icon, ISIN, Instrument, Prev Qty, Net Settled, Expected, Stmt Qty, Diff (`#,##0.####`), Status,
  Note, Updated By, Updated (`dd/MM/yyyy`), Edit button. Empty → `No differences.`
- Run Check without an account/date → `Pick an account and a statement date.`
- Check All for date `d`: for every account (ACCT_NO order) having a statement on `d`: Acct No, Client,
  Differences (row count, or `-` when no previous statement), View link `PositionCheck.aspx?acct=&stmt=`. None →
  `No statements on file for that date.` Clears the single-account grid.
- Edit: inline status dropdown `OPEN`, `CHASED`, `RESOLVED`, `WRITEOFF` (**not bound to the current status — always
  starts at `OPEN`**) and a multiline note pre-filled with the current note. Update →
  `ReconNoteData.SaveNote`: `UPDATE … SET STATUS_CD, NOTE_TXT (blank → NULL), UPDATED_BY = session user,
  UPDATED_DT = now` for (acct, isin, stmt date); if no row updated, `INSERT`. Then re-run and `Notes saved.`
  Cancel re-runs without saving.

## User Scenarios & Testing

### User Story 1 - Check one account's statement (Priority: P1)

**Independent Test**: `runPositionCheck(acct, ymd)` and `buildPositionCheckPage` vs. every `check-*` baseline
case, plus a full replay of every (account, statement date) pair (≈3,073) via `capture-position-check.mjs`.

**Acceptance Scenarios**:
1. **Given** `acct=2038&stmt=20260626`, **Then** `recon` shows the same output as legacy
   `PositionCheck.aspx?acct=2038&stmt=20260626`: one row `GB00ZZ003373 | Foxley Telecom PLC Ord | 0 | 1,250 |
   1,250 | 0 | -1,250 | OPEN | custodian resent statement … raised with KSS | LBRENNAN | 30/06/2026`.
2. **Given** `acct=2038&stmt=20261009`, **Then** `No differences.`; **given** `stmt=20260417` (first statement),
   **Then** `No previous statement on file.`
3. **Given** `stmt=20990101`, `bad` or none, **Then** selectors only, no grid, no message — as legacy.
4. **Given** the account selector changes, **Then** the date list matches the legacy list for that account and
   results clear.

### User Story 2 - Check all accounts for a date (Priority: P1)

**Acceptance Scenarios**:
1. **Given** Check All for `20261009`, `20260626`, `20260417`, **Then** the rows equal legacy (118, 119, 117
   rows; first row `01001-01 | The Penhaligon Family Trust | 0 | View` for `20261009`, and `… | - | View` for
   `20260417`, the first archive date with no previous statement).
2. **When** View is followed, **Then** the single-account check for that account/date opens (User Story 1).

### User Story 3 - Annotate a break (Priority: P1)

**Acceptance Scenarios**:
1. **Given** a break row, **When** the user edits, picks `CHASED`, types a note and saves, **Then** the row shows
   the same Status, Note, Updated By (session user) and Updated date as legacy after the same save, and
   `Notes saved.`
2. **Given** a `NEW` row, **When** saved, **Then** a note is inserted (legacy insert path); **given** an existing
   note, **Then** it is updated, never duplicated.
3. **Given** the user saves without touching the dropdown, **Then** the status becomes `OPEN` (legacy quirk).
4. **Given** a blank note, **Then** the stored note is null and shows blank.
5. **Given** Cancel, **Then** nothing changes.
6. Notes persist across reloads via `PvStore` (`localStorage` overlay on `RECON_NOTE.json`) and `resetStore()`
   restores the seed.

### Edge Cases

- ISINs only in settlements (bought and sold in the window, or never on a statement) still produce rows if they do
  not net to the statement quantity.
- Cross-folder `CANC` leaves the original confirm counted (account 2145 around 14/15-Jul-2026).
- 8-digit `97A::SAFE` confirms are never counted (accounts 2125, 2129 on 16-Sep-2026) — breaks appear as legacy.
- Resent statements (`MT535_16558_20260626_002/003`) use the highest file sequence for both previous and current.
- Legacy note codes `O`/`C` and `NEW` show as stored; edit still starts at `OPEN`.
- Notes for a different statement date of the same account/ISIN are not shown.
- Updated shows the date only; time is stored. "Now" is injected for tests.
- Quantities are `Dec` (bigint) — no floating-point drift in `expected`/`diff`; negative values `-1,250`.

## Requirements

### Functional Requirements

- **FR-001**: Port `PositionCheck.Run` as `runPositionCheck(acct, ymd, archive, store)` in
  `src/model/pv/positionCheck.ts` using 003's `getSettlements` and Phase 1's `getStatement`/`getPrevious`.
- **FR-002**: Port `ReconNoteData.GetNotes/SaveNote` into `PvStore` (`src/model/pv/store.ts`) with update-first /
  insert semantics, case-insensitive trimmed ISIN key, blank → null.
- **FR-003**: `buildPositionCheckPage(state)` returns selectors, grid rows, Check All rows and message as legacy
  strings; edit state per row.
- **FR-004**: New `recon` `Screen` id, nav entry under Operations, `?screen=recon&acct=&stmt=` deep link.
- **FR-005**: Status options exactly `OPEN`, `CHASED`, `RESOLVED`, `WRITEOFF`; editor starts at `OPEN`.
- **FR-006**: `UPDATED_BY` = `currentSession().userName`.

### Key Entities

- **PositionCheckRow**: isin, instrument, prevQty, netSettled, expected, stmtQty, diff, status, note, updatedBy,
  updatedDt.
- **ReconNote** (`RECON_NOTE`): acctId, isin, stmtDt, status, note, updatedBy, updatedDt; key (acct, isin, stmt).

## Success Criteria

- **SC-001**: 100% of `check-*` baseline cases match legacy.
- **SC-002**: Full replay of every account × statement date and of Check All for all 26 dates: 0 mismatches.
- **SC-003**: Save/insert/update of a note produces the same row as legacy after the same edit (Stage C flow,
  Updated compared by date only).

## Assumptions

- Ops-only: the screen is reachable for any session until 006 adds the `OPS`/`ADMIN` gate.
- Note writes stay in the browser (D1); no multi-user concurrency.
