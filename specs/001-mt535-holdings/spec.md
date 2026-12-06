# Spec 001: MT535 holdings statement → portfolio screen

**Status:** implemented (phase 1) · **Source of truth:** `legacy-wealth-platform` Portfolio Viewer (PV)
**Legacy code:** `src/PV.Core/{Models,SwiftMessage,SwiftParser,ArchiveIndex,PositionBuilder,DateUtil}.cs`,
`src/PV.Web/Holdings.aspx(.cs)`, `src/PV.Web/App_Code/WebUtil.cs`, `src/PV.Data/InstrumentData.cs`

## Summary

The custodian (Kestrel, BIC `KSTLGB2LXXX`) sends one SWIFT MT535 *Statement of Holdings* per
safekeeping account per statement date into `archive/mt535/`. PV parses every file into a statement,
picks one statement per account and date, and `Holdings.aspx` renders its positions. The modern
`portfolio` screen must show the same positions for the same archive file. Behaviour, including the
legacy quirks below, is a requirement unless marked otherwise.

## User stories

- **US1 (P1)** As an operations user I open an account's holdings and see the latest custodian
  statement: ISIN, instrument, quantity, price, currency, market value, GBP market value and the GBP total.
- **US2 (P1)** I pick an earlier statement date and see that day's positions; a link with
  `acct` and `stmt` opens the same view.
- **US3 (P2)** When the custodian resent a statement, I see the resent version.

## Functional requirements

### Archive and file naming

- **FR-001** Statements are `*.txt` files in `archive/mt535/`, named `MT535_<SAFE>_<yyyyMMdd>_<seq>.txt`
  (the name is informational except for `seq`; account and date come from the message body).
- **FR-002** `FileSeq` is the text after the last `_` of the file name without extension, parsed as a
  32-bit integer; `0` when there is no `_` or it is not an integer.
- **FR-003** A file that fails to parse (bad decimal, bad date, malformed block) is counted as a parse
  error and skipped; the rest of the archive still loads.

### Message structure (`SwiftParser.Parse`)

- **FR-010** Block 2 `O<mt>...`: `MtType` = chars 1–3, sender LT = chars 11–22. Not used for selection.
- **FR-011** Block 4 runs from `{4:` to the first `\n-}` (else `-}`). Each line starting `:` opens a field
  `:TAG:raw`; following non-empty lines are continuation lines appended to `raw` with `\n`. CR before LF is
  ignored, so CRLF and LF files parse the same (the archive is mixed; 2,914 of 3,073 files are CRLF).
- **FR-012** *Content* of a field is the text after the first `//`, trimmed (else the trimmed raw);
  *qualifier* is the text between the leading `:` and `//` (`STAT`, `SAFE`, `HOLD`, `AGGR`, ...).
- **FR-013** Sequences `16R:<id>` … `16S:<id>` delimit blocks; nested blocks are flattened.

### Statement header (`Mt535Statement`)

| Field | Source | Rule |
|---|---|---|
| `Function` | first `:23G:` | whole trimmed value: `NEWM`, `RPLC`, `NEWM/DUPL` (archive has all three). Not used for selection. |
| `StatementDate` | first `:98A:` (`::STAT//yyyyMMdd`) | exact `yyyyMMdd`; invalid date → parse error; field absent → `0001-01-01` |
| `SafekeepingAcct` | first `:97A:` (`::SAFE//0016558`) | content as sent (zero padded); absent → null |

### Holding lines (`Mt535Line`, one per `16R:FIN` block)

- **FR-020** `35B`: when the first line starts `ISIN `, ISIN = the rest trimmed. Description = last line
  of the field (so `/GB/<sedol>` lines are skipped). A FIN block without an ISIN is dropped.
- **FR-021** `90A` or `90B` price: content after the last `/`; if longer than 3 chars and starting with
  a letter, the 3-letter currency is stripped (`MRKT//ACTU/EUR117,424` → `117.424`,
  `MRKT//PRCT/102,648` → `102.648`). Price is percent of nominal for `PRCT` and a unit price for `ACTU`;
  it is shown as sent, never used in calculations. Absent → 0.
- **FR-022** `93B::AGGR`: type = text before the first `/` (`UNIT` shares/units, `FAMT` face amount);
  quantity = number after it, rounded to 4 dp (banker's rounding). Both types are displayed the same way.
- **FR-023** `19A::HOLD`: currency = first 3 chars, amount = rest rounded to 2 dp (banker's rounding).
  The first HOLD sets line currency and market value, and also the GBP value when it is GBP. A later
  HOLD only sets the GBP value, and only when it is GBP. A non-GBP holding without a GBP HOLD has a GBP
  value of 0.
- **FR-024** GBP conversion is the custodian's: PV never converts. `92B::EXCH` rates are ignored.
- **FR-025** Decimals use `,` as the decimal mark and may end with it (`63,`, `7397,71`). `,` is
  replaced by `.` and the result parsed as an invariant `decimal` (leading/trailing whitespace and sign
  allowed). Values with both `.` and `,` (`1.250,50`) are rejected (parse error). All amounts are exact
  decimals; no binary floating point.

### Selection (`ArchiveIndex`, `PositionBuilder`)

- **FR-030** Account key = safekeeping account with leading zeros removed (`TrimStart('0')`), applied
  both to statements (`0016558`) and to the `ACCOUNT.SAFE_CODE` used for lookup (`16558`).
- **FR-031** Statements are grouped by key and statement date. Statement dates for an account are listed
  newest first.
- **FR-032** For one account and date the statement with the **highest `FileSeq`** wins, whatever its
  function (a later `NEWM` resend, `RPLC` or `NEWM/DUPL` all replace earlier files). Equal `FileSeq`:
  first loaded wins (load order is file-system order in legacy; name order in the port).
- **FR-033** Latest statement = winner for the newest date.
- **FR-034** `GetPrevious(acct, d)` = winner for the latest date strictly before `d` (none → null).
  Not used by `Holdings.aspx`; ported for the next slices (position checks).

### Instrument names

- **FR-040** Instrument display name = `INSTRUMENT.INSTR_NAME` for the ISIN (ISIN trimmed, exact match).
  The `35B` description is **not** shown.
- **FR-041** ISIN not in the instrument master → `UNKNOWN INSTRUMENT {isin}`. The archive has four such
  ISINs (`GB00ZZ004322`, `GB00ZZ007929`, `IE00ZZ014078`, `US00ZZ008623`).

### Holdings page (`Holdings.aspx`)

- **FR-050** Header: account number, client name, safekeeping code (as stored on the account).
- **FR-051** Statement date list: every date for the account, newest first, labelled `dd-MMM-yyyy`
  upper case (`26-JUN-2026`), value `yyyyMMdd`.
- **FR-052** `stmt` parameter: when it is a valid `yyyyMMdd` it is the date shown (selected in the list if
  listed). Otherwise the newest date is shown. No dates and no valid `stmt` → message
  `No statement on file for this date.`
- **FR-053** No winning statement for the date → `No statement on file for this date.`; winner with no
  lines → `No holdings on statement.` In both cases no grid; the `Total Mkt Val (GBP):` label is still shown with an empty value.
- **FR-054** Grid, one row per line in message order: ISIN · Instrument · Qty (`#,##0.####`) ·
  Px (`#,##0.0000`) · Ccy · Mkt Val (`#,##0.00`) · Mkt Val (GBP) (`#,##0.00`). Display rounding is half
  away from zero.
- **FR-055** Total = sum of line GBP values, `#,##0.00`.
- **FR-056** Changing the statement date navigates to `?acct=<id>&stmt=<yyyyMMdd>`; back returns to the
  previous date.

### Modern-only

- **FR-060** The portfolio screen's holdings card is driven only by FR-001…FR-056; the other cards on
  the screen and every other screen keep their current data. Account is chosen with a selector (legacy
  reaches the page from client search, which is not in this slice); a missing or unknown `acct` shows
  the first fixture account instead of redirecting to client search.

## Acceptance criteria

- **AC-1** Given a real archive file (e.g. `MT535_16558_20260626_003.txt`, account `01028-01`), the
  portfolio screen shows the same ISINs, instrument names, quantities, prices, currencies, market values,
  GBP market values, total and statement date as legacy `Holdings.aspx?acct=2038&stmt=20260626`
  (9 lines, total `234,569.71`).
- **AC-2** For every fixture account the default page, every statement date, a valid date without a
  statement and a malformed `stmt` match legacy exactly, including messages and the date list.
- **AC-3** On a resend day the highest `FileSeq` is shown (`16558` / `20260626` → `_003`, not `_002` RPLC).
- **AC-4** Unknown ISINs show `UNKNOWN INSTRUMENT {isin}`.
- **AC-5** Changing the statement date and going back behave as in legacy, with the same URL parameters.
- **AC-6** No other screen changes (`npm run visual-diff` unchanged vs. the base branch outside the
  portfolio holdings card).

## Out of scope

MT54x settlement confirmations, `PositionCheck`/recon, client search, login/roles, the archive admin
page, SUBSAFE sub-accounts (legacy flattens them; Kestrel sends one per statement).
