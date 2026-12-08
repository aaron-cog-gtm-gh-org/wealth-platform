/**
 * MessageBrowser.aspx as pure functions: the page's server-side state (form fields, `lblMsg`, the bound
 * GridView and its PageIndex, the shown file) and one reducer per request the page handles — a GET
 * (`Page_Load` with `type`/`date`/`file`), the List button (`DoList`) and a pager click
 * (`gv_PageIndexChanging`) — plus `buildMessageBrowserPage`, what the page renders for a state.
 * See specs/005-message-browser.
 */
import { dotnetTrim, fmtDt, trimStartZeros, tryParseUkDate } from './pv/archiveFiles';
import type { ArchiveFileEntry, MsgType } from './pv/archiveFiles';

export const PAGE_SIZE = 50;
export const PAGE_BUTTON_COUNT = 10;
/** Where the modern app reads the archive from; `lblPath` is this root plus the file's relative path. */
export const ARCHIVE_ROOT = 'fixtures/legacy/archive';

export const MSG = {
  noMatch: 'No files match.',
  badDate: 'Enter date as dd/MM/yyyy.',
  notFound: 'File not found.',
  /** `ArchiveIndex.Current == null`; the modern archive is a static module, so this never shows. */
  notLoaded: 'Archive not loaded.',
} as const;

export type TypeValue = '' | MsgType;
export const TYPE_OPTIONS: readonly { value: TypeValue; label: string }[] = [
  { value: '', label: 'All' },
  { value: 'MT535', label: 'MT535' },
  { value: 'MT54x', label: 'MT54x' },
];

/** A `DoList` that got past the date check: what `Session["MsgBrowserList"]` holds the rows of. */
export interface MessageFilter { type: TypeValue; date: number | null; safe: string }

export interface MessageBrowserState {
  /** `ddlType` selection; `null` until the page posts back or reads `SelectedValue` (no option marked). */
  msgType: TypeValue | null;
  msgDate: string;
  msgSafe: string;
  /** `lblMsg` (kept in ViewState across postbacks). */
  msgNote: string;
  /** The list bound to the grid, or `null` when the grid has never been bound on this page. */
  msgList: MessageFilter | null;
  /** `gv.PageIndex` + 1. */
  msgPage: number;
  /** File name shown in `lblPath`/`litRaw` (kept in ViewState across postbacks). */
  msgFile: string | null;
}

export interface MessageForm { type: TypeValue; date: string; safe: string }

export const INITIAL_MESSAGE_STATE: MessageBrowserState = { msgType: null, msgDate: '', msgSafe: '', msgNote: '', msgList: null, msgPage: 1, msgFile: null };

const decode = (s: string) => { try { return decodeURIComponent(s.replace(/\+/g, ' ')); } catch { return s; } };

/** `Request.QueryString[key]`: case-insensitive key, repeated keys joined with `,`, `?key` (no `=`) is not `key`. */
export function requestParam(search: string, key: string): string | null {
  const values: string[] = [];
  for (const part of search.replace(/^\?/, '').split('&')) {
    const eq = part.indexOf('=');
    if (eq < 0) continue;
    if (decode(part.slice(0, eq)).toLowerCase() === key.toLowerCase()) values.push(decode(part.slice(eq + 1)));
  }
  return values.length ? values.join(',') : null;
}

/** `DoList` filtering: rows in archive order, or `null` when the date is malformed (nothing is rebound). */
export function listArchiveFiles(files: readonly ArchiveFileEntry[], form: MessageForm): { filter: MessageFilter; rows: ArchiveFileEntry[] } | null {
  let date: number | null = null;
  if (dotnetTrim(form.date) !== '') {
    date = tryParseUkDate(form.date);
    if (date == null) return null;
  }
  const filter: MessageFilter = { type: form.type, date, safe: trimStartZeros(dotnetTrim(form.safe)) };
  return { filter, rows: filterFiles(files, filter) };
}

function filterFiles(files: readonly ArchiveFileEntry[], f: MessageFilter) {
  return files.filter(e => (f.type === '' || e.msgType === f.type)
    && (f.date == null || e.date === f.date)
    && (f.safe === '' || (e.safeCode != null && trimStartZeros(e.safeCode) === f.safe)));
}

const pageCount = (rows: number) => Math.ceil(rows / PAGE_SIZE);
/** GridView.DataBind keeps PageIndex but moves it to the last page when the new list is shorter. */
const clampPage = (page: number, rows: number) => Math.max(1, Math.min(page, pageCount(rows)));

function doList(files: readonly ArchiveFileEntry[], st: MessageBrowserState): MessageBrowserState {
  const type = st.msgType ?? '';
  const res = listArchiveFiles(files, { type, date: st.msgDate, safe: st.msgSafe });
  if (!res) return { ...st, msgNote: MSG.badDate };
  return { ...st, msgType: type, msgList: res.filter, msgPage: clampPage(st.msgPage, res.rows.length), msgNote: res.rows.length ? '' : MSG.noMatch };
}

/** `ShowFile`'s lookup: exact file name from the index only; the path is never built from the input. */
export const findArchiveFile = (files: readonly ArchiveFileEntry[], name: string | null) => (name == null ? undefined : files.find(f => f.fileName === name));

/** `ShowFile(name)`: `lblPath` + the raw text (rendered as text, never HTML), or `File not found.`. */
export function showArchiveFile(files: readonly ArchiveFileEntry[], name: string | null): { note: string; path: string; raw: string } {
  const f = findArchiveFile(files, name);
  return f ? { note: '', path: `${ARCHIVE_ROOT}/${f.path}`, raw: f.text } : { note: MSG.notFound, path: '', raw: '' };
}

/** A GET of `MessageBrowser.aspx?<search>` (fresh page: no ViewState). */
export function loadMessages(files: readonly ArchiveFileEntry[], search: string): MessageBrowserState {
  const type = requestParam(search, 'type'), date = requestParam(search, 'date'), file = requestParam(search, 'file');
  let st: MessageBrowserState = { ...INITIAL_MESSAGE_STATE, msgType: type === '535' ? 'MT535' : type === '54x' ? 'MT54x' : null };
  if (file != null) return findArchiveFile(files, file) ? { ...st, msgFile: file } : { ...st, msgNote: showArchiveFile(files, file).note };
  if (date != null) st = { ...st, msgDate: date };
  return date != null || type != null ? doList(files, st) : st;
}

/** The List button: posts the form, then `DoList`. */
export const listMessages = (files: readonly ArchiveFileEntry[], st: MessageBrowserState, form: MessageForm) =>
  doList(files, { ...st, msgType: form.type, msgDate: form.date, msgSafe: form.safe });

/** A pager link: posts the form, sets PageIndex and rebinds the session list (`lblMsg` is left as is). */
export function pageMessages(files: readonly ArchiveFileEntry[], st: MessageBrowserState, form: MessageForm, page: number): MessageBrowserState {
  const rows = st.msgList ? filterFiles(files, st.msgList).length : 0;
  return { ...st, msgType: form.type, msgDate: form.date, msgSafe: form.safe, msgPage: clampPage(page, rows) };
}

export interface MessageRow { fileName: string; msgType: MsgType; date: string; size: string }
/** A pager cell: the current page is plain text, the others (and `...`) link to `page`. */
export interface PagerItem { label: string; page: number; current: boolean }
export interface MessageGrid { header: readonly string[]; rows: MessageRow[]; pager: PagerItem[] | null; page: number; pageCount: number; total: number }

export interface MessageBrowserPage {
  heading: string;
  typeOptions: typeof TYPE_OPTIONS;
  form: { type: TypeValue | null; date: string; safe: string };
  note: string;
  grid: MessageGrid | null;
  path: string;
  raw: string;
}

export const GRID_HEADER = ['File Name', 'Msg Type', 'Date', 'Size'] as const;

/**
 * GridView numeric pager (`PageButtonCount` 10): the block of ten holding the page, `...` before/after it.
 * A short last block is widened backwards to ten buttons (121 pages: page 121 shows `... 112 … 121`).
 */
export function pagerItems(page: number, count: number): PagerItem[] | null {
  if (count <= 1) return null;
  const last = Math.min(Math.floor((page - 1) / PAGE_BUTTON_COUNT) * PAGE_BUTTON_COUNT + PAGE_BUTTON_COUNT, count);
  const first = Math.max(1, last - PAGE_BUTTON_COUNT + 1);
  const items: PagerItem[] = [];
  if (first > 1) items.push({ label: '...', page: first - 1, current: false });
  for (let p = first; p <= last; p++) items.push({ label: String(p), page: p, current: p === page });
  if (last < count) items.push({ label: '...', page: last + 1, current: false });
  return items;
}

export function buildMessageBrowserPage(files: readonly ArchiveFileEntry[], st: MessageBrowserState): MessageBrowserPage {
  let grid: MessageGrid | null = null;
  if (st.msgList) {
    const all = filterFiles(files, st.msgList);
    if (all.length) {
      const count = pageCount(all.length), page = clampPage(st.msgPage, all.length);
      grid = {
        header: GRID_HEADER,
        rows: all.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).map(f => ({ fileName: f.fileName, msgType: f.msgType, date: fmtDt(f.date), size: String(f.size) })),
        pager: pagerItems(page, count),
        page,
        pageCount: count,
        total: all.length,
      };
    }
  }
  const shown = st.msgFile != null ? showArchiveFile(files, st.msgFile) : null;
  return {
    heading: 'Message Browser',
    typeOptions: TYPE_OPTIONS,
    form: { type: st.msgType, date: st.msgDate, safe: st.msgSafe },
    note: st.msgNote,
    grid,
    path: shown?.path ?? '',
    raw: shown?.raw ?? '',
  };
}

/** `MessageBrowser.RequiredRoles` (BasePage sends anyone else to `ClientSearch.aspx?err=1`; enforced by slice 006). */
export const MESSAGE_ROLES = ['OPS', 'ADMIN'] as const;
