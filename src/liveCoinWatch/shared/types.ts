export const APP_CATEGORIES = [
  'All',
  'Layer 1',
  'DeFi',
  'Layer 2',
  'AI',
  'Meme',
  'Stablecoins',
  'Other',
] as const;

export type AppCategory = (typeof APP_CATEGORIES)[number];

export type QuoteCurrency = 'USD' | 'BTC';
export type ViewLayout = 'auto' | 'cards' | 'table';
export type ChartTimeframe = '5m' | '15m' | '1h' | '4h' | '1d' | '7d' | '30d' | '90d' | '1y';
export type SortOrder = 'asc' | 'desc';

export type TrendDirection = 'all' | 'bullish' | 'bearish';
export type TrendTimeframe = '1h' | '24h' | '7d' | '30d' | '90d' | '1y';
export type TrendPairScope = 'quote' | 'btc';

export interface TrendFilterConfig {
  direction: TrendDirection;
  timeframe: TrendTimeframe;
  pairScope: TrendPairScope;
}

export type SortKey =
  | 'rank'
  | 'name'
  | 'code'
  | 'rate'
  | 'cap'
  | 'volume'
  | 'liquidity'
  | 'allTimeHighUSD'
  | 'delta1h'
  | 'delta24h'
  | 'delta7d'
  | 'delta30d'
  | 'delta90d'
  | 'delta1y';

export type FilterMetric =
  | 'price'
  | 'cap'
  | 'volume'
  | 'volumeBtc'
  | 'liquidity'
  | 'ath'
  | 'age'
  | 'delta1h'
  | 'delta24h'
  | 'delta7d'
  | 'delta30d'
  | 'delta90d'
  | 'delta1y';

export type FilterCondition = 'gte' | 'lte';

export interface FilterRule {
  id: string;
  metric: FilterMetric;
  condition: FilterCondition;
  value: string;
}

export type ListingAgeFilter = 'all' | 'new90' | 'new30';

export interface BtcVolumeFilterConfig {
  enabled: boolean;
  timeframe: '1h' | '4h' | '24h';
  min: string;
  max: string;
}

export interface SavedFilterPreset {
  id: string;
  name: string;
  excludeStablecoins: boolean;
  rules: FilterRule[];
  btcVolumeFilter: BtcVolumeFilterConfig;
  trendFilter?: TrendFilterConfig;
  listingAgeFilter?: ListingAgeFilter;
  createdAt: number;
}

export interface PriceAlert {
  id: string;
  code: string;
  targetPrice: number;
  currency: QuoteCurrency;
  condition: 'above' | 'below';
  createdAt: number;
}

export interface CustomCoinGroup {
  id: string;
  name: string;
  color: string;
  coinCodes: string[];
  createdAt?: number;
}

export type TableColumnKey =
  | 'favorite'
  | 'rank'
  | 'logo'
  | 'name'
  | 'symbol'
  | 'price'
  | 'cap'
  | 'volume'
  | 'liquidity'
  | 'ath'
  | 'delta1h'
  | 'delta24h'
  | 'delta7d'
  | 'delta30d'
  | 'delta90d'
  | 'delta1y'
  | 'sparkline';

export const ALL_TABLE_COLUMNS: Array<{ key: TableColumnKey; label: string; labelFa: string }> = [
  { key: 'favorite', label: 'Favorite', labelFa: 'نشان' },
  { key: 'rank', label: 'Rank (#)', labelFa: 'رتبه (#)' },
  { key: 'logo', label: 'Logo', labelFa: 'لوگو' },
  { key: 'name', label: 'Coin Name', labelFa: 'نام ارز' },
  { key: 'symbol', label: 'Symbol', labelFa: 'نماد' },
  { key: 'price', label: 'Price', labelFa: 'قیمت' },
  { key: 'cap', label: 'Market Cap', labelFa: 'ارزش بازار' },
  { key: 'volume', label: 'Volume 24h', labelFa: 'حجم ۲۴س' },
  { key: 'liquidity', label: 'Liquidity ±2%', labelFa: 'نقدینگی ±۲٪' },
  { key: 'ath', label: 'All-time High', labelFa: 'سقف تاریخی' },
  { key: 'delta1h', label: '1h Change', labelFa: 'تغییر ۱س' },
  { key: 'delta24h', label: '24h Change', labelFa: 'تغییر ۲۴س' },
  { key: 'delta7d', label: '7d Change', labelFa: 'تغییر ۷ر' },
  { key: 'delta30d', label: '30d Change', labelFa: 'تغییر ۳۰ر' },
  { key: 'delta90d', label: '90d Change', labelFa: 'تغییر ۹۰ر' },
  { key: 'delta1y', label: '1y Change', labelFa: 'تغییر ۱ساله' },
  { key: 'sparkline', label: '7D Chart', labelFa: 'نمودار ۷روزه' },
];

export const DEFAULT_VISIBLE_COLUMNS: TableColumnKey[] = [
  'favorite',
  'rank',
  'logo',
  'name',
  'symbol',
  'price',
  'cap',
  'volume',
  'liquidity',
  'ath',
  'delta1h',
  'delta24h',
  'delta7d',
  'sparkline',
];

export type OverviewMetricKey =
  | 'cap'
  | 'volume'
  | 'liquidity'
  | 'btcDominance'
  | 'matches';

export const ALL_OVERVIEW_METRICS: Array<{
  key: OverviewMetricKey;
  label: string;
  labelFa: string;
}> = [
  { key: 'cap', label: 'Total Market Cap', labelFa: 'ارزش کل بازار' },
  { key: 'volume', label: '24h Market Volume', labelFa: 'حجم ۲۴ ساعته بازار' },
  { key: 'liquidity', label: 'Global Liquidity ±2%', labelFa: 'نقدینگی کل ±۲٪' },
  { key: 'btcDominance', label: 'BTC Dominance', labelFa: 'دامیننس بیت‌کوین' },
  { key: 'matches', label: 'Screener Matches', labelFa: 'نتایج اسکرینر' },
];

export interface DashboardConfig {
  showOverviewStrip: boolean;
  overviewMetrics: OverviewMetricKey[];
  defaultViewSection: 'all' | 'watchlist';
}

export const DEFAULT_DASHBOARD_CONFIG: DashboardConfig = {
  showOverviewStrip: true,
  overviewMetrics: ['cap', 'volume', 'liquidity', 'btcDominance', 'matches'],
  defaultViewSection: 'all',
};

export interface WorkspaceLayoutSnapshot {
  viewLayout: ViewLayout;
  quoteCurrency: QuoteCurrency;
  preferredCategory: AppCategory;
  selectedGroupId: string | null;
  sortKey: SortKey;
  sortOrder: SortOrder;
  chartTimeframe: ChartTimeframe;
  pageSize: number;
  compactRows: boolean;
  excludeStablecoins: boolean;
  activeRules: FilterRule[];
  btcVolumeFilter: BtcVolumeFilterConfig;
  trendFilter?: TrendFilterConfig;
  listingAgeFilter?: ListingAgeFilter;
  visibleColumns: TableColumnKey[];
  dashboardConfig: DashboardConfig;
}

export interface SavedWorkspaceLayout {
  id: string;
  name: string;
  config: WorkspaceLayoutSnapshot;
  createdAt?: number;
}

export interface CoinDelta {
  hour: number | null;
  day: number | null;
  week: number | null;
  month: number | null;
  quarter: number | null;
  year: number | null;
}

export interface CoinItem {
  code: string;
  name: string;
  rank: number;
  age?: number | null;
  isNew?: boolean;
  png32: string | null;
  png64: string | null;
  color: string | null;
  rate: number | null;
  volume: number | null;
  volumeBtc: number | null;
  cap: number | null;
  liquidity: number | null;
  allTimeHighUSD: number | null;
  circulatingSupply: number | null;
  totalSupply: number | null;
  maxSupply: number | null;
  exchanges: number | null;
  markets: number | null;
  pairs?: number | null;
  mappedCategory: AppCategory;
  isStablecoin: boolean;
  delta: CoinDelta;
  deltaBtc?: CoinDelta;
}

export interface SpotChanges {
  '1m': number | null;
  '5m': number | null;
  '15m': number | null;
  '30m': number | null;
  '1h': number | null;
  '4h': number | null;
  '1d': number | null;
}

export interface CoinSingleDetail extends CoinItem {
  dataProvider?: string;
  updatedAt?: number;
}

export interface CoinHistoryPoint {
  date: number; // unix milliseconds
  rate: number;
  open?: number;
  high?: number;
  low?: number;
  close?: number;
  volume?: number | null;
  cap?: number | null;
  liquidity?: number | null;
}

export interface MarketOverview {
  cap: number | null;
  volume: number | null;
  liquidity: number | null;
  btcDominance: number | null;
  source: string;
  updatedAt: number;
}

export interface ApiStatusInfo {
  liveCoinWatchConfigured: boolean;
  creditsRemaining: number | null;
  dailyCreditsLimit: number | null;
  telegramBotConfigured: boolean;
  telegramBotUsername: string | null;
  syncRunning?: boolean;
  refreshIntervalSeconds?: number;
  activeProfileName?: string | null;
  activeProfileStatus?: ApiProfileStatus | null;
  connectedClients?: number;
  lastSyncAt?: number | null;
  isAdmin?: boolean;
}

export type ApiProfileStatus =
  | 'ACTIVE'
  | 'READY'
  | 'LOW CREDITS'
  | 'EXHAUSTED'
  | 'RATE LIMITED'
  | 'INVALID'
  | 'OFFLINE'
  | 'DISABLED';

export type ApiSelectionMode = 'automatic' | 'manual' | 'priority';

export interface LcwApiProfileSummary {
  id: number;
  name: string;
  maskedKey: string;
  enabled: boolean;
  priority: number;
  status: ApiProfileStatus;
  dailyCreditLimit: number | null;
  remainingCredits: number | null;
  usedCredits: number;
  usagePercent: number | null;
  requestsToday: number;
  avgResponseTimeMs: number;
  lastSuccessAt: string | null;
  lastError: string | null;
  lastErrorAt: string | null;
  rateLimitedUntil: string | null;
  lastCheckedAt: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface LcwControlConfigData {
  selectionMode: ApiSelectionMode;
  activeProfileId: number | null;
  syncRunning: boolean;
  refreshIntervalSeconds: number;
  maxRequestsPerMinute: number;
  maxRequestsPerHour: number;
  maxRequestsPerDay: number;
  dailyCreditReserve: number;
  maxSimultaneousRequests: number;
  requestTimeoutMs: number;
  retryCount: number;
  retryDelayMs: number;
  adminPreferences: Record<string, unknown>;
  updatedAt: string;
}

export interface CreditBudgetEstimate {
  intervalSeconds: number;
  requestsPerCycle: number;
  creditsPerCycle: number;
  estimatedRequestsPerHour: number;
  estimatedRequestsPerDay: number;
  estimatedDailyCredits: number;
  availableDailyCredits: number;
  totalDailyCreditLimit: number;
  dailyCreditReserve: number;
  estimatedRemainingCapacity: number;
  exceedsBudget: boolean;
  warning: string | null;
}

export interface LcwActivityLogEntry {
  id: number;
  eventType: string;
  severity: 'info' | 'success' | 'warning' | 'error';
  profileId: number | null;
  profileName: string | null;
  actor: string | null;
  message: string;
  metadata: Record<string, unknown> | null;
  createdAt: string;
}

export interface LcwAnalyticsSummary {
  totalRequestsToday: number;
  totalCreditsConsumed: number;
  totalCreditsRemaining: number;
  totalDailyCreditLimit: number;
  requestsPerHour: number;
  avgResponseTimeMs: number;
  currentRefreshIntervalSeconds: number;
  estimatedDailyConsumption: number;
  syncRunning: boolean;
  connectedStreamClients: number;
  profileComparison: Array<{
    profileId: number;
    name: string;
    status: ApiProfileStatus;
    requestsToday: number;
    usedCredits: number;
    remainingCredits: number | null;
    dailyCreditLimit: number | null;
    avgResponseTimeMs: number;
  }>;
  hourlySeries: Array<{
    bucketHour: string;
    requestsCount: number;
    creditsConsumed: number;
    errorCount: number;
    avgLatencyMs: number;
    failoverCount: number;
  }>;
  failoverHistory: LcwActivityLogEntry[];
}

export interface LcwControlCenterSnapshot {
  config: LcwControlConfigData;
  profiles: LcwApiProfileSummary[];
  analytics: LcwAnalyticsSummary;
  budgetEstimate: CreditBudgetEstimate;
  activityLogs: LcwActivityLogEntry[];
  connectedStreamClients: number;
  lastSyncAt: number | null;
  activeProfileName: string | null;
}

export const DEFAULT_TREND_FILTER: TrendFilterConfig = {
  direction: 'all',
  timeframe: '24h',
  pairScope: 'quote',
};

export interface UserPreferences {
  favorites: string[];
  activeRules: FilterRule[];
  excludeStablecoins: boolean;
  savedPresets: SavedFilterPreset[];
  btcVolumeFilter: BtcVolumeFilterConfig;
  trendFilter: TrendFilterConfig;
  listingAgeFilter: ListingAgeFilter;
  priceAlerts: PriceAlert[];
  customGroups: CustomCoinGroup[];
  selectedGroupId: string | null;
  savedLayouts: SavedWorkspaceLayout[];
  visibleColumns: TableColumnKey[];
  dashboardConfig: DashboardConfig;
  preferredCategory: AppCategory;
  sortKey: SortKey;
  sortOrder: SortOrder;
  chartTimeframe: ChartTimeframe;
  quoteCurrency: QuoteCurrency;
  viewLayout: ViewLayout;
  autoRefreshSeconds: number;
  pageSize: number;
  compactRows: boolean;
  updatedAt?: number;
}

export const DEFAULT_PREFERENCES: UserPreferences = {
  favorites: [],
  activeRules: [],
  excludeStablecoins: true,
  savedPresets: [],
  btcVolumeFilter: {
    enabled: false,
    timeframe: '24h',
    min: '',
    max: '',
  },
  trendFilter: {
    ...DEFAULT_TREND_FILTER,
  },
  listingAgeFilter: 'all',
  priceAlerts: [],
  customGroups: [],
  selectedGroupId: null,
  savedLayouts: [],
  visibleColumns: [...DEFAULT_VISIBLE_COLUMNS],
  dashboardConfig: {
    ...DEFAULT_DASHBOARD_CONFIG,
    overviewMetrics: [...DEFAULT_DASHBOARD_CONFIG.overviewMetrics],
  },
  preferredCategory: 'All',
  sortKey: 'rank',
  sortOrder: 'asc',
  chartTimeframe: '1h',
  quoteCurrency: 'USD',
  viewLayout: 'auto',
  autoRefreshSeconds: 60,
  pageSize: 50,
  compactRows: false,
  updatedAt: 0,
};
