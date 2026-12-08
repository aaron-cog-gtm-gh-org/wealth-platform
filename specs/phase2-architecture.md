# Phase 2 architecture: shared decisions for slices 002–007

**Status:** decided (Stage A) · **Applies to:** every Phase 2 slice session (`specs/002`…`specs/007`)
**Source of truth:** the running legacy Portfolio Viewer (PV) at `:8080` (`legacy-portfolio-viewer` skill), else
`fixtures/legacy/golden/*.json` captured from it. **Worked example:** `specs/001-mt535-holdings/`.

Every slice session follows these decisions. A slice that needs to deviate records it under "Deviations" in its own
`plan.md` and states why; it does not change this file in the same PR.

## Legacy inventory

| Legacy page | Code-behind gate | PV.Core / PV.Data it calls | Tables | Slice |
|---|---|---|---|---|
| `Login.aspx` | none | `UserData.GetUserByName` (`usp_GetUserByName`), `HashPassword` (SHA1), `SetLastLogin` (`usp_SetLastLogin`) | `APP_USER` | 006 |
| `Site.Master` (nav, user, log out), `App_Code/BasePage.cs` (session + role gate) | n/a | — | — | 006 |
| `ClientSearch.aspx` | signed in | `ClientData.Search` (`usp_ClientSearch`), `WebUtil.StatusText` | `CLIENT`, `APP_USER`, `ACCOUNT` (count) | 002 |
| `ClientSummary.aspx` | signed in | `ClientData.GetClient`, `AccountData.GetAccountsByClient`, `PositionBuilder.GetLatest` | `CLIENT`, `APP_USER`, `ACCOUNT` + MT535 archive | 002 |
| `Holdings.aspx` | signed in | done in Phase 1 (`src/model/holdings.ts`) | `ACCOUNT`, `INSTRUMENT` + MT535 | 001 |
| `Settlements.aspx` | signed in | `AccountData.GetAccount`, `PositionBuilder.GetLatest`, `SettlementReader.GetSettlements` / `ToAmount`, `SwiftParser.ParseConfirm`, `InstrumentName` | `ACCOUNT`, `INSTRUMENT` + MT54x | 003 |
| `PositionCheck.aspx` | `OPS`, `ADMIN` | `AccountData.GetAllAccounts`, `PositionBuilder.GetStatementDates/GetStatement/GetPrevious`, `PositionCheck.Run`, `SettlementReader`, `ReconNoteData.GetNotes/SaveNote` | `ACCOUNT`, `CLIENT`, `INSTRUMENT`, `RECON_NOTE` + MT535 + MT54x | 004 |
| `MessageBrowser.aspx` | `OPS`, `ADMIN` | `ArchiveIndex.Files` (`MakeEntry`), file read + `HtmlEncode` | archive only | 005 |
| `Admin.aspx` | `ADMIN` | `ArchiveIndex` counters + `Reload`, `InstrumentData.ResetCache`, `UserData.GetAllUsers` | `APP_USER` + archive | 007 |

`SqlHelper` is a thin ADO.NET wrapper (text queries and procs → `DataTable`); it has no behaviour to port. Each
query above becomes a pure function over the seed rows (D2) that reproduces the SQL's filter, join and `ORDER BY`.

## D1. Front-end data access: TypeScript port (no API layer in Phase 2)

**Decision.** Phase 2 keeps Phase 1's approach: legacy logic is ported to **pure, dependency-free TypeScript in
`src/model/`** and runs in the browser over static fixtures. No `/api/pv/*` endpoints, no SQL Server or Postgres
access for PV data, and `server/` is not touched by slices 002–007.

**Why.**
- Phase 1 proved the port (`mt535.ts`, `holdings.ts`): 0 mismatches against every captured legacy page, unit-testable
  per C# function, no extra runtime in the parity harness.
- Stage B requires each screen to be wired "off static fixtures for that screen only"; a port does that directly.
- PV's data is small (50 clients, 120 accounts, 6 users, 13 notes, 6,044 archive files ≈ 9 MB) and read-mostly.
- Parity is checked by comparing `build<Page>()` output to the legacy golden for the same input; an API would add a
  transport layer to the comparison without changing the result.

**Shape every slice follows.**
- `src/model/pv/<area>.ts`: the PV.Core / PV.Data port, keeping legacy names (`getSettlements`, `toAmount`,
  `runPositionCheck`, `clientSearch`, …) so each function can be read against its C# original.
- `src/model/<page>.ts`: the page as `build<Page>(ctx, input) → <Page>Page`, a plain object in the golden's field
  shape (strings already formatted as legacy renders them). No React, no `window`, no clock: "today" and "now" are
  arguments.
- `src/model/screens.ts` maps the page object to the screen's view model; `src/screens/*.tsx` only renders it.
- Money and quantities use the `Dec` bigint decimal from `src/model/mt535.ts` (`parseDecimal`, `addDec`,
  `fmtQty`, `fmtMoney`, `fmtPx`); never `number` arithmetic. Dates are `yyyyMMdd` strings; `formatStatementDate`
  gives `dd-MMM-yyyy` upper case (`DateUtil.FormatDate`). New shared formatters (`WebUtil.FmtDt` = `dd/MM/yyyy`,
  `TryParseUkDate`, `StatusText`) go in `src/model/pv/webutil.ts`, owned by 002 (first to need them); later slices
  import, not copy.

**Writes.** Legacy has two writes: `RECON_NOTE` save (004) and `APP_USER.LAST_LOGIN_DT` on login (006). Both go
through one interface so an API can replace the browser store later without touching the ports:

```ts
// src/model/pv/store.ts (owned by 004; 006 adds lastLogin)
export interface PvStore {
  reconNotes(acctId: number, stmtYmd: string): ReconNoteRow[];          // seed rows overlaid with saved rows
  saveReconNote(row: Omit<ReconNoteRow, 'UPDATED_DT'>, now: Date): void; // update-first, else insert (SaveNote)
  lastLogin(userId: number): string | null;
  setLastLogin(userId: number, now: Date): void;
}
```

The Phase 2 implementation is `browserStore()`: seed JSON overlaid with `localStorage` key `pv.store.v1`
(`resetStore()` clears it, used by tests and before every Stage C flow).

**Auth (006) is a parity port, not a security boundary.** The browser compares `SHA1(password)` with `PWD_HASH`
from `APP_USER.json`, which ships the hashes in the bundle. That is acceptable for the side-by-side demo only.
Production auth must move server-side (or to SSO) before real users: 006's spec lists this as a follow-up and the
validation report must repeat it.

**Later (out of Phase 2).** If PV data moves behind the Express API, the seam is `PvStore` plus the seed/archive
loaders; the `build<Page>` functions and their golden tests stay unchanged.

## D2. Seed data: the five tables as JSON

`scripts/legacy-parity/import-fixtures.mjs <legacy checkout>` parses `db/seed/0N_<TABLE>.sql` and writes
`fixtures/legacy/seed/{APP_USER,CLIENT,ACCOUNT,INSTRUMENT,RECON_NOTE}.json`, one object per `INSERT`, keyed by the
SQL column names. Typed access is `src/model/pv/seed.ts` (`APP_USER`, `CLIENT`, `ACCOUNT`, `INSTRUMENT`,
`RECON_NOTE`). Rules:

- Values stay exactly as seeded: `ACCT_TYPE` `'SIPP '` keeps its trailing space, `SAFE_CODE` stays unpadded,
  `RECON_NOTE.STATUS_CD` keeps the pre-2017 codes `O`/`C` alongside `OPEN`/`CHASED`/`RESOLVED`/`WRITEOFF`.
- `DATETIME` → `yyyy-MM-dd` or `yyyy-MM-dd HH:mm` string; `NULL` → `null`. `LAST_LOGIN_DT` is absent in the seed
  (never logged in) and is supplied by `PvStore`.
- SQL semantics a port must reproduce, not the JSON order: `ORDER BY` clauses, `LIKE` wildcards (`%`, `_`, `[`),
  SQL Server's default case-insensitive collation for `=` and `LIKE`, `CHAR(12)` ISIN padding trimmed by
  `ReconNoteData`, `UPPER(LTRIM(RTRIM(@Username)))` in `usp_GetUserByName`.
- Never edit the JSON by hand; re-run the importer. Phase 1's `fixtures/legacy/reference/{accounts,instruments}.json`
  stay until 002 replaces the portfolio account picker, then are removed by 002.

| Table | Rows | Notable seed cases |
|---|---|---|
| `APP_USER` | 6 | 3 active (`PVADMIN` ADMIN, `JSMITH` ADVISER, `LBRENNAN` OPS) share password `portfolio1`; 3 inactive (`RMCKAY`, `DHOLT`, `TGARNER`) have other, unknown passwords |
| `CLIENT` | 50 | 49 `A`, 1 `D` (1030); no adviser: 1032, 1044, 1067 |
| `ACCOUNT` | 120 | 2 closed (2116, 2140); every `SAFE_CODE` is 5 digits (padded to 7 to match MT54x, compared without leading zeros for MT535); `'SIPP '`; all have MT535 statements |
| `INSTRUMENT` | 302 | names for MT535 and MT54x ISINs; unknown ISINs render `UNKNOWN INSTRUMENT {isin}` |
| `RECON_NOTE` | 13 | legacy codes `O`/`C`; live 2026 notes e.g. 2038 / `GB00ZZ003373` / 2026-06-26 `OPEN` |

## D3. Archive fixtures: the whole legacy archive, byte for byte

- The importer copies **every** file of `legacy-wealth-platform/archive/` to `fixtures/legacy/archive/`, keeping the
  layout: `mt535/*.txt` (3,073) and `mt54x/<yyyyMMdd>/*.txt` (2,971 in 122 day folders). Verified with
  `diff -r` (identical). Never generate, trim or re-encode a file: CRLF/LF mix, padding and odd values are test data.
- The app reads the archive through the Vite virtual module **`virtual:pv-archive`** (`vite.config.ts`, types in
  `src/pv-archive.d.ts`): `{ path, name, size, text }[]` sorted by path, `path` relative to the archive root
  (`mt535/MT535_16558_20261009_001.txt`, `mt54x/20260715/MT545_16056_20260715_002.txt`), `size` the byte length on
  disk (Message Browser's Size column). Phase 1's `custodyIndex()` now reads MT535 from it.
  In `vite build` the module inlines the archive as `JSON.parse("…")`. Under `vite` dev it is a top-level
  `await fetch('/@pv-archive.json')` served by the plugin's middleware, because the dev transform pipeline runs out of
  Node's default heap on a ~60 MB module. Consumers import it the same way in both modes.
- Node tests read `fixtures/legacy/archive/` directly with `fs` (as `mt535.test.ts` does).
- Slices must not import archive files individually (`import.meta.glob`) — one module, one copy in the bundle
  (≈10 MB, 1.2 MB gzip). A slice that needs lazy loading changes the plugin, not its callers.
- Archive edge cases slices must cover (grep results, Stage A):

| Case | Files | Slice |
|---|---|---|
| MT535 resend, highest `FileSeq` wins | `MT535_16558_20260626_00{2,3}.txt` | 001, 002, 004 |
| MT54x `23G:CANC` cancelling a confirm in the same day folder | 9 folders, e.g. `20260428/MT547_14397_20260428_004.txt` → `_003` | 003, 004 |
| `CANC` whose `20C::PREV` is in the previous day folder (legacy does **not** remove it) | `20260715/MT545_16056_20260715_002.txt` → `20260714/…_001` (acct 2145) | 003, 004 |
| `97A::SAFE` 8 digits (never equals `SAFE_CODE.PadLeft(7,'0')`, so invisible on Settlements/PositionCheck) | `20260916/MT544_11397_…`, `20260916/MT545_10554_…` (accts 2129, 2125) | 003, 004, 005 |
| No `19A::ESTT` (Amount `0.00`, Ccy blank) | 177 files, e.g. `MT544_17220_20260420_001.txt` | 003 |
| One-digit fraction `GBP21637,5` (`ToAmount` → 21,637.05) | 240 files, e.g. `MT545_12203_20260701_001.txt` | 003 |
| MT types | 112 MT544, 1,496 MT545, 65 MT546, 1,298 MT547 | 003 |

## D4. Expected-output fixtures (goldens)

- `fixtures/legacy/golden/holdings.json` — Phase 1, `Holdings.aspx`.
- `fixtures/legacy/golden/baseline.json` — Phase 2 Stage A baseline, written by
  `scripts/legacy-parity/capture-baseline.mjs` against the running PV: 102 cases over Login (incl. role gates and
  log out), ClientSearch, ClientSummary, Settlements, PositionCheck (incl. inline edit and Check All), MessageBrowser
  (lists, filters, paging, raw files, path traversal) and Admin. Each case is `{ slice, id, steps, status,
  location, page }`; `page` is the field-level view: `labels` (by control id), `inputs`, `selects` (options +
  selected), `grids` (header, rows of cells with text/href/links/img/options, pager), `nav`, `raw`.
- The baseline is read-only (no note saved, no archive reload). It is the Stage C fallback if PV cannot run.
- Each slice adds its own exhaustive capture (`capture-<page>.mjs`, e.g. Settlements for all 120 accounts) on the
  `capture-holdings.mjs` / `capture-baseline.mjs` pattern; reuse `parsePage` and `Session` from
  `capture-baseline.mjs` instead of copying them.
- Volatile fields, compared by shape only: Admin `lblLoaded`, `lblMs`, user `Last Login`; position-check `Updated`
  after a save; absolute paths `lblRoot` / `lblPath` (compare the part after the archive root, D3).
- Clock: legacy uses `DateTime.Today` only when an account has no MT535 statement (Settlements default range) —
  no seeded account hits it; ports take `today` as an argument and tests pin it.

## D5. Screen mapping

| Legacy page | Modern screen (`Screen` id) | File | Slice | Notes |
|---|---|---|---|---|
| `Login.aspx`, `Site.Master` log out | sign-in gate in the app shell (no `Screen` id) | `src/screens/Login.tsx`, `src/App.tsx`, `src/model/shell.ts` | 006 | lands last; until then `currentSession()` = PVADMIN (`src/model/pv/session.ts`) |
| `BasePage` role gate, `Site.Master` nav | nav visibility + `?err=1` banner equivalent | `src/model/shell.ts` | 006 | ADVISER: c360/portfolio/exceptions/activity; OPS adds recon, messages; ADMIN adds admin |
| `ClientSearch.aspx` | `c360` – client search card | `src/screens/Client360.tsx` | 002 | `?screen=c360&q=` |
| `ClientSummary.aspx` | `c360` – client summary + accounts; `home` – portal summary for the same client | `Client360.tsx`, `ClientHome.tsx` | 002 | `?cid=`; Holdings link → `portfolio`, Settlements link → `exceptions` |
| `Holdings.aspx` | `portfolio` | `src/screens/PortfolioDetail.tsx` | 001 | regression only; 002 replaces the account picker with c360 navigation |
| `Settlements.aspx` | `exceptions` – settlements list + confirmation detail; `activity` – client view of the same list | `SettlementExceptions.tsx`, `ActivityStatus.tsx` | 003 | `?acct=&from=&to=`; detail links to `messages&file=` |
| `PositionCheck.aspx` | `recon` (new) | `src/screens/Reconciliation.tsx` | 004 | `?acct=&stmt=`; Check All; inline status/note edit |
| `MessageBrowser.aspx` | `messages` (new) | `src/screens/MessageBrowser.tsx` | 005 | `?type=&date=&file=` |
| `Admin.aspx` | `admin` (new) | `src/screens/Admin.tsx` | 007 | archive stats, reload, users |

New `Screen` ids are added to `SCREENS` in `src/types.ts` by the slice that owns them; nav entries go in
`NAV_GROUPS` (`src/model/shell.ts`) under "Operations" (`recon`, `messages`, `admin`).

## D6. State, URLs and ownership of shared files

- URL parameters reuse the legacy query names on the modern screen (`cid`, `acct`, `stmt`, `from`, `to`, `type`,
  `date`, `file`), read on load and pushed on change, as `readCustodyParams`/`pushCustodyParams` do.
- `UiState` fields, reserved so parallel slices do not collide: 002 `pvSearch`, `pvSearchPage`, `pvClientId`;
  003 `custodyAcct` (shared with 001), `settleFrom`, `settleTo`, `settleSel`; 004 `reconAcct`, `reconStmt`,
  `reconAllDate`, `reconEdit`; 005 `msgType`, `msgDate`, `msgSafe`, `msgPage`, `msgFile`; 007 `adminMsg`.
  006 keeps the session outside `UiState` (`currentSession()`).
- Shared files and their owner (others only append):

| File | Owner | Others |
|---|---|---|
| `src/model/pv/seed.ts`, `session.ts`, `virtual:pv-archive` | Stage A | read only; 006 replaces `currentSession` |
| `src/model/pv/webutil.ts` | 002 | import |
| `src/model/pv/mt54x.ts` (`parseConfirm`, `buildConfirmIndex`, `getSettlements`, `toAmount`) | 003 | 004, 005, 007 import |
| `src/model/pv/store.ts` (`PvStore`) | 004 | 006 adds `lastLogin` |
| `src/model/screens.ts`, `src/types.ts`, `src/model/shell.ts`, `package.json` `test:unit` | — | each slice appends its own block; the parent resolves merge order |

## D7. Stage B order and dependencies

| Slice | Depends on | Can start | Merge order |
|---|---|---|---|
| 002 client search + c360 | Stage A | immediately | 1 |
| 003 settlements | Stage A | immediately | 2 |
| 005 message browser | Stage A | immediately | 3 |
| 004 position check + recon | 003 (`mt54x.ts`) | stacked on 003's branch | 4 (after 003) |
| 007 admin | 003 (confirmation counts) | stacked on 003's branch | 5 (lowest priority) |
| 006 auth | all others (role gating of their screens) | after 002–005 merge | last |

Every slice assumes an authenticated PVADMIN context (D1) until 006.

## D8. Definition of done per slice (from `migrate-slice`)

`plan.md` + `tasks.md` under the slice folder; port with unit tests per FR; a golden test over every captured case
for its pages with 0 mismatches; a full-archive replay where the page reads the archive; the screen wired in
`src/model/screens.ts` with a `data-testid` on every compared value; `typecheck`, `lint`, `build`, `test:unit`
green and `visual-diff` unchanged outside the slice's cards; a side-by-side recording vs. PV; `retro.md`.
