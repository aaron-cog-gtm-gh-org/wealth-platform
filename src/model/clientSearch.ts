// ClientSearch.aspx as a page model (specs/002-client-search-and-c360): Session["LastClientSearch"] is the text
// of the last search (the seed is static, so re-running it equals the cached DataTable) and gv.PageIndex the
// GridView's view-state page.
import { clientSearch } from './pv/clientData';
import type { PvSeedTables } from './pv/clientData';
import { statusText } from './pv/webutil';

export const PAGE_SIZE = 25;
export const PAGE_BUTTON_COUNT = 10;
export const NO_CLIENTS = 'No clients found.';
export const ACCESS_DENIED = 'You do not have access to that page.';

export interface ClientSearchInput {
  /** Request["err"]: `?err=1` is the role-gate redirect (006). */
  err: string | null;
  /** Session["LastClientSearch"]: text of the last search run in this browser session, null if none. */
  lastSearch: string | null;
  /** gv.PageIndex */
  pageIndex: number;
  /** txtSearch.Text as the box currently shows it ('' on a fresh GET). */
  txtSearch: string;
}

export interface ClientSearchRowView { clientId: number; clientRef: string; clientName: string; adviser: string; status: string; acctCount: string }
export interface PagerLink { text: string; pageIndex: number; current: boolean }

export interface ClientSearchPage {
  lblErr: string;
  lblMsg: string;
  txtSearch: string;
  /** null: nothing bound yet, or the bound search has no rows (GridView renders nothing). */
  gv: { pageIndex: number; pageCount: number; rows: ClientSearchRowView[]; pager: PagerLink[] | null } | null;
}

/** GridView.DataBind keeps PageIndex across new searches but clamps it to the new page count. */
export const bindPageIndex = (pageIndex: number, rowCount: number) => {
  const pageCount = Math.ceil(rowCount / PAGE_SIZE);
  return pageCount === 0 ? 0 : Math.min(Math.max(pageIndex, 0), pageCount - 1);
};

/** GridView numeric pager: blocks of PageButtonCount pages with `...` to the neighbouring block. */
export function numericPager(pageIndex: number, pageCount: number): PagerLink[] | null {
  if (pageCount <= 1) return null;
  const first = Math.floor(pageIndex / PAGE_BUTTON_COUNT) * PAGE_BUTTON_COUNT, last = Math.min(first + PAGE_BUTTON_COUNT, pageCount) - 1;
  const out: PagerLink[] = [];
  if (first > 0) out.push({ text: '...', pageIndex: first - 1, current: false });
  for (let i = first; i <= last; i++) out.push({ text: String(i + 1), pageIndex: i, current: i === pageIndex });
  if (last < pageCount - 1) out.push({ text: '...', pageIndex: last + 1, current: false });
  return out;
}

export function buildClientSearchPage(seed: PvSeedTables, input: ClientSearchInput): ClientSearchPage {
  const page: ClientSearchPage = { lblErr: input.err === '1' ? ACCESS_DENIED : '', lblMsg: '', txtSearch: input.txtSearch, gv: null };
  if (input.lastSearch == null) return page;
  const rows = clientSearch(input.lastSearch, seed);
  page.lblMsg = rows.length === 0 ? NO_CLIENTS : '';
  if (rows.length === 0) return page;
  const pageIndex = bindPageIndex(input.pageIndex, rows.length), pageCount = Math.ceil(rows.length / PAGE_SIZE);
  page.gv = {
    pageIndex, pageCount, pager: numericPager(pageIndex, pageCount),
    rows: rows.slice(pageIndex * PAGE_SIZE, (pageIndex + 1) * PAGE_SIZE).map(r => ({
      clientId: r.CLIENT_ID, clientRef: r.CLIENT_REF, clientName: r.CLIENT_NAME, adviser: r.ADVISER_NAME ?? '',
      status: statusText(r.STATUS_CD), acctCount: String(r.ACCT_COUNT),
    })),
  };
  return page;
}

/** The page's server-side state between requests: Session["LastClientSearch"] and gv.PageIndex (view state). */
export interface ClientSearchState { lastSearch: string | null; pageIndex: number }

/** GET ClientSearch.aspx: fresh view state, so page 1 of the session's last search. */
export const onGet = (s: ClientSearchState): ClientSearchState => ({ ...s, pageIndex: 0 });
/** btnSearch_Click: runs the search as typed and rebinds without resetting the page index. */
export const onSearch = (s: ClientSearchState, text: string, seed: PvSeedTables): ClientSearchState =>
  ({ lastSearch: text, pageIndex: bindPageIndex(s.pageIndex, clientSearch(text, seed).length) });
/** gv_PageIndexChanging */
export const onPage = (s: ClientSearchState, pageIndex: number): ClientSearchState => ({ ...s, pageIndex });
