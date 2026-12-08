# `src/model/pv/` — shared Portfolio Viewer foundation (WP-101 Task 2)

Shared by the WP-102…WP-107 slices. Ports keep the legacy C# names; slice code imports from here instead of
re-reading fixtures or re-implementing helpers.

| Module | API | Legacy source |
|---|---|---|
| `archive.ts` | `LegacyArchive { mt535: ArchiveFile[]; mt54x: Mt54xDay[] }`, `fetchArchive(url)`, `isLegacyArchive` | `ArchiveIndex` input (`<root>/mt535/*.txt`, `<root>/mt54x/<day>/*.txt`) |
| `archive-fs.ts` | `readArchive(root = 'fixtures/legacy/archive')` — tests and build | |
| `bundled-archive.ts` | `loadBundledArchive()` — browser; fetched once, lazily (`virtual:pv-archive` asset from `archive-vite.ts`) | |
| `seed.ts` | `SEED` (all five tables) and row types `AppUserRow`, `ClientRow`, `AccountRow`, `InstrumentRow`, `ReconNoteRow` | `db/seed/*.sql` |
| `sql.ts` | `parseSqlDateTime`, `sqlDateTime` (canonical `yyyy-MM-dd HH:mm:ss.fff`), `sqlDateTimeOf(date)` (GETDATE stand-in) | `DATETIME` |
| `webutil.ts` | `FmtDt`, `TryParseUkDate` (→ `yyyy-MM-dd` or `null`), `StatusText` | `App_Code/WebUtil.cs` |
| `store.ts` | `PvStore` (`appUsers`, `setLastLogin`, `reconNotes`, `saveReconNote`), `createLocalStorageStore(seed?, storage?)`, `memoryStorage()` | `usp_SetLastLogin`, `ReconNoteData.SaveNote` |

Rules for slices:
- Archive: the full archive is ~10 MB of JSON, so it is never imported into a JS chunk. In the app, await
  `loadBundledArchive()` (the App already awaits it through `loadCustodyArchive` before rendering, so
  `custodyIndex()` is ready on every screen). In tests, call `readArchive()`. File lists are in ordinal name order;
  apply the legacy sort (e.g. confirmations by file name, `Files` by full path) in the port.
- Seed rows are what SQL Server returns: `CHAR(n)` right-padded (`ISIN`, `PWD_HASH`, `STATUS_CD`, `BASE_CCY`, …), so
  trim exactly where the C# trims. `DATETIME` values are canonical strings that compare and sort as the column does.
  Order is seed-script order: reproduce each query's `ORDER BY`. Collation is `SQL_Latin1_General_CP1_CI_AS`
  (case-insensitive `=`/`LIKE`).
- Writes go only through `PvStore`; read users and notes from the store, not `SEED`, so writes are visible.
  Pass "now" in (no clock inside ports). `saveReconNote` throws SQL Server's truncation error on over-long values.
- `PWD_HASH` is the legacy demo SHA-1: compare only, never log or render. Browser sign-in is a functional port,
  not a security boundary (plan, Risks).
- Money/quantity formatting (`FmtQty`/`FmtPx`/`FmtMoney`): use the bigint `Dec` helpers in `../mt535.ts`.
- Golden pages: `scripts/legacy-parity/pv-session.mjs` (`createPvSession().login(user, pwd)`, `get`, `post`,
  `postBack(path, page, fields)` with `__VIEWSTATE`, and parsers `span`, `hiddenFields`, `selectOptions`,
  `inputValue`, `gridRows`, `writeGolden`). `capture-holdings.mjs` is the worked example. Start the legacy app with
  `plugins/pv-migration/skills/legacy-portfolio-viewer/pv-up.sh ~/repos/legacy-wealth-platform`.
- Re-import fixtures with `node scripts/legacy-parity/import-fixtures.mjs ~/repos/legacy-wealth-platform`.
