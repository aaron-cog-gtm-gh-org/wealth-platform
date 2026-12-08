# phase 2 validation report

stage c side-by-side validation of the migrated wealth-platform app against the running legacy portfolio viewer.

- **revision:** `6db8eed`, the head of #85 (006 auth). it is stacked on #84 (002, 003, 004, 005 and 007) and #78 (stage a).
- **legacy:** asp.net webforms on mono, with sql server seeded from `db/schema` and `db/seed` (via `pv-up.sh`), at `http://localhost:8080`. the legacy runtime ran, so the stage a golden fixtures were not needed in place of it.
- **modern:** a `vite preview` of a fresh build at `http://localhost:4173`.
- **inputs:** both apps used the same archive (`fixtures/legacy/archive`, a byte-for-byte copy of the legacy archive) and the same seed data.

## user-flow matrix

| flow | result | video evidence |
| --- | --- | --- |
| 1. sign-in / role gates | pass | `/home/ubuntu/screencasts/rec-7f7abf43-6df6-4e07-81ae-cf2ae689abeb/rec-7f7abf43-6df6-4e07-81ae-cf2ae689abeb-edited.mp4` |
| 2. client search → client 360 | pass | `/home/ubuntu/screencasts/rec-84a65807-244b-48a3-a427-2864cce0ef2a/rec-84a65807-244b-48a3-a427-2864cce0ef2a-edited.mp4` |
| 3. holdings drill-down | pass | `/home/ubuntu/screencasts/rec-143ede65-4f65-4cc1-8a94-fec71df26cf4/rec-143ede65-4f65-4cc1-8a94-fec71df26cf4-edited.mp4` |
| 4. settlements + exception detail | pass | `/home/ubuntu/screencasts/rec-db69cc4d-50f0-4c67-a554-430d576dab57/rec-db69cc4d-50f0-4c67-a554-430d576dab57-edited.mp4` |
| 5. position check + note | pass | `/home/ubuntu/screencasts/rec-a1e979bf-19d5-4830-af47-7a43574ea2d3/rec-a1e979bf-19d5-4830-af47-7a43574ea2d3-edited.mp4` |
| 6. message browser | pass | `/home/ubuntu/screencasts/rec-39982122-cf04-4e61-a9a3-e584544a7c52/rec-39982122-cf04-4e61-a9a3-e584544a7c52-edited.mp4` |
| 7. admin list + archive reload | pass | `/home/ubuntu/screencasts/rec-8d92a85b-ba8d-4cea-bb63-304d6e294941/rec-8d92a85b-ba8d-4cea-bb63-304d6e294941-edited.mp4` |

each video shows legacy on the left and modern on the right, running the same steps with the same data. the recordings were made in the validation session; they are attached to the session and not committed to the repo.

## automated side-by-side harness (all fixture inputs)

`scripts/legacy-parity/compare-*.mjs` drove both apps in headless chrome on the same revision. each harness exits 1 on any difference.

| harness | scope | result |
| --- | --- | --- |
| `compare-login.mjs` | sign-in, normalization, role gates, log out, last login | 95 checks, 0 differences |
| `compare-clients-rendered.mjs` | client search pages, client summaries | 341 checks, 0 differences |
| `compare-rendered.mjs` | holdings (phase 1 regression) | 10 accounts, 287 pages, 2,799 legacy rows, 0 differences |
| `compare-settlements.mjs` | settlements for 120 accounts | 734 checks, 9,963 legacy rows, 0 differences (tied rows only reordered, see below) |
| `compare-position-check.mjs` | position check, check all, note edits | 298 checks, 3,090 legacy rows, 0 differences |
| `compare-messages-rendered.mjs` | message browser filters, pages, files | 44 pages, 0 differences |
| `compare-admin.mjs` | admin stats, user list, reload | 11 checks, 0 differences |

unit tests (448), including the golden replays over the full archive, pass on this revision.

## field-by-field detail

| flow | result | field-by-field comparison | findings and triage | recording |
| --- | --- | --- | --- | --- |
| 1. sign-in / role gates | pass | both displayed `user id`, `password`, and `log in`. wrong-password and blank submits returned the same `invalid user id or password.` message, cleared password, and retained the submitted id. spaced lowercase admin id signed in and redirected to client search. logout and browser back left both signed out. adviser requests for recon, messages, and admin all ended at client search with `err=1` and `you do not have access to that page.` | **intentional:** modern sign-in styling/branding and url scheme; signed-in users do not get a login form, logout clears session storage, last-login timestamps are browser-local, and workspace is not role-gated. disabled-account credentials were not exercised in this flow. | `/home/ubuntu/screencasts/rec-7f7abf43-6df6-4e07-81ae-cf2ae689abeb/rec-7f7abf43-6df6-4e07-81ae-cf2ae689abeb-edited.mp4` |
| 2. client search → client 360 | pass | `whit` and `pv2027` each returned one matching result; `pv` returned 25 rows on page 1 and three on page 2. all five search cells, pager, and search/error state matched. opening client 1028 matched ref `pv2027`, miss m whitlock, james smith, active, 19-nov-2014, two accounts, and 696,892.38 gbp; all account cells and action labels matched. 1030 was dormant (439,765.55 gbp) and 1032 had a blank adviser (426,950.53 gbp); their summary fields and account cells matched. | **intentional:** modern keeps the search and legacy summary in the client 360 shell and changes the url; legacy navigates to a standalone summary. both apps rendered the month in uppercase. | `/home/ubuntu/screencasts/rec-84a65807-244b-48a3-a427-2864cce0ef2a/rec-84a65807-244b-48a3-a427-2864cce0ef2a-edited.mp4` |
| 3. holdings drill-down | pass | both opened holdings from client 1028 for account 2038 (`01028-01`, safe `16558`). matched 26 statement options, selected date, all seven cells per holdings row, and totals. 09 oct: 14 rows, 325,091.03 gbp. 26 jun: nine rows, 234,569.71 gbp; modern provenance identified sequence `003`. | **intentional:** modern adds an account picker inside portfolio detail and uses deep-link state. no holdings data difference. | `/home/ubuntu/screencasts/rec-143ede65-4f65-4cc1-8a94-fec71df26cf4/rec-143ede65-4f65-4cc1-8a94-fec71df26cf4-edited.mp4` |
| 4. settlements + exception detail | pass | account, client, safe, bounds, message, and all ten row cells matched for 13 default rows (11/07–09/10/2026), three july rows, and invalid date with prior grid retained. modern detail `ks5400061057` matched trade/settle dates, isin, quantity, amount, function, blank previous ref, day folder, filename, raw amount and safekeeping against the row and swift confirmation. its raw-message link and legacy message browser returned the same 602 characters after line-ending normalization. | **intentional:** legacy settlements has no detail action; used its raw message browser as counterpart. modern may sort tied rows by folder and updates deep links. no field mismatch observed. | `/home/ubuntu/screencasts/rec-db69cc4d-50f0-4c67-a554-430d576dab57/rec-db69cc4d-50f0-4c67-a554-430d576dab57-edited.mp4` |
| 5. position check + note | pass | account 2038 / 26 jun 2026: one open break, `gb00zz003373`, expected quantity `1,250`, statement quantity `0`, difference `-1,250`. picker options, break cells, note editor, and four status choices matched. both saved status `chased` and the exact note `stage c validation 6db8eed: synthetic note, restore afterward`, displayed `notes saved.`, and showed the updated row on reopening. all 119 check-all rows matched, including account 2038. | **intentional:** legacy persists to sql and may add leading editor tabs (none needed for this selected row); modern persists in browser storage. cleanup verified: guarded sql restore changed exactly one row, returning it to `open` with the seed note, `lbrennan`, and `2026-06-30 09:41:00.000`; modern storage was restored exactly. | `/home/ubuntu/screencasts/rec-a1e979bf-19d5-4830-af47-7a43574ea2d3/rec-a1e979bf-19d5-4830-af47-7a43574ea2d3-edited.mp4` |
| 6. message browser | pass | both offered all, mt535, and mt54x; both returned 50 entries per page and identical four-column cells and pager on pages 1 and 2. type mt54x + 15/07/2026 + safe `10049` or `0010049` produced the same mt545 file in both apps. relative path and raw contents matched after newline normalization; missing and path-form inputs returned `file not found.` on both. | **intentional:** mt545 is a file subtype, not a separate dropdown value on either app. modern shows the fixture root instead of the server root and retains crlf; legacy display normalizes it. | `/home/ubuntu/screencasts/rec-39982122-cf04-4e61-a9a3-e584544a7c52/rec-39982122-cf04-4e61-a9a3-e584544a7c52-edited.mp4` |
| 7. admin list + archive reload | pass | both showed 3,073 mt535 files/statements, 2,971 mt54x files/confirmations, zero errors, and six matching ids/names/roles/active flags. reload prompted `reload the archive index?`, reported `archive reloaded.`, advanced last-loaded time, and preserved counts and users. no user-editing controls on either side. | **intentional:** archive root and measured load time differ; last login is a legacy db value versus modern browser-local overlay (e.g. lbrennan populated only on legacy in this browser). last-loaded timestamp need not be identical. | `/home/ubuntu/screencasts/rec-8d92a85b-ba8d-4cea-bb63-304d6e294941/rec-8d92a85b-ba8d-4cea-bb63-304d6e294941-edited.mp4` |

## discrepancies

the matrix found no port bugs. every remaining difference falls into one of these classes:

**intentional**, each documented in its slice's spec or retro:
- **urls:** modern updates the url on each action, so deep links and back/forward work. legacy uses postbacks.
- **settlement detail:** legacy settlements has no detail action, so modern detail was checked against the legacy row and its raw message in the message browser.
- **tied settlement rows:** rows with the same settle date are sorted by day-folder name. legacy depends on the os folder order. this affected 167 page views; the rows themselves are identical.
- **message browser path and line endings:** modern shows the fixture archive root instead of the server path, and raw files keep crlf.
- **sign-in page:** a signed-in user doesn't see the sign-in page; legacy shows it.
- **log out:** clears all `sessionStorage`, as legacy `Session.Abandon()` does. this includes the last client search.
- **last login and recon notes:** both are stored per browser, and last login uses the browser clock. legacy stores them in sql server and uses the server clock.
- **note editor indent:** legacy's note editor on mono adds leading tabs, and modern doesn't copy them.
- **admin:** the archive root and load time differ.

**legacy defect:** after browser back, legacy holdings shows the newer dropdown value over the older grid (chrome form restore). modern stays consistent, as recorded in slice 001.

**not covered:**
- disabled-account sign-in through a seed user: the inactive users' passwords are unknown. it was covered against temporary legacy users and by a unit test in slice 006.
- an account with no statement (002): the seed has none, so only unit tests cover it.

## follow-up fixes needed

1. decide whether tied settlement rows need an explicit tie-break, such as trade date then reference, or whether folder-name order stays.
2. production auth: browser-side sign-in is for parity and demo only. it needs server-side sign-in or sso, which should also gate the phase 1 workspace (`?screen=workspace`).
3. persistence: recon notes and last login live in browser storage. a shared store is needed before multi-user use.
4. "admin user maintenance": legacy admin has no user editing, so none was migrated. user editing would need a new spec 008 with no legacy output to compare against.
5. the build warns about a ~10 mb js chunk because the archive is bundled into the app. loading the archive lazily or from a server would remove it.
