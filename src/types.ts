export const SCREENS = ['c360', 'portfolio', 'orders', 'alts', 'exceptions', 'home', 'activity', 'money', 'admin'] as const;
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
  /** Admin (007): lblMsg after Reload archive; cleared on the next navigation, as a fresh GET clears it. */
  adminMsg: string | null;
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
  adminMsg: null,
};

export type SetUiState = (patch: Partial<UiState> | ((s: UiState) => Partial<UiState>)) => void;
