import { ChecklistItemConfig } from './cryptoTrade';

export type ExcelMode = 'live' | 'backtest' | 'forward' | 'prop';

export type SheetTab = 'crypto' | 'analytics' | 'calculator' | 'settings';

export interface WorkbookSettings {
  initialBalance: number;
  initialBalanceByMode: Record<ExcelMode, number>;
  defaultRiskPercent: number;
  defaultFee: number;
  checklistItems: ChecklistItemConfig[];
}

export interface EquityPoint {
  index: number;
  label: string;
  symbol: string;
  pnl: number;
  balance: number;
}
