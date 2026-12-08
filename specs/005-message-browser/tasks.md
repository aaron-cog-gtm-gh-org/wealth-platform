# Tasks 005: SWIFT message browser → messages screen

Ordered by dependency; `[P]` tasks can run in parallel with the previous task. All done.

## Phase 1: Setup
- [x] T001 Run legacy PV (`plugins/pv-migration/skills/legacy-portfolio-viewer/pv-up.sh`) and the modern app (`npm run dev:full`).
- [x] T002 `scripts/legacy-parity/capture-message-browser.mjs`: capture query, List, pager, file and traversal cases from live `MessageBrowser.aspx` into `fixtures/legacy/golden/message-browser.json` (reuses `Session` from `capture-baseline.mjs`).
- [x] T003 [P] `--full`: every list configuration (All/MT535/MT54x, 122 days × type, 120 safe codes; every page hashed) and `?file=` for all 6,044 files → `message-browser-full.json`.

## Phase 2: Port (US1, US2)
- [x] T010 `src/model/pv/archiveFiles.ts`: `buildArchiveFiles` / `makeEntry` (path filter, ordinal sort, name parsing, `DateTime.MinValue`, byte size). (spec: file index)
- [x] T011 `tryParseUkDate` (exact `dd/MM/yyyy`, .NET `Trim`), `fmtDt`, `trimStartZeros`. (date, safe filters)
- [x] T012 `src/model/messageBrowser.ts` `listArchiveFiles` (`DoList`): type/date/safe filters, `No files match.`, bad date message without rebinding. (US1)
- [x] T013 `loadMessages` (`Page_Load` query handling), `listMessages`, `pageMessages` (session list + clamped `PageIndex`), numeric pager (10 buttons, `...` blocks). (US1)
- [x] T014 `findArchiveFile` / `showArchiveFile` (`ShowFile`): exact name lookup, `File not found.`, path label, raw text. (US2)
- [x] T015 `buildMessageBrowserPage` view model; `MESSAGE_ROLES` for 006.

## Phase 3: Tests
- [x] T020 `src/model/archiveFiles.test.ts`: path filter, ordinal order, name parsing, MinValue, sizes vs. `text.length`, date parsing edge cases.
- [x] T021 `src/model/messageBrowser.test.ts`: 6,044 entries (3,073 MT535 / 2,971 MT54x), filters, safe padding, 97A-vs-name safe, bad date, query string, paging, lookup and traversal, raw text, roles.
- [x] T022 `src/model/messageBrowser.parity.test.ts` + `messageBrowser.testkit.ts`: every `browser-*` baseline case, `message-browser.json`, and the full replay. Added to `npm run test:unit`.

## Phase 4: Screen wiring
- [x] T030 `src/model/messages.ts`: entries from `virtual:pv-archive`, `?type=&date=&file=` read/push with history state; nav drops the message query.
- [x] T031 `src/types.ts`: `messages` screen, `msg*` fields in `UiState`; `src/App.tsx` init, popstate sync, render.
- [x] T032 `src/model/shell.ts`: Operations nav entry and screen meta; `src/model/screens.ts`: `messages` view model.
- [x] T033 `src/screens/MessageBrowser.tsx`: legacy controls, grid, pager, path, `<pre>` raw text, `data-testid`s.

## Phase 5: Validation
- [x] T040 `scripts/legacy-parity/compare-messages-rendered.mjs`: both apps in Chrome, query cases, List/pager/file flows, Back/Forward/reload, nav.
- [x] T041a UI walk-through (testing agent): Back after List All and `file=` leaking to other screens found and fixed.
- [x] T041 `npm run typecheck`, `lint`, `build`, `test:unit`.
- [x] T042 `retro.md`.
