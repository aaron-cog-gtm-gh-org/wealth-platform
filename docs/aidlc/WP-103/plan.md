---
ticket: WP-103
title: "Client search + Client 360 (legacy ClientSearch.aspx / ClientSummary.aspx → wealth-platform)"
status: draft
author: Devin (AI-assisted)
approved_by:
approved_at:
risk: medium
---

# WP-103: Client search + Client 360

## Context
Sub-ticket of WP-101 (epic plan `docs/aidlc/WP-101/plan.md`, Task 4; approved). Ports the legacy Portfolio Viewer's
client entry point into wealth-platform: `ClientSearch.aspx(.cs)`, `ClientSummary.aspx(.cs)`, `PV.Data/ClientData.cs`,
`PV.Data/AccountData.cs`, `usp_ClientSearch`, the `CLIENT`/`ACCOUNT` seed and the `PositionBuilder.GetLatest` /
`WebUtil` / `DateUtil` helpers they call. Client 360 becomes the account entry point into the slice-001 holdings
screen and links to the settlements route (WP-104). No Jira (epic answer 7); WP-103 is a working key.

Architecture is fixed (epic answer 4): pure TypeScript in the browser over the foundation (`SEED`, `webutil`, `sql`,
`mt535.ts`, bundled archive) and the WP-102 gate/session (`PV_SCREENS`, `requirePvPage`, `resolvePvRoute`,
`getSessionItem`/`setSessionItem`). No server/API change. Parity bar: data exact, visuals may differ.

## Discovery (legacy, read + probed on the running PV :8080, Mono/xsp)
| Legacy | Behaviour (each line becomes an FR below) |
|---|---|
| `ClientSearch.aspx` | `h3 Client Search`; `txtSearch` + `Search`; `lblErr`, `lblMsg`; GridView columns `Client Ref`, `Client Name` (link `ClientSummary.aspx?cid={CLIENT_ID}`), `Adviser`, `Status`, `No. Accts`; `AllowPaging`, `PageSize=25`, numeric pager (`1 2`). No `EmptyDataText`. |
| `ClientSearch.aspx.cs` `Page_Load` | `Request["err"] == "1"` → `lblErr` `You do not have access to that page.` (key case-insensitive, value exact; set via ViewState so it stays on postbacks of that page). `!IsPostBack` and `Session["LastClientSearch"]` is a DataTable → bind it (page 1; textbox empty; `No clients found.` re-shown if the saved result was empty). Probed. |
| `btnSearch_Click` | `ClientData.Search(txtSearch.Text)`; adds `STATUS_TXT = WebUtil.StatusText(STATUS_CD)`; saves the table as `Session["LastClientSearch"]`; binds; `lblMsg` = `No clients found.` when 0 rows else empty. Textbox keeps the typed text. |
| GridView paging | `gv_PageIndexChanging` → new page from the saved table. A **new search keeps the current PageIndex** (probed: on page 2, searching `a` (35 rows) shows rows 26–35); when the new result has fewer pages the index falls back (searching `PV1` (11 rows) from page 2 shows page 1). Pager row only when > 25 rows. |
| `usp_ClientSearch` (`@SearchText VARCHAR(100)`) | `CLIENT_NAME LIKE '%'+@t+'%' OR CLIENT_REF LIKE @t+'%'`, `LEFT JOIN APP_USER` (adviser name may be NULL → empty cell), `ACCT_COUNT` = all accounts incl. closed, `ORDER BY CLIENT_NAME`, CI_AS collation. Probed: case-insensitive (`pv1` = `PV1`), accent-sensitive; `%`, `_`, `[a-c]`, `[^M]`, `[EG]` are LIKE wildcards; `[`, `[]`, `[%]` (literal `%`, none in data) → none; `'` → none (parameterised); leading space significant only as a pattern char (`' Trust'` → 3), trailing space significant (`'Trust '` → 0, `' '` → all names with a space, `'  '` → 0); `0124` → 0 (ref is prefix-only); input truncated to 100 chars (`'%'×100+'zzz'` → all 50); empty text → all 50 (2 pages). |
| ASP.NET request validation | `<b` in the search box → `302 Error.aspx` (same rule as WP-102 FR-008, `isDangerousRequestValue`). Tampered pager argument (`Page$9`) → Error (not reachable from the UI). |
| `ClientSummary.aspx(.cs)` | `int.TryParse(Request["cid"])` fails (missing, empty, `abc`, `1001.0`, `1,001`, `0x3E9`, `99999999999`, two `cid` values) → `302 ClientSearch.aspx`; accepts surrounding whitespace (space/tab/newline), leading `+`, leading zeros; key case-insensitive (`CID=`). `ClientData.GetClient(cid)` missing (`9999`, `-1`) → `302 ClientSearch.aspx`. Header: `Client Ref`, `Client Name`, `Adviser` (NULL → empty), `Status` = `StatusText(STATUS_CD)` (`A` Active, `D` Dormant, `C` Closed, else the code), `Client Since` = `DateUtil.FormatDate(CREATED_DT)` (`dd-MMM-yyyy` upper, NULL → empty). |
| Accounts grid (`AccountData.GetAccountsByClient`) | `ORDER BY ACCT_NO`; columns `Acct No`, `Acct Type` (CHAR padding kept, e.g. `SIPP `; HTML-encoded), `Ccy`, `Safe Code`, `Status` (`O` → `Open`, anything else → `Closed`; not `StatusText`), `Opened`/`Closed` (`FormatDate`, NULL → empty), `Stmt Date` (`FormatDate` of `PositionBuilder.GetLatest(SAFE_CODE)`; none → empty), `Mkt Val (GBP)` (sum of `MktValGbp` over the latest statement's lines, `FmtMoney` `#,##0.00`; a statement with no lines → `0.00`; no statement → `-`), `Holdings` link `Holdings.aspx?acct={ACCT_ID}` only when a statement exists, `Settlements` link `Settlements.aspx?acct={ACCT_ID}` always. No `EmptyDataText` (a client with no accounts shows no grid). |
| Total | `lblTotal` = `FmtMoney(Σ MKTVAL)` over accounts with a statement; `-` when none has one. |
| Seed (probed + JSON) | 50 clients (49 `A`, 1 `D` — 1030), 3 with NULL adviser (1032, 1044, 1067), all with ≥ 1 account (max 5); 120 accounts (118 `O`, 2 `C` — 2116, 2140, each with `CLOSE_DT`), 12 `SIPP ` padded types, all GBP, every account has ≥ 1 MT535 statement; 3 latest statements have no lines (2051, 2116, 2140 → `0.00`). Refs `C9999-9999` / `PV9999`; one name with `&` (`Mr & Mrs G Anwar`, rendered unencoded inside the legacy link). |
| `Holdings.aspx.cs` (entry from Client 360) | `int.TryParse(Request["acct"])` or `AccountData.GetAccount` fails → `302 ClientSearch.aspx`. |
| `Settlements.aspx.cs` | Same `acct` rule; page itself is WP-104. |

## Acceptance criteria
- [ ] AC1 For the same inputs (search text, page clicks, session history, `err`, `cid`, signed-in role) the modern
      Client Search and Client 360 show exactly the legacy data: rows, order, cell text, page, messages, header,
      account grid, links (target + visibility), total, redirects (FR-001…FR-045).
- [ ] AC2 Client Search is the PV landing route: sign-in and access-denied (`err=1`) land on it (WP-102 D-1 closed),
      its `Client Search` nav link renders for every role (D-2 closed); both screens are gated through `PV_SCREENS`.
- [ ] AC3 Client 360 is the account entry point into slice-001 holdings (per Q2); slice-001 holdings parity tests and
      `compare-rendered.mjs` stay green.
- [ ] AC4 Golden test over pages captured from the running legacy PV (`capture-clients.mjs` →
      `fixtures/legacy/golden/clients.json`), unit tests per FR, a full replay over every seed client's summary and
      every search used in the golden, side-by-side Chrome harness `compare-clients.mjs` with 0 untriaged
      differences, and a recorded walkthrough (legacy left, modern right) on the final commit.
- [ ] AC5 Typecheck, lint, build, `test:unit`, `test:backend`, coverage gate (≥ 80 % changed lines) pass; visual-diff
      vs the base branch shows no change on screens this slice doesn't touch.

## Functional requirements
Client Search (`ClientSearch.aspx`, `ClientData.Search`, `usp_ClientSearch`)
- FR-001 Screen `Client Search`: search box, `Search` button (Enter submits), error line, message line, results grid
  with `Client Ref`, `Client Name` (link to Client 360 `cid=<CLIENT_ID>`), `Adviser`, `Status`, `No. Accts`.
- FR-002 `ClientSearch(text)` over `SEED.CLIENT`/`ACCOUNT`/`APP_USER`: text truncated to 100 chars; match =
  `CLIENT_NAME LIKE '%'+t+'%'` OR `CLIENT_REF LIKE t+'%'` with a SQL Server `LIKE` port (`%`, `_`, `[...]`, `[^...]`,
  case-insensitive, accent-sensitive, trailing pattern spaces significant); `LEFT JOIN` adviser (`FULL_NAME`, NULL →
  empty); `ACCT_COUNT` incl. closed accounts; `ORDER BY CLIENT_NAME` (CI_AS ordering; verified on the full seed).
- FR-003 `Status` = `StatusText(STATUS_CD)` (foundation `webutil.ts`).
- FR-004 Search with 0 rows → `No clients found.`; otherwise the message is empty.
- FR-005 Paging: 25 rows per page, numeric pager only when > 25 rows, current page not a link; page click shows that
  page of the saved result.
- FR-006 New search keeps the current page index, clamped to the last page of the new result (per Q4).
- FR-007 `LastClientSearch` saved in the PV session (`setSessionItem`) on every search; on entering the screen
  (not a search/page action) the saved result is shown on page 1 with an empty search box, including the
  `No clients found.` message for an empty saved result. Cleared with the session (WP-102: sign-in replaces it, Log
  out abandons it).
- FR-008 `err` (key case-insensitive) exactly `1` → `You do not have access to that page.`, kept while the user
  searches/pages on that screen visit.
- FR-009 Search text rejected by request validation (WP-102 `isDangerousRequestValue`) → Error screen; nothing saved.

Client 360 (`ClientSummary.aspx`, `ClientData.GetClient`, `AccountData.GetAccountsByClient`)
- FR-020 `cid` parsed like `int.TryParse` (Int32 range, surrounding whitespace, leading `+`/`-`, leading zeros; key
  case-insensitive; more than one `cid` fails); failure → redirect to Client Search (no `err`).
- FR-021 `GetClient(cid)` not found → redirect to Client Search.
- FR-022 Header: `Client Ref`, `Client Name`, `Adviser` (NULL → empty), `Status` (`StatusText`), `Client Since`
  (`dd-MMM-yyyy` upper-case; NULL → empty).
- FR-023 Accounts in `ACCT_NO` order with `Acct No`, `Acct Type` (seed value as stored), `Ccy`, `Safe Code`,
  `Status` (`O` → `Open`, else `Closed`), `Opened`, `Closed` (`dd-MMM-yyyy`, NULL → empty).
- FR-024 `Stmt Date` = latest MT535 statement for the account's `SAFE_CODE` (`getLatest`, leading-zero
  normalisation, highest FileSeq on resends) as `dd-MMM-yyyy`; none → empty.
- FR-025 `Mkt Val (GBP)` = `fmtMoney(Σ MktValGbp)` of that statement (no lines → `0.00`); no statement → `-`.
- FR-026 Total = `fmtMoney` of the sum over accounts with a statement; `-` when none.
- FR-027 `Holdings` link (`acct=<ACCT_ID>`) only when the account has a statement; `Settlements` link always (per Q3).
- FR-028 Client with no accounts: no grid, total `-` (not in the seed; unit test only).

Routing, gate and holdings entry
- FR-040 `PV_SCREENS` maps the Client Search screen → `ClientSearch` and Client 360 → `ClientSummary` (any signed-in
  role); signed-out → Login.
- FR-041 `PV_LANDING` = Client Search: successful sign-in and `err=1` land there (D-1); its nav link renders (D-2).
- FR-042 Holdings is entered from Client 360 with `acct`; per Q2 the account comes from `SEED.ACCOUNT`
  (`AccountData.GetAccount`), and an unparsable/unknown `acct` redirects to Client Search like `Holdings.aspx`.
- FR-043 Query strings are the legacy ones (`cid`, `acct`), so links, Back/Forward and deep links behave like legacy.
- FR-044 Text from the seed is rendered as React text (no HTML injection; the legacy unencoded link text is a
  legacy defect fixed by construction, same visible data).
- FR-045 Exceptions while building either screen → Error screen (WP-102 error boundary).

## Questions and answers
Standing answers already settle: architecture (browser port, no server change), parity bar (data exact, visuals may
differ), no Jira, ticket key; WP-102 settles session reset on re-sign-in, request validation, gate scope. Open
decisions, each with my recommendation:

| # | Question | Recommended answer | Answer | Answered by |
|---|---|---|---|---|
| 1 | **Screen mapping.** The `c360` screen today is a mockup (Whitfield household, ungated, the app's default screen). The migrate-slice map says client/account master → `c360`. Where do the two legacy pages live? | New screen `clients` (`?screen=clients`) = Client Search, the PV landing and nav entry. `c360` becomes the ClientSummary port (`?screen=c360&cid=…`), gated; the Whitfield mock content is retired from `c360`; with no/invalid `cid` it redirects to Client Search like legacy. The app default when no `?screen=` stays `c360` → for a signed-in user that lands on Client Search. visual-diff `c360` flows are updated. Alternative: keep the mock at `c360` and add a separate `client` screen. | | |
| 2 | **Holdings entry point.** Holdings today lists the 10 accounts in `fixtures/legacy/reference/accounts.json` in its own picker; Client 360 links to all 120 seed accounts. | Holdings resolves `acct` through `SEED.ACCOUNT` (`AccountData.GetAccount`, so every Client 360 link works); missing/invalid/unknown `acct` → Client Search (legacy `Holdings.aspx`); the slice-001 account picker is removed (statement picker stays); `reference/accounts.json` is no longer used by the app (harnesses read the seed). | | |
| 3 | **Settlements link** (WP-104 not built yet). | Render `Settlements` in every row as a link to the final route `?screen=settlements&acct=<ACCT_ID>`, shown but disabled (`aria-disabled`, not navigable) until WP-104 switches it on; the target URL is still compared by the harness. Classed *intentional (pending slice)*. Alternative: link to the legacy page. | | |
| 4 | **Legacy quirk: a new search keeps the current page** (on page 2, a new 35-row search opens on page 2). Keep or fix? | Keep (data exact; classed *legacy defect, retained*). Alternative: fix (new search always opens page 1). | | |

Assumptions (accepted with the plan approval):
- A1 `LastClientSearch` is stored as the result rows (the DataTable snapshot, JSON) in the PV session, not re-run,
  so a restore shows exactly what was saved.
- A2 Specs follow slice 001/002: `specs/003-client-search-360/{spec,plan,tasks,retro}.md` after approval (spec = FRs).
- A3 Screens use the existing RBC design tokens and the PV chrome from WP-102; copy and column labels are legacy text.
- A4 Mono (running PV) and IIS agree on every probed case here; if the capture finds a Mono-only behaviour it is
  recorded as *legacy runtime artifact* and the .NET rule is followed (WP-102 Q6 precedent).

## Approach
- `src/model/pv/sql.ts`: add `sqlLike(value, pattern)` (SQL Server LIKE, CI_AS) and `sqlCompareCi` (ORDER BY).
- `src/model/pv/clients.ts`: `ClientSearch(text)` (proc), `GetClient(id)`; `src/model/pv/accounts.ts`:
  `GetAccountsByClient(id)`, `GetAccount(id)`, `tryParseInt32(s)`. Over `SEED`, legacy column names.
- `src/model/pv/dateutil.ts` (or `webutil.ts`): `FormatDate` (`dd-MMM-yyyy` upper).
- `src/model/clientSearch.ts`: `buildClientSearch({ session item, err, action: enter|search(text)|page(n) })` →
  `{ err, msg, text, rows, page, pages, saved }`; `src/model/clientSummary.ts`: `buildClientSummary(index, cid)` →
  `{ redirect } | { header, accounts[], total }`. Pure, no React/window/clock.
- `src/model/pv/session.ts`: `PV_SCREENS` += `clients: 'ClientSearch'`, `c360: 'ClientSummary'`; `PV_LANDING = 'clients'`.
- UI: `src/screens/ClientSearch.tsx` (new), `src/screens/Client360.tsx` (replaced by the ClientSummary view),
  `src/App.tsx`/`types.ts`/`shell.ts`/`screens.ts` wiring (route, banner moves into Client Search, nav, holdings
  entry per Q2), `data-testid` on every compared value.
- Harness: `scripts/legacy-parity/capture-clients.mjs` (fetch via `pv-session.mjs`) → `fixtures/legacy/golden/clients.json`;
  `src/model/clients.parity.test.ts`; `scripts/legacy-parity/compare-clients.mjs` (Chrome, both apps side by side);
  `compare-rendered.mjs`/`capture-holdings.mjs` enter holdings via `acct` from the seed.
- Alternatives considered: re-running the search on restore instead of storing rows (A1: equivalent today because the
  seed is static, but the snapshot is the legacy semantics); server-side search (epic answer 4).

## Impacted components
| Component / file | Change |
|---|---|
| `src/model/pv/sql.ts`, `clients.ts`, `accounts.ts`, `dateutil.ts` (new/extended) + tests | Ports of `usp_ClientSearch`, `ClientData`, `AccountData`, `DateUtil.FormatDate`, `int.TryParse` |
| `src/model/clientSearch.ts`, `clientSummary.ts` (new) + tests, `clients.parity.test.ts` | Page builders; golden test |
| `src/model/pv/session.ts`, `README.md` | `PV_SCREENS`, `PV_LANDING`; README note for later slices |
| `src/App.tsx`, `src/types.ts`, `src/model/shell.ts`, `src/model/screens.ts`, `src/model/custody.ts` | Routes `clients`/`c360`, banner, nav, holdings entry (Q2) |
| `src/screens/ClientSearch.tsx` (new), `Client360.tsx`, `PortfolioDetail.tsx` + render tests | Screens; picker removal (Q2) |
| `scripts/legacy-parity/capture-clients.mjs`, `compare-clients.mjs` (new); `compare-rendered.mjs`, `capture-holdings.mjs`, `scripts/visual-diff.mjs` | Golden capture, side-by-side harness; holdings entry via seed |
| `fixtures/legacy/golden/clients.json` (new) | Captured legacy pages |
| `package.json` | New test files in `test:unit` |
| `specs/003-client-search-360/*`, `docs/aidlc/WP-103/*` | Spec/tasks/retro, plan, evidence |
| `server/`, `src/data.ts`, seed/archive fixtures | Unchanged |

## Risks and controls
- **Security.** Browser-side gate is a functional port, not a security boundary (epic A2). Search text is matched in
  memory (no query built from input, so no injection path); request-validation rule reused; seed text rendered as
  React text (FR-044); `cid`/`acct` parsed strictly as Int32 and only used as lookup keys; no new dependencies;
  session holds the search snapshot (synthetic client names/refs) only. `secure-coding` scan.
- **Data handling.** Synthetic legacy demo data only (client names, refs, accounts); nothing leaves the browser;
  `sessionStorage` gains `LastClientSearch`; no logging of rows. `data-handling` scan.
- **Compatibility.** `c360` stops being the Whitfield mockup and becomes gated (Q1); default/landing route changes
  to Client Search; holdings picker removed (Q2). Harnesses and visual-diff updated; slice-001 parity tests
  unchanged in data. No API/schema change.
- **Legacy quirks are requirements**: LIKE wildcards and trailing spaces, 100-char truncation, prefix-only ref match,
  closed accounts counted, page index kept on new search (Q4), restore on page 1 with empty box, `O`→Open else
  Closed, `-` rules, `0.00` for empty statements, Holdings link only with a statement, lenient `int.TryParse`.

## Test strategy
- Unit (`node --test`): one test per FR against `sql.ts` (LIKE table incl. every probed pattern), `clients.ts`,
  `accounts.ts`, `buildClientSearch`, `buildClientSummary` with `SEED` + the real archive (and a synthetic archive
  for the no-statement / no-account `-` branches, which the seed doesn't contain).
- Golden parity: `clients.parity.test.ts` deep-equals every captured legacy page: ~30 searches (each probed
  pattern), paging (page 2, new search from page 2 both ways), restore after search / empty search, `err` variants,
  request-validation reject, summary for **all 50 clients**, ~15 `cid` variants, 3 roles.
- Screen render tests (`react-dom/server`): Client Search (grid, pager, messages, banner), Client 360 (header,
  grid, links, `-`), holdings without picker.
- End-to-end (local stack, `e2e-local-validation`): legacy PV :8080 and modern `vite preview` :4173 side by side;
  `compare-clients.mjs` exits 0; `compare-rendered.mjs` green; recorded walkthrough legacy left / modern right:
  sign in → Client Search, search/paging/restore, `err=1`, open a client, Holdings link, closed account, Back.
- Coverage target: changed lines ≥ 80 % (`.aidlc/config.yml`).

## Verification skills
- [ ] test-coverage
- [ ] secure-coding
- [ ] data-handling
- [ ] design-system (UI only)
- [ ] e2e-local-validation

## Tasks
- [ ] 1. `specs/003-client-search-360/` spec, plan, tasks (FRs above, answers to Q1–Q4).
- [ ] 2. Golden capture `capture-clients.mjs` + `fixtures/legacy/golden/clients.json`.
- [ ] 3. `sql.ts` LIKE/ordering, `clients.ts`, `accounts.ts`, `FormatDate`, `tryParseInt32` test-first.
- [ ] 4. `buildClientSearch` (search, paging, restore, `err`, validation) test-first.
- [ ] 5. `buildClientSummary` (header, accounts, latest statement, `-` rules, total, redirects) test-first;
      `clients.parity.test.ts` green.
- [ ] 6. UI + wiring: Client Search and Client 360 screens, `PV_SCREENS`/`PV_LANDING`, nav, banner, holdings entry
      (Q2), Settlements link (Q3); render tests.
- [ ] 7. Harnesses: `compare-clients.mjs`; holdings harnesses and visual-diff updated; README note.
- [ ] 8. Verification: typecheck, lint, build, tests, coverage gate, secure-coding, data-handling, design-system,
      e2e-local-validation (side-by-side compare + recorded walkthrough on the final commit), visual-diff vs base.
- [ ] 9. `retro.md`, `docs/aidlc/WP-103/evidence.md`, PR into `feature/WP-101-legacy-pv-migration` (not merged).

## Rollback
Revert the WP-103 merge commit on `feature/WP-101-legacy-pv-migration`: `PV_LANDING` returns to `portfolio`, the
`c360` mockup and the holdings picker come back; no data or schema to migrate.

## Plan changes
| Date | Change | Reason | Re-approved by |
|---|---|---|---|
