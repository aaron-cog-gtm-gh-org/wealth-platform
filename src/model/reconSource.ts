/** Slice-004 binding for the recon screen: `?acct=&stmt=` of PositionCheck.aspx, read as given and pushed on Run. */

export function readReconParams(search = window.location.search) {
  const q = new URLSearchParams(search);
  return { reconAcct: q.get('acct'), reconStmt: q.get('stmt') };
}

export function pushReconParams(acct: string | null, stmt: string | null) {
  const q = new URLSearchParams(window.location.search);
  for (const [k, v] of [['acct', acct], ['stmt', stmt]] as const) if (v == null) q.delete(k); else q.set(k, v);
  window.history.pushState(null, '', '?' + q.toString());
}
