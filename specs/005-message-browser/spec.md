# Feature Specification: SWIFT message browser

**Feature Branch**: `005-message-browser`
**Created**: 2026-12-08
**Status**: Draft
**Input**: Migrate legacy `MessageBrowser.aspx` (list and view raw MT535/MT54x archive files) to a new `messages`
screen (`src/screens/MessageBrowser.tsx`).
**Shared decisions**: `specs/phase2-architecture.md` (D3 `virtual:pv-archive`). Role gate `OPS`/`ADMIN` by 006.

## Legacy behaviour (source of truth)

- File index (`ArchiveIndex.Files`, `MakeEntry`): every `mt535/*.txt` (type `MT535`) and `mt54x/<day>/*.txt` (type
  `MT54x`), sorted by full path ordinal (so all MT535 first, then MT54x by day folder then name). From the name
  `<type>_<safe>_<yyyyMMdd>_<seq>.txt`: safe code (as in the name) and date; size = bytes on disk.
- Filters: type (`All`/`MT535`/`MT54x`), date (`dd/MM/yyyy` exact on the date in the name), safe (leading zeros
  ignored on both sides, so `16558`, `0016558` are equal). List: File Name (link `?file=<name>`), Msg Type, Date
  (`dd/MM/yyyy`), Size; 50 per page with pager. Empty → `No files match.`; bad date → `Enter date as dd/MM/yyyy.`
  and the grid is not rebound (none on first load; after a List the previous grid stays).
- Query string on first load: `type=535` / `type=54x` select the type (any other value → `All`); `?file=` shows the
  file and stops; `date` fills the date box; list runs if `date` or `type` is present. `?date=bad` → date message.
- View file: looked up **by exact file name in the index** (never a path from input); not found, blank, or outside
  the archive root → `File not found.` Otherwise path label = full path and the raw text HTML-encoded in `<pre>`.
- `Archive not loaded.` if the index is missing (not reachable in the modern app; keep the message constant).

## User Scenarios & Testing

### User Story 1 - List and filter archive files (Priority: P1)

**Independent Test**: `listArchiveFiles(filter)` vs. every `browser-list-*`, `browser-query-*` and
`browser-page-*` baseline case, plus a replay over all 122 day folders × type and all 120 safe codes.

**Acceptance Scenarios**:
1. **Given** All + List, **Then** `messages` shows the same output as legacy `MessageBrowser.aspx`: 6,044 files,
   50 per page, first `MT535_10024_20260417_001.txt | MT535 | 17/04/2026 | 260`; page 3 starts with
   `MT535_10314_20260918_001.txt`.
2. **Given** MT54x + `15/07/2026`, or `?date=15/07/2026`, **Then** the 24 rows equal legacy.
3. **Given** safe `16558` or `0016558`, **Then** the same rows as legacy; MT535 + `10554` likewise.
4. **Given** date `bad`, **Then** `Enter date as dd/MM/yyyy.`; **given** `31/12/2025` or safe `zz`, **Then**
   `No files match.`
5. **Given** `?type=535`, `?type=54x`, `?type=xyz`, **Then** the selected type and rows equal legacy.

### User Story 2 - View a raw message (Priority: P1)

**Acceptance Scenarios**:
1. **Given** `?file=MT545_10049_20260715_001.txt`, **Then** the raw text equals legacy byte-for-byte after HTML
   decoding (CRLF kept) and the path ends `archive/mt54x/20260715/MT545_10049_20260715_001.txt`.
2. **Given** `?file=MT535_16558_20261009_001.txt`, **Then** same as legacy.
3. **Given** `../../Web.config`, `..\..\Web.config`, `nope.txt` or blank, **Then** `File not found.` and nothing
   else is shown.
4. **Given** a file link in the list, settlements detail (003) or Check All, **Then** it opens this view.

### Edge Cases

- Size is bytes on disk (files mix CRLF/LF; UTF-8) — use `size` from `virtual:pv-archive`, not `text.length`.
- The safe filter uses the code in the **file name**, not `97A`: `MT544_11397_20260916_001.txt` (whose `97A::SAFE` is
  8 digits, invisible on Settlements) is found by `11397`.
- Raw text is rendered as text (React escaping), never as HTML; `<`, `&` in messages display literally.
- Paging uses the last list result (legacy session). Listing again keeps the GridView page index, clamped to the
  new page count (legacy, confirmed live: page 3 of All then safe `16558` shows page 2), it does not reset to page 1.
- Date filter compares the date in the file name, not the message content.

## Requirements

### Functional Requirements

- **FR-001**: Port `ArchiveIndex.Files`/`MakeEntry` as `archiveFiles()` over `virtual:pv-archive` with legacy sort.
- **FR-002**: Port `DoList` filters and messages as `listArchiveFiles({type, date, safe})`; 50 per page.
- **FR-003**: Port `ShowFile` as `showArchiveFile(name)` — lookup by exact name only; `File not found.` otherwise.
- **FR-004**: New `messages` `Screen` id, nav entry under Operations, `?screen=messages&type=&date=&file=`.
- **FR-005**: Path label shows `<archive root>/<relative path>`; Stage C compares the relative part (D4).

### Key Entities

- **ArchiveFileEntry**: fileName, msgType (`MT535`/`MT54x`), date, safeCode, size, relative path, text.

## Success Criteria

- **SC-001**: 100% of `browser-*` baseline cases match legacy.
- **SC-002**: For all 6,044 files, `?file=` output equals the archive file content exactly.
- **SC-003**: No input to `file` can display content not in the archive index (traversal tests).

## Assumptions

- Read-only; the archive in the bundle is the legacy archive at Stage A (D3).
