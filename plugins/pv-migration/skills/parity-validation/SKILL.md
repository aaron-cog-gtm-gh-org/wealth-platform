---
name: parity-validation
description: Prove a migrated wealth-platform screen matches the legacy Portfolio Viewer for the same input. Use when comparing legacy vs modern, running the side-by-side parity harness, recording parity evidence, or triaging a legacy/modern discrepancy.
---

# Legacy ↔ modern parity

Parity is judged against the **running** legacy app (`legacy-portfolio-viewer`, :8080, PVADMIN / portfolio1),
never against its source. Four tiers; each catches what the one before cannot. Harness:
`scripts/legacy-parity/` in wealth-platform (usage in each file's header).

## Tiers

1. **Golden**: `capture-<page>.mjs` logs in with `fetch` and parses the page by control ID into
   `fixtures/legacy/golden/<page>.json` (holdings: 282 pages in ~2 s). A golden test deep-equals every page
   against `build<Page>(…)`. Done when it runs in `npm run test:unit`.
2. **Full-archive replay**: `--all-accounts <legacy checkout> --out ~/pv-run/golden-all.json`, then
   `check-archive.ts` over `~/pv-run/archive/`. Slice 001: 3,073 files, 3,425 pages, 0 mismatches.
3. **Side by side in Chrome**: `compare-rendered.mjs` drives both apps for every fixture account × parameter
   (default, every listed value, a valid value with no data, a malformed value) and every user flow on the page
   (selects, account switch, browser Back). Exit 1 on any difference.
4. **Recorded walkthrough**: hand off to the testing agent, legacy left and modern right, one scenario per
   tier-3 flow plus a smoke check of the other screens. It catches layout differences a text scraper cannot (001:
   legacy keeps an empty `Total Mkt Val (GBP):` label; both scraped as `''`). Record on the final commit, again
   after any fix, and send the video with its scenario list and commit.

## Triage

Every difference gets exactly one class, recorded in the spec or retro:

- **Port bug**: fix, add a unit test, rerun every tier.
- **Legacy defect**: modern stays correct; the harness asserts the modern behaviour separately and records the
  legacy one. Known: Holdings.aspx after Back shows the newer dropdown value over the older grid (Chrome form
  restore).
- **Intentional**: an FR in the spec says why (001: account picker until c360 lands).

## Harness gotchas

- Point `APP_URL` at `vite preview` (`npm run build && npx vite preview --port 4173 --strictPort`): the dev
  server's HMR socket drops after ~150 reloads and leaves a blank root.
- playwright-core needs the absolute Chrome path:
  `CHROME=$(ls -d /opt/.devin/chrome/chrome/linux-*/chrome-linux64/chrome | head -1)`.
- PV caches the archive index at start: after changing `~/pv-run/archive`, restart PV or use Admin → Reload.
- Query formats: Holdings/Position Check `stmt=yyyyMMdd`; Settlements `from=dd/MM/yyyy`.
- "No regressions on other screens" means `visual-diff` against the base branch (`testing-wealth-platform`).
