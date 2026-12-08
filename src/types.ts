export const SCREENS = ['c360', 'portfolio', 'orders', 'alts', 'exceptions', 'home', 'activity', 'money'] as const;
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
  /** 002 Client search: text of the last search (`?q=`, Session["LastClientSearch"]), null before any search. */
  pvSearch: string | null;
  /** 002 Client search: gv.PageIndex. */
  pvSearchPage: number;
  /** 002 Client 360 summary: CLIENT_ID in context (`?cid=`). */
  pvClientId: number | null;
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
  pvSearch: null,
  pvSearchPage: 0,
  pvClientId: null,
};

export type SetUiState = (patch: Partial<UiState> | ((s: UiState) => Partial<UiState>)) => void;
