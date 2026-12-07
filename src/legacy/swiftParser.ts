/**
 * TypeScript port of legacy-wealth-platform SWIFT FIN parsing and archive readers:
 * - PV.Core/SwiftMessage.cs
 * - PV.Core/SwiftParser.cs
 * - PV.Core/PositionBuilder.cs
 * - PV.Core/SettlementReader.cs
 * - PV.Core/PositionCheck.cs
 */

import type {
  Account,
  Instrument,
  LegacyArchiveIndex,
  Mt535Line,
  Mt535Statement,
  PositionCheckResult,
  PositionCheckRow,
  RawSwiftFixture,
  ReconNote,
  SettlementConfirm,
  SwiftField,
  SwiftMessage,
} from './types';

function makeField(tag: string, raw: string): SwiftField {
  return {
    Tag: tag,
    Raw: raw,
    get Content(): string {
      const i = this.Raw.indexOf('//');
      return (i < 0 ? this.Raw : this.Raw.slice(i + 2)).trim();
    },
    get Qualifier(): string | null {
      const s = this.Raw.startsWith(':') ? this.Raw.slice(1) : this.Raw;
      const i = s.indexOf('//');
      return i < 0 ? null : s.slice(0, i);
    },
  };
}

function roundTo(n: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round((n + Number.EPSILON) * factor) / factor;
}

function baseName(filePath: string | null): string | null {
  if (!filePath) return null;
  const parts = filePath.split(/[/\\]/);
  return parts[parts.length - 1] || null;
}

function parentFolderName(filePath: string | null): string | null {
  if (!filePath) return null;
  const parts = filePath.split(/[/\\]/).filter(Boolean);
  return parts.length >= 2 ? parts[parts.length - 2] : null;
}

function fileSeq(filePath: string | null): number {
  const name = baseName(filePath);
  if (!name) return 0;
  const dot = name.lastIndexOf('.');
  const stem = dot >= 0 ? name.slice(0, dot) : name;
  const us = stem.lastIndexOf('_');
  if (us < 0) return 0;
  const parsed = Number.parseInt(stem.slice(us + 1), 10);
  return Number.isNaN(parsed) ? 0 : parsed;
}

function parseYmd(s: string): string {
  const clean = s.trim();
  if (clean.length !== 8) return clean;
  return `${clean.slice(0, 4)}-${clean.slice(4, 6)}-${clean.slice(6, 8)}`;
}

/**
 * Port of SwiftParser.ParseDecimal: continental comma decimals ("1250,50", "230,", "0,5").
 */
export function parseDecimal(s: string): number {
  const normalized = s.trim().replace(',', '.');
  const val = Number.parseFloat(normalized);
  if (Number.isNaN(val)) throw new Error(`Invalid SWIFT decimal: "${s}"`);
  return val;
}

/**
 * Port of SettlementReader.ToAmount: parses 19A::ESTT such as "GBP4303,01" or "USD192,".
 */
export function toAmount(raw: string): number {
  const body = raw.slice(3);
  const [whole, frac = ''] = body.split(',');
  const intPart = Number.parseInt(whole, 10) || 0;
  const fracPart = frac.length > 0 ? Number.parseInt(frac.padEnd(2, '0').slice(0, 2), 10) / 100 : 0;
  return roundTo(intPart + fracPart, 2);
}

export function findField(msg: SwiftMessage, tag: string): SwiftField | undefined {
  return msg.Fields.find(f => f.Tag === tag);
}

export function findAllFields(msg: SwiftMessage, tag: string): SwiftField[] {
  return msg.Fields.filter(f => f.Tag === tag);
}

export function extractBlocks(msg: SwiftMessage, blockId: string): SwiftField[][] {
  const blocks: SwiftField[][] = [];
  let cur: SwiftField[] | null = null;
  for (const f of msg.Fields) {
    if (f.Tag === '16R' && f.Raw.trim() === blockId) {
      cur = [];
      blocks.push(cur);
    } else if (f.Tag === '16S' && f.Raw.trim() === blockId) {
      cur = null;
    } else if (cur !== null) {
      cur.push(f);
    }
  }
  return blocks;
}

/**
 * Port of SwiftParser.Parse: extracts Block 2 MT type / SenderLT and Block 4 fields.
 */
export function parseSwiftMessage(text: string, filePath: string | null = null): SwiftMessage {
  const msg: SwiftMessage = {
    MtType: 0,
    SenderLT: null,
    Fields: [],
    FileName: baseName(filePath),
  };

  const b2s = text.indexOf('{2:');
  if (b2s >= 0) {
    const b2e = text.indexOf('}', b2s);
    const b2 = text.slice(b2s + 3, b2e);
    if (b2.length > 0 && b2[0] === 'O') {
      msg.MtType = Number.parseInt(b2.slice(1, 4), 10);
      msg.SenderLT = b2.slice(11, 23);
    }
  }

  const b4s = text.indexOf('{4:');
  if (b4s < 0) return msg;
  let b4e = text.indexOf('\n-}', b4s);
  if (b4e < 0) b4e = text.indexOf('-}', b4s);
  const body = text.slice(b4s + 3, b4e).replace(/^[\r\n]+|[\r\n]+$/g, '');

  let cur: SwiftField | null = null;
  for (const rawLine of body.split('\n')) {
    const line = rawLine.replace(/\r$/, '');
    if (line.startsWith(':')) {
      const p = line.indexOf(':', 1);
      if (p > 1) {
        cur = makeField(line.slice(1, p), line.slice(p + 1));
        msg.Fields.push(cur);
      }
    } else if (cur !== null && line.length > 0) {
      cur.Raw += '\n' + line;
    }
  }
  return msg;
}

/**
 * Port of SwiftParser.ParseStatement (MT535 statement of holdings).
 */
export function parseStatement(text: string, filePath: string | null = null): Mt535Statement {
  const msg = parseSwiftMessage(text, filePath);
  const f23 = findField(msg, '23G');
  const f98 = findField(msg, '98A');
  const f97 = findField(msg, '97A');

  const lines: Mt535Line[] = [];
  for (const fin of extractBlocks(msg, 'FIN')) {
    let isin: string | null = null;
    let msgDescription = '';
    let price = 0;
    let qty = 0;
    let qtyType = '';
    let ccy: string | null = null;
    let mktVal = 0;
    let mktValGbp = 0;

    for (const f of fin) {
      if (f.Tag === '35B') {
        const parts = f.Raw.split('\n');
        if (parts.length > 0 && parts[0].startsWith('ISIN ')) {
          isin = parts[0].slice(5).trim();
        }
        msgDescription = parts[parts.length - 1].trim();
      } else if (f.Tag === '90A' || f.Tag === '90B') {
        let v = f.Content;
        const slash = v.lastIndexOf('/');
        if (slash >= 0) v = v.slice(slash + 1);
        if (v.length > 3 && /^[A-Za-z]/.test(v[0])) v = v.slice(3);
        price = parseDecimal(v);
      } else if (f.Tag === '93B' && f.Qualifier === 'AGGR') {
        const v = f.Content;
        const slash = v.indexOf('/');
        qtyType = slash >= 0 ? v.slice(0, slash) : v;
        const num = slash >= 0 ? v.slice(slash + 1) : v;
        qty = roundTo(parseDecimal(num), 4);
      } else if (f.Tag === '19A' && f.Qualifier === 'HOLD') {
        const v = f.Content;
        const lineCcy = v.slice(0, 3);
        const mv = roundTo(parseDecimal(v.slice(3)), 2);
        if (ccy === null) {
          ccy = lineCcy;
          mktVal = mv;
          if (lineCcy === 'GBP') mktValGbp = mv;
        } else if (lineCcy === 'GBP') {
          mktValGbp = mv;
        }
      }
    }

    if (isin !== null) {
      lines.push({
        Isin: isin,
        MsgDescription: msgDescription,
        Price: price,
        Qty: qty,
        QtyType: qtyType,
        Ccy: ccy ?? 'GBP',
        MktVal: mktVal,
        MktValGbp: mktValGbp,
      });
    }
  }

  return {
    Function: f23 ? f23.Raw.trim() : null,
    StatementDate: f98 ? parseYmd(f98.Content) : '',
    SafekeepingAcct: f97 ? f97.Content : null,
    Lines: lines,
    FileName: msg.FileName,
    FileSeq: fileSeq(filePath),
  };
}

/**
 * Port of SwiftParser.ParseConfirm (MT544/545/546/547 settlement confirmation).
 */
export function parseConfirm(text: string, filePath: string | null = null): SettlementConfirm {
  const msg = parseSwiftMessage(text, filePath);
  const f20 = findField(msg, '20C');
  const f23 = findField(msg, '23G');

  let prev: string | null = null;
  for (const f of findAllFields(msg, '20C')) {
    if (f.Qualifier === 'PREV') prev = f.Content;
  }

  let tradeDate = '';
  let settleDate = '';
  for (const f of findAllFields(msg, '98A')) {
    if (f.Qualifier === 'TRAD') tradeDate = parseYmd(f.Content);
    else if (f.Qualifier === 'SETT') settleDate = parseYmd(f.Content);
  }

  let isin: string | null = null;
  const f35 = findField(msg, '35B');
  if (f35) {
    const parts = f35.Raw.split('\n');
    if (parts[0]?.startsWith('ISIN ')) isin = parts[0].slice(5).trim();
  }

  let qty = 0;
  const f36 = findField(msg, '36B');
  if (f36) {
    const v = f36.Content;
    const slash = v.indexOf('/');
    qty = parseDecimal(slash >= 0 ? v.slice(slash + 1) : v);
  }

  const f97 = findField(msg, '97A');
  const f19 = findField(msg, '19A');
  let amountRaw: string | null = null;
  let ccy: string | null = null;
  if (f19 && f19.Qualifier === 'ESTT') {
    amountRaw = f19.Content;
    if (amountRaw.length > 3) ccy = amountRaw.slice(0, 3);
  }

  return {
    MtType: msg.MtType,
    Seme: f20 ? f20.Content : null,
    Prev: prev,
    Function: f23 ? f23.Raw.trim() : null,
    TradeDate: tradeDate,
    SettleDate: settleDate,
    Isin: isin,
    Qty: qty,
    custAcct: f97 ? f97.Content : null,
    AmountRaw: amountRaw,
    Ccy: ccy,
    Direction: msg.MtType === 544 || msg.MtType === 545 ? 'REC' : 'DEL',
    FilePath: filePath,
    Folder: parentFolderName(filePath),
  };
}

export function safeKey(safekeepingAcct: string | null | undefined): string {
  return (safekeepingAcct ?? '').replace(/^0+/, '');
}

/**
 * Port of ArchiveIndex: indexes MT535 statements and MT54x confirmations in memory.
 */
export function buildArchiveIndex(mt535Fixtures: RawSwiftFixture[], mt54xFixtures: RawSwiftFixture[]): LegacyArchiveIndex {
  const statements = new Map<string, Map<string, Mt535Statement[]>>();
  for (const fx of mt535Fixtures) {
    const st = parseStatement(fx.text, fx.path);
    const key = safeKey(st.SafekeepingAcct);
    let byDate = statements.get(key);
    if (!byDate) {
      byDate = new Map<string, Mt535Statement[]>();
      statements.set(key, byDate);
    }
    const day = byDate.get(st.StatementDate) ?? [];
    day.push(st);
    byDate.set(st.StatementDate, day);
  }

  const confirmFolders = new Map<string, SettlementConfirm[]>();
  for (const fx of mt54xFixtures) {
    const c = parseConfirm(fx.text, fx.path);
    const folder = c.Folder ?? 'default';
    const list = confirmFolders.get(folder) ?? [];
    list.push(c);
    confirmFolders.set(folder, list);
  }

  return { statements, confirmFolders };
}

/** Port of PositionBuilder.GetStatementDates (newest first). */
export function getStatementDates(index: LegacyArchiveIndex, safekeepingAcct: string): string[] {
  const byDate = index.statements.get(safeKey(safekeepingAcct));
  if (!byDate) return [];
  return [...byDate.keys()].sort().reverse();
}

/** Port of PositionBuilder.GetStatement (picks highest FileSeq for resent statements). */
export function getStatement(index: LegacyArchiveIndex, safekeepingAcct: string, date: string): Mt535Statement | null {
  const day = index.statements.get(safeKey(safekeepingAcct))?.get(date);
  if (!day || day.length === 0) return null;
  return [...day].sort((a, b) => b.FileSeq - a.FileSeq)[0];
}

/** Port of PositionBuilder.GetLatest. */
export function getLatestStatement(index: LegacyArchiveIndex, safekeepingAcct: string): Mt535Statement | null {
  const dates = getStatementDates(index, safekeepingAcct);
  return dates.length === 0 ? null : getStatement(index, safekeepingAcct, dates[0]);
}

/** Port of PositionBuilder.GetPrevious. */
export function getPreviousStatement(index: LegacyArchiveIndex, safekeepingAcct: string, date: string): Mt535Statement | null {
  const byDate = index.statements.get(safeKey(safekeepingAcct));
  if (!byDate) return null;
  const prev = [...byDate.keys()].filter(d => d < date).sort().pop();
  return prev ? getStatement(index, safekeepingAcct, prev) : null;
}

/**
 * Port of SettlementReader.GetSettlements: cancels matched SEME/PREV pairs per day folder,
 * filters by 7-digit padded custodian account and inclusive ISO date range, newest first.
 */
export function getSettlements(
  index: LegacyArchiveIndex,
  custAcct: string,
  fromDate: string,
  toDate: string,
): SettlementConfirm[] {
  const result: SettlementConfirm[] = [];
  for (const list of index.confirmFolders.values()) {
    const active: SettlementConfirm[] = [];
    const cancels: SettlementConfirm[] = [];
    for (const c of list) {
      if (c.Function === 'CANC') cancels.push(c);
      else active.push(c);
    }
    const cancelledSemes = new Set(cancels.map(c => c.Prev).filter((p): p is string => Boolean(p)));
    for (const c of active) {
      if (c.Seme && cancelledSemes.has(c.Seme)) continue;
      if (c.custAcct !== custAcct) continue;
      if (c.SettleDate < fromDate || c.SettleDate > toDate) continue;
      result.push(c);
    }
  }
  result.sort((a, b) => b.SettleDate.localeCompare(a.SettleDate));
  return result;
}

function addDaysIso(isoDate: string, days: number): string {
  const d = new Date(isoDate + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/**
 * Port of PositionCheck.Run: reconciles previous statement + net settled MT54x
 * against current statement and attaches RECON_NOTE entries.
 */
export function runPositionCheck(
  index: LegacyArchiveIndex,
  acct: Account,
  stmtDate: string,
  instruments: Map<string, Instrument>,
  reconNotes: ReconNote[],
): PositionCheckResult {
  const safe = acct.SAFE_CODE ?? '';
  const current = getStatement(index, safe, stmtDate);
  const previous = getPreviousStatement(index, safe, stmtDate);
  if (!previous) {
    return {
      PrevStmtDate: null,
      NoPrevMessage: 'No previous statement on file.',
      Rows: [],
      Statement: current,
    };
  }

  const settles = getSettlements(index, safe.padStart(7, '0'), addDaysIso(previous.StatementDate, 1), stmtDate);
  const prevQty = new Map<string, number>(previous.Lines.map(l => [l.Isin, l.Qty]));
  const stmtQty = new Map<string, number>((current?.Lines ?? []).map(l => [l.Isin, l.Qty]));
  const net = new Map<string, number>();
  const isins = new Set<string>([...prevQty.keys(), ...stmtQty.keys()]);

  for (const s of settles) {
    if (!s.Isin) continue;
    isins.add(s.Isin);
    const q = net.get(s.Isin) ?? 0;
    net.set(s.Isin, roundTo(s.Direction === 'REC' ? q + s.Qty : q - s.Qty, 4));
  }

  const noteByIsin = new Map<string, ReconNote>();
  for (const n of reconNotes) {
    if (n.ACCT_ID === acct.ACCT_ID && n.STMT_DT === stmtDate) {
      noteByIsin.set(n.ISIN, n);
    }
  }

  const rows: PositionCheckRow[] = [];
  for (const isin of [...isins].sort()) {
    const pq = prevQty.get(isin) ?? 0;
    const ns = net.get(isin) ?? 0;
    const sq = stmtQty.get(isin) ?? 0;
    const expected = roundTo(pq + ns, 4);
    if (roundTo(expected - sq, 4) === 0) continue;

    const note = noteByIsin.get(isin);
    rows.push({
      Isin: isin,
      Instrument: instruments.get(isin)?.INSTR_NAME ?? `UNKNOWN INSTRUMENT ${isin}`,
      PrevQty: pq,
      NetSettled: ns,
      Expected: expected,
      StmtQty: sq,
      Diff: roundTo(sq - expected, 4),
      Status: note ? note.STATUS_CD : 'NEW',
      Note: note?.NOTE_TXT ?? null,
      UpdatedBy: note?.UPDATED_BY ?? null,
      UpdatedDt: note?.UPDATED_DT ?? null,
    });
  }

  return {
    PrevStmtDate: previous.StatementDate,
    NoPrevMessage: null,
    Rows: rows,
    Statement: current,
  };
}
