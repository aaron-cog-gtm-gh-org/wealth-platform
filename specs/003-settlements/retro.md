# Retro 003: Settlements (MT54x confirmations) → exceptions / activity

Spec: [spec.md](spec.md) · Plan: [plan.md](plan.md) · Tasks: [tasks.md](tasks.md)

## Outcome

| Check | Scope | Result |
|---|---|---|
| Unit tests (`src/model/pv/mt54x.test.ts`, `src/model/settlements.test.ts`) | parser, index, CANC scope, window, amounts, sort, page builder, Show | 20 pass |
| Golden parity (`src/model/settlements.parity.test.ts`) | 120 accounts × (default, 01/01–31/12/2026) = 240 pages, 4,522 rows; 15 `settlements-*` baseline cases | identical (with the PV run's folder order) |
| Full archive | 2,971 MT54x files (fixture byte-identical to `~/pv-run/archive/mt54x`) | 0 parse errors; 112 MT544, 1,496 MT545, 65 MT546, 1,298 MT547 |
| Side by side in Chrome (`compare-settlements.mjs`) | legacy :8080 vs modern `vite preview`, 120 accounts × 3 queries on both screens, 2 redirects, 8 Show flows, detail, switch, Back: 734 checks, ~9,960 legacy rows | 0 differences; 167 pages differ only in the order of rows with equal settle dates (D3 below) |
| `typecheck`, `lint`, `build`, `test:unit` (191 tests) | repo | pass |
| `visual-diff` | all screens vs. base branch | only `exceptions-Populated`, `flow-exceptions-filter` and `activity-Populated` change (new cards); every other case within 0.02% of base |

## Discrepancies and decisions

1. **Equal settle dates (open decision).** `SettlementReader` sorts with the unstable `List<T>.Sort`, so the
   order of rows sharing a settle date depends on the order `Directory.GetDirectories` returns the day folders.
   The port reproduces the introsort exactly; given the PV run's raw `readdir` order (recorded in the golden as
   `folderOrder`) all 240 pages are identical. The browser uses name order (NTFS / production order), so 79 of
   240 golden pages (167 side-by-side pages) show tied rows in another order; rows, headers and settle-date
   sequence are identical. Options: keep name order (current), or add an explicit secondary key such as
   trade date + SEME (a deliberate change from legacy).
2. **Back after Show (intentional).** Legacy Show is a postback, so the URL keeps the original query and Back
   leaves the page. Modern pushes `?from=&to=` on a valid Show, so the window is a deep link and Back returns to
   the previous window. The harness compares the Back page with legacy's page for that query.
3. **Bad `acct` (intentional stand-in).** Legacy redirects to `ClientSearch.aspx`; modern replaces the URL with
   `?screen=c360` until 002 ships client search. With no `acct` the screens open the first Phase 1 account and
   offer an account select (as 001).
4. **Confirmation detail (new, no legacy counterpart).** The detail panel shows the row plus 23G, PREV, day
   folder, file, raw `19A::ESTT` and 97A, with a link to `?screen=messages&file=` (005's screen; dead until
   005 lands).
5. **`TryParseUkDate` location.** Ported locally in `settlements.ts`; it moves to 002's `src/model/pv/webutil.ts`
   when that lands.
6. **Narrow pane (fixed).** The recorded walkthrough (legacy and modern side by side, modern pane 708 CSS px)
   found the confirmation detail covering the From/To boxes and Show. The card and detail now wrap (the detail
   drops below the grid under ~880 px of content width) instead of sharing a fixed two-column grid.
7. **Golden size.** `fixtures/legacy/golden/settlements.json` is ~3 MB (240 pages, full rows).

No data discrepancy was found: every date, type, direction, ISIN, name (including `UNKNOWN INSTRUMENT <isin>`),
quantity, amount, currency, reference, label and message matched.

## Parsing edge cases found in the archive

- 177 confirmations have no `19A::ESTT` → amount `0.00`, blank currency; several amounts have a one-digit
  fraction (`GBP21637,5` → `21,637.05`, the legacy `/100` quirk).
- CANCs only cancel inside their own day folder (`20260428/…_003` cancelled by `…_004`); a CANC filed the next
  day leaves the original visible (`20260714/MT545_16056_…_001` vs `20260715/…_002`).
- 8-digit `97A::SAFE//00011397` never matches the 7-digit padded safe code, so those confirms are invisible.
