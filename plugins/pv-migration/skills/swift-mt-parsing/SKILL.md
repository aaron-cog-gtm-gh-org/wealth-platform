---
name: swift-mt-parsing
description: Reference for how the legacy Portfolio Viewer parses SWIFT MT535 statements and MT54x settlement confirmations, and how wealth-platform's src/model/mt535.ts reproduces it. Use when reading, porting or testing MT535/MT54x parsing, decimals, resend selection or safekeeping-account matching.
---

# PV SWIFT parsing

Legacy source: `src/PV.Core/SwiftMessage.cs`, `SwiftParser.cs`, `ArchiveIndex.cs`, `PositionBuilder.cs`,
`SettlementReader.cs`. Port: `src/model/mt535.ts` (same names, camelCase). PV string-splits the custodian's
regular feed; it is not a FIN grammar, so port the splitting, not the SWIFT standard.

## Message

- Block 2 `O<mt>…`: `MtType` = chars 1–3, `SenderLT` = chars 11–22. Block 4 runs from `{4:` to `\n-}` (else `-}`).
- A line starting `:` opens a field `:TAG:raw`; other non-empty lines append to `raw` with `\n` (35B continuations).
- `Content` = text after `//`, trimmed; `Qualifier` = text between the leading `:` and `//` (`STAT`, `HOLD`).
- `Blocks("FIN")` = fields between `16R:FIN` and `16S:FIN`. Files are CRLF or LF; keep fixtures `-text`.

## Decimals and formatting

- `ParseDecimal`: replace every `,` with `.`, then invariant parse. `230,` is valid; `1.250,50` throws.
- `Math.Round` is banker's (half-even): qty to 4 dp, market values to 2 dp, at parse time.
- Display formats round half away from zero: qty `#,##0.####`, price `#,##0.0000`, money `#,##0.00`.
- Use the port's bigint `Dec` (`parseDecimal`, `roundHalfEven`, `addDec`, `fmtQty`/`fmtPx`/`fmtMoney`); floats
  drift by pennies on totals.
- Dates: `98A` exact `yyyyMMdd`; displayed uppercase `dd-MMM-yyyy` (`26-JUN-2026`).

## MT535 statement

| Field | Rule |
|---|---|
| `23G` | whole text: `NEWM`, `RPLC`, `NEWM/DUPL`; ignored by selection |
| `98A::STAT` | statement date; missing → `01-JAN-0001` |
| `97A::SAFE` | 7-digit padded safekeeping code |
| `35B` | line 1 `ISIN x`; description = last line (never displayed) |
| `90A`/`90B` | text after the last `/`, 3-letter currency stripped (`ACTU/GBP14,094`, `PRCT/102,648`); never multiplied |
| `93B::AGGR` | `UNIT/x` or `FAMT/x`; both are the quantity |
| `19A::HOLD` | first = instrument ccy + market value (also GBP value if GBP); a later GBP one = GBP value. No FX conversion |

A FIN block without an ISIN is dropped. Selection: key = `SafekeepingAcct.TrimStart('0')` on both sides; same
date → highest `_NNN` file-name suffix wins (`23G` ignored); latest = max date; `GetPrevious` = latest date
strictly before. Names come from the `INSTRUMENT` table, else `UNKNOWN INSTRUMENT {isin}`.

## MT54x confirmation (`ParseConfirm`)

- `MtType` 544/545 → `Direction` `REC`, 546/547 → `DEL`; `Folder` = the day folder under `archive/mt54x/`.
- `20C` first = `Seme`, `20C::PREV` = `Prev`; `23G` `NEWM`/`CANC`; `98A::TRAD`/`::SETT`; `35B` ISIN;
  `36B` qty after the first `/` (not rounded); `97A` raw; `19A::ESTT` kept raw (`GBP4303,01`), ccy = first 3.
- `SettlementReader`: per day folder, each CANC removes the active confirm whose `Seme` = its `Prev`; account
  match is a plain string compare (callers pad to 7 digits), settle date in range, newest first.
  `ToAmount` splits on `,` and divides the fraction by 100 as an integer (`1,5` → 1.05).
