# Evidence: WP-101 Foundation (plan Tasks 1 and 2)

## Summary
wealth-platform is opted into AIDLC on `main` ([#87](https://github.com/aaron-cog-gtm-gh-org/wealth-platform/pull/87), merge `12fec168`).
This branch adds the shared WP-101 foundation for slices WP-102…WP-107: the full legacy MT535/MT54x archive and all
five seed tables as fixtures, one archive loader for bundle and tests, the `WebUtil` port, `PvStore` (localStorage)
and a reusable legacy golden-capture helper. No screen changes; Slice 001 behaviour is unchanged.

## Traceability
| Item | Value |
|---|---|
| Ticket | WP-101 |
| Plan | `docs/aidlc/WP-101/plan.md` (approved by Aaron Diamond-Reivich, 2026-12-08) — Tasks 1 and 2 ticked |
| Plan changes after approval | none |
| Branch / head commit | `feature/WP-101-foundation` / `01d5cb6` (implementation); this file is the following commit |
| Risk rating | medium (plan); this PR: low — fixtures, model modules, test tooling; no UI or server change |

## Acceptance criteria
| Criterion | Proven by |
|---|---|
| AC4 Slice 001 unchanged | `holdings.parity.test.ts` green on the shared loader; 41 portfolio URLs (default + 4 cases × 10 accounts) render identical `#root` text on this branch vs the integration branch, and the default portfolio screenshot is pixel-identical; `capture-holdings.mjs` re-capture from the running legacy app (282 pages) = `fixtures/legacy/golden/holdings.json` (GOLDEN-IDENTICAL) |
| AC5 AIDLC opt-in + LCOV | #87 merged; gate below reads thresholds from `main` |
| AC6 lint/typecheck/build/tests | Verification table |
| Task 2: archive byte for byte, `-text` | `diff -r` legacy `archive/` vs `fixtures/legacy/archive/` identical; `git check-attr text` = unset; `archive.test.ts` asserts 3,073 MT535 / 2,971 MT54x in 122 days and the content digest `c0ff2dec…5f2e` |
| Task 2: five seed tables | `import-fixtures.test.mjs` (parser, DATETIME, CHAR padding, NULL, schema checks, committed counts APP_USER 6, CLIENT 50, ACCOUNT 120, INSTRUMENT 302, RECON_NOTE 13) |
| Task 2: shared loader, lazy bundle | `archive.test.ts` (fs reader, Vite asset/dev middleware, fetch validation, custody index retry); build emits `pv-archive-*.json` (10.0 MB, 1.07 MB gzip) as an asset, JS chunk 303 kB |
| Task 2: WebUtil | `webutil.test.ts` (`FmtDt`, `TryParseUkDate`, `StatusText`, SQL DATETIME) |
| Task 2: PvStore | `store.test.ts` (seed reads, last login, note update/insert, CI_AS key match, truncation, tampered storage) |
| Task 2: capture helper | `pv-session.test.mjs` (cookies, redirects, postback, parsers, `writeGolden`) + live re-capture above |

## Verification
| Check | Result | Detail |
|---|---|---|
| Unit and integration tests | pass (65 passed, 0 failed, 0 skipped) | `npm run test:unit` |
| Typecheck / lint / build | pass | `npm run typecheck`, `npm run lint`, `npm run build` |
| Changed-line coverage | 90.7% (required 80%) | below |
| Security scan | 0 critical/high/medium/low | below |
| Data-handling scan | clean | below |
| Design system / accessibility | Not applicable: no UI change (screenshot pixel-identical) | |
| End-to-end (local stack) | portfolio regression 41/41 identical | below |

## Coverage
### Coverage gate

| Result | Changed-line coverage | Required | Overall line coverage | Base |
|---|---|---|---|---|
| PASS | 90.7% (496/547) | 80% | 98.5% | `origin/main` |

| File | Covered | Uncovered lines |
|---|---|---|
| `scripts/legacy-parity/capture-holdings.mjs` | 13/23 | 30-36,39-41 |
| `scripts/legacy-parity/import-fixtures.mjs` | 105/109 | 111-114 |
| `scripts/legacy-parity/pv-session.mjs` | 88/88 | - |
| `src/App.tsx` | 0/2 | 52-53 |
| `src/model/custody.ts` | 12/12 | - |
| `src/model/pv/archive-fs.ts` | 20/22 | 1-2 |
| `src/model/pv/archive-vite.ts` | 28/31 | 1-3 |
| `src/model/pv/archive.ts` | 22/34 | 1-4,6,8-9,11-15 |
| `src/model/pv/bundled-archive.ts` | 0/2 | 6,8 |
| `src/model/pv/seed.ts` | 40/43 | 1-3 |
| `src/model/pv/sql.ts` | 31/34 | 1-2,4 |
| `src/model/pv/store.ts` | 94/98 | 1-4 |
| `src/model/pv/virtual-pv-archive.d.ts` | 0/3 | 1-3 |
| `src/model/pv/webutil.ts` | 43/45 | 1-2 |
| `vite.config.ts` | 0/1 | 6 |

Reports: `coverage/lcov.info`

Uncovered lines are the CLI entry points (`capture-holdings.mjs` main, importer `process.argv` branch), the
`App.tsx`/`vite.config.ts` wiring (covered by build and the portfolio regression run) and import/declaration lines.

## Security
| Scanner | Version | Critical | High | Medium | Low |
|---|---|---|---|---|---|
| Semgrep (p/owasp-top-ten, p/secrets, p/javascript, p/typescript) on all changed source | 1.188.0 | 0 | 0 | 0 | 0 |
| Gitleaks, commits `feature/WP-101-legacy-pv-migration..HEAD` | 8.21.2 | 0 | 0 | 0 | 0 |
| `npm audit --omit=dev` (no dependency changes) | npm 10 | 0 | 0 | 0 | 0 |

Snyk MCP could not start on this machine (`npx` not on its PATH), so Semgrep and Gitleaks were used.
`pv-session.mjs` only talks to the URL it is given (default `http://localhost:8080`); credentials come from
arguments/environment and are never written to captures. `PvStore` validates field lengths and treats unreadable
storage as empty. Browser sign-in remains a functional port, not a security boundary (plan, Risks).

## Data handling
Data classes: synthetic legacy demo data only (fixture clients, accounts, instruments, SWIFT messages, demo users).
`APP_USER.PWD_HASH` holds the legacy demo SHA-1 values already committed in the legacy repo's seed; it is typed and
documented as compare-only, never logged or rendered. No real customer data, no new data sinks, no logging added.

```
data-handling scan: clean (base origin/feature/WP-101-legacy-pv-migration)
```

## End-to-end validation
| Service | SHA | How it ran |
|---|---|---|
| wealth-platform (this branch) | `01d5cb6` | Vite dev :5173 + API :3001 + PostgreSQL 16 (`npm run db:setup`) |
| wealth-platform (integration branch) | `2093fde` | Vite dev :5174, same API |
| legacy Portfolio Viewer | legacy `main` | `pv-up.sh` on :8080 |

| Journey | Steps | Result |
|---|---|---|
| Portfolio regression | Headless Chromium: `?screen=portfolio` default + `acct`/`stmt` for 10 fixture accounts, compare `#root` text and screenshot | 41/41 identical, 0 px diff |
| Golden re-capture | `capture-holdings.mjs` against the running legacy app | 10 accounts, 282 pages, identical to committed golden |

Recording: not applicable (no UI change; per-slice side-by-side recordings start in WP-102).

## Risk and rollback
Risks: repo size (+~25 MB archive, `-text` so bytes never change); first portfolio load now fetches the 1 MB-gzip
archive asset before render (same data as before, previously inlined into the JS). Rollback: revert this PR's merge
commit on the integration branch; #87 reverts independently. No data or schema migrations.

## AI disclosure
This change was authored by Devin (AI) following the AIDLC workflow. The plan was approved by Aaron Diamond-Reivich
before implementation. Human code review is required before merge.
