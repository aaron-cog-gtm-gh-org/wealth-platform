---
name: migrate-slice
description: Migrate one legacy Portfolio Viewer (legacy-wealth-platform) page or feature into wealth-platform with proven parity. Use for "port/migrate X from legacy" and the bulk-migration slices (client/account master → c360, MT54x settlements → exceptions/activity, PositionCheck + RECON_NOTE → recon, auth/roles).
---

# Migrating a legacy slice

A slice is **done** when, for the same legacy input, the modern screen shows exactly what the legacy page
renders, the user has watched both apps side by side, and every difference is fixed or written down as a
legacy defect or an intentional change. Slice 001 (`specs/001-mt535-holdings/` in wealth-platform) is the
worked example: copy its shape, numbering and scripts.

## Steps

1. **PV up first**: `legacy-portfolio-viewer` skill (`pv-up.sh`, ~10 s when the blueprint has installed
   Mono/xsp). Done when the legacy page opens for one real account.
2. **Spec** `specs/NNN-<slice>/spec.md`. Read the page's `.aspx` + code-behind before the PV.Core/PV.Data code it
   calls: page rules (query-string validation, messages, defaults, redirects) live in the code-behind. One FR per
   field, rule and quirk; legacy quirks are requirements too. Done when every branch of the code-behind maps to an
   FR and the acceptance criteria read "identical to `<Page>.aspx` for the same input".
3. **Plan + tasks** `plan.md`, `tasks.md`. Record where the logic lives (front-end port in `src/model/` until
   001 plan D1, the backend question, is settled), which fixture accounts and why, and the field → view-model map.
   Tick a task only after its check has run; re-read `tasks.md` before reporting.
4. **Fixtures**: extend `scripts/legacy-parity/import-fixtures.mjs`; pick ~10 accounts covering every edge case
   (grep the legacy `archive/` and `db/seed/`) and copy the real files byte for byte. Never generate data.
   Done when every edge case in the spec names a fixture account.
5. **Golden**: write `capture-<page>.mjs` on the `capture-holdings.mjs` pattern. Done when the capture covers
   every FR's inputs, including missing and malformed parameters.
6. **Port**: pure TypeScript with the legacy names; the page itself becomes `build<Page>(…)` returning the
   golden's shape. Money/quantity rules: `swift-mt-parsing`. tsconfig targets ES2020 (no `Array.prototype.at`).
7. **Prove it in tests**: unit tests per FR, a golden test over every captured page, a full-archive replay.
   Done when all three report 0 mismatches and the new test files are in `test:unit` (`package.json`).
8. **Wire the screen**: a field in `src/model/screens.ts`, `UiState` seeded from the legacy query string, only
   the affected card changed, a `data-testid` on every compared value. `src/data.ts` stays untouched.
9. **Side by side**: `parity-validation`, all four tiers, then the recorded walkthrough. Done when the
   discrepancy table has no untriaged row and the video was recorded on the final commit.
10. **Regression + retro**: `typecheck`, `lint`, `build`, `test:unit`, `visual-diff` against the base branch
    (`testing-wealth-platform` repo skill), then `retro.md`: edge cases, discrepancies, what the next slice reuses.

## Report

Give the user the counts per parity tier, one line per discrepancy with its class and fix, the video, and the
PR. The PR stays unmerged until the user says otherwise.

## Next slices

| Slice | Legacy source | Modern target | Carry over |
|---|---|---|---|
| Client/account master → c360 | `ClientSearch.aspx`, `ClientSummary.aspx`, `PV.Data/ClientData`, `AccountData`, `db/seed/02_CLIENT`, `03_ACCOUNT` | `c360` | Replaces `fixtures/legacy/reference/accounts.json`; becomes the account entry point (removes 001's account picker). Keep `SAFE_CODE` normalization. |
| MT54x settlements → exceptions/activity | `SwiftParser.ParseConfirm`, `SettlementReader`, `Settlements.aspx`, `archive/mt54x/` | `exceptions`, `activity` | Reuse `parseMessage`, `parseDecimal`, `fieldQualifier`; CANC removes by `20C::PREV`, no FileSeq. |
| PositionCheck + RECON_NOTE → recon | `PV.Core/PositionCheck.cs`, `PositionCheck.aspx`, `PV.Data/ReconNoteData`, `RECON_NOTE` | recon (new) | Needs settlements first; uses `getStatement`/`getPrevious`. Notes are editable: `PV_KEEP_DB=1` keeps them. |
| Auth/roles | `Login.aspx`, `PV.Data/UserData`, `Web.config` | app shell | Removes the PVADMIN login from harnesses; SSO decision needed. |
