# Implementation Plan: Client search and Client 360 (002)

**Branch**: `devin/1796702760-002-client-search-c360` (stacked on `devin/1796700345-phase2-scoping`) | **Spec**: [spec.md](spec.md)
**Shared decisions**: [../phase2-architecture.md](../phase2-architecture.md) (D1–D8)

## Summary

Port `ClientSearch.aspx` (`usp_ClientSearch`) and `ClientSummary.aspx` (`ClientData.GetClient`,
`AccountData.GetAccountsByClient`, latest-statement valuation) to pure TypeScript over the seed JSON and the
`virtual:pv-archive` MT535 index, render them on `c360` and the portal `home`, and prove parity against the
running legacy PV: the 23 slice-002 baseline cases, a full replay capture (every 1–3 character name/ref prefix,
every 2–3 character name substring, SQL edge-case texts, every pager page, all 50 summaries, malformed cids,
session/pager flows) and a side-by-side browser comparison.

## Technical Context

**Language/Version**: TypeScript 5 / React 18 / Vite 5 (browser); Node 22 + `tsx` for tests and capture scripts
**Primary Dependencies**: none new. Phase 1 `src/model/mt535.ts` (`Dec`, `getLatest`, `formatStatementDate`)
**Storage**: static fixtures only (D1): `fixtures/legacy/seed/{APP_USER,CLIENT,ACCOUNT}.json`, `virtual:pv-archive`
**Testing**: `node --test` (`npm run test:unit`), golden JSON captured from PV, Playwright side-by-side script
**Target Platform**: browser (no API, no `server/` change)
**Project Type**: web front end
**Constraints**: byte-for-byte output parity with PV for every compared value; legacy repo read-only
**Scale/Scope**: 50 clients, 120 accounts, full MT535 archive

## Legacy behaviour being ported (from PV source + live probes)

| Legacy | Behaviour | Port |
|---|---|---|
| `usp_ClientSearch @SearchText VARCHAR(100)` | `CLIENT_NAME LIKE '%'+t+'%' OR CLIENT_REF LIKE t+'%' ORDER BY CLIENT_NAME`; text as typed (no trim); `%` `_` `[..]` `[^..]` live; CI_AS; NVARCHAR→VARCHAR(100) best-fit + truncation; value trailing spaces ignored by LIKE | `pv/clientData.ts#clientSearch`, `pv/sqlCollation.ts` |
| SQL_Latin1_General_CP1_CI_AS ordering | per-byte weights, accent-blind pass first, `æ`/`ß` sort as `ae`/`ss` | `compareVarchar` (tables captured from the server) |
| `ClientSearch.aspx.cs` | `?err=1` → `You do not have access to that page.` on every request of that URL; Session `LastClientSearch` rebound on GET (page 1, empty box); `No clients found.`; GridView 25/page, numeric pager, PageIndex kept across searches and clamped on bind | `clientSearch.ts` (`buildClientSearchPage`, `onGet`/`onSearch`/`onPage`, `numericPager`) |
| `ClientSummary.aspx.cs` | `int.TryParse(cid)` else / unknown client → redirect to search; status/adviser/since labels; accounts by `ACCT_NO`; latest MT535 (`GetLatest`, resend = highest FileSeq); Σ `MktValGbp` `#,##0.00`; `-` + no Holdings link without statement; grand total over accounts with a statement | `clientSummary.ts#buildClientSummary`, `pv/webutil.ts#tryParseInt` |
| `WebUtil` | `StatusText`, `FmtDt`, `TryParseUkDate` | `pv/webutil.ts` (shared owner, D6) |

## Design

- **Model** (pure, node-testable): `src/model/pv/sqlCollation.ts`, `src/model/pv/clientData.ts`,
  `src/model/pv/webutil.ts`, `src/model/clientSearch.ts`, `src/model/clientSummary.ts`.
- **State** (D6 reserved fields): `pvSearch` (last search text = Session `LastClientSearch`; `?q=` + sessionStorage),
  `pvSearchPage` (gv.PageIndex), `pvClientId` (`?cid=`, malformed/unknown dropped = redirect). Browser glue in
  `src/model/clients.ts`; `App.tsx` reads them on load/popstate next to `readCustodyParams`.
- **Screens**: `screens.ts` 002 block builds `c360` (search page + summary with Holdings → `portfolio`,
  Settlements → `exceptions`, both via `?acct=`) and `homePv` (same summary). `Client360.tsx` replaces the mock
  Profile/Household and Accounts cards with the Client search and Client summary cards; drift/tasks/comms/docs
  stay. `ClientHome.tsx` shows the summary total and accounts when a client is in context, mock otherwise.
  `shell.ts#pvClientShell` sets the c360/home header for the client in context.
- **Portfolio picker (FR-010)**: `CUSTODY_ACCOUNTS` = `custodyAccounts(seed)` (all 120 accounts);
  `fixtures/legacy/reference/accounts.json` deleted; Phase 1 tests/scripts take the account list from the
  holdings golden + seed.

## Parity strategy

1. `fixtures/legacy/golden/baseline.json` slice-002 cases (23) → `clients.parity.test.ts`.
2. `scripts/legacy-parity/capture-clients.mjs` → `fixtures/legacy/golden/clients.json` (searches incl. all pager
   pages, 68 summary requests, 11 session flows) → replayed in `clients.parity.test.ts`.
3. `scripts/legacy-parity/capture-sql-collation.mjs` → collation tables + LIKE/ORDER BY/`usp_ClientSearch` goldens
   → `sqlCollation.test.ts`.
4. `scripts/legacy-parity/compare-clients-rendered.mjs`: legacy vs modern in Chrome.
5. Phase 1 `holdings.parity.test.ts` unchanged in substance (account source swapped to seed).

## Constitution Check

No `.specify/memory/constitution.md` gates beyond D1–D8; no new dependency, no API/server change, legacy read-only.

## Project Structure

```text
specs/002-client-search-and-c360/{spec.md,plan.md,tasks.md,retro.md,checklists/}
src/model/pv/{webutil.ts,sqlCollation.ts,clientData.ts}(+ .test.ts)
src/model/{clientSearch.ts,clientSummary.ts,clients.ts,clients.parity.test.ts}
src/model/{screens.ts,shell.ts,index.ts,custody.ts}, src/types.ts, src/App.tsx   (appended blocks)
src/screens/{Client360.tsx,ClientHome.tsx}
fixtures/legacy/collation/SQL_Latin1_General_CP1_CI_AS.json, fixtures/legacy/golden/{clients,sql-collation}.json
scripts/legacy-parity/{capture-clients.mjs,capture-sql-collation.mjs,compare-clients-rendered.mjs}
```

## Complexity Tracking

| Item | Why | Simpler alternative rejected |
|---|---|---|
| Captured collation tables instead of `localeCompare` | SC: order and LIKE must equal SQL Server for any input | `localeCompare`/`toLowerCase` differ on punctuation, accents, ligatures, `[a-c]` ranges |
| `App.tsx` edit (not in D6 table) | params must be read on load/popstate like `readCustodyParams` (D6); portal banner names the client in context | none without touching the app shell |
