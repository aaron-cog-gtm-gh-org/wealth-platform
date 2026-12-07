---
name: migrating-legacy-slice
description: Migrate one Portfolio Viewer (legacy-wealth-platform) page or feature into wealth-platform with proven parity. Use for the slice child sessions (client/account master → c360, MT54x settlements → exceptions/activity, PositionCheck + RECON_NOTE → recon, auth/roles) or any "port X from legacy" request.
---

# Migrating a legacy slice

A slice is done when the modern screen shows, for the same legacy input, exactly what the legacy page renders,
and every difference is either fixed or written down as a legacy defect or an intentional change.
Slice 001 (`specs/001-mt535-holdings/`) is the worked example; copy its shape, numbering and scripts.

## Steps

1. **Bring PV up first** with the `legacy-portfolio-viewer` skill (`pv-up.sh`, ~10 s once Mono/xsp are installed).
   Done when you can open the legacy page for one real account.
2. **Spec** `specs/NNN-<slice>/spec.md`. Read the page's `.aspx` + code-behind first, then the PV.Core/PV.Data code it
   calls; page-level rules (query-string validation, messages, defaults) live in the code-behind, not PV.Core.
   One FR per field, rule and quirk. Done when every branch of the code-behind maps to an FR and the acceptance
   criteria say "identical to `<Page>.aspx` for the same input".
3. **Plan + tasks** `plan.md`, `tasks.md`. Record where the logic lives (front-end port in `src/model/` until the
   backend question in 001 plan D1 is settled), which accounts become fixtures and why, and the field-to-view-model map.
4. **Fixtures**: extend `scripts/legacy-parity/import-fixtures.mjs`; pick ~10 accounts that cover every edge case
   (grep the archive and seed for them) and copy real files byte for byte. Done when each edge case in the spec
   names a fixture account.
5. **Golden**: write `capture-<page>.mjs` on the `capture-holdings.mjs` pattern (fetch + login + parse by control ID,
   every account × every parameter value incl. missing and malformed). Done when the capture covers each FR's inputs.
6. **Port**: pure TypeScript with the legacy names. Use the exact decimals in `src/model/mt535.ts` (`Dec`,
   banker's rounding at parse, away-from-zero at format) for any money/quantity. Port the page itself as
   `build<Page>(…)` returning the golden's shape. tsconfig targets ES2020: no `Array.prototype.at`.
7. **Prove it in tests**: unit tests per FR, a golden test over every captured page (`holdings.parity.test.ts`), and
   a replay over the whole legacy archive (`check-archive.ts`). Done when all three report 0 mismatches; add new
   test files to `test:unit` in `package.json`.
8. **Wire the screen**: a field in `src/model/screens.ts`, `UiState` seeded from the legacy query string, only the
   affected card changed, `data-testid`s on every compared value. `src/data.ts` stays untouched.
9. **Side by side**: extend `compare-rendered.mjs` with the page's flows (selects, Back, switching) and run it
   against `vite preview`. Triage every difference as a **port bug** (fix), a **legacy defect** (keep modern correct and
   assert it separately), or **intentional** (FR in the spec). Then hand off a recorded side-by-side walkthrough
   to the testing agent; it catches layout differences a text scraper cannot.
10. **Regression + retro**: `typecheck`, `lint`, `build`, `test:unit`, `visual-diff` against the base branch (see
    `testing-wealth-platform`), then `retro.md` with edge cases, discrepancies and anything the next slice reuses.
