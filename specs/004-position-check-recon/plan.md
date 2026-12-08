# Plan 004: Position check (`PositionCheck.aspx` + `RECON_NOTE`) → recon

Spec: [spec.md](spec.md) · Tasks: [tasks.md](tasks.md) · Retro: [retro.md](retro.md) ·
Shared decisions: [../phase2-architecture.md](../phase2-architecture.md) · Stacked on [003](../003-settlements/plan.md)

## Technical context

- Modern: React 18 + TypeScript + Vite. PV data from static fixtures only (phase2 D1–D3): MT535/MT54x through
  `virtual:pv-archive` (via 003's `settlementsSource()`), seed tables through `src/model/pv/seed.ts`, the one write
  (`RECON_NOTE`) through `PvStore` in `localStorage`. No API, no `server/` change, `src/data.ts` untouched.
- Legacy: `PositionCheck.aspx(.cs)`, `PV.Core/PositionCheck.Run`, `PositionBuilder.GetStatementDates/GetStatement/
  GetPrevious`, `SettlementReader.GetSettlements`, `PV.Data/ReconNoteData.GetNotes/SaveNote`,
  `AccountData.GetAllAccounts`, `InstrumentData`, `DateUtil.FormatDate`, `WebUtil.FmtQty`.
  Run with the pv-migration `legacy-portfolio-viewer` skill (`pv-up.sh`, :8080, `PVADMIN`).
- Reused, not re-ported: Phase 1 `mt535.ts` (`getStatement`, `getPrevious`, `formatStatementDate`, `Dec`, `fmtQty`,
  `instrumentName`) and 003 `pv/mt54x.ts` (`getSettlements`) + `settlementSource.ts` (`settlementsSource`,
  `SETTLEMENT_ACCOUNTS`).
- Constitution: `.specify/memory/constitution.md` is the unfilled template, so the gates are phase2-architecture D8
  and the `migrate-slice` definition of done. (`setup-plan.sh` needs `.specify/feature.json`, which this repo does
  not keep; the plan template was followed by hand, as in 003.)

## Decisions

### D1. Files (phase2 D6 ownership)

| File | What |
|---|---|
| `src/model/pv/store.ts` (owned; 006 adds `lastLogin`) | `PvStore.reconNotes/saveReconNote`, `createStore(storage)`, `browserStore()`, `resetStore()`; seed `RECON_NOTE` + saved overlay under `pv.store.v1` |
| `src/model/pv/positionCheck.ts` | `runPositionCheck`, `saveReconNote`, `buildPositionCheckPage`, legacy messages, `STATUS_OPTIONS` |
| `src/model/reconSource.ts` | `?acct=&stmt=` read/push for the recon screen |
| `src/model/screens.ts`, `src/types.ts`, `src/model/shell.ts`, `package.json` (shared, appended) | `recon` view-model block; `Screen` `recon` + `UiState.reconAcct/reconStmt/reconAllDate/reconEdit/reconSaved`; Operations nav entry + header/empty/error copy; three test files in `test:unit` |
| `src/App.tsx` | seeds/syncs `recon*` from the query string on load and popstate; renders the screen |
| `src/screens/Reconciliation.tsx` | the screen (new) |
| `scripts/legacy-parity/capture-position-check.mjs`, `compare-position-check.mjs`; `fixtures/legacy/golden/position-check.json` | golden capture and side-by-side harness |

### D2. Port (`PositionCheck.Run`)

- Previous statement = latest MT535 strictly before the chosen date (`getPrevious`, highest `FileSeq` wins on
  resends). None → `No previous statement on file.` and no grid.
- Settlements from `prev + 1 day` to the chosen date inclusive (`getSettlements`, so 003's folder-local CANC and
  padded-SAFE rules apply unchanged); `REC` adds, `DEL` subtracts.
- ISINs = union of previous, current and settled; a row only when `expected − stmtQty ≠ 0`; ordinal ISIN sort.
  Quantities stay `Dec` (bigint); `diff = stmtQty − expected` (legacy sign).
- Notes: `GetNotes(acct, date)` keyed by `ISIN.Trim().ToUpperInvariant()` (SQL Server's case-insensitive
  collation); no note → `NEW`; stored codes shown as stored (e.g. pre-2017 `O`). Instrument fallback
  `Unknown instrument <isin>`.

### D3. Page (`buildPositionCheckPage`)

- Accounts by `ACCT_NO`, label `{ACCT_NO} - {CLIENT_NAME}`; dates newest first, `dd-MMM-yyyy` upper case.
- GET: `?acct=` selects a listed account (else the first); `?stmt=` runs only if it is an 8-digit valid date in that
  account's list; anything else shows the selectors only. Run Check with no dates → `Pick an account and a statement date.`
- Check All (`allDate`): every account with a statement on that date, difference count (`-` when there is no
  previous statement), `View` link to `?acct=&stmt=`; none → `No statements on file for that date.`
- Edit: one row (`reconEdit`) shows a status select with exactly `OPEN/CHASED/RESOLVED/WRITEOFF`, starting at
  `OPEN` whatever is stored (legacy binds no selected value), and the note textarea. Update saves update-first,
  blank → `NULL`, `UPDATED_BY` = `currentSession().userName`, `UPDATED_DT` = now, then `Notes saved.`; Cancel or
  another Edit clears the message.

### D4. View model and screen

| Legacy | `PositionCheckPage` / `m.recon` | `data-testid` |
|---|---|---|
| `ddlAcct` (autopostback), `ddlDate`, `btnRun` | `accounts`, `acct`, `dates`, `date`, `onAcct`, `onSubmit` | `recon-acct`, `recon-date`, `recon-run` |
| `ddlAllDate`, `btnAll` | `allDates`, `allDate`, `onSubmit` (submitter `all`) | `recon-all-date`, `recon-all` |
| `lblMsg` | `message` | `recon-message` |
| `gv` columns | `rows[].isin … updated`, `rows[].edit` | `recon-row` › `recon-isin` … `recon-updated`, `recon-status-select`, `recon-note-input`, `recon-edit/update/cancel` |
| `gvAll` | `allRows[].acctNo/client/diffs/href` | `recon-all-row` › `recon-all-acct-no/client/diffs/view` |

- State: `reconAcct/reconStmt` mirror `?acct=&stmt=` (pushed on account change and Run Check so deep links and
  Back work; account change also updates 001/003's shared `custodyAcct`); `reconAllDate`, `reconEdit`,
  `reconSaved` are postback state, cleared on popstate. `reconSaved` is one field beyond the D6 reservation,
  slice-prefixed.
- Textarea line breaks are saved as CRLF, as the WebForms post sends them.
- Role gating (`OPS`/`ADMIN`) is 006's; the screen is reachable by any session until then.

### D5. Validation

| Tier | How |
|---|---|
| Unit | `store.test.ts`, `positionCheck.test.ts`: one test per FR and edge case |
| Golden | `capture-position-check.mjs` (live PV): 120 accounts × every statement date (3,065 pages), Check All × 26 dates, 5 edit flows → `position-check.json`; `positionCheck.parity.test.ts` replays all of it plus the 15 `check-*` baseline cases |
| Side by side | `compare-position-check.mjs`: both apps in Chrome, pages with breaks, newest/first statement per account, bad queries, Check All × 26 (clicked), switch/Run/View, edit flows |
