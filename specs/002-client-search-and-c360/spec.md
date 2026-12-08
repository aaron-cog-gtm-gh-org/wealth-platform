# Feature Specification: Client search and Client 360 summary

**Feature Branch**: `002-client-search-and-c360`
**Created**: 2026-12-08
**Status**: Draft
**Input**: Migrate legacy `ClientSearch.aspx` + `ClientSummary.aspx` to the `c360` screen (`src/screens/Client360.tsx`) and the client portal summary on `home` (`src/screens/ClientHome.tsx`).
**Shared decisions**: `specs/phase2-architecture.md` (D1 TS port, D2 seed, D3 archive, D5 screen map). Assumes the PVADMIN session until 006.

## Legacy behaviour (source of truth)

- `ClientSearch.aspx(.cs)` → `ClientData.Search` → `usp_ClientSearch` (`db/schema/02_procs.sql`):
  `WHERE CLIENT_NAME LIKE '%' + @t + '%' OR CLIENT_REF LIKE @t + '%' ORDER BY CLIENT_NAME`, `LEFT JOIN APP_USER` for
  the adviser, `ACCT_COUNT` = all accounts of the client including closed. The text is **not trimmed**; `%`, `_` and
  `[...]` are `LIKE` wildcards; comparison is SQL Server case-insensitive. Results are kept in session
  (`LastClientSearch`) and re-shown on the next visit without re-running the query; grid pages at 25.
- `?err=1` shows `You do not have access to that page.` (role gate redirect target, see 006).
- `ClientSummary.aspx(.cs)`: `cid` not an int or not found → redirect to `ClientSearch.aspx`. Header labels: Ref,
  Name, Adviser (`FULL_NAME` or blank), Status (`WebUtil.StatusText`: A Active, D Dormant, C Closed, else the code),
  Client since (`CREATED_DT` as `dd-MMM-yyyy` upper case, blank if null). Accounts `ORDER BY ACCT_NO`.
- Account row: Acct No, Acct Type (as stored), Ccy, Safe Code, Status (`O` → Open, anything else → Closed), Opened,
  Closed (`dd-MMM-yyyy` or blank), Stmt Date (latest MT535 date via `PositionBuilder.GetLatest`, resend rule as
  Phase 1), Mkt Val (GBP) = Σ line `MktValGbp` of that statement as `#,##0.00`, or `-` with blank date when there
  is no statement. Links: Holdings (`Holdings.aspx?acct=`) only when a statement exists; Settlements always.
- Grand total = Σ market value over accounts with a statement (closed accounts included), `-` if none has one.

## User Scenarios & Testing

### User Story 1 - Find a client (Priority: P1)

An adviser types part of a client name or the start of a client reference and gets the matching clients.

**Independent Test**: run `clientSearch(text)` and the c360 search card for every captured search in
`fixtures/legacy/golden/baseline.json` (slice `002`, ids `search-*`) and compare rows cell by cell.

**Acceptance Scenarios**:
1. **Given** the seed data, **When** the user searches `whit`, **Then** the c360 search card shows the same output
   as legacy `ClientSearch.aspx` for the same input: one row `PV2027 | Miss M Whitlock | James Smith | Active | 2`.
2. **Given** a blank search, **When** the user presses Search, **Then** the output equals `ClientSearch.aspx`: all 50
   clients ordered by name, 25 per page, page 2 starting with `PV2863 | Mr N Oyelaran | Diane Holt | Active | 5`.
3. **Given** the search ` smith ` (with spaces), `o'` or `zzzz`, **Then** the output equals legacy:
   `No clients found.` and no grid.
4. **Given** `%`, `_` or `MRS`, **Then** the rows equal legacy (wildcards match everything; `MRS` matches 10
   names case-insensitively).
5. **Given** a previous search, **When** the user navigates away and back to c360, **Then** the previous results
   are shown again with an empty search box, as legacy does via session.

### User Story 2 - Client 360 summary (Priority: P1)

The adviser opens a client and sees the header, every account with its latest statement value, and the total.

**Independent Test**: `buildClientSummary(cid)` vs. every `summary-*` case and a full replay over all 50 clients
(capture `capture-client-summary.mjs`).

**Acceptance Scenarios**:
1. **Given** `cid=1028`, **Then** the c360 summary shows the same output as legacy `ClientSummary.aspx?cid=1028`:
   `PV2027`, `Miss M Whitlock`, adviser `James Smith`, `Active`, since `19-NOV-2014`, two accounts
   (`01028-01` … `09-OCT-2026` `325,091.03`), grand total `696,892.38`.
2. **Given** `cid=1030` (dormant), `1032` (no adviser), `1077` (has a closed account), **Then** the output equals
   legacy for each (status `Dormant`; blank adviser; closed account shown with `Closed` and its close date and
   included in the total).
3. **Given** `cid=9999`, `abc` or missing, **Then** the modern app returns to the search card, as legacy redirects
   to `ClientSearch.aspx`.
4. **Given** an account row, **When** the user follows Holdings, **Then** the `portfolio` screen opens for that
   account's latest statement (Phase 1 parity), and Settlements opens `exceptions` for that account (003).

### User Story 3 - Client portal home summary (Priority: P2)

`ClientHome.tsx` shows the same client's accounts and grand total as Client 360 (no search), for the client in context.

**Acceptance Scenarios**:
1. **Given** client 1028 in context, **Then** the home summary's account numbers, statement dates, market values and
   total are the same output as legacy `ClientSummary.aspx?cid=1028`.

### Edge Cases

- Search text is used as typed: leading/trailing spaces are significant; `[a-c]` is a character class; `'` is safe.
- Name match is anywhere in the name; reference match is prefix only (`c2017` matches refs `C2017-…`).
- `ORDER BY CLIENT_NAME` uses the SQL Server case-insensitive collation, not JavaScript code-unit order (names
  contain `&`, `.` and mixed case); the port must match the captured order for all 50 names.
- Clients with no adviser: blank Adviser column and label. Dormant/closed clients still appear.
- No. Accts counts closed accounts.
- An account without any MT535 statement: `-`, blank date, no Holdings link (none in the seed; unit-test it).
- MT535 resend on the latest date: highest file sequence wins (Phase 1 `getLatest`).
- `Acct Type` keeps trailing spaces (`'SIPP '`); HTML rendering collapses them — compare rendered text.

## Requirements

### Functional Requirements

- **FR-001**: Port `usp_ClientSearch` as `clientSearch(text, seed)` with `LIKE` semantics (`%`, `_`, `[]`,
  case-insensitive) and the legacy collation order.
- **FR-002**: Search results show Client Ref, Client Name (link to summary), Adviser, Status text, No. Accts; 25 rows
  per page with page navigation; `No clients found.` when empty.
- **FR-003**: The last search result persists for the browser session and is shown on return.
- **FR-004**: Port `ClientData.GetClient` + `AccountData.GetAccountsByClient` + summary calculation as
  `buildClientSummary(cid, seed, archive)` returning the legacy labels and rows as formatted strings.
- **FR-005**: Market values use the `Dec` decimal of Phase 1; formatting `#,##0.00`; dates `dd-MMM-yyyy` upper case.
- **FR-006**: Invalid or unknown `cid` returns the user to the search card with no error text.
- **FR-007**: `?screen=c360&cid=<id>` deep-links to the summary; Holdings links to `portfolio` with the account;
  Settlements links to `exceptions` with `acct`.
- **FR-008**: `ClientHome.tsx` reuses `buildClientSummary` for the client in context.
- **FR-009**: Add `src/model/pv/webutil.ts` (`statusText`, `fmtDt`, `tryParseUkDate`) as the shared owner (D1).
- **FR-010**: Replace Phase 1's portfolio account picker data (`fixtures/legacy/reference/accounts.json`) with
  `ACCOUNT`/`CLIENT` seed rows; Phase 1 golden tests stay green.

### Key Entities

- **Client** (`CLIENT`): id, ref, name, adviser user id, status code, created date.
- **Account** (`ACCOUNT`): id, number, client, type, base ccy, safe code, open/close dates, status.
- **Adviser** (`APP_USER`): full name for display.

## Success Criteria

- **SC-001**: 100% of `search-*` and `summary-*` baseline cases produce the same output as legacy (0 mismatches).
- **SC-002**: A replay of `ClientSummary.aspx` for all 50 clients and of `ClientSearch.aspx` for every distinct
  1–3 letter prefix of client names and refs has 0 mismatches.
- **SC-003**: Phase 1 holdings golden tests still pass unchanged.

## Assumptions

- Seed data and archive are static (D2, D3). Advisers see all clients, as legacy does (no adviser filter exists).
- The modern search box may trigger on Enter/button like legacy; live type-ahead is out of scope.
