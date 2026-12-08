# Feature Specification: Settlements (MT54x confirmations)

**Feature Branch**: `003-settlements`
**Created**: 2026-12-08
**Status**: Draft
**Input**: Migrate legacy `Settlements.aspx` (MT544–MT547 settlement confirmations per account and date range) to
`exceptions` (`src/screens/SettlementExceptions.tsx`, list + confirmation detail) and `activity`
(`src/screens/ActivityStatus.tsx`, client view of the same list).
**Shared decisions**: `specs/phase2-architecture.md`. Owns `src/model/pv/mt54x.ts` (used by 004, 005, 007).

## Legacy behaviour (source of truth)

- `acct` not an int or unknown → redirect to `ClientSearch.aspx`. Labels: Account (`ACCT_NO`), Client
  (`CLIENT_NAME`), Safe code (`SAFE_CODE` as stored).
- Default window on first load: `to` = latest MT535 statement date of the account (or today if none), `from` =
  `to − 90 days`. `?from=` / `?to=` override each bound only if it parses as exact `dd/MM/yyyy` (after trim);
  otherwise the default is kept silently. Text boxes show the bounds as `dd/MM/yyyy`.
- Show button: both boxes must parse as exact `dd/MM/yyyy`, else `Enter dates as dd/MM/yyyy.` and **the previous
  grid stays** (no rebind). An inverted range is not an error; it returns no rows.
- `SwiftParser.ParseConfirm`: MT type from block 2; `SEME` = first `20C`; function = `23G` raw (`NEWM`/`CANC`);
  `PREV` from `20C::PREV`; `98A::TRAD`/`SETT` dates; ISIN from `35B` first line `ISIN …`; qty from `36B` after the
  first `/` via `ParseDecimal`; `custAcct` = `97A` content; amount raw from `19A` only if qualifier `ESTT`, ccy =
  its first 3 chars; direction `REC` for 544/545, `DEL` for 546/547.
- `SettlementReader.GetSettlements(SAFE_CODE.PadLeft(7,'0'), from, to)`: per day folder, drop every confirm whose
  `SEME` equals a `CANC`'s `PREV` **in the same folder**, drop the `CANC`s; keep confirms whose `custAcct` equals
  the padded code exactly and `from ≤ SettleDate ≤ to`; sort by settle date descending (`List.Sort`, unstable).
- Row: Trade Date, Settle Date (`dd-MMM-yyyy` upper), Msg (`MT545`), Dir, ISIN, Instrument
  (`INSTRUMENT.INSTR_NAME` or `UNKNOWN INSTRUMENT <isin>`), Qty (`#,##0.####`), Amount (`ToAmount`, `#,##0.00`;
  `0.00` when no `19A::ESTT`), Ccy (blank when none), Ref (`SEME`). Empty → `No settlements in period.`
- `ToAmount(raw)`: strip ccy, split on `,`, `int(whole) + int(frac)/100` — `GBP21637,5` → `21,637.05`,
  `GBP4303,01` → `4,303.01`. This quirk is preserved (Phase 1 convention: legacy output wins).

## User Scenarios & Testing

### User Story 1 - Settlements for an account (Priority: P1)

Ops or an adviser opens an account's settlements and sees the confirmations for the default 90-day window.

**Independent Test**: `buildSettlementsPage(acct, query)` vs. every `settlements-*` baseline case, plus a full replay
of all 120 accounts × default window and × `01/01/2026–31/12/2026` (`capture-settlements.mjs`).

**Acceptance Scenarios**:
1. **Given** `acct=2038`, **Then** `exceptions` shows the same output as legacy `Settlements.aspx?acct=2038`:
   `01028-01`, `Miss M Whitlock`, `16558`, range `11/07/2026`–`09/10/2026`, 13 rows, first row
   `28-SEP-2026 | 01-OCT-2026 | MT545 | REC | GB00ZZ012549 | Greystoke Sterling Corporate Bond Fund I Acc | 2,769 |
   18,017.05 | GBP | KS5400064202`.
2. **Given** `acct=2038&from=01/07/2026&to=31/07/2026`, **Then** 3 rows, equal to legacy.
3. **Given** `from=bad`, **Then** the from-bound falls back to the default (`11/07/2026`) with no message, as legacy.
4. **Given** the user enters `2026-07-01`, `1/7/2026` or a blank bound and presses Show, **Then** the message
   `Enter dates as dd/MM/yyyy.` appears and the previous rows remain, as legacy.
5. **Given** `15/07/2026–15/07/2026` or an inverted range, **Then** `No settlements in period.`
6. **Given** `acct=9999` or `x`, **Then** the user is returned to client search (002), as legacy redirects.

### User Story 2 - Confirmation detail (Priority: P2)

From a settlement row, ops open a detail panel with the parsed confirmation and a link to the raw message.

**Acceptance Scenarios**:
1. **Given** a row, **When** opened, **Then** the detail shows the row's fields plus function, `PREV` (if any),
   day folder, file name, raw `19A` amount, and links to `messages&file=<name>`; every value equals the parsed
   value of the same archive file and the raw text equals legacy `MessageBrowser.aspx?file=<name>` (no legacy
   detail page exists; this is the modern "exception detail").

### User Story 3 - Client activity (Priority: P3)

`ActivityStatus.tsx` lists the same settlements for the client-in-context's accounts.

**Acceptance Scenarios**:
1. **Given** account 2038, **Then** the activity list rows (dates, type, ISIN, instrument, qty, amount, ccy, ref)
   are the same output as legacy `Settlements.aspx?acct=2038` for the same range.

### Edge Cases

- `CANC` whose `PREV` is in another day folder: the original **stays** visible (`20260715/MT545_16056_…_002` →
  `20260714/…_001`, account 2145).
- 8-digit `97A::SAFE` (`00011397`, `00010554`, 16-Sep-2026) never matches the 7-digit padded code: invisible.
- 177 confirms without `19A::ESTT`: amount `0.00`, ccy blank. 240 one-digit fractions (`,5` → `.05`).
- Equal settle dates: legacy order comes from an unstable sort; the port must reproduce the captured order for every
  account (record any account where the replay finds a different tie order before choosing a tie-break).
- Settle date filter is inclusive on both ends; trade date is not filtered.
- Default window when an account has no statement uses today (injected clock); no seeded account hits it.
- Quantities may have fractions (`#,##0.####`), and FAMT bonds show nominal.

## Requirements

### Functional Requirements

- **FR-001**: Port `ParseConfirm`, `GetSettlements`, `ToAmount` to `src/model/pv/mt54x.ts`, reusing Phase 1's
  `parseMessage`, `parseDecimal`, `Dec`; build the per-folder confirmation index from `virtual:pv-archive`
  (`mt54x/<folder>/…`, name order within folder).
- **FR-002**: `buildSettlementsPage(acct, {from,to}, today)` returns labels, inputs, rows, message as legacy strings.
- **FR-003**: Default range, query overrides, Show validation and "keep previous grid" behave as legacy.
- **FR-004**: `?screen=exceptions&acct=&from=&to=` deep-links; ClientSummary's Settlements link (002) targets it.
- **FR-005**: Confirmation detail panel per User Story 2 with a link to the message browser (005).
- **FR-006**: `ActivityStatus.tsx` uses the same page builder.
- **FR-007**: Unknown ISIN → `UNKNOWN INSTRUMENT <isin>`.

### Key Entities

- **SettlementConfirm**: mtType, seme, function, prev, tradeDate, settleDate, isin, qty, custAcct, amountRaw, ccy,
  direction, folder, file name.

## Success Criteria

- **SC-001**: 100% of `settlements-*` baseline cases match legacy.
- **SC-002**: Replay of all 120 accounts (default window and full-year window) has 0 mismatches.
- **SC-003**: All 2,971 MT54x files parse with 0 errors (legacy Admin shows 0 parse errors).

## Assumptions

- "Exceptions" in the modern screen means confirmations for the account; legacy has no separate exception
  classification, so none is invented. Any modern-only status chips must not alter compared fields.
