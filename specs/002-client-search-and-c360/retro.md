# Retro: 002 Client search and Client 360

## Parity evidence

| Check | Result |
|---|---|
| `baseline.json` slice-002 cases | 23 / 23 |
| `clients.json` replay: search texts (every 1–3 char name/ref prefix, lower-case variants, every 2–3 char name substring, SQL/Unicode edge texts) | 777 texts, 800 pages, 0 mismatches |
| `clients.json` replay: summaries (50 clients + malformed/unknown cids) | 68 / 68 |
| `clients.json` replay: session flows (blank reset, pager across searches, GET return, `?err=1`, summary nav) | 11 / 11 |
| `sql-collation.json`: LIKE 92 patterns × 72 values, ORDER BY 157 values, `usp_ClientSearch` 63 texts, best-fit | 0 mismatches |
| `compare-clients-rendered.mjs` (Chrome, PV :8080 vs app) | 341 checks, 0 differences |
| Phase 1 `holdings.parity.test.ts` + `compare-rendered.mjs` after the seed account source | unchanged pass; 287 pages / 2799 rows, 0 differences |
| `visual-diff.mjs` vs base branch | only `c360-*` changed (screen replaced); every other case within ±0.05 pts |

## Discrepancies

| # | Item | Class | Handling |
|---|---|---|---|
| 1 | PV pages have no charset, so a browser posts windows-1252: input outside cp1252 (e.g. `ł`) is sent as `&#322;` and trips request validation → `Error.aspx`; cp1252 non-ASCII bytes are mis-decoded as UTF-8. Over UTF-8 HTTP, `ł` best-fits to `l` and matches. | legacy defect | Port follows the server semantics (captured over HTTP in `clients.json`); browser side-by-side uses ASCII inputs only |
| 2 | `?err=1` banner is shown on every request of that URL (incl. postbacks), not once | legacy behaviour kept | ported as-is |
| 3 | The search page's PageIndex survives a new search (and is clamped on bind) | legacy behaviour kept | ported as-is (`onSearch`) |
| 4 | Portal `home` has no client identity until 006: it shows the summary for `?cid=` when one is in context, the existing mock otherwise | intentional | revisit in 006 (client user → `CLIENT_ID`) |
| 5 | Portfolio default account (no `?acct=`) stays 01016-01 (Phase 1 default) although the picker now lists all 120 seed accounts | intentional | `DEFAULT_CUSTODY_ACCT` in `custody.ts` |
| 6 | Earlier hand-made probe with a malformed `o'` postback returned 302; the captured and browser `o'` searches both render `No clients found.` | probe artefact | none |

## Files outside the D6 table

`src/App.tsx` (read `?q=`/`?cid=` on load/popstate beside `readCustodyParams`; portal banner name),
`src/model/index.ts` (merge `pvClientShell`), `src/model/custody.ts` + `holdings.parity.test.ts` + parity scripts
(FR-010: account list from seed, `reference/accounts.json` deleted), `capture-baseline.mjs` (`export class Session`).

## What went well / what to change

- Capturing the collation tables from SQL Server made LIKE/ORDER BY exact; `localeCompare` would have failed on
  punctuation, accents, ligatures and `[a-c]` ranges.
- The full replay capture found nothing the baseline missed in the end, but it is the only evidence for paging
  and session-state behaviour; future slices with WebForms state should capture flows, not single requests.
- Parity harnesses must target `vite preview`, and need the Postgres backend up even for PV-only screens because
  the shell still loads the mock wealth data.
