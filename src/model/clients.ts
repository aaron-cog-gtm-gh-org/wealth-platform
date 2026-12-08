// Browser state for slice 002 (specs/002-client-search-and-c360): `?q=` (last search text, also kept in
// sessionStorage as Session["LastClientSearch"] is) and `?cid=` (client in context), read on load, pushed on change.
import { CLIENT } from './pv/seed';
import { tryParseInt } from './pv/webutil';

const LAST_SEARCH_KEY = 'pv.LastClientSearch';

function storedSearch(): string | null {
  try { return window.sessionStorage.getItem(LAST_SEARCH_KEY); } catch { return null; }
}

export function saveLastSearch(text: string) {
  try { window.sessionStorage.setItem(LAST_SEARCH_KEY, text); } catch { /* storage unavailable: URL still carries q */ }
}

/** A malformed or unknown `cid` is dropped from the URL, as ClientSummary.aspx redirects to ClientSearch.aspx. */
export function readClientParams(search = window.location.search) {
  const q = new URLSearchParams(search);
  const cid = tryParseInt(q.get('cid'));
  const known = cid != null && CLIENT.some(c => c.CLIENT_ID === cid);
  if (q.has('cid') && !known) {
    q.delete('cid');
    window.history.replaceState(null, '', '?' + q.toString());
  }
  const text = q.get('q');
  if (text != null) saveLastSearch(text);
  return { pvSearch: text ?? storedSearch(), pvSearchPage: 0, pvClientId: known ? cid : null };
}

export function pushClientParams(patch: { q?: string; cid?: number | null }, replace = false) {
  const q = new URLSearchParams(window.location.search);
  if (patch.q !== undefined) q.set('q', patch.q);
  if (patch.cid !== undefined) { if (patch.cid == null) q.delete('cid'); else q.set('cid', String(patch.cid)); }
  window.history[replace ? 'replaceState' : 'pushState'](null, '', '?' + q.toString());
}

/** Holdings / Settlements links: `acct=` for the target screen, the statement left to default. */
export function setAcctParam(acctId: number) {
  const q = new URLSearchParams(window.location.search);
  q.set('acct', String(acctId));
  q.delete('stmt');
  window.history.replaceState(null, '', '?' + q.toString());
}
