# Plan 005: SWIFT message browser → messages screen

Spec: [spec.md](spec.md) · Tasks: [tasks.md](tasks.md) · Retro: [retro.md](retro.md) ·
Shared decisions: [../phase2-architecture.md](../phase2-architecture.md)

## Technical context

- Legacy: `PV.Web/MessageBrowser.aspx(.cs)` (`Page_Load`, `DoList`, `ShowFile`, `gv_PageIndexChanging`),
  `PV.Core/ArchiveIndex.cs` (`Files`, `MakeEntry`), `PV.Web/App_Code/WebUtil.cs` (`TryParseUkDate`, `FmtDt`).
  Archive only, no SQL. Page roles `OPS`, `ADMIN` (`BasePage.RequiredRoles`).
- Modern: React 18 + TS + Vite. Archive files come from `virtual:pv-archive` (architecture D3):
  `{ path, name, size, text }` with `path` relative to the archive root and `size` = bytes on disk.
- Live legacy for capture and side-by-side: `plugins/pv-migration/skills/legacy-portfolio-viewer/pv-up.sh`
  (http://localhost:8080, `PVADMIN`).

## Decisions

### D1. Port layout

- `src/model/pv/archiveFiles.ts`: `ArchiveIndex.Files` / `MakeEntry` (path filter `mt535/*.txt` and
  `mt54x/<day>/*.txt`, ordinal sort on the full path, `<type>_<safe>_<yyyyMMdd>_<seq>` name parsing,
  missing or malformed date = `DateTime.MinValue`) plus `WebUtil.TryParseUkDate` (exact `dd/MM/yyyy` after
  .NET `Trim`) and `FmtDt`. Dates are UTC day numbers so equality is exact.
- `src/model/messageBrowser.ts`: `MessageBrowser.aspx` as pure functions over the entries:
  `listArchiveFiles` (`DoList`), `findArchiveFile` / `showArchiveFile` (`ShowFile`), `loadMessages`
  (`Page_Load` query handling), `listMessages` / `pageMessages` (postbacks) and `buildMessageBrowserPage`
  (view model). No DOM, no Node APIs; runs in the browser and under `node --test`.
- `src/model/messages.ts`: the only module that imports `virtual:pv-archive` for this screen (cached
  entries) and reads / pushes `?type=&date=&file=`.

### D2. Legacy session and postback state

`Session["MsgBrowserList"]` (the last list result) and the GridView `PageIndex` live in `UiState`. The
reserved fields are used as follows; `msgNote` and `msgList` are two extra 005-owned fields because legacy
keeps the message label and the session list separately from the form.

| Legacy | `UiState` | Notes |
|---|---|---|
| `ddlType.SelectedValue` | `msgType` | `''` (All), `MT535`, `MT54x`; `null` = never chosen |
| `txtDate.Text` | `msgDate` | kept verbatim (no trim) as legacy |
| `txtSafe.Text` | `msgSafe` | kept verbatim |
| `gv.PageIndex` | `msgPage` | 0-based; kept on relist and clamped to the new page count, as GridView |
| `Session["MsgBrowserList"]` | `msgList` | filter of the last successful list; rows are recomputed from the index |
| `lblMsg.Text` | `msgNote` | `Enter date as dd/MM/yyyy.` leaves `msgList` (and the grid) unchanged |
| `Request["file"]` | `msgFile` | `ShowFile` result; list hidden |

Paging (`gv_PageIndexChanging`) rebinds the session list, not the current form, exactly as legacy.
List and file links push a history entry (`?type=&date=` / `?file=`) carrying these fields (`pushMessages`);
paging updates the current entry (`replaceMessages`); Back/Forward restore them (`readMessageParams`). The
nav (`go`) drops `type`/`date`/`file` and starts the screen fresh, like the legacy nav link.

### D3. File view safety

`ShowFile` looks the name up in the index by exact ordinal equality and never builds a path from input. The
modern port does the same over the in-memory entries, so traversal (`../`, `..\`), prefixes, case or
whitespace changes, blank and unknown names all give `File not found.`. Raw text is rendered as a React
text child inside `<pre>` (escaped, never `dangerouslySetInnerHTML`). The path label is
`fixtures/legacy/archive/<relative path>` instead of the legacy absolute server path (no host paths in the
browser); parity compares the part below `archive/`.

### D4. View model and screen

`screens.ts` builds `messages` = `buildMessageBrowserPage(messageFiles(), state)` plus handlers
(`onType`, `onDate`, `onSafe`, `onList`, `onPage`, `onOpen`). `src/screens/MessageBrowser.tsx` renders the
legacy controls (Type / Date / Safe Code / List), the note, the grid (File Name link, Msg Type, Date,
Size), the 10-button numeric pager with `...` blocks, the path label and `<pre>`, with `data-testid` on
every compared value. Navigation: Operations → Message browser (`NAV_GROUPS`, `src/model/shell.ts`).
`?file=` links from settlements (003) and `?type=&date=` deep links open the same view.

### D5. Roles

The screen is reachable without a role check until 006. `MESSAGE_ROLES = ['OPS', 'ADMIN']` is exported for
006; the baseline role cases (`ADVISER` → `ClientSearch.aspx?err=1`) are asserted as data, not enforced.

### D6. Ownership

Files touched, all assigned to 005 by architecture D6 or additive in shared files:
`src/model/pv/archiveFiles.ts`, `src/model/messageBrowser*.ts`, `src/model/messages.ts`,
`src/screens/MessageBrowser.tsx`, `specs/005-message-browser/*`, `fixtures/legacy/golden/message-browser*.json`,
`scripts/legacy-parity/*message-browser*` / `compare-messages-rendered.mjs`; additive entries in
`src/types.ts` (`messages`, `msg*`), `src/model/shell.ts` (nav, meta), `src/model/screens.ts`,
`src/App.tsx`, `package.json` (`test:unit`), and `export` of `Session` in `capture-baseline.mjs`.
`server/` and other screens are not touched.

## Validation strategy

1. Unit tests per FR (`archiveFiles.test.ts`, `messageBrowser.test.ts`).
2. Golden parity (`messageBrowser.parity.test.ts`): every `browser-*` case in `baseline.json`, plus
   `message-browser.json` (query, list, page, file and traversal cases captured from live legacy).
3. Full replay: `message-browser-full.json` = every list configuration (All / MT535 / MT54x, each of 122
   day folders × type, all 120 safe codes; every page hashed) and `?file=` for all 6,044 files (hash + length).
4. Rendered side by side: `scripts/legacy-parity/compare-messages-rendered.mjs` drives legacy :8080 and the
   modern screen in Chrome (query cases, List, pager, file links, bad date, safe padding).
5. `typecheck`, `lint`, `build`, `test:unit`.

## Risks

- Archive bundle size: all 6,044 files are in `virtual:pv-archive` (shared module, owned by Stage A).
- Path label differs from legacy by design (D3).
- Legacy keeps the page index across relists; this is reproduced, though the spec text said "reset".
