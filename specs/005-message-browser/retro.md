# Retro 005: SWIFT message browser → messages screen

Spec: [spec.md](spec.md) · Plan: [plan.md](plan.md) · Tasks: [tasks.md](tasks.md)

## Outcome

| Check | Scope | Result |
|---|---|---|
| Unit tests (`archiveFiles.test.ts`, `messageBrowser.test.ts`) | index, dates, filters, paging, lookup, traversal, raw text, roles | pass |
| Baseline parity (`messageBrowser.parity.test.ts`) | all 26 `browser-*` cases in `baseline.json` | identical |
| Golden parity (`message-browser.json`) | 111 cases / 223 pages captured live (query, List, pager, file, traversal) | identical |
| Full replay (`message-browser-full.json`) | 367 list configurations, 717 pages, 27,030 rows; `?file=` for all 6,044 files | 0 mismatches |
| Side by side in Chrome (`compare-messages-rendered.mjs`) | legacy :8080 vs modern, 44 checks (16 query cases, List/pager/file flows, Back/Forward/reload, nav) | 0 differences |
| `typecheck`, `lint`, `build`, `test:unit` | repo | pass (194 unit tests) |

Re-running `capture-message-browser.mjs --full` against live legacy reproduces `message-browser-full.json`
byte for byte.

## Discrepancies found and how they were resolved

1. **Pager at the last block (fixed).** The first full replay differed on 3 pages: on the last, short block
   GridView shows the 10 buttons ending at the last page (`... 112 … 121`), not the block from 111.
   The port now widens the last block backwards.
2. **Relist keeps the page (spec corrected).** The spec said a new List resets to page 1; legacy keeps
   `gv.PageIndex` and clamps it (page 3 of All, then safe `16558` → page 2 of 2). Legacy behaviour kept and
   the spec edge case updated.
3. **Bad date keeps the grid (spec corrected).** `DoList` returns before `DataBind`, so after a List the
   previous grid stays under `Enter date as dd/MM/yyyy.`; on first load there is no grid. Spec reworded.
4. **Path label (intentional).** Legacy shows the absolute server path; modern shows
   `fixtures/legacy/archive/<relative path>`. Parity compares the part below `archive/`.
5. **URL and history on List (intentional).** Legacy List and paging are postbacks (no URL change; Back
   replays the browser's cached pages). Modern List pushes `?type=&date=` (`type` always present, `?type=` =
   All, which legacy `Page_Load` also lists) and opening a file pushes `?file=`; each history entry carries
   the message state (form, list, page), and paging updates the current entry. Back/Forward/reload return to
   the same list page or file. The UI walk-through found that Back after List (All, blank) showed an empty
   page and that `file=` stayed in the URL on other screens; both fixed, and the rendered harness now checks
   Back/Forward/reload and nav in and out.
6. **Roles not enforced (deferred to 006).** `MESSAGE_ROLES = ['OPS', 'ADMIN']` and the baseline role cases
   are asserted as data; the screen is open to any user until 006 gates it.

## Archive edge cases

- Size is bytes on disk: CRLF and LF files mix, so `text.length` differs from `size` for most files.
- The safe filter uses the code in the file name, so `MT544_11397_20260916_001.txt` (8-digit `97A::SAFE`)
  is found by `11397` here while Settlements cannot show it.
- `TryParseUkDate` is exact `dd/MM/yyyy` after .NET `Trim()`: `15/7/2026` and `2026-07-15` give the date
  message; surrounding whitespace is accepted.
- Safe code `TrimStart('0')` on both sides: `0016558` = `16558`; an input of only zeros means "no filter".
- `ShowFile` compares names ordinally, so `mt545_…` (lower case) and names with spaces are not found; the
  `StartsWith(root)` check is redundant once the name comes from the index, and the port drops it.

## Open points

- The screen needs only the bundled archive, but the app shell still waits for the API data load; when the API
  is down the shell's Error card for `messages` ("Archive not loaded") is shown. The shell gating is shared,
  not changed here.
- All 6,044 files are bundled through `virtual:pv-archive` (Stage A); the bundle-size warning predates
  this slice.
