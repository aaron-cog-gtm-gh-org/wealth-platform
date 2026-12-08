# Retro 004: Position check (`PositionCheck.aspx` + `RECON_NOTE`) → recon

Plan: [plan.md](plan.md) · Tasks: [tasks.md](tasks.md)

## Parity

| Tier | Scope | Result |
|---|---|---|
| Unit (`store.test.ts`, `positionCheck.test.ts`) | FR-001…006 and the edge cases below | 15 pass |
| Baseline (`positionCheck.parity.test.ts`) | 15 `check-*` cases in `baseline.json` | 15/15 match (SC-001) |
| Golden replay (`positionCheck.parity.test.ts`) | 120 accounts × every statement date (3,065 pages, 7 with breaks), Check All × 26 dates, 5 edit flows (update, insert on a `NEW` row, blank note, cancel) from `position-check.json` | 0 mismatches (SC-002, SC-003) |
| Side by side in Chrome (`compare-position-check.mjs`) | legacy :8080 vs modern `vite preview`: 252 GET pages (breaks, newest/first statement per account, bad/unknown/missing `stmt`/`acct`), Check All × 26 clicked, switch → Run → Check All → View, Edit/Cancel/Update/blank/insert flows with reloads: 298 checks, 3,090 legacy grid rows | 0 differences; 5 editors differ only by Mono's textarea indent (below) |

## Edge cases pinned by tests

- Diff sign is `stmtQty − expected`; expected is exact bigint `prev + REC − DEL` (no float).
- Notes match on `ISIN.Trim().ToUpperInvariant()`; a seed row with a trailing space / lower case still binds.
- Pre-2017 status code `O` is shown as stored; the editor still opens at `OPEN`.
- Instrument missing from `INSTRUMENT` → `Unknown instrument <isin>`.
- `?stmt=` that is malformed (`bad`), impossible (`20260230`), unknown for the account, or missing → selectors only;
  Run Check with no date → `Pick an account and a statement date.`
- Check All shows `-` for an account whose first statement is the chosen date.
- Notes are per statement date: saving on 26-JUN does not change 03-JUL.
- Blank note → `NULL` (the `Note` column empties), `UPDATED_BY` = session user, `UPDATED_DT` = now.

## Discrepancies

- **Mono textarea indent (legacy runtime artifact, not ported).** Under Mono, `TextBox TextMode=MultiLine` renders
  `<textarea>\r\n\t\t\t{note}</textarea>`; the browser drops only the newline, so the PV editor opens with three
  leading tabs, and an Update without touching the note saves them (they accumulate, 6 tabs after two untouched
  saves). The grid collapses whitespace so the visible Note column is the same. Modern opens the editor with the
  stored note as is. Inference: .NET Framework/IIS renders only the leading `\r\n`, so production legacy behaves
  like the modern screen. `compare-position-check.mjs` counts these separately.
- **Textarea newlines.** Saved as CRLF to match what the WebForms post stores.
- **Roles.** Any session can open recon until 006 gates `OPS`/`ADMIN`.
- **Equal settle dates (003 D3).** Position check only sums settled quantities, so 003's open tie-break decision
  does not affect any recon number.

## Lessons

- Capture pages for every account × date, not a sample: only 7 of 3,065 pages have breaks, and 5 of those are
  edge cases (resend, cross-folder CANC, 8-digit SAFE).
- The edit capture should look for any `NEW` row, not assume row positions.
- Edit flows mutate the PV DB: re-run `pv-up.sh` (without `PV_KEEP_DB`) before capturing or comparing again.
- Compare editors by raw `value`, not text: that is how the Mono indent showed up.
