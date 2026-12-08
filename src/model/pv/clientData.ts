// PV.Data ports for slice 002 over the seed tables (specs/002-client-search-and-c360): ClientData.Search
// (usp_ClientSearch), ClientData.GetClient and AccountData.GetAccountsByClient. Rows keep the SQL column names.
import type { CustodyAccount } from '../holdings';
import type { AccountRow, AppUserRow, ClientRow } from './seed';
import { compareVarchar, likeVarchar, toVarchar } from './sqlCollation';

export interface PvSeedTables { APP_USER: readonly AppUserRow[]; CLIENT: readonly ClientRow[]; ACCOUNT: readonly AccountRow[] }

export interface ClientSearchRow {
  CLIENT_ID: number; CLIENT_REF: string; CLIENT_NAME: string; STATUS_CD: string;
  ADVISER_USERNAME: string | null; ADVISER_NAME: string | null; ACCT_COUNT: number;
}

export interface ClientDetailRow {
  CLIENT_ID: number; CLIENT_REF: string; CLIENT_NAME: string; STATUS_CD: string; CREATED_DT: string | null;
  ADVISER_USERNAME: string | null; ADVISER_NAME: string | null;
}

/** AccountData.SelectCols: the account columns plus the owning client's name. */
export type AccountDetailRow = AccountRow & { CLIENT_NAME: string };

const adviser = (seed: PvSeedTables, id: number | null) => (id == null ? undefined : seed.APP_USER.find(u => u.USER_ID === id));

/**
 * usp_ClientSearch(@SearchText VARCHAR(100)): `CLIENT_NAME LIKE '%' + @t + '%' OR CLIENT_REF LIKE @t + '%'
 * ORDER BY CLIENT_NAME`, adviser by LEFT JOIN, ACCT_COUNT over all accounts (closed included). The text is used
 * as typed: no trimming, `%` `_` `[]` are wildcards, case-insensitive, NVARCHAR→VARCHAR(100) converted.
 */
export function clientSearch(text: string, seed: PvSeedTables): ClientSearchRow[] {
  const t = toVarchar(text ?? '', 100);
  const PCT = 0x25, anywhere = [PCT, ...t, PCT], prefix = [...t, PCT];
  return seed.CLIENT
    .map(c => ({ c, name: toVarchar(c.CLIENT_NAME) }))
    .filter(({ c, name }) => likeVarchar(name, anywhere) || likeVarchar(toVarchar(c.CLIENT_REF), prefix))
    .sort((a, b) => compareVarchar(a.name, b.name))
    .map(({ c }) => {
      const u = adviser(seed, c.ADVISER_USER_ID);
      return {
        CLIENT_ID: c.CLIENT_ID, CLIENT_REF: c.CLIENT_REF, CLIENT_NAME: c.CLIENT_NAME, STATUS_CD: c.STATUS_CD,
        ADVISER_USERNAME: u?.USERNAME ?? null, ADVISER_NAME: u?.FULL_NAME ?? null,
        ACCT_COUNT: seed.ACCOUNT.filter(a => a.CLIENT_ID === c.CLIENT_ID).length,
      };
    });
}

/** ClientData.GetClient: null when no row. */
export function getClient(clientId: number, seed: PvSeedTables): ClientDetailRow | null {
  const c = seed.CLIENT.find(x => x.CLIENT_ID === clientId);
  if (!c) return null;
  const u = adviser(seed, c.ADVISER_USER_ID);
  return {
    CLIENT_ID: c.CLIENT_ID, CLIENT_REF: c.CLIENT_REF, CLIENT_NAME: c.CLIENT_NAME, STATUS_CD: c.STATUS_CD, CREATED_DT: c.CREATED_DT,
    ADVISER_USERNAME: u?.USERNAME ?? null, ADVISER_NAME: u?.FULL_NAME ?? null,
  };
}

/** AccountData.GetAccountsByClient: `ORDER BY a.ACCT_NO` under the server collation. */
export function getAccountsByClient(clientId: number, seed: PvSeedTables): AccountDetailRow[] {
  const c = seed.CLIENT.find(x => x.CLIENT_ID === clientId);
  if (!c) return [];
  return seed.ACCOUNT.filter(a => a.CLIENT_ID === clientId)
    .map(a => ({ a, no: toVarchar(a.ACCT_NO) }))
    .sort((x, y) => compareVarchar(x.no, y.no))
    .map(({ a }) => ({ ...a, CLIENT_NAME: c.CLIENT_NAME }));
}

/** AccountData.GetAccount: null when no row. */
export function getAccount(acctId: number, seed: PvSeedTables): AccountDetailRow | null {
  const a = seed.ACCOUNT.find(x => x.ACCT_ID === acctId);
  const c = a && seed.CLIENT.find(x => x.CLIENT_ID === a.CLIENT_ID);
  return a && c ? { ...a, CLIENT_NAME: c.CLIENT_NAME } : null;
}

/** The portfolio screen's account list (Holdings.aspx header fields) from the seed, by ACCT_ID. */
export function custodyAccounts(seed: PvSeedTables): CustodyAccount[] {
  return [...seed.ACCOUNT].sort((x, y) => x.ACCT_ID - y.ACCT_ID).map(a => getAccount(a.ACCT_ID, seed)!)
    .map(a => ({ acctId: a.ACCT_ID, acctNo: a.ACCT_NO, clientName: a.CLIENT_NAME, safeCode: a.SAFE_CODE ?? '' }));
}
