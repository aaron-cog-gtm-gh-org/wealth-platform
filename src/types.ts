import type { MessageBrowserState } from './model/messageBrowser';

export const SCREENS = ['c360', 'portfolio', 'orders', 'alts', 'exceptions', 'home', 'activity', 'money', 'recon', 'messages', 'admin'] as const;
export type Screen = (typeof SCREENS)[number];

export const DATA_STATES = ['Populated', 'Loading', 'Empty', 'Error'] as const;
export type DataState = (typeof DATA_STATES)[number];

export type Period = '1M' | '3M' | 'YTD' | '1Y' | '3Y' | 'Since inception';
export type Rail = 'Wire' | 'EFT' | 'Interac e-Transfer';

export interface UiState {
  cls: string;
  period: Period;
  excluded: Record<number, boolean>;
  approved: boolean;
  exSel: string | null;
  exCause: string;
  mStep: 1 | 2 | 3;
  amount: string;
  bene: number;
  rail: Rail;
  /** Portfolio custody holdings: legacy ACCT_ID and `stmt` (yyyyMMdd), from `?acct=&stmt=`. */
  custodyAcct: number | null;
  custodyStmt: string | null;
  /** Settlements (003): `?from=&to=` as typed (the applied window; account is `custodyAcct`). */
  settleFrom: string | null;
  settleTo: string | null;
  /** Settlements (003): the From/To text after a Show whose dates did not parse (legacy keeps the old grid). */
  settleTyped: { from: string; to: string } | null;
  /** Settlements (003): file name of the confirmation open in the detail panel. */
  settleSel: string | null;
  /** Position check (004): `?acct=&stmt=` as given (stmt is also the date picked for Run Check). */
  reconAcct: string | null;
  reconStmt: string | null;
  /** Position check (004): Check All date (yyyyMMdd), the inline-edited row, and `Notes saved.` after an Update. */
  reconAllDate: string | null;
  reconEdit: number | null;
  reconSaved: boolean;
  /** Admin (007): lblMsg after Reload archive; cleared on the next navigation, as a fresh GET clears it. */
  adminMsg: string | null;
  /** 002 Client search: text of the last search (`?q=`, Session["LastClientSearch"]), null before any search. */
  pvSearch: string | null;
  /** 002 Client search: gv.PageIndex. */
  pvSearchPage: number;
  /** 002 Client 360 summary: CLIENT_ID in context (`?cid=`). */
  pvClientId: number | null;
  /** Message browser (MessageBrowser.aspx, slice 005): its form, `lblMsg`, bound list, page and shown file. */
  msgType: MessageBrowserState['msgType'];
  msgDate: string;
  msgSafe: string;
  msgNote: string;
  msgList: MessageBrowserState['msgList'];
  msgPage: number;
  msgFile: string | null;
}

export const INITIAL_UI_STATE: UiState = {
  cls: 'All',
  period: '1Y',
  excluded: {},
  approved: false,
  exSel: null,
  exCause: 'All',
  mStep: 1,
  amount: '40000',
  bene: 0,
  rail: 'Wire',
  custodyAcct: null,
  custodyStmt: null,
  settleFrom: null,
  settleTo: null,
  settleTyped: null,
  settleSel: null,
  reconAcct: null,
  reconStmt: null,
  reconAllDate: null,
  reconEdit: null,
  reconSaved: false,
  adminMsg: null,
  pvSearch: null,
  pvSearchPage: 0,
  pvClientId: null,
  msgType: null,
  msgDate: '',
  msgSafe: '',
  msgNote: '',
  msgList: null,
  msgPage: 1,
  msgFile: null,
};

export type SetUiState = (patch: Partial<UiState> | ((s: UiState) => Partial<UiState>)) => void;
