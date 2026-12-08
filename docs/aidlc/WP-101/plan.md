---
ticket: WP-101
title: Migrate legacy Portfolio Viewer (legacy-wealth-platform) into wealth-platform
status: approved
author: Devin (AI-assisted)
approved_by: Aaron Diamond-Reivich (aarondr77) — "Approve and continue to the next phase"
approved_at: 2026-12-08T20:12:00+05:30
risk: medium
---

# WP-101: Migrate legacy Portfolio Viewer into wealth-platform

## Context
The ops desk still uses the legacy Portfolio Viewer (`aaron-cog-gtm-gh-org/legacy-wealth-platform`, ASP.NET Web
Forms 4.x + SQL Server + a SWIFT MT535/MT54x file archive). Slice 001 (`Holdings.aspx` → portfolio holdings card,
`specs/001-mt535-holdings/`) is already on `main`. WP-101 migrates every remaining legacy page so the legacy app can
be retired. There is no Jira ticket yet; WP-101 is the working key agreed with the requester. This plan is the epic
plan. Each slice gets its own sub-ticket, plan, approval and PR (see Tasks).

## Acceptance criteria
- [ ] AC1 Every legacy page has a modern equivalent in wealth-platform: Login + session + role gating, ClientSearch,
      ClientSummary, Settlements, PositionCheck (incl. Check all and RECON_NOTE edit), MessageBrowser, Admin, Error.
      (Holdings is done in slice 001.)
- [ ] AC2 **Data parity:** for the same input (query string, form values, signed-in role, archive and seed data) the
      modern screen shows exactly the data the legacy page renders: same rows, same order, same values and number/date
      formatting, same messages, same redirects and access decisions. Visual/layout differences are allowed.
- [ ] AC3 Each slice proves AC2 with unit tests per requirement, a golden test against pages captured from the running
      legacy app, and a recorded side-by-side walkthrough (legacy left, modern right).
- [ ] AC4 Slice 001 behaviour is unchanged (its parity tests stay green).
- [ ] AC5 wealth-platform is opted into AIDLC (`.aidlc/config.yml`) and `test:unit` produces an LCOV report, so the
      coverage gate (≥ 80 % of changed production lines) applies to every WP-101 push.
- [ ] AC6 Lint, typecheck, build, unit/backend tests and the `validation.yml` CI job pass on the final PR.

## Questions and answers
| # | Question | Answer | Answered by |
|---|---|---|---|
| 1 | What's the Jira key? Please paste the acceptance criteria too, since I can't read Jira. (Recommended: one epic with one ticket per slice, e.g. WP-101…106.) | "I dont' have one for this. Pretent is it WP101" | Aaron Diamond-Reivich, 2026-12-08 |
| 2 | Can I commit `.aidlc/config.yml` to `main` (base `main`, 80% of changed lines covered) and add an lcov coverage report to `test:unit`? (Recommended: yes, as a small first PR.) | "Yes." | Aaron Diamond-Reivich, 2026-12-08 |
| 3 | The existing stack (#78–#86): keep its specs, fixtures and parity scripts as reference only and re-implement each slice from `main` under an approved plan, then close the stack? Alternatives: write plans after the fact for the existing code, or merge it as is. | "Reimplement this as if we had not alredy done the implemetnation" | Aaron Diamond-Reivich, 2026-12-08 |
| 4 | Architecture: move the security-relevant parts to the server (Express `/api/pv` for login, role checks and recon-note saves, modern password hashing)? | "Not for now. Keep the architecture as is" | Aaron Diamond-Reivich, 2026-12-08 |
| 5 | Parity bar: output identical to the legacy page for the same input, with a side-by-side recording per slice? | "It is okay to have some visual differences. We just need the data to be exact" | Aaron Diamond-Reivich, 2026-12-08 |
| 6 | Order and execution: auth first, then client search/360, then settlements, then position check/recon, then message browser, then admin; one child session per slice, each with its own plan, approval and PR; parent merges and re-verifies? | "Sounds good" | Aaron Diamond-Reivich, 2026-12-08 |
| 7 | Fix the `rbc-jira` MCP connection, or paste the ticket? | "Don't use Jira for now" | Aaron Diamond-Reivich, 2026-12-08 |

Assumptions that follow from the answers (approve or correct with this plan):
- A1 Slice sub-ticket keys are WP-102 … WP-107 (Tasks). They are working keys like WP-101; no Jira is read or written.
- A2 "Keep the architecture as is" means the slice 001 architecture on `main`: legacy logic ported to pure
  TypeScript in `src/model/`, running in the browser over fixtures imported byte for byte from the legacy repo;
  `server/` is not changed. Sign-in is therefore a functional port, **not a security boundary** (see Risks).
- A3 The unmerged PRs #77–#86 are not read, reused or merged. They are closed once WP-101 lands on `main`
  (or earlier if you prefer).

## Approach
**Discovery (legacy).** 822 lines of page code-behind (`src/PV.Web/*.aspx.cs`, `App_Code/BasePage.cs`,
`App_Code/WebUtil.cs`, `Site.Master.cs`) over `PV.Core` (SWIFT parsing, `ArchiveIndex`, `PositionBuilder`,
`SettlementReader`, `PositionCheck`) and `PV.Data` (`UserData`, `ClientData`, `AccountData`, `InstrumentData`,
`ReconNoteData` → 5 tables `APP_USER`, `CLIENT`, `ACCOUNT`, `INSTRUMENT`, `RECON_NOTE`, and procs
`usp_GetUserByName`, `usp_SetLastLogin`, `usp_ClientSearch`). Archive: 3,073 MT535 + 2,971 MT54x files (25 MB).
`main` today has only the 10-account MT535 subset and the `ACCOUNT`/`INSTRUMENT` extracts used by slice 001.

**Shared shape (every slice, follows slice 001).**
- `src/model/pv/<area>.ts`: the PV.Core / PV.Data port with legacy names, one function per C# method/proc, each
  query reproducing the SQL's filter, join and `ORDER BY` over the seed rows.
- `src/model/<page>.ts`: the page as a pure `build<Page>(ctx, input) → <Page>Page` whose fields are the strings
  legacy renders (already formatted). No React, `window` or clock: "today"/"now" are arguments.
- `src/model/screens.ts` maps the page object to the screen view model; `src/screens/*.tsx` renders it with
  `data-testid` on every compared value. Money/quantities use the bigint `Dec` helpers in `src/model/mt535.ts`.
- Legacy state (session `UserName`/`Role`/`UserId`, `LastClientSearch`) lives in `sessionStorage`; the two legacy
  writes (`APP_USER.LAST_LOGIN_DT`, `RECON_NOTE` save) go through one `PvStore` interface backed by `localStorage`,
  so a future API can replace it without touching the ports.
- Query strings are the legacy ones (`?cid=`, `?acct=&from=&to=`, `?acct=&stmt=`, `?type=&date=&file=`), so deep
  links and redirects behave like the legacy pages.

**Foundation (in this epic, before the slices).** One shared set of fixtures and helpers so slice PRs don't collide:
extend `scripts/legacy-parity/import-fixtures.mjs` to copy the **whole** archive (both message types, `-text` in
`.gitattributes`) and all five seed tables as JSON; one archive loader for the bundle and tests; shared
`WebUtil` formatters (`FmtDt`, `TryParseUkDate`, `StatusText`); the `PvStore` interface; a generic golden-capture
helper for the running legacy app. Slice 001 switches to the shared loader with its parity tests unchanged.

**Alternatives considered.** Server-side `/api/pv` (rejected for now, answer 4). Building on the existing stack
(rejected, answer 3). One big PR (rejected: per-slice approval and review, answer 6).

## Impacted components
| Component / file | Change |
|---|---|
| `.aidlc/config.yml` (new) | Opt in: `base_branch: main`, `changed_lines_min: 80` |
| `package.json` | `test:unit` writes `coverage/lcov.info` (Node 22 `--experimental-test-coverage`, lcov + spec reporters); new test files added |
| `.gitignore` | `coverage/` |
| `fixtures/legacy/archive/{mt535,mt54x}/`, `fixtures/legacy/seed/*.json`, `fixtures/legacy/golden/*.json` | Full legacy archive + seed (byte-for-byte copies), golden pages captured from legacy |
| `scripts/legacy-parity/*` | Import extended; `capture-<page>.mjs` and `compare-<page>.mjs` per slice |
| `src/model/pv/*.ts` (new) | Ports: webutil, store, users/auth, clients, accounts, settlements, position check, archive index |
| `src/model/<page>.ts` (new) | `buildLogin`, `buildClientSearch`, `buildClientSummary`, `buildSettlements`, `buildPositionCheck`, `buildMessageBrowser`, `buildAdmin` |
| `src/model/custody.ts`, `screens.ts`, `shell.ts`, `src/types.ts`, `src/App.tsx` | Shared archive loader; screen/view-model wiring; nav visibility by role; `UiState` fields |
| `src/screens/*.tsx` | New screens (sign-in, client search, settlements, position check, message browser, admin) and Client 360 custody view; existing screens only where a slice maps onto them |
| `server/`, `src/data.ts` | Unchanged |
| `docs/aidlc/WP-10x/` | Plan + evidence per ticket |

## Risks and controls
- **Security.** Sign-in, session and role gating run in the browser (A2): anyone with the bundle can read the
  fixtures and bypass the gate. Controls: documented as a functional port, not a security boundary, in the plan,
  code and PR; no real users or credentials; the seed's SHA-1 password hashes are the legacy demo values, compared
  with Web Crypto, never logged. MessageBrowser keeps the legacy rule of resolving `file=` only by exact name in the
  archive index (no path built from input) and renders raw text escaped (React text nodes, no `dangerouslySetInnerHTML`).
  No new endpoints. New dev dependencies, if any, are pinned and pass `npm audit`. `secure-coding` scan per PR.
- **Data handling.** All data is synthetic legacy demo data (no real client data); fixtures are byte-for-byte
  copies, never generated. `data-handling` diff scan per PR. Nothing is sent off the browser; `localStorage` holds
  only recon notes and last-login times.
- **Compatibility.** No API or schema change. Slice 001's portfolio card and parity tests must stay identical.
  Bundle size grows with the full archive (≈25 MB raw, compresses well); measured in the foundation PR, and the
  archive is loaded lazily if the main chunk grows beyond what Vite builds cleanly.
- **Legacy quirks are requirements** (data exact): e.g. `ClientSearch` `LIKE` wildcards, `ClientSummary`
  `MKTVAL` "-" for no statement, `Settlements` 90-day window ending at the latest statement, MessageBrowser's
  `dd/MM/yyyy` dates, PositionCheck "No previous statement" handling. Each slice spec lists them; genuine legacy
  defects are written down, and fixed only with your approval in that slice's plan.

## Test strategy
- Unit: one test per slice requirement against `build<Page>()` and the `src/model/pv/*` ports, using real archive
  files and seed rows.
- Golden parity: `build<Page>()` deep-equals every page captured from the running legacy PV (`pv-up.sh`, :8080) for
  that slice's inputs, including missing/malformed parameters and each role.
- Screen render tests: `react-dom/server` renders of the new screens in `node --test`, so UI lines are covered too.
- End-to-end journeys (local stack, `e2e-local-validation`): legacy PV :8080 and modern app (`vite preview`
  :4173 + API :3001 + Postgres) side by side; scripted `compare-<page>.mjs` text comparison and one recorded
  walkthrough per slice. Final epic run: all journeys on the merged branch.
- Coverage target: changed lines ≥ 80 % (`.aidlc/config.yml`), enforced by the coverage gate.

## Verification skills
- [ ] test-coverage
- [ ] secure-coding
- [ ] data-handling
- [ ] design-system (UI only)
- [ ] e2e-local-validation

## Tasks
Integration branch: `feature/WP-101-legacy-pv-migration` (this branch). Slice PRs target it; the parent session merges
each, re-runs the full suite and parity harnesses, and opens the final WP-101 PR to `main` with the evidence pack.
- [x] 1. Opt in: PR to `main` with `.aidlc/config.yml`, LCOV output from `test:unit`, `coverage/` ignored. Merged by
      the parent session on approval of this plan (the gate reads thresholds from `main`).
- [ ] 2. Foundation (parent): full archive + seed fixtures, shared loader, `WebUtil` helpers, `PvStore`, capture helper;
      slice 001 green on the shared loader.
- [ ] 3. WP-102 Auth: `Login.aspx`, `Site.Master` nav/user/log out, `BasePage` session + role gate, `Error.aspx`,
      last-login write. Child session.
- [ ] 4. WP-103 Client search + Client 360: `ClientSearch.aspx` (search, 25-row paging, `err=1`, last search restore),
      `ClientSummary.aspx` (accounts, latest statement, GBP totals); becomes the account entry point into Holdings.
      Child session.
- [ ] 5. WP-104 Settlements: `Settlements.aspx` + `SettlementReader`/`ParseConfirm` (MT54x, CANC, date window,
      `ToAmount`). Child session.
- [ ] 6. WP-105 Position check + recon: `PositionCheck.aspx` + `PositionCheck.Run` (per account/date, Check all, inline
      RECON_NOTE edit via `PvStore`). Needs WP-104. Child session.
- [ ] 7. WP-106 Message browser: `MessageBrowser.aspx` (filters, 50-row paging, raw file view). Child session.
- [ ] 8. WP-107 Admin: `Admin.aspx` (archive stats, reload, user list). Child session.
- [ ] 9. Epic verification (parent): full suite, all golden/compare harnesses, recorded end-to-end walkthrough of every
      page on the merged branch, `docs/aidlc/WP-101/evidence.md`, final PR to `main`; close #77–#86.

Each child session starts from the integration branch after its dependencies are merged, writes
`docs/aidlc/WP-10x/plan.md` (spec of every code-behind branch as a requirement), and waits for your approval before
writing code. Merge order follows tasks 3–8; children whose dependencies are met may work in parallel.

## Rollback
Every slice adds new screens and model files; reverting its merge commit on the integration branch (or the final
merge on `main`) restores the previous app. The opt-in PR is reverted independently. No data or schema migrations.

## Plan changes
| Date | Change | Reason | Re-approved by |
|---|---|---|---|
