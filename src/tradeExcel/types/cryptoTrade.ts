export type ConfirmationState =
  | ''
  | 'uptrend'
  | 'range'
  | 'downtrend'
  | 'pass'
  | 'fail';

export type BuiltinConfirmKey =
  | 'total2'
  | 'btcD'
  | 'usdtD'
  | 'marketTrend'
  | 'sma'
  | 'session'
  | 'btcPair'
  | 'rsi'
  | 'volume'
  | 'candleShape';

export interface ChecklistItemConfig {
  id: string;
  labelFa: string;
  labelEn: string;
}

export type CryptoSide = 'Long' | 'Short';

export type CryptoOrderType = 'Limit' | 'Market' | 'Stop Buy' | 'Stop Sell';

export type CryptoStatus = 'Open' | 'Win' | 'Loss' | 'BE';

export interface CryptoPartialClose {
  id: string;
  percent: number;
  price: number | null;
  fee?: number | null;
  note?: string;
}

export interface CryptoTradeImage {
  id: string;
  name: string;
  dataUrl: string;
  addedAt?: string;
}

export interface CryptoTradeRow {
  id: string;
  day: number | null;
  month: number | null;
  year: number | null;
  hour: number | null;
  minute: number | null;
  exchange: string;
  coin: string;
  touches: number | null;
  strategy: string;
  side: CryptoSide | '';
  entryPrice: number | null;
  margin: number | null;
  leverage: number | null;
  orderType: CryptoOrderType | '';
  timeframe: string;
  fee: number | null;
  mindset: string;
  total2: ConfirmationState;
  btcD: ConfirmationState;
  usdtD: ConfirmationState;
  marketTrend: ConfirmationState;
  sma: ConfirmationState;
  session: ConfirmationState;
  btcPair: ConfirmationState;
  rsi: ConfirmationState;
  volume: ConfirmationState;
  candleShape: ConfirmationState;
  confirmations?: Record<string, ConfirmationState>;
  stopLoss: number | null;
  takeProfit: number | null;
  exitPrice: number | null;
  status: CryptoStatus | '';
  partialCloses?: CryptoPartialClose[];
  manualPnl: number | null;
  images?: CryptoTradeImage[];
  notes?: string;
}
