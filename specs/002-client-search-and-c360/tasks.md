# Tasks: Client search and Client 360 (002)

**Input**: [spec.md](spec.md), [plan.md](plan.md), [../phase2-architecture.md](../phase2-architecture.md)
**Tests**: required (D8): pure-port unit tests + golden replay; side-by-side render check.

## Phase 1: Setup / captures

- [x] T001 Bring up legacy PV on :8080 (pv-migration `legacy-portfolio-viewer` skill); confirm the 23 slice-002 cases in `fixtures/legacy/golden/baseline.json` reproduce
- [x] T002 [P] `scripts/legacy-parity/capture-sql-collation.mjs` → `fixtures/legacy/collation/SQL_Latin1_General_CP1_CI_AS.json` (byte weights, accent-blind weights, best-fit) and `fixtures/legacy/golden/sql-collation.json` (LIKE battery, ORDER BY, `usp_ClientSearch` texts)
- [x] T003 [P] `scripts/legacy-parity/capture-clients.mjs` → `fixtures/legacy/golden/clients.json` (searches + every pager page, 50 summaries + malformed cids, session flows)

## Phase 2: Foundational ports (pure TS)

- [x] T004 [P] `src/model/pv/webutil.ts` (`statusText`, `fmtDt`, `tryParseUkDate`, `tryParseInt`) + `webutil.test.ts`
- [x] T005 `src/model/pv/sqlCollation.ts` (`toVarchar`, `compareVarchar`, `likeVarchar`) + `sqlCollation.test.ts` replaying T002
- [x] T006 `src/model/pv/clientData.ts` (`clientSearch` = `usp_ClientSearch`, `getClient`, `getAccountsByClient`, `getAccount`, `custodyAccounts`)

## Phase 3: US1 client search (P1)

- [x] T007 [US1] `src/model/clientSearch.ts`: GridView paging (25, numeric pager, PageIndex clamp), `No clients found.`, `?err=1`, `LastClientSearch` GET/search/page transitions
- [x] T008 [US1] `clients.parity.test.ts`: baseline search cases + `clients.json` searches/pages/flows
- [x] T009 [US1] `src/types.ts` `pvSearch`/`pvSearchPage`/`pvClientId`; `src/model/clients.ts` (`?q=`, `?cid=`, sessionStorage); `App.tsx` reads them on load/popstate
- [x] T010 [US1] `Client360.tsx` Client search card with `c360-search-*` test ids

## Phase 4: US2 client summary (P1)

- [x] T011 [US2] `src/model/clientSummary.ts#buildClientSummary` (labels, accounts by ACCT_NO, latest MT535 incl. resend, Σ MktValGbp, `-`, grand total)
- [x] T012 [US2] `clients.parity.test.ts`: baseline summary cases + all 68 captured summary requests + edge cases (no adviser, dormant/closed, no statement, resend)
- [x] T013 [US2] `screens.ts` 002 block (`c360`, `homePv`), Holdings → `portfolio`, Settlements → `exceptions` via `?acct=`; `Client360.tsx` Client summary card (`c360-summary-*`); `shell.ts#pvClientShell` header

## Phase 5: US3 portal home + portfolio picker (P2)

- [x] T014 [US3] `ClientHome.tsx` renders `homePv` (`home-pv-*`) when a client is in context
- [x] T015 [US3] `custody.ts`: `CUSTODY_ACCOUNTS` from seed (`custodyAccounts`); delete `fixtures/legacy/reference/accounts.json`; Phase 1 test/scripts take accounts from the holdings golden + seed

## Phase 6: Polish / validation (D8)

- [x] T016 `package.json` `test:unit` += new tests; `npm run typecheck`, `lint`, `build`, `test:unit`
- [x] T017 `scripts/legacy-parity/compare-clients-rendered.mjs` side-by-side vs PV; `scripts/visual-diff.mjs` vs base branch
- [x] T018 [retro.md](retro.md)

## Dependencies

T002 → T005 → T006 → T007/T011 → T009/T013 → T010/T014; T003 → T008/T012; T006 → T015.
