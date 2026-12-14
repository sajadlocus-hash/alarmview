import {
  BuiltinConfirmKey,
  ChecklistItemConfig,
  ConfirmationState,
  CryptoTradeRow,
} from '../types/cryptoTrade';
import { WorkbookSettings } from '../types/trade';

export const ENGLISH_MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

export const PERSIAN_MONTHS = [
  'ژانویه',
  'فوریه',
  'مارس',
  'آوریل',
  'مه',
  'ژوئن',
  'ژوئیه',
  'اوت',
  'سپتامبر',
  'اکتبر',
  'نوامبر',
  'دسامبر',
] as const;

export function getMonthName(
  month: number | null | undefined,
  lang: 'fa' | 'en'
): string {
  if (!month || month < 1 || month > 12) return '';
  return lang === 'fa' ? PERSIAN_MONTHS[month - 1] : ENGLISH_MONTHS[month - 1];
}

export const CRYPTO_EXCHANGES = [
  'Binance',
  'Bybit',
  'OKX',
  'Bitget',
  'MEXC',
  'BingX',
  'KuCoin',
  'Coinbase',
  'Hyperliquid',
  'LBank',
  'Toobit',
  'CoinEx',
] as const;

export const CRYPTO_COINS = [
  'BTC/USDT',
  'ETH/USDT',
  'SOL/USDT',
  'SUI/USDT',
  'XRP/USDT',
  'BNB/USDT',
  'DOGE/USDT',
  'ADA/USDT',
  'LINK/USDT',
  'AVAX/USDT',
  'TON/USDT',
  'PEPE/USDT',
  'WIF/USDT',
  'ARB/USDT',
  'OP/USDT',
  'TRX/USDT',
] as const;

export const CRYPTO_STRATEGIES = [
  'Breakout',
  'Pullback',
  'Reversal',
  'Scalp',
  'Range',
  'Trend Follow',
  'Liquidity Sweep',
  'SMC / ICT',
  'Order Block',
] as const;

export const CRYPTO_TIMEFRAMES = [
  '1m',
  '3m',
  '5m',
  '15m',
  '30m',
  '1H',
  '2H',
  '4H',
  '1D',
  '1W',
] as const;

export const CRYPTO_MINDSETS = [
  'Calm',
  'Focused',
  'Confident',
  'Disciplined',
  'Anxious',
  'FOMO',
  'Revenge',
  'Impatient',
  'Tired',
] as const;

export const DEFAULT_CHECKLIST_ITEMS: ChecklistItemConfig[] = [
  { id: 'total2', labelFa: 'TOTAL2', labelEn: 'TOTAL2' },
  { id: 'btcD', labelFa: 'BTC.D', labelEn: 'BTC.D' },
  { id: 'usdtD', labelFa: 'USDT.D', labelEn: 'USDT.D' },
  { id: 'marketTrend', labelFa: 'روند بازار', labelEn: 'Trend' },
  { id: 'sma', labelFa: 'SMA', labelEn: 'SMA' },
  { id: 'session', labelFa: 'سشن', labelEn: 'Session' },
  { id: 'btcPair', labelFa: 'جفت BTC', labelEn: 'BTC Pair' },
  { id: 'rsi', labelFa: 'RSI', labelEn: 'RSI' },
  { id: 'volume', labelFa: 'حجم', labelEn: 'Volume' },
  { id: 'candleShape', labelFa: 'کندل', labelEn: 'Candle' },
];

export const BUILTIN_CONFIRM_KEYS = new Set<BuiltinConfirmKey>([
  'total2',
  'btcD',
  'usdtD',
  'marketTrend',
  'sma',
  'session',
  'btcPair',
  'rsi',
  'volume',
  'candleShape',
]);

export function isBuiltinConfirmKey(key: string): key is BuiltinConfirmKey {
  return BUILTIN_CONFIRM_KEYS.has(key as BuiltinConfirmKey);
}

export function normalizeConfirmationState(raw: unknown): ConfirmationState {
  if (
    raw === 'uptrend' ||
    raw === 'range' ||
    raw === 'downtrend' ||
    raw === 'pass' ||
    raw === 'fail'
  ) {
    return raw;
  }
  return '';
}

export function cycleConfirmationState(
  current: ConfirmationState
): ConfirmationState {
  if (current === 'uptrend') return 'range';
  if (current === 'range') return 'downtrend';
  if (current === 'downtrend') return '';
  return 'uptrend';
}

export function getChecklistItemLabel(
  item: ChecklistItemConfig,
  lang: 'fa' | 'en'
): string {
  return lang === 'fa'
    ? item.labelFa || item.labelEn
    : item.labelEn || item.labelFa;
}

export function getChecklistCardTitle(
  item: ChecklistItemConfig,
  lang: 'fa' | 'en'
): string {
  const label = getChecklistItemLabel(item, lang);
  if (!label) return '';
  if (lang === 'fa') {
    return label.startsWith('وضعیت') ? label : `وضعیت ${label}`;
  }
  return /\bstatus$/i.test(label) ? label : `${label} Status`;
}

export function sanitizeChecklistItems(raw: unknown): ChecklistItemConfig[] {
  if (!Array.isArray(raw)) {
    return DEFAULT_CHECKLIST_ITEMS.map((item) => ({ ...item }));
  }
  const seen = new Set<string>();
  const out: ChecklistItemConfig[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const rec = entry as Partial<ChecklistItemConfig> & { label?: string };
    const id = typeof rec.id === 'string' ? rec.id.trim() : '';
    const labelFa =
      typeof rec.labelFa === 'string' && rec.labelFa.trim()
        ? rec.labelFa.trim()
        : typeof rec.label === 'string' && rec.label.trim()
          ? rec.label.trim()
          : typeof rec.labelEn === 'string'
            ? rec.labelEn.trim()
            : '';
    const labelEn =
      typeof rec.labelEn === 'string' && rec.labelEn.trim()
        ? rec.labelEn.trim()
        : labelFa;
    if (!id || (!labelFa && !labelEn) || seen.has(id)) continue;
    seen.add(id);
    out.push({ id, labelFa: labelFa || labelEn, labelEn: labelEn || labelFa });
  }
  return out;
}

export function getRowConfirmation(
  row: CryptoTradeRow,
  itemId: string
): ConfirmationState {
  const fromMap = row.confirmations?.[itemId];
  if (fromMap !== undefined) {
    return normalizeConfirmationState(fromMap);
  }
  if (isBuiltinConfirmKey(itemId)) {
    return normalizeConfirmationState(row[itemId]);
  }
  return '';
}

export function withRowConfirmationPatch(
  row: CryptoTradeRow,
  itemId: string,
  value: ConfirmationState
): Partial<CryptoTradeRow> {
  const nextConfirmations: Record<string, ConfirmationState> = {
    ...(row.confirmations ?? {}),
    [itemId]: value,
  };
  const patch: Partial<CryptoTradeRow> = {
    confirmations: nextConfirmations,
  };
  if (isBuiltinConfirmKey(itemId)) {
    patch[itemId] = value;
  }
  return patch;
}

export const DEFAULT_SETTINGS: WorkbookSettings = {
  initialBalance: 10000,
  initialBalanceByMode: {
    live: 10000,
    backtest: 10000,
    forward: 10000,
    prop: 10000,
  },
  defaultRiskPercent: 1,
  defaultFee: 0,
  checklistItems: DEFAULT_CHECKLIST_ITEMS.map((item) => ({ ...item })),
};
