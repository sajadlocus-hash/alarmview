export type AlarmCondition = 'above' | 'below' | 'cross';
export type AlarmTriggerMode = 'instant' | 'candle_close';
export type AlarmFrequency = 'once' | 'recurring';
export type AlarmStatus = 'active' | 'triggered';
export type ChartInterval = '1m' | '5m' | '15m' | '30m' | '1h' | '4h' | '1d' | '1w' | '1M';
export type AppLanguage = 'fa' | 'en';
export type AppTheme = 'dark' | 'light';

export interface AppPreferences {
  language: AppLanguage;
  theme: AppTheme;
}

export interface WatchlistAsset {
  symbol: string; // e.g., "SUIUSDT"
  baseAsset: string; // e.g., "SUI"
  nameFa: string;
  nameEn: string;
}

export type WatchlistFlagColor =
  | 'red'
  | 'green'
  | 'blue'
  | 'orange'
  | 'purple'
  | 'cyan';

export interface WatchlistCollection {
  id: string;
  name: string;
  assets: WatchlistAsset[];
  flags: Record<string, WatchlistFlagColor>;
  createdAt: string;
}

export type CoinAnalysisBias = 'bullish' | 'bearish' | 'neutral' | 'watching';
export type CoinAnalysisStage = 'research' | 'watching' | 'ready' | 'entered';

export interface CoinAnalysis {
  symbol: string;
  bias: CoinAnalysisBias;
  stage: CoinAnalysisStage;
  timeframe: ChartInterval;
  entryPrice: number | null;
  stopLoss: number | null;
  takeProfit: number | null;
  support: number | null;
  resistance: number | null;
  thesis: string;
  updatedAt: string;
}

export type ChartDrawingTool =
  | 'cursor'
  | 'trendline'
  | 'ray'
  | 'extended'
  | 'hline'
  | 'hray'
  | 'vline'
  | 'channel'
  | 'fib'
  | 'range';

export type DrawingLineStyle = 'solid' | 'dashed';

export interface ChartDrawingPoint {
  time: number; // Unix timestamp in seconds
  price: number;
}

export interface WatchlistChartDrawing {
  id: string;
  type: Exclude<ChartDrawingTool, 'cursor'>;
  points: ChartDrawingPoint[];
  color: string;
  lineStyle: DrawingLineStyle;
  lineWidth: number;
  createdAt: string;
}

export interface MarketTicker {
  symbol: string;
  baseAsset: string;
  nameFa: string;
  nameEn: string;
  price: number;
  change24h: number;
  high24h: number;
  low24h: number;
  volume24h: number;
  source: string;
  updatedAt: string;
}

export interface CandleBar {
  time: number; // Unix timestamp in seconds
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export type AlarmScope = 'futures' | 'spot';

export interface PriceAlarm {
  id: string;
  ownerChatId?: string;
  alarmScope?: AlarmScope;
  symbol: string;
  baseAsset: string;
  targetPrice: number;
  condition: AlarmCondition;
  triggerMode?: AlarmTriggerMode;
  confirmTimeframe?: ChartInterval;
  lastCheckedCandleTime?: number;
  frequency: AlarmFrequency;
  status: AlarmStatus;
  createdTimeframe?: ChartInterval;
  timeframes?: ChartInterval[];
  textOnly?: boolean;
  showSma7?: boolean;
  showRsi?: boolean;
  note: string;
  createdPrice: number;
  lastEvaluatedPrice?: number;
  lastTriggeredAt?: string;
  triggerCount: number;
  createdAt: string;
}

export type NotificationEventType =
  | 'triggered'
  | 'candle_close'
  | 'set'
  | 'moved'
  | 'test'
  | 'scenario'
  | 'session'
  | 'news'
  | 'portfolio_stop'
  | 'portfolio_target';

export interface NotificationLog {
  id: string;
  ownerChatId?: string;
  alarmId: string | null;
  symbol: string;
  baseAsset: string;
  targetPrice: number | null;
  triggeredPrice: number | null;
  message: string;
  telegramText?: string;
  eventType?: NotificationEventType;
  hasChartImage?: boolean;
  timeframes?: ChartInterval[];
  condition?: AlarmCondition;
  triggerMode?: AlarmTriggerMode;
  confirmTimeframe?: ChartInterval;
  textOnly?: boolean;
  deliveryStatus: 'sent' | 'failed' | 'skipped';
  detail: string;
  createdAt: string;
}

export interface TelegramStatus {
  configured: boolean;
  hasToken: boolean;
  hasChatId: boolean;
  hasEnvToken: boolean;
  ownerClaimed: boolean;
  maskedToken: string;
  chatId: string;
  botUsername: string;
  botName: string;
  publicUrl: string;
  effectiveOrigin: string;
}

export interface TelegramUser {
  chatId: string;
  firstName: string;
  lastName?: string;
  username?: string;
}

export type TelegramRole = 'owner' | 'admin' | 'member' | 'pending' | 'banned';

export interface TelegramAccessUser {
  id: string;
  chatId?: string;
  username?: string;
  firstName?: string;
  lastName?: string;
  role: TelegramRole;
  addedBy?: string;
  updatedAt: string;
  createdAt: string;
}

export type AuditAction =
  | 'bot_start'
  | 'bot_start_pending'
  | 'login_web'
  | 'login_webapp'
  | 'logout'
  | 'user_role_change'
  | 'user_removed'
  | 'alarm_created'
  | 'alarm_moved'
  | 'alarm_triggered'
  | 'alarm_deleted'
  | 'alarms_cleared'
  | 'watchlist_changed'
  | 'site_link_sent'
  | 'admin_config_updated';

export interface AuditEvent {
  id: string;
  actorChatId?: string;
  actorName: string;
  actorUsername?: string;
  actorRole?: TelegramRole;
  action: AuditAction;
  target?: string;
  detail: string;
  source: 'web' | 'bot' | 'system';
  createdAt: string;
}

export interface OwnerReportUserSummary extends TelegramAccessUser {
  activeAlarmsCount: number;
  triggeredAlarmsCount: number;
  watchlistsCount: number;
}

export interface OwnerReportResponse {
  ownerChatId: string;
  totals: {
    users: number;
    pending: number;
    admins: number;
    banned: number;
    activeAlarms: number;
    totalEvents: number;
  };
  users: OwnerReportUserSummary[];
  events: AuditEvent[];
}

export interface AuthSessionResponse {
  authenticated: boolean;
  user: TelegramUser | null;
  role?: TelegramRole | null;
  sessionToken?: string | null;
  workspaceId?: string | null;
  workspaceToken?: string | null;
  tokenRequired: boolean;
  blockedReason?: 'banned' | 'pending' | null;
}

export type PriceSourceType =
  | 'close'
  | 'open'
  | 'high'
  | 'low'
  | 'hl2'
  | 'hlc3'
  | 'ohlc4';

export type MaType = 'SMA' | 'EMA' | 'WMA' | 'RMA';

export interface MaIndicatorConfig {
  id: string;
  enabled: boolean;
  visible: boolean;
  type: MaType;
  length: number;
  source: PriceSourceType;
  offset: number;
  color: string;
  lineWidth: number;
}

export interface RsiIndicatorConfig {
  enabled: boolean;
  visible: boolean;
  length: number;
  source: PriceSourceType;
  maType: MaType | 'none';
  maLength: number;
  overbought: number;
  oversold: number;
  color: string;
  maColor: string;
  overboughtColor: string;
  oversoldColor: string;
  lineWidth: number;
}

export type AdminBotCommandAction =
  | 'reply'
  | 'open_webapp'
  | 'lcw_summary'
  | 'alarms_summary';

export interface AdminDynamicCommand {
  id: string;
  command: string; // normalized lowercase without leading slash, e.g. "start", "help", "vip"
  description: string; // shown in Telegram "/" command menu
  replyText: string; // supports {first_name}, {username}, {chat_id}
  action: AdminBotCommandAction;
  webappTab?: string; // optional tab when action === 'open_webapp'
  buttonLabel?: string; // optional inline button text when action === 'open_webapp'
  enabled: boolean;
}

export interface AdminCustomApiKey {
  id: string;
  label: string;
  keyName: string;
  value: string;
}

export interface AdminDynamicConfig {
  updatedAt: string;
  updatedBy?: string;
  apiKeys: {
    geminiApiKey: string;
    liveCoinWatchApiKey: string;
    exchangeApiKey: string;
    exchangeApiSecret: string;
    webhookUrl: string;
    alertChannelId: string;
    publicAppUrl: string;
    customKeys: AdminCustomApiKey[];
  };
  botSettings: {
    welcomeMessage: string;
    miniAppButtonLabel?: string;
    helpFooterMessage: string;
    broadcastAlertsToChannel: boolean;
    allowNewUsersAutoApprove: boolean;
    maintenanceMode: boolean;
    maintenanceMessage: string;
  };
  commands: AdminDynamicCommand[];
}

export interface AdminAccessResponse {
  authorized: boolean;
  user?: TelegramUser;
  adminUsername?: string;
}

export type PortfolioStrategy =
  | 'custom'
  | 'conservative'
  | 'balanced'
  | 'growth';

export type PortfolioHoldingStatus = 'active' | 'stopped_out';

export interface PortfolioBuyLot {
  id: string;
  quantity: number;
  buyPrice: number;
  usdAmount: number;
  purchasedAt: string;
  note?: string;
}

export interface PortfolioHolding {
  id: string;
  symbol: string;
  baseAsset: string;
  nameFa: string;
  nameEn: string;
  quantity: number;
  avgBuyPrice: number;
  buyLots?: PortfolioBuyLot[];
  targetPrice?: number | null;
  targetReachedPrice?: number | null;
  targetReachedAt?: string | null;
  stopLossPrice?: number | null;
  spotAlarmSound?: string;
  status?: PortfolioHoldingStatus;
  stoppedOutPrice?: number | null;
  stoppedOutAt?: string | null;
  note?: string;
  addedAt: string;
  updatedAt: string;
}

export interface PortfolioDailyAssetSegment {
  symbol: string;
  baseAsset: string;
  costBasis: number;
  valueUsd: number;
  costSharePct: number;
  valueSharePct: number;
  pnlUsd: number;
  pnlPct: number;
}

export interface PortfolioHistoryPoint {
  date: string; // YYYY-MM-DD
  timestampSec: number;
  totalCost: number;
  totalValue: number;
  netPnlUsd: number;
  netPnlPct: number;
  dailyChangeUsd: number;
  dailyChangePct: number;
  isRecordedSnapshot?: boolean;
  assets: PortfolioDailyAssetSegment[];
}

export interface PortfolioAssetPeriodChanges {
  symbol: string;
  priceNow: number;
  price1dAgo: number;
  price7dAgo: number;
  price30dAgo: number;
  change1dPct: number;
  change7dPct: number;
  change30dPct: number;
}

export interface CryptoPortfolio {
  id: string;
  name: string;
  strategy: PortfolioStrategy;
  holdings: PortfolioHolding[];
  snapshots?: PortfolioHistoryPoint[];
  createdAt: string;
  updatedAt: string;
}

export type TradingSessionId = 'sydney' | 'tokyo' | 'london' | 'new_york';
export type SessionTimezoneMode = 'tehran' | 'local' | 'utc';

export interface SessionChecklistItem {
  id: string;
  label: string;
  checked: boolean;
}

export interface TradingSessionsState {
  timezoneMode: SessionTimezoneMode;
  includeWeekends: boolean;
  sessionNotes: Record<TradingSessionId, string>;
  sessionChecklists: Record<TradingSessionId, SessionChecklistItem[]>;
  alertOnOpen: Record<TradingSessionId, boolean>;
  preOpenMinutes: Record<TradingSessionId, number[]>;
  updatedAt: string;
}

export type ScenarioDirection = 'long' | 'short';
export type ScenarioBias = 'bullish' | 'bearish' | 'neutral';
export type ScenarioStatus =
  | 'planned'
  | 'watching'
  | 'active'
  | 'executed_win'
  | 'executed_loss'
  | 'invalidated';
export type ScenarioSessionTag = 'any' | 'asia' | 'london' | 'new_york' | 'overlap';

export interface ScenarioConditionCheck {
  id: string;
  text: string;
  met: boolean;
}

export interface ScenarioBranch {
  id: string;
  key: string; // 'A', 'B', 'C', 'D', ...
  title: string;
  condition: string;
  image?: string;
  images?: string[];
  priceLevel?: number | null;
}

export interface TradeScenario {
  id: string;
  symbol: string;
  baseAsset: string;
  title: string;
  timeframe: ChartInterval;
  sessionTag: ScenarioSessionTag;
  bias: ScenarioBias;
  status: ScenarioStatus;
  contextNote: string;
  direction: ScenarioDirection;
  ifCondition: string;
  entryPrice: number | null;
  stopLoss: number | null;
  takeProfit1: number | null;
  takeProfit2: number | null;
  checklist: ScenarioConditionCheck[];
  invalidationPrice: number | null;
  elseCondition: string;
  altDirection: ScenarioDirection | 'wait';
  altEntryPrice: number | null;
  altStopLoss: number | null;
  altTakeProfit: number | null;
  planCPrice?: number | null;
  planCDirection?: ScenarioDirection | 'wait';
  planCCondition?: string;
  planBTitle?: string;
  planCTitle?: string;
  planAImage?: string;
  planBImage?: string;
  planCImage?: string;
  branches?: ScenarioBranch[];
  executedPlan: 'none' | 'plan_a' | 'plan_b' | 'plan_c';
  reviewNote: string;
  createdAt: string;
  updatedAt: string;
}

export type MacroImpactLevel = 'High' | 'Medium' | 'Low' | 'Holiday';

export interface MacroIndicatorSnapshot {
  id: 'fed_rate' | 'cpi' | 'ppi' | 'unemployment' | 'nfp' | 'us10y';
  seriesId: string;
  labelFa: string;
  labelEn: string;
  sublabelFa: string;
  sublabelEn: string;
  valueDisplay: string;
  previousDisplay: string;
  secondaryDisplay?: string;
  deltaDisplay: string;
  deltaDirection: 'up' | 'down' | 'flat';
  observationDate: string;
  cryptoHintFa: string;
  cryptoHintEn: string;
}

export interface EconomicCalendarEvent {
  id: string;
  title: string;
  titleFa: string;
  country: string;
  dateIso: string;
  timestampMs: number;
  impact: MacroImpactLevel;
  actual?: string;
  forecast: string;
  previous: string;
  category: 'rate' | 'inflation' | 'employment' | 'growth' | 'other';
  explanationFa: string;
  explanationEn: string;
  cryptoSignal?: 'bullish' | 'bearish' | 'neutral';
  source?: string;
}

export interface MacroNewsHeadline {
  id: string;
  title: string;
  source: string;
  category: 'fed' | 'us' | 'crypto';
  url: string;
  publishedAt: string;
  summary: string;
}

export interface MacroDashboardResponse {
  updatedAt: string;
  indicators: MacroIndicatorSnapshot[];
  calendarEvents: EconomicCalendarEvent[];
  headlines: MacroNewsHeadline[];
  sources: {
    fredOk: boolean;
    calendarOk: boolean;
    headlinesOk: boolean;
  };
}

export interface MacroEventAlarmOverride {
  enabled?: boolean;
  preMinutes?: number[];
  note?: string;
}

export interface MacroNewsAlarmsState {
  timezoneMode: SessionTimezoneMode;
  alertOnStart: boolean;
  defaultPreMinutes: number[];
  globalNote: string;
  eventOverrides: Record<string, MacroEventAlarmOverride>;
  updatedAt: string;
}

