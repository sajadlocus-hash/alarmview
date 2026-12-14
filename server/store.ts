import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { syncKvToPostgres } from '../src/db/index.ts';
import type {
  AppLanguage,
  AppPreferences,
  AuditAction,
  AuditEvent,
  ChartInterval,
  CoinAnalysis,
  CoinAnalysisBias,
  CoinAnalysisStage,
  CryptoPortfolio,
  MacroEventAlarmOverride,
  MacroNewsAlarmsState,
  NotificationLog,
  PortfolioBuyLot,
  PortfolioDailyAssetSegment,
  PortfolioHistoryPoint,
  PortfolioHolding,
  PortfolioHoldingStatus,
  PortfolioStrategy,
  PriceAlarm,
  ScenarioBias,
  ScenarioBranch,
  ScenarioConditionCheck,
  ScenarioDirection,
  ScenarioSessionTag,
  ScenarioStatus,
  SessionChecklistItem,
  SessionTimezoneMode,
  TelegramAccessUser,
  TelegramRole,
  TradeScenario,
  TradingSessionId,
  TradingSessionsState,
  WatchlistAsset,
  WatchlistChartDrawing,
  WatchlistCollection,
  WatchlistFlagColor,
} from '../shared/types.ts';

const DEFAULT_WATCHLIST: WatchlistAsset[] = [
  { symbol: 'SUIUSDT', baseAsset: 'SUI', nameFa: 'سویی', nameEn: 'Sui' },
  { symbol: 'BTCUSDT', baseAsset: 'BTC', nameFa: 'بیت‌کوین', nameEn: 'Bitcoin' },
  { symbol: 'ETHUSDT', baseAsset: 'ETH', nameFa: 'اتریوم', nameEn: 'Ethereum' },
  { symbol: 'SOLUSDT', baseAsset: 'SOL', nameFa: 'سولانا', nameEn: 'Solana' },
  { symbol: 'TONUSDT', baseAsset: 'TON', nameFa: 'تون‌کوین', nameEn: 'Toncoin' },
  { symbol: 'BNBUSDT', baseAsset: 'BNB', nameFa: 'بایننس‌کوین', nameEn: 'BNB' },
  { symbol: 'XRPUSDT', baseAsset: 'XRP', nameFa: 'ریپل', nameEn: 'XRP' },
  { symbol: 'DOGEUSDT', baseAsset: 'DOGE', nameFa: 'دوج‌کوین', nameEn: 'Dogecoin' },
  { symbol: 'ADAUSDT', baseAsset: 'ADA', nameFa: 'کاردانو', nameEn: 'Cardano' },
  { symbol: 'AVAXUSDT', baseAsset: 'AVAX', nameFa: 'آوالانچ', nameEn: 'Avalanche' },
  { symbol: 'LINKUSDT', baseAsset: 'LINK', nameFa: 'چین‌لینک', nameEn: 'Chainlink' },
  { symbol: 'NEARUSDT', baseAsset: 'NEAR', nameFa: 'نیر پروتکل', nameEn: 'NEAR Protocol' },
  { symbol: 'ARBUSDT', baseAsset: 'ARB', nameFa: 'آربیتروم', nameEn: 'Arbitrum' },
  { symbol: 'PEPEUSDT', baseAsset: 'PEPE', nameFa: 'پپه', nameEn: 'Pepe' },
];

export interface PersistedTelegramSettings {
  botToken: string;
  chatId: string;
  ownerChatId: string;
  ownerClaimedAt: string;
  botUsername: string;
  botName: string;
  publicUrl: string;
  lastUpdateOffset: number;
}

interface UserWatchlistsBucket {
  watchlists: WatchlistCollection[];
  activeWatchlistId: string;
}

interface StoreData {
  watchlist: WatchlistAsset[];
  watchlists: WatchlistCollection[];
  activeWatchlistId: string;
  userWatchlists: Record<string, UserWatchlistsBucket>;
  alarms: PriceAlarm[];
  logs: NotificationLog[];
  preferences: AppPreferences;
  userPreferences: Record<string, AppPreferences>;
  accessUsers: TelegramAccessUser[];
  auditEvents: AuditEvent[];
  telegramSettings: PersistedTelegramSettings;
}

const DEFAULT_PREFERENCES: AppPreferences = {
  language: 'fa',
  theme: 'dark',
};

const DEFAULT_TELEGRAM_SETTINGS: PersistedTelegramSettings = {
  botToken: '',
  chatId: '',
  ownerChatId: '',
  ownerClaimedAt: '',
  botUsername: '',
  botName: '',
  publicUrl: '',
  lastUpdateOffset: 0,
};

const VALID_ROLES = new Set<TelegramRole>([
  'owner',
  'admin',
  'member',
  'pending',
  'banned',
]);

const DATA_DIR = path.resolve(process.cwd(), 'data');
const WORKSPACES_DIR = path.resolve(DATA_DIR, 'workspaces');
const NOTIFICATION_IMAGES_DIR = path.resolve(DATA_DIR, 'notification-images');
const STORE_PATH = path.join(DATA_DIR, 'alarmview-state.json');
const SAFE_WORKSPACE_KEY_REGEX = /^[A-Za-z0-9_-]{1,64}$/;
const SAFE_LOG_ID_REGEX = /^[A-Za-z0-9_-]{8,64}$/;
const SCENARIO_IMAGE_REGEX =
  /^data:image\/(?:png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/;
const UNOWNED_BUCKET_KEY = '__unowned__';

export interface UserTradeExcelState {
  excelMode: 'live' | 'backtest' | 'forward' | 'prop';
  rowsByMode: {
    live: unknown[];
    backtest: unknown[];
    forward: unknown[];
    prop: unknown[];
  };
  settings: Record<string, unknown>;
  updatedAt: string;
}

export interface UserTradeChecklistState {
  customLists: unknown[];
  activeListId: string;
  answersByList: Record<string, Record<string, string>>;
  savedEntries: unknown[];
  calcState: Record<string, unknown>;
  updatedAt: string;
}

interface UserWorkspaceDb {
  workspaceId: string;
  watchlists: WatchlistCollection[];
  activeWatchlistId: string;
  portfolios?: CryptoPortfolio[];
  activePortfolioId?: string;
  analyses: Record<string, CoinAnalysis>;
  drawings: Record<string, WatchlistChartDrawing[]>;
  alarms: PriceAlarm[];
  logs: NotificationLog[];
  preferences: AppPreferences;
  tradingSessions?: TradingSessionsState;
  firedSessionAlerts?: string[];
  macroNewsAlarms?: MacroNewsAlarmsState;
  firedMacroAlerts?: string[];
  tradeScenarios?: TradeScenario[];
  scenarioChannelId?: string;
  tradeExcel?: UserTradeExcelState;
  tradeChecklist?: UserTradeChecklistState;
}

const VALID_FLAG_COLORS = new Set<WatchlistFlagColor>([
  'red',
  'green',
  'blue',
  'orange',
  'purple',
  'cyan',
]);

const VALID_ANALYSIS_BIAS = new Set<CoinAnalysisBias>([
  'bullish',
  'bearish',
  'neutral',
  'watching',
]);

const VALID_ANALYSIS_STAGE = new Set<CoinAnalysisStage>([
  'research',
  'watching',
  'ready',
  'entered',
]);

const VALID_ANALYSIS_TF = new Set<ChartInterval>([
  '1m',
  '5m',
  '15m',
  '30m',
  '1h',
  '4h',
  '1d',
  '1w',
  '1M',
]);

function sanitizeOptionalPrice(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === '') return null;
  const num = Number(raw);
  return Number.isFinite(num) && num > 0 ? num : null;
}

function sanitizeAnalyses(raw: unknown): Record<string, CoinAnalysis> {
  const out: Record<string, CoinAnalysis> = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [key, val] of Object.entries(raw as Record<string, unknown>)) {
    if (!val || typeof val !== 'object') continue;
    const item = val as Partial<CoinAnalysis>;
    const cleanSym = (typeof item.symbol === 'string' ? item.symbol : key)
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '');
    if (!cleanSym || !cleanSym.endsWith('USDT')) continue;
    const bias: CoinAnalysisBias = VALID_ANALYSIS_BIAS.has(
      item.bias as CoinAnalysisBias,
    )
      ? (item.bias as CoinAnalysisBias)
      : 'watching';
    const stage: CoinAnalysisStage = VALID_ANALYSIS_STAGE.has(
      item.stage as CoinAnalysisStage,
    )
      ? (item.stage as CoinAnalysisStage)
      : 'watching';
    const timeframe: ChartInterval = VALID_ANALYSIS_TF.has(
      item.timeframe as ChartInterval,
    )
      ? (item.timeframe as ChartInterval)
      : '4h';
    out[cleanSym] = {
      symbol: cleanSym,
      bias,
      stage,
      timeframe,
      entryPrice: sanitizeOptionalPrice(item.entryPrice),
      stopLoss: sanitizeOptionalPrice(item.stopLoss),
      takeProfit: sanitizeOptionalPrice(item.takeProfit),
      support: sanitizeOptionalPrice(item.support),
      resistance: sanitizeOptionalPrice(item.resistance),
      thesis:
        typeof item.thesis === 'string' ? item.thesis.trim().slice(0, 2500) : '',
      updatedAt:
        typeof item.updatedAt === 'string' && item.updatedAt
          ? item.updatedAt
          : new Date().toISOString(),
    };
  }
  return out;
}

const VALID_DRAWING_TYPES = new Set([
  'trendline',
  'ray',
  'extended',
  'hline',
  'hray',
  'vline',
  'channel',
  'fib',
  'range',
]);

function sanitizeDrawingList(raw: unknown): WatchlistChartDrawing[] {
  if (!Array.isArray(raw)) return [];
  const out: WatchlistChartDrawing[] = [];
  for (const d of raw) {
    if (!d || typeof d !== 'object') continue;
    const item = d as Partial<WatchlistChartDrawing>;
    if (
      typeof item.id !== 'string' ||
      !item.id.trim() ||
      typeof item.type !== 'string' ||
      !VALID_DRAWING_TYPES.has(item.type) ||
      !Array.isArray(item.points)
    ) {
      continue;
    }
    const points = item.points
      .filter(
        (p) =>
          Boolean(p) &&
          Number.isFinite(p.time) &&
          p.time > 0 &&
          Number.isFinite(p.price) &&
          p.price > 0,
      )
      .slice(0, 3)
      .map((p) => ({ time: Number(p.time), price: Number(p.price) }));
    if (points.length === 0) continue;
    out.push({
      id: item.id.trim().slice(0, 64),
      type: item.type as WatchlistChartDrawing['type'],
      points,
      color:
        typeof item.color === 'string' && /^#[0-9A-Fa-f]{6}$/.test(item.color)
          ? item.color
          : '#2962FF',
      lineStyle: item.lineStyle === 'dashed' ? 'dashed' : 'solid',
      lineWidth:
        typeof item.lineWidth === 'number' &&
        Number.isFinite(item.lineWidth) &&
        item.lineWidth >= 1 &&
        item.lineWidth <= 5
          ? Math.round(item.lineWidth)
          : 2,
      createdAt:
        typeof item.createdAt === 'string' && item.createdAt
          ? item.createdAt
          : new Date().toISOString(),
    });
    if (out.length >= 100) break;
  }
  return out;
}

function sanitizeDrawingsMap(
  raw: unknown,
): Record<string, WatchlistChartDrawing[]> {
  const out: Record<string, WatchlistChartDrawing[]> = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [key, list] of Object.entries(raw as Record<string, unknown>)) {
    const cleanSym = key.toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (!cleanSym || !cleanSym.endsWith('USDT')) continue;
    const cleaned = sanitizeDrawingList(list);
    if (cleaned.length > 0) {
      out[cleanSym] = cleaned;
    }
  }
  return out;
}

function createDefaultCollection(
  assets: WatchlistAsset[] = [...DEFAULT_WATCHLIST],
  lang: AppLanguage = DEFAULT_PREFERENCES.language,
): WatchlistCollection {
  return {
    id: 'default',
    name: lang === 'en' ? 'Main Watchlist' : 'واچ‌لیست اصلی',
    assets,
    flags: {},
    createdAt: new Date().toISOString(),
  };
}

function createInitialState(): StoreData {
  const defaultList = createDefaultCollection([...DEFAULT_WATCHLIST], DEFAULT_PREFERENCES.language);
  return {
    watchlist: [...defaultList.assets],
    watchlists: [defaultList],
    activeWatchlistId: defaultList.id,
    userWatchlists: {},
    alarms: [],
    logs: [],
    preferences: { ...DEFAULT_PREFERENCES },
    userPreferences: {},
    accessUsers: [],
    auditEvents: [],
    telegramSettings: { ...DEFAULT_TELEGRAM_SETTINGS },
  };
}

function sanitizeFlags(
  raw: unknown,
): Record<string, WatchlistFlagColor> {
  const out: Record<string, WatchlistFlagColor> = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [sym, val] of Object.entries(raw as Record<string, unknown>)) {
    if (
      typeof val === 'string' &&
      VALID_FLAG_COLORS.has(val as WatchlistFlagColor)
    ) {
      out[sym] = val as WatchlistFlagColor;
    }
  }
  return out;
}

function loadFromDisk(): { data: StoreData; migrated: boolean } {
  try {
    if (!fs.existsSync(STORE_PATH)) {
      return { data: createInitialState(), migrated: false };
    }
    const raw = fs.readFileSync(STORE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Partial<StoreData>;
    const rawPrefs = parsed.preferences as Partial<AppPreferences> | undefined;
    const rawTg = parsed.telegramSettings as
      | Partial<PersistedTelegramSettings>
      | undefined;
    const rawUsers = Array.isArray(parsed.accessUsers) ? parsed.accessUsers : [];
    const cleanedUsers: TelegramAccessUser[] = rawUsers.filter(
      (u): u is TelegramAccessUser =>
        Boolean(u) &&
        typeof u.id === 'string' &&
        VALID_ROLES.has(u.role as TelegramRole),
    );
    const rawAlarms = Array.isArray(parsed.alarms) ? parsed.alarms : [];
    const cleanedAlarms = rawAlarms.filter(
      (a): a is PriceAlarm =>
        Boolean(a) && (a.status === 'active' || a.status === 'triggered'),
    );

    const legacyWatchlist =
      Array.isArray(parsed.watchlist) && parsed.watchlist.length > 0
        ? parsed.watchlist
        : [...DEFAULT_WATCHLIST];

    let cleanedWatchlists: WatchlistCollection[] = [];
    let watchlistsMigrated = false;
    if (Array.isArray(parsed.watchlists) && parsed.watchlists.length > 0) {
      cleanedWatchlists = parsed.watchlists
        .filter(
          (wl): wl is WatchlistCollection =>
            Boolean(wl) &&
            typeof wl.id === 'string' &&
            typeof wl.name === 'string' &&
            Array.isArray(wl.assets),
        )
        .map((wl) => ({
          id: wl.id,
          name: wl.name.trim() || 'Watchlist',
          assets: wl.assets,
          flags: sanitizeFlags(wl.flags),
          createdAt: wl.createdAt || new Date().toISOString(),
        }));
    }
    if (cleanedWatchlists.length === 0) {
      cleanedWatchlists = [createDefaultCollection(legacyWatchlist)];
      watchlistsMigrated = true;
    }

    const activeWatchlistId =
      typeof parsed.activeWatchlistId === 'string' &&
      cleanedWatchlists.some((w) => w.id === parsed.activeWatchlistId)
        ? parsed.activeWatchlistId
        : cleanedWatchlists[0].id;
    const activeCollection =
      cleanedWatchlists.find((w) => w.id === activeWatchlistId) ??
      cleanedWatchlists[0];

    const sanitizedUserWatchlists: Record<string, UserWatchlistsBucket> = {};
    if (parsed.userWatchlists && typeof parsed.userWatchlists === 'object') {
      for (const [uid, bucket] of Object.entries(parsed.userWatchlists)) {
        if (!uid || !bucket || !Array.isArray(bucket.watchlists)) continue;
        const cols = bucket.watchlists
          .filter(
            (wl): wl is WatchlistCollection =>
              Boolean(wl) &&
              typeof wl.id === 'string' &&
              typeof wl.name === 'string' &&
              Array.isArray(wl.assets),
          )
          .map((wl) => ({
            id: wl.id,
            name: wl.name.trim() || 'Watchlist',
            assets: wl.assets,
            flags: sanitizeFlags(wl.flags),
            createdAt: wl.createdAt || new Date().toISOString(),
          }));
        if (cols.length > 0) {
          const activeId =
            typeof bucket.activeWatchlistId === 'string' &&
            cols.some((w) => w.id === bucket.activeWatchlistId)
              ? bucket.activeWatchlistId
              : cols[0].id;
          sanitizedUserWatchlists[uid] = {
            watchlists: cols,
            activeWatchlistId: activeId,
          };
        }
      }
    }

    const sanitizedUserPrefs: Record<string, AppPreferences> = {};
    if (parsed.userPreferences && typeof parsed.userPreferences === 'object') {
      for (const [uid, up] of Object.entries(parsed.userPreferences)) {
        if (!uid || !up || typeof up !== 'object') continue;
        sanitizedUserPrefs[uid] = {
          language: up.language === 'en' ? 'en' : 'fa',
          theme: up.theme === 'light' ? 'light' : 'dark',
        };
      }
    }

    const rawAudit = Array.isArray(parsed.auditEvents) ? parsed.auditEvents : [];
    const cleanedAudit = rawAudit
      .filter(
        (ev): ev is AuditEvent =>
          Boolean(ev) &&
          typeof ev.id === 'string' &&
          typeof ev.action === 'string' &&
          typeof ev.createdAt === 'string',
      )
      .slice(0, 400);

    const migrated =
      cleanedAlarms.length !== rawAlarms.length || watchlistsMigrated;
    const offsetNum = Number(rawTg?.lastUpdateOffset);
    return {
      data: {
        watchlist: [...activeCollection.assets],
        watchlists: cleanedWatchlists,
        activeWatchlistId: activeCollection.id,
        userWatchlists: sanitizedUserWatchlists,
        alarms: cleanedAlarms,
        logs: Array.isArray(parsed.logs) ? parsed.logs.slice(0, 200) : [],
        preferences: {
          language: rawPrefs?.language === 'en' ? 'en' : 'fa',
          theme: rawPrefs?.theme === 'light' ? 'light' : 'dark',
        },
        userPreferences: sanitizedUserPrefs,
        accessUsers: cleanedUsers,
        auditEvents: cleanedAudit,
        telegramSettings: {
          botToken: typeof rawTg?.botToken === 'string' ? rawTg.botToken : '',
          chatId: typeof rawTg?.chatId === 'string' ? rawTg.chatId : '',
          ownerChatId:
            typeof rawTg?.ownerChatId === 'string' ? rawTg.ownerChatId : '',
          ownerClaimedAt:
            typeof rawTg?.ownerClaimedAt === 'string'
              ? rawTg.ownerClaimedAt
              : '',
          botUsername:
            typeof rawTg?.botUsername === 'string' ? rawTg.botUsername : '',
          botName: typeof rawTg?.botName === 'string' ? rawTg.botName : '',
          publicUrl:
            typeof rawTg?.publicUrl === 'string' ? rawTg.publicUrl : '',
          lastUpdateOffset:
            Number.isFinite(offsetNum) && offsetNum > 0
              ? Math.floor(offsetNum)
              : 0,
        },
      },
      migrated,
    };
  } catch {
    return { data: createInitialState(), migrated: false };
  }
}

const loaded = loadFromDisk();
let state: StoreData = loaded.data;

const workspaceCache = new Map<string, UserWorkspaceDb>();
const alarmWorkspaceIndex = new Map<string, string>();
const alarmObjectIndex = new Map<string, PriceAlarm>();
const dirtyWorkspaceTimers = new Map<string, ReturnType<typeof setTimeout>>();
const workspaceWriteChains = new Map<string, Promise<void>>();
const lastWorkspaceSnapshotMap = new Map<string, string>();
let globalSaveTimer: ReturnType<typeof setTimeout> | null = null;
let globalWriteChain: Promise<void> = Promise.resolve();
let lastGlobalSnapshotJson: string | null = null;
let asyncWriteSeq = 0;

function isWebWorkspaceId(id?: string): boolean {
  return Boolean(id && id.startsWith('ws_'));
}

function normalizeWorkspaceKey(userId?: string): string {
  const clean = (userId ?? '').trim();
  if (!clean) return UNOWNED_BUCKET_KEY;
  return clean;
}

function resolveWorkspaceFilePath(workspaceKey: string): string | null {
  if (!SAFE_WORKSPACE_KEY_REGEX.test(workspaceKey)) return null;
  const resolved = path.resolve(WORKSPACES_DIR, `${workspaceKey}.json`);
  if (!resolved.startsWith(WORKSPACES_DIR + path.sep)) return null;
  return resolved;
}

const VALID_PORTFOLIO_STRATEGIES = new Set<PortfolioStrategy>([
  'custom',
  'conservative',
  'balanced',
  'growth',
]);

const SESSION_IDS: TradingSessionId[] = ['sydney', 'tokyo', 'london', 'new_york'];
const VALID_TIMEZONE_MODES = new Set<SessionTimezoneMode>(['tehran', 'local', 'utc']);
const VALID_SCENARIO_DIRECTIONS = new Set<ScenarioDirection>(['long', 'short']);
const VALID_SCENARIO_BIASES = new Set<ScenarioBias>(['bullish', 'bearish', 'neutral']);
const VALID_SCENARIO_STATUSES = new Set<ScenarioStatus>([
  'planned',
  'watching',
  'active',
  'executed_win',
  'executed_loss',
  'invalidated',
]);
const VALID_SCENARIO_SESSIONS = new Set<ScenarioSessionTag>([
  'any',
  'asia',
  'london',
  'new_york',
  'overlap',
]);

function sanitizePortfolioBuyLots(
  raw: unknown,
  fallbackQty: number,
  fallbackPrice: number,
  fallbackDate: string,
): PortfolioBuyLot[] {
  const out: PortfolioBuyLot[] = [];
  if (Array.isArray(raw)) {
    for (const entry of raw) {
      if (!entry || typeof entry !== 'object') continue;
      const lot = entry as Partial<PortfolioBuyLot>;
      const q = Number(lot.quantity);
      const p = Number(lot.buyPrice);
      if (!Number.isFinite(q) || q <= 0 || !Number.isFinite(p) || p < 0) continue;
      const u = Number(lot.usdAmount);
      const usdAmount = Number.isFinite(u) && u >= 0 ? u : q * p;
      const purchasedAt =
        typeof lot.purchasedAt === 'string' && lot.purchasedAt.trim()
          ? lot.purchasedAt.trim()
          : fallbackDate;
      out.push({
        id:
          typeof lot.id === 'string' && lot.id.trim()
            ? lot.id.trim()
            : crypto.randomUUID(),
        quantity: q,
        buyPrice: p,
        usdAmount,
        purchasedAt,
        note: typeof lot.note === 'string' ? lot.note.trim().slice(0, 120) : '',
      });
      if (out.length >= 60) break;
    }
  }
  if (out.length === 0 && fallbackQty > 0 && fallbackPrice >= 0) {
    out.push({
      id: crypto.randomUUID(),
      quantity: fallbackQty,
      buyPrice: fallbackPrice,
      usdAmount: fallbackQty * fallbackPrice,
      purchasedAt: fallbackDate,
      note: '',
    });
  }
  return out;
}

function sanitizePortfolioHolding(raw: unknown): PortfolioHolding | null {
  if (!raw || typeof raw !== 'object') return null;
  const item = raw as Partial<PortfolioHolding>;
  const symbol =
    typeof item.symbol === 'string'
      ? item.symbol.toUpperCase().replace(/[^A-Z0-9]/g, '')
      : '';
  if (!symbol || !symbol.endsWith('USDT')) return null;
  const baseAsset =
    (typeof item.baseAsset === 'string'
      ? item.baseAsset.toUpperCase().replace(/[^A-Z0-9]/g, '')
      : '') || symbol.slice(0, -4);
  if (!baseAsset) return null;
  const quantity = Number(item.quantity);
  const avgBuyPrice = Number(item.avgBuyPrice);
  if (!Number.isFinite(quantity) || quantity <= 0) return null;
  if (!Number.isFinite(avgBuyPrice) || avgBuyPrice < 0) return null;
  const now = new Date().toISOString();
  const addedAt =
    typeof item.addedAt === 'string' && item.addedAt ? item.addedAt : now;
  const targetPrice = sanitizeOptionalPrice(item.targetPrice);
  const targetReachedPrice =
    targetPrice !== null ? sanitizeOptionalPrice(item.targetReachedPrice) : null;
  const targetReachedAt =
    targetPrice !== null &&
    typeof item.targetReachedAt === 'string' &&
    item.targetReachedAt
      ? item.targetReachedAt
      : null;
  const stopLossPrice = sanitizeOptionalPrice(item.stopLossPrice);
  const status: PortfolioHoldingStatus =
    item.status === 'stopped_out' ? 'stopped_out' : 'active';
  const stoppedOutPrice =
    status === 'stopped_out'
      ? sanitizeOptionalPrice(item.stoppedOutPrice)
      : null;
  const stoppedOutAt =
    status === 'stopped_out' &&
    typeof item.stoppedOutAt === 'string' &&
    item.stoppedOutAt
      ? item.stoppedOutAt
      : null;
  const buyLots = sanitizePortfolioBuyLots(
    item.buyLots,
    quantity,
    avgBuyPrice,
    addedAt,
  );
  return {
    id:
      typeof item.id === 'string' && item.id.trim()
        ? item.id.trim()
        : crypto.randomUUID(),
    symbol,
    baseAsset,
    nameFa:
      typeof item.nameFa === 'string' && item.nameFa.trim()
        ? item.nameFa.trim()
        : baseAsset,
    nameEn:
      typeof item.nameEn === 'string' && item.nameEn.trim()
        ? item.nameEn.trim()
        : baseAsset,
    quantity,
    avgBuyPrice,
    buyLots,
    targetPrice,
    targetReachedPrice,
    targetReachedAt,
    stopLossPrice,
    spotAlarmSound:
      typeof item.spotAlarmSound === 'string' && item.spotAlarmSound.trim()
        ? item.spotAlarmSound.trim().slice(0, 32)
        : undefined,
    status,
    stoppedOutPrice,
    stoppedOutAt,
    note: typeof item.note === 'string' ? item.note.trim().slice(0, 140) : '',
    addedAt,
    updatedAt:
      typeof item.updatedAt === 'string' && item.updatedAt
        ? item.updatedAt
        : now,
  };
}

function sanitizePortfolioSnapshot(raw: unknown): PortfolioHistoryPoint | null {
  if (!raw || typeof raw !== 'object') return null;
  const pt = raw as Partial<PortfolioHistoryPoint>;
  if (typeof pt.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(pt.date.trim())) {
    return null;
  }
  const totalCost = Number(pt.totalCost);
  const totalValue = Number(pt.totalValue);
  if (!Number.isFinite(totalCost) || totalCost < 0 || !Number.isFinite(totalValue) || totalValue < 0) {
    return null;
  }
  const netPnlUsd = Number.isFinite(Number(pt.netPnlUsd))
    ? Number(pt.netPnlUsd)
    : totalValue - totalCost;
  const netPnlPct = Number.isFinite(Number(pt.netPnlPct))
    ? Number(pt.netPnlPct)
    : totalCost > 0
      ? (netPnlUsd / totalCost) * 100
      : 0;
  const dailyChangeUsd = Number.isFinite(Number(pt.dailyChangeUsd)) ? Number(pt.dailyChangeUsd) : 0;
  const dailyChangePct = Number.isFinite(Number(pt.dailyChangePct)) ? Number(pt.dailyChangePct) : 0;
  const timestampSec = Number.isFinite(Number(pt.timestampSec))
    ? Math.floor(Number(pt.timestampSec))
    : Math.floor(Date.parse(`${pt.date.trim()}T00:00:00Z`) / 1000);

  const assets: PortfolioDailyAssetSegment[] = Array.isArray(pt.assets)
    ? pt.assets
        .filter((a): a is PortfolioDailyAssetSegment => Boolean(a) && typeof a.symbol === 'string')
        .map((a) => ({
          symbol: String(a.symbol).toUpperCase().slice(0, 24),
          baseAsset: String(a.baseAsset || a.symbol).toUpperCase().slice(0, 16),
          costBasis: Number.isFinite(Number(a.costBasis)) ? Number(a.costBasis) : 0,
          valueUsd: Number.isFinite(Number(a.valueUsd)) ? Number(a.valueUsd) : 0,
          costSharePct: Number.isFinite(Number(a.costSharePct)) ? Number(a.costSharePct) : 0,
          valueSharePct: Number.isFinite(Number(a.valueSharePct)) ? Number(a.valueSharePct) : 0,
          pnlUsd: Number.isFinite(Number(a.pnlUsd)) ? Number(a.pnlUsd) : 0,
          pnlPct: Number.isFinite(Number(a.pnlPct)) ? Number(a.pnlPct) : 0,
        }))
        .slice(0, 30)
    : [];

  return {
    date: pt.date.trim(),
    timestampSec,
    totalCost,
    totalValue,
    netPnlUsd,
    netPnlPct,
    dailyChangeUsd,
    dailyChangePct,
    isRecordedSnapshot: Boolean(pt.isRecordedSnapshot ?? true),
    assets,
  };
}

function sanitizePortfolios(raw: unknown): CryptoPortfolio[] {
  if (!Array.isArray(raw)) return [];
  const out: CryptoPortfolio[] = [];
  const now = new Date().toISOString();
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const p = item as Partial<CryptoPortfolio>;
    if (typeof p.id !== 'string' || !p.id.trim()) continue;
    const holdings = Array.isArray(p.holdings)
      ? p.holdings
          .map((h) => sanitizePortfolioHolding(h))
          .filter((h): h is PortfolioHolding => Boolean(h))
      : [];
    const snapshots = Array.isArray(p.snapshots)
      ? p.snapshots
          .map((s) => sanitizePortfolioSnapshot(s))
          .filter((s): s is PortfolioHistoryPoint => Boolean(s))
          .sort((a, b) => a.date.localeCompare(b.date))
          .slice(-180)
      : [];
    const strategy: PortfolioStrategy = VALID_PORTFOLIO_STRATEGIES.has(
      p.strategy as PortfolioStrategy,
    )
      ? (p.strategy as PortfolioStrategy)
      : 'custom';
    out.push({
      id: p.id.trim(),
      name:
        typeof p.name === 'string' && p.name.trim()
          ? p.name.trim().slice(0, 60)
          : 'Portfolio',
      strategy,
      holdings,
      snapshots,
      createdAt:
        typeof p.createdAt === 'string' && p.createdAt ? p.createdAt : now,
      updatedAt:
        typeof p.updatedAt === 'string' && p.updatedAt ? p.updatedAt : now,
    });
  }
  return out;
}

function createFreshWorkspaceDb(
  workspaceId: string,
  lang: AppLanguage = DEFAULT_PREFERENCES.language,
): UserWorkspaceDb {
  const defaultList = createDefaultCollection([...DEFAULT_WATCHLIST], lang);
  return {
    workspaceId,
    watchlists: [defaultList],
    activeWatchlistId: defaultList.id,
    portfolios: [],
    activePortfolioId: '',
    analyses: {},
    drawings: {},
    alarms: [],
    logs: [],
    preferences: { language: lang, theme: DEFAULT_PREFERENCES.theme },
    tradingSessions: createDefaultTradingSessionsState(lang),
    firedSessionAlerts: [],
    macroNewsAlarms: createDefaultMacroNewsAlarmsState(),
    firedMacroAlerts: [],
    tradeScenarios: [],
  };
}

function sanitizeWorkspaceDbFromDisk(
  workspaceId: string,
  parsed: Partial<UserWorkspaceDb>,
): UserWorkspaceDb {
  const rawPrefs = parsed.preferences as Partial<AppPreferences> | undefined;
  const resolvedLang: AppLanguage = rawPrefs?.language === 'en' ? 'en' : 'fa';
  const cleanedWatchlists =
    Array.isArray(parsed.watchlists) && parsed.watchlists.length > 0
      ? parsed.watchlists
          .filter(
            (wl): wl is WatchlistCollection =>
              Boolean(wl) &&
              typeof wl.id === 'string' &&
              typeof wl.name === 'string' &&
              Array.isArray(wl.assets),
          )
          .map((wl) => ({
            id: wl.id,
            name: wl.name.trim() || (resolvedLang === 'en' ? 'Watchlist' : 'واچ‌لیست'),
            assets: wl.assets,
            flags: sanitizeFlags(wl.flags),
            createdAt: wl.createdAt || new Date().toISOString(),
          }))
      : [createDefaultCollection([...DEFAULT_WATCHLIST], resolvedLang)];

  const activeWatchlistId =
    typeof parsed.activeWatchlistId === 'string' &&
    cleanedWatchlists.some((w) => w.id === parsed.activeWatchlistId)
      ? parsed.activeWatchlistId
      : cleanedWatchlists[0].id;

  const cleanedPortfolios = sanitizePortfolios(parsed.portfolios);
  const activePortfolioId =
    typeof parsed.activePortfolioId === 'string' &&
    cleanedPortfolios.some((p) => p.id === parsed.activePortfolioId)
      ? parsed.activePortfolioId
      : cleanedPortfolios[0]?.id ?? '';

  const cleanedAlarms = Array.isArray(parsed.alarms)
    ? parsed.alarms.filter(
        (a): a is PriceAlarm =>
          Boolean(a) &&
          typeof a.id === 'string' &&
          (a.status === 'active' || a.status === 'triggered'),
      )
    : [];

  const cleanedLogs = Array.isArray(parsed.logs)
    ? parsed.logs
        .filter((l): l is NotificationLog => Boolean(l) && typeof l.id === 'string')
        .slice(0, 200)
    : [];

  return {
    workspaceId,
    watchlists: cleanedWatchlists,
    activeWatchlistId,
    portfolios: cleanedPortfolios,
    activePortfolioId,
    analyses: sanitizeAnalyses(parsed.analyses),
    drawings: sanitizeDrawingsMap(parsed.drawings),
    alarms: cleanedAlarms,
    logs: cleanedLogs,
    preferences: {
      language: resolvedLang,
      theme: rawPrefs?.theme === 'light' ? 'light' : 'dark',
    },
    tradingSessions: sanitizeTradingSessionsState(parsed.tradingSessions, resolvedLang),
    firedSessionAlerts: Array.isArray(parsed.firedSessionAlerts)
      ? parsed.firedSessionAlerts
          .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
          .slice(-80)
      : [],
    macroNewsAlarms: sanitizeMacroNewsAlarmsState(parsed.macroNewsAlarms),
    firedMacroAlerts: Array.isArray(parsed.firedMacroAlerts)
      ? parsed.firedMacroAlerts
          .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
          .slice(-150)
      : [],
    tradeScenarios: sanitizeTradeScenarios(parsed.tradeScenarios),
    scenarioChannelId: normalizeScenarioChannelId(parsed.scenarioChannelId),
    tradeExcel: sanitizeTradeExcelState(parsed.tradeExcel),
    tradeChecklist: sanitizeTradeChecklistState(parsed.tradeChecklist),
  };
}

function sanitizeTradeExcelState(raw: unknown): UserTradeExcelState | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const obj = raw as Partial<UserTradeExcelState>;
  const mode =
    obj.excelMode === 'backtest' ||
    obj.excelMode === 'forward' ||
    obj.excelMode === 'prop' ||
    obj.excelMode === 'live'
      ? obj.excelMode
      : 'live';
  const rbm = (obj.rowsByMode && typeof obj.rowsByMode === 'object' ? obj.rowsByMode : {}) as {
    live?: unknown;
    backtest?: unknown;
    forward?: unknown;
    prop?: unknown;
  };
  return {
    excelMode: mode,
    rowsByMode: {
      live: Array.isArray(rbm.live) ? rbm.live.slice(0, 2000) : [],
      backtest: Array.isArray(rbm.backtest) ? rbm.backtest.slice(0, 2000) : [],
      forward: Array.isArray(rbm.forward) ? rbm.forward.slice(0, 2000) : [],
      prop: Array.isArray(rbm.prop) ? rbm.prop.slice(0, 2000) : [],
    },
    settings:
      obj.settings && typeof obj.settings === 'object' && !Array.isArray(obj.settings)
        ? (obj.settings as Record<string, unknown>)
        : {},
    updatedAt:
      typeof obj.updatedAt === 'string' && obj.updatedAt
        ? obj.updatedAt
        : new Date().toISOString(),
  };
}

function sanitizeTradeChecklistState(raw: unknown): UserTradeChecklistState | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const obj = raw as Partial<UserTradeChecklistState>;
  return {
    customLists: Array.isArray(obj.customLists) ? obj.customLists.slice(0, 50) : [],
    activeListId:
      typeof obj.activeListId === 'string' && obj.activeListId.trim()
        ? obj.activeListId.trim().slice(0, 80)
        : 'default-trade-checklist',
    answersByList:
      obj.answersByList && typeof obj.answersByList === 'object' && !Array.isArray(obj.answersByList)
        ? (obj.answersByList as Record<string, Record<string, string>>)
        : {},
    savedEntries: Array.isArray(obj.savedEntries) ? obj.savedEntries.slice(0, 200) : [],
    calcState:
      obj.calcState && typeof obj.calcState === 'object' && !Array.isArray(obj.calcState)
        ? (obj.calcState as Record<string, unknown>)
        : {},
    updatedAt:
      typeof obj.updatedAt === 'string' && obj.updatedAt
        ? obj.updatedAt
        : new Date().toISOString(),
  };
}

function writeWorkspaceFileSync(workspaceKey: string, db: UserWorkspaceDb): void {
  const filePath = resolveWorkspaceFilePath(workspaceKey);
  if (!filePath) return;
  try {
    fs.mkdirSync(WORKSPACES_DIR, { recursive: true });
    const tempPath = `${filePath}.${process.pid}.sync.tmp`;
    fs.writeFileSync(tempPath, JSON.stringify(db), 'utf8');
    fs.renameSync(tempPath, filePath);
  } catch (err) {
    console.error(`Failed to persist workspace DB (${workspaceKey}):`, err);
  }
}

function enqueueWorkspaceWriteAsync(workspaceKey: string, snapshotJson: string): void {
  const filePath = resolveWorkspaceFilePath(workspaceKey);
  if (!filePath) return;
  const prev = workspaceWriteChains.get(workspaceKey) ?? Promise.resolve();
  const seq = ++asyncWriteSeq;
  const next = prev
    .catch(() => {})
    .then(async () => {
      try {
        await fs.promises.mkdir(WORKSPACES_DIR, { recursive: true });
        const tempPath = `${filePath}.${process.pid}.${seq}.tmp`;
        await fs.promises.writeFile(tempPath, snapshotJson, 'utf8');
        await fs.promises.rename(tempPath, filePath);
        await syncKvToPostgres(`workspace:${workspaceKey}`, snapshotJson);
      } catch (err) {
        console.error(`Failed to async-persist workspace DB (${workspaceKey}):`, err);
      }
    });
  workspaceWriteChains.set(workspaceKey, next);
  void next.finally(() => {
    if (workspaceWriteChains.get(workspaceKey) === next) {
      workspaceWriteChains.delete(workspaceKey);
    }
  });
}

function scheduleWorkspaceSave(workspaceKey: string): void {
  if (dirtyWorkspaceTimers.has(workspaceKey)) return;
  const timer = setTimeout(() => {
    dirtyWorkspaceTimers.delete(workspaceKey);
    const db = workspaceCache.get(workspaceKey);
    if (!db) return;
    const snapshotJson = JSON.stringify(db);
    if (lastWorkspaceSnapshotMap.get(workspaceKey) === snapshotJson) return;
    lastWorkspaceSnapshotMap.set(workspaceKey, snapshotJson);
    enqueueWorkspaceWriteAsync(workspaceKey, snapshotJson);
  }, 300);
  if (typeof timer.unref === 'function') timer.unref();
  dirtyWorkspaceTimers.set(workspaceKey, timer);
}

function writeGlobalStoreSync(): void {
  try {
    const snapshotJson = JSON.stringify(state);
    if (snapshotJson === lastGlobalSnapshotJson) return;
    lastGlobalSnapshotJson = snapshotJson;
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const tempPath = `${STORE_PATH}.${process.pid}.sync.tmp`;
    fs.writeFileSync(tempPath, snapshotJson, 'utf8');
    fs.renameSync(tempPath, STORE_PATH);
  } catch (err) {
    console.error('Failed to persist store:', err);
  }
}

function enqueueGlobalStoreWriteAsync(snapshotJson: string): void {
  const seq = ++asyncWriteSeq;
  globalWriteChain = globalWriteChain
    .catch(() => {})
    .then(async () => {
      try {
        await fs.promises.mkdir(DATA_DIR, { recursive: true });
        const tempPath = `${STORE_PATH}.${process.pid}.${seq}.tmp`;
        await fs.promises.writeFile(tempPath, snapshotJson, 'utf8');
        await fs.promises.rename(tempPath, STORE_PATH);
        await syncKvToPostgres('global:state', snapshotJson);
      } catch (err) {
        console.error('Failed to async-persist store:', err);
      }
    });
}

function saveToDisk(): void {
  if (globalSaveTimer) return;
  globalSaveTimer = setTimeout(() => {
    globalSaveTimer = null;
    const snapshotJson = JSON.stringify(state);
    if (snapshotJson === lastGlobalSnapshotJson) return;
    lastGlobalSnapshotJson = snapshotJson;
    enqueueGlobalStoreWriteAsync(snapshotJson);
  }, 250);
  if (typeof globalSaveTimer.unref === 'function') globalSaveTimer.unref();
}

function flushAllPendingWritesSync(): void {
  if (globalSaveTimer) {
    clearTimeout(globalSaveTimer);
    globalSaveTimer = null;
    writeGlobalStoreSync();
  }
  for (const [key, timer] of dirtyWorkspaceTimers.entries()) {
    clearTimeout(timer);
    dirtyWorkspaceTimers.delete(key);
    const db = workspaceCache.get(key);
    if (db) writeWorkspaceFileSync(key, db);
  }
}

process.once('beforeExit', flushAllPendingWritesSync);
process.once('SIGINT', () => {
  flushAllPendingWritesSync();
  process.exit(0);
});
process.once('SIGTERM', () => {
  flushAllPendingWritesSync();
  process.exit(0);
});

function indexWorkspaceAlarms(workspaceKey: string, alarms: PriceAlarm[]): void {
  for (const a of alarms) {
    alarmWorkspaceIndex.set(a.id, workspaceKey);
    alarmObjectIndex.set(a.id, a);
  }
}

function isEmptyDefaultWebWorkspace(db: UserWorkspaceDb): boolean {
  if (!isWebWorkspaceId(db.workspaceId)) return false;
  if (
    db.alarms.length > 0 ||
    db.logs.length > 0 ||
    (db.portfolios?.length ?? 0) > 0 ||
    (db.tradeScenarios?.length ?? 0) > 0 ||
    Boolean(db.tradeExcel) ||
    Boolean(db.tradeChecklist) ||
    Object.keys(db.analyses ?? {}).length > 0 ||
    Object.keys(db.drawings ?? {}).length > 0
  ) {
    return false;
  }
  if (db.tradingSessions) {
    if (db.tradingSessions.includeWeekends === false) return false;
    for (const id of SESSION_IDS) {
      if (db.tradingSessions.alertOnOpen?.[id]) return false;
      if ((db.tradingSessions.preOpenMinutes?.[id]?.length ?? 0) > 0) return false;
      if (db.tradingSessions.sessionNotes?.[id]?.trim()) return false;
    }
  }
  if (db.macroNewsAlarms) {
    if (db.macroNewsAlarms.globalNote?.trim()) return false;
    if (Object.keys(db.macroNewsAlarms.eventOverrides ?? {}).length > 0) return false;
    const pre = db.macroNewsAlarms.defaultPreMinutes ?? [10];
    if (pre.length !== 1 || pre[0] !== 10) return false;
  }
  if (
    db.preferences.language !== DEFAULT_PREFERENCES.language ||
    db.preferences.theme !== DEFAULT_PREFERENCES.theme
  ) {
    return false;
  }
  if (db.watchlists.length !== 1) return false;
  const wl = db.watchlists[0];
  if (Object.keys(wl.flags ?? {}).length > 0) return false;
  if (wl.assets.length !== DEFAULT_WATCHLIST.length) return false;
  for (let i = 0; i < DEFAULT_WATCHLIST.length; i += 1) {
    if (wl.assets[i]?.symbol !== DEFAULT_WATCHLIST[i].symbol) return false;
  }
  return true;
}

function hydrateAllWorkspaceFilesFromDisk(): void {
  try {
    fs.mkdirSync(WORKSPACES_DIR, { recursive: true });
    const files = fs.readdirSync(WORKSPACES_DIR);
    let prunedEmpty = 0;
    for (const file of files) {
      if (!file.endsWith('.json')) continue;
      const key = file.slice(0, -5);
      const filePath = resolveWorkspaceFilePath(key);
      if (!filePath) continue;
      try {
        const raw = fs.readFileSync(filePath, 'utf8');
        const parsed = JSON.parse(raw) as Partial<UserWorkspaceDb>;
        const db = sanitizeWorkspaceDbFromDisk(key, parsed);
        if (isEmptyDefaultWebWorkspace(db)) {
          try {
            fs.unlinkSync(filePath);
            prunedEmpty += 1;
          } catch {
            // Ignore unlink race
          }
          continue;
        }
        workspaceCache.set(key, db);
        indexWorkspaceAlarms(key, db.alarms);
      } catch (err) {
        console.error(`Failed to hydrate workspace file (${file}):`, err);
      }
    }
    if (prunedEmpty > 0) {
      console.log(`Pruned ${prunedEmpty} empty default workspace file(s).`);
    }
  } catch {
    // Ignore init directory error
  }

  // Migrate any legacy records from alarmview-state.json into isolated per-user DBs
  let legacyMigrated = false;
  for (const alarm of state.alarms) {
    const key = normalizeWorkspaceKey(alarm.ownerChatId);
    let db = workspaceCache.get(key);
    if (!db) {
      db = createFreshWorkspaceDb(key);
      workspaceCache.set(key, db);
    }
    if (!db.alarms.some((a) => a.id === alarm.id)) {
      db.alarms.push(alarm);
      alarmWorkspaceIndex.set(alarm.id, key);
      alarmObjectIndex.set(alarm.id, alarm);
      writeWorkspaceFileSync(key, db);
      legacyMigrated = true;
    }
  }

  for (const log of state.logs) {
    const key = normalizeWorkspaceKey(log.ownerChatId);
    let db = workspaceCache.get(key);
    if (!db) {
      db = createFreshWorkspaceDb(key);
      workspaceCache.set(key, db);
    }
    if (!db.logs.some((l) => l.id === log.id)) {
      db.logs.push(log);
      writeWorkspaceFileSync(key, db);
      legacyMigrated = true;
    }
  }

  for (const [uid, bucket] of Object.entries(state.userWatchlists)) {
    const key = normalizeWorkspaceKey(uid);
    if (!workspaceCache.has(key)) {
      const db = createFreshWorkspaceDb(key);
      db.watchlists = bucket.watchlists;
      db.activeWatchlistId = bucket.activeWatchlistId;
      if (state.userPreferences[uid]) {
        db.preferences = { ...state.userPreferences[uid] };
      }
      workspaceCache.set(key, db);
      writeWorkspaceFileSync(key, db);
      legacyMigrated = true;
    }
  }

  if (legacyMigrated) {
    state.alarms = [];
    state.logs = [];
    state.userWatchlists = {};
    state.userPreferences = {};
    writeGlobalStoreSync();
  }
}

hydrateAllWorkspaceFilesFromDisk();
if (loaded.migrated) {
  writeGlobalStoreSync();
}

function getPrimaryOwnerChatIdFromStore(): string {
  const envAdminId = (
    process.env.TELEGRAM_ADMIN_ID ??
    process.env.TELEGRAM_CHAT_ID ??
    ''
  ).trim();
  if (envAdminId) {
    return envAdminId;
  }
  if (
    state.telegramSettings.ownerClaimedAt &&
    state.telegramSettings.ownerChatId
  ) {
    return state.telegramSettings.ownerChatId;
  }
  return state.telegramSettings.chatId || '';
}

function getOrCreateWorkspaceDb(userChatId?: string): UserWorkspaceDb {
  const key = normalizeWorkspaceKey(userChatId);
  let db = workspaceCache.get(key);
  if (db) return db;

  const filePath = resolveWorkspaceFilePath(key);
  if (filePath && fs.existsSync(filePath)) {
    try {
      const raw = fs.readFileSync(filePath, 'utf8');
      db = sanitizeWorkspaceDbFromDisk(key, JSON.parse(raw) as Partial<UserWorkspaceDb>);
      workspaceCache.set(key, db);
      indexWorkspaceAlarms(key, db.alarms);
      return db;
    } catch {
      // Fall through to fresh workspace DB
    }
  }

  db = createFreshWorkspaceDb(key);
  const ownerId = getPrimaryOwnerChatIdFromStore();
  if (
    !isWebWorkspaceId(key) &&
    key !== UNOWNED_BUCKET_KEY &&
    Boolean(ownerId) &&
    key === ownerId &&
    state.watchlists.length > 0
  ) {
    db.watchlists = JSON.parse(JSON.stringify(state.watchlists));
    db.activeWatchlistId = state.activeWatchlistId;
    db.preferences = { ...state.preferences };
  }
  workspaceCache.set(key, db);
  scheduleWorkspaceSave(key);
  return db;
}

function getWorkspaceDbReadOnly(userChatId?: string): UserWorkspaceDb {
  const key = normalizeWorkspaceKey(userChatId);
  const cached = workspaceCache.get(key);
  if (cached) return cached;

  const filePath = resolveWorkspaceFilePath(key);
  if (filePath && fs.existsSync(filePath)) {
    try {
      const raw = fs.readFileSync(filePath, 'utf8');
      const db = sanitizeWorkspaceDbFromDisk(
        key,
        JSON.parse(raw) as Partial<UserWorkspaceDb>,
      );
      workspaceCache.set(key, db);
      indexWorkspaceAlarms(key, db.alarms);
      return db;
    } catch {
      // Fall through to transient default
    }
  }

  if (isWebWorkspaceId(key)) {
    // Do NOT pollute workspaceCache or disk for read-only web requests
    return createFreshWorkspaceDb(key);
  }

  return getOrCreateWorkspaceDb(key);
}

function getOrInitUserBucket(userChatId?: string): UserWatchlistsBucket {
  const db = getOrCreateWorkspaceDb(userChatId);
  return {
    watchlists: db.watchlists,
    activeWatchlistId: db.activeWatchlistId,
  };
}

function getReadOnlyUserBucket(userChatId?: string): UserWatchlistsBucket {
  const db = getWorkspaceDbReadOnly(userChatId);
  return {
    watchlists: db.watchlists,
    activeWatchlistId: db.activeWatchlistId,
  };
}

function commitBucket(
  userChatId: string | undefined,
  bucket: UserWatchlistsBucket,
): void {
  const key = normalizeWorkspaceKey(userChatId);
  const db = getOrCreateWorkspaceDb(key);
  const active =
    bucket.watchlists.find((w) => w.id === bucket.activeWatchlistId) ??
    bucket.watchlists[0];
  bucket.activeWatchlistId = active.id;
  db.watchlists = bucket.watchlists;
  db.activeWatchlistId = active.id;
  scheduleWorkspaceSave(key);
}

function getActiveCollection(userChatId?: string): WatchlistCollection {
  const bucket = getReadOnlyUserBucket(userChatId);
  return (
    bucket.watchlists.find((w) => w.id === bucket.activeWatchlistId) ??
    bucket.watchlists[0]
  );
}

export function getUserWatchlistsCount(userChatId: string): number {
  const db = workspaceCache.get(userChatId.trim());
  if (db) return db.watchlists.length;
  return 1;
}

export function getWatchlist(userChatId?: string): WatchlistAsset[] {
  return getActiveCollection(userChatId).assets;
}

export function getAllWatchlistAssets(userChatId?: string): WatchlistAsset[] {
  const bucket = getReadOnlyUserBucket(userChatId);
  const map = new Map<string, WatchlistAsset>();
  for (const wl of bucket.watchlists) {
    for (const asset of wl.assets) {
      if (!map.has(asset.symbol)) {
        map.set(asset.symbol, asset);
      }
    }
  }
  return Array.from(map.values());
}

export function getWatchlistsState(userChatId?: string): {
  watchlists: WatchlistCollection[];
  activeWatchlistId: string;
} {
  const bucket = getReadOnlyUserBucket(userChatId);
  const active =
    bucket.watchlists.find((w) => w.id === bucket.activeWatchlistId) ??
    bucket.watchlists[0];
  return {
    watchlists: bucket.watchlists,
    activeWatchlistId: active.id,
  };
}

export function setActiveWatchlist(
  id: string,
  userChatId?: string,
): {
  watchlists: WatchlistCollection[];
  activeWatchlistId: string;
  watchlist: WatchlistAsset[];
} | null {
  const bucket = getOrInitUserBucket(userChatId);
  const found = bucket.watchlists.find((w) => w.id === id);
  if (!found) return null;
  bucket.activeWatchlistId = found.id;
  commitBucket(userChatId, bucket);
  return {
    watchlists: bucket.watchlists,
    activeWatchlistId: found.id,
    watchlist: found.assets,
  };
}

export function createWatchlistCollection(
  rawName: string,
  copyFromId?: string,
  userChatId?: string,
): {
  created: WatchlistCollection;
  watchlists: WatchlistCollection[];
  activeWatchlistId: string;
} {
  const bucket = getOrInitUserBucket(userChatId);
  const prefs = getPreferences(userChatId);
  const fallbackName = prefs.language === 'en' ? 'New Watchlist' : 'واچ‌لیست جدید';
  const name = rawName.trim().slice(0, 40) || fallbackName;
  const source = copyFromId
    ? bucket.watchlists.find((w) => w.id === copyFromId)
    : undefined;
  const created: WatchlistCollection = {
    id: crypto.randomUUID(),
    name,
    assets: source ? [...source.assets] : [],
    flags: source ? { ...source.flags } : {},
    createdAt: new Date().toISOString(),
  };
  bucket.watchlists = [...bucket.watchlists, created];
  bucket.activeWatchlistId = created.id;
  commitBucket(userChatId, bucket);
  return {
    created,
    watchlists: bucket.watchlists,
    activeWatchlistId: created.id,
  };
}

export function renameWatchlistCollection(
  id: string,
  rawName: string,
  userChatId?: string,
): {
  watchlists: WatchlistCollection[];
  activeWatchlistId: string;
} | null {
  const bucket = getOrInitUserBucket(userChatId);
  const name = rawName.trim().slice(0, 40);
  if (!name) return null;
  const idx = bucket.watchlists.findIndex((w) => w.id === id);
  if (idx === -1) return null;
  const updated: WatchlistCollection = { ...bucket.watchlists[idx], name };
  bucket.watchlists = [
    ...bucket.watchlists.slice(0, idx),
    updated,
    ...bucket.watchlists.slice(idx + 1),
  ];
  commitBucket(userChatId, bucket);
  return {
    watchlists: bucket.watchlists,
    activeWatchlistId: bucket.activeWatchlistId,
  };
}

export function deleteWatchlistCollection(
  id: string,
  userChatId?: string,
): {
  watchlists: WatchlistCollection[];
  activeWatchlistId: string;
  watchlist: WatchlistAsset[];
} | null {
  const bucket = getOrInitUserBucket(userChatId);
  if (bucket.watchlists.length <= 1) return null;
  const exists = bucket.watchlists.some((w) => w.id === id);
  if (!exists) return null;
  bucket.watchlists = bucket.watchlists.filter((w) => w.id !== id);
  const nextActive =
    bucket.watchlists.find((w) => w.id === bucket.activeWatchlistId) ??
    bucket.watchlists[0];
  bucket.activeWatchlistId = nextActive.id;
  commitBucket(userChatId, bucket);
  return {
    watchlists: bucket.watchlists,
    activeWatchlistId: nextActive.id,
    watchlist: nextActive.assets,
  };
}

export function setWatchlistSymbolFlag(
  watchlistId: string | undefined,
  symbol: string,
  color: WatchlistFlagColor | null,
  userChatId?: string,
): {
  watchlists: WatchlistCollection[];
  activeWatchlistId: string;
} | null {
  const bucket = getOrInitUserBucket(userChatId);
  const targetId = watchlistId || getActiveCollection(userChatId).id;
  const idx = bucket.watchlists.findIndex((w) => w.id === targetId);
  if (idx === -1) return null;
  const target = bucket.watchlists[idx];
  const nextFlags = { ...target.flags };
  if (color === null) {
    delete nextFlags[symbol];
  } else {
    nextFlags[symbol] = color;
  }
  const updated: WatchlistCollection = { ...target, flags: nextFlags };
  bucket.watchlists = [
    ...bucket.watchlists.slice(0, idx),
    updated,
    ...bucket.watchlists.slice(idx + 1),
  ];
  commitBucket(userChatId, bucket);
  return {
    watchlists: bucket.watchlists,
    activeWatchlistId: bucket.activeWatchlistId,
  };
}

export function addToWatchlist(
  asset: WatchlistAsset,
  watchlistId?: string,
  userChatId?: string,
): WatchlistAsset[] {
  const bucket = getOrInitUserBucket(userChatId);
  const targetId = watchlistId || getActiveCollection(userChatId).id;
  const idx = bucket.watchlists.findIndex((w) => w.id === targetId);
  const resolvedIdx = idx === -1 ? 0 : idx;
  const target = bucket.watchlists[resolvedIdx];
  const exists = target.assets.some((item) => item.symbol === asset.symbol);
  if (!exists) {
    const nextAssets = [asset, ...target.assets];
    bucket.watchlists = [
      ...bucket.watchlists.slice(0, resolvedIdx),
      { ...target, assets: nextAssets },
      ...bucket.watchlists.slice(resolvedIdx + 1),
    ];
    commitBucket(userChatId, bucket);
    return nextAssets;
  }
  return target.assets;
}

export function removeFromWatchlist(
  symbol: string,
  watchlistId?: string,
  userChatId?: string,
): WatchlistAsset[] {
  const bucket = getOrInitUserBucket(userChatId);
  const targetId = watchlistId || getActiveCollection(userChatId).id;
  const idx = bucket.watchlists.findIndex((w) => w.id === targetId);
  const resolvedIdx = idx === -1 ? 0 : idx;
  const target = bucket.watchlists[resolvedIdx];
  const nextAssets = target.assets.filter((item) => item.symbol !== symbol);
  const nextFlags = { ...target.flags };
  delete nextFlags[symbol];
  bucket.watchlists = [
    ...bucket.watchlists.slice(0, resolvedIdx),
    { ...target, assets: nextAssets, flags: nextFlags },
    ...bucket.watchlists.slice(resolvedIdx + 1),
  ];
  commitBucket(userChatId, bucket);
  return nextAssets;
}

export function getCoinAnalyses(
  userChatId?: string,
): Record<string, CoinAnalysis> {
  return { ...getWorkspaceDbReadOnly(userChatId).analyses };
}

export function upsertCoinAnalysis(
  symbol: string,
  input: Omit<CoinAnalysis, 'symbol' | 'updatedAt'>,
  userChatId?: string,
): { analysis: CoinAnalysis; analyses: Record<string, CoinAnalysis> } {
  const cleanSym = symbol.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const key = normalizeWorkspaceKey(userChatId);
  const db = getOrCreateWorkspaceDb(key);
  const analysis: CoinAnalysis = {
    symbol: cleanSym,
    bias: VALID_ANALYSIS_BIAS.has(input.bias) ? input.bias : 'watching',
    stage: VALID_ANALYSIS_STAGE.has(input.stage) ? input.stage : 'watching',
    timeframe: VALID_ANALYSIS_TF.has(input.timeframe) ? input.timeframe : '4h',
    entryPrice: sanitizeOptionalPrice(input.entryPrice),
    stopLoss: sanitizeOptionalPrice(input.stopLoss),
    takeProfit: sanitizeOptionalPrice(input.takeProfit),
    support: sanitizeOptionalPrice(input.support),
    resistance: sanitizeOptionalPrice(input.resistance),
    thesis: (input.thesis ?? '').trim().slice(0, 2500),
    updatedAt: new Date().toISOString(),
  };
  db.analyses = {
    ...db.analyses,
    [cleanSym]: analysis,
  };
  scheduleWorkspaceSave(key);
  return {
    analysis,
    analyses: { ...db.analyses },
  };
}

export function deleteCoinAnalysis(
  symbol: string,
  userChatId?: string,
): { deleted: boolean; analyses: Record<string, CoinAnalysis> } {
  const cleanSym = symbol.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const key = normalizeWorkspaceKey(userChatId);
  if (isWebWorkspaceId(key) && !workspaceCache.has(key)) {
    return { deleted: false, analyses: {} };
  }
  const db = getOrCreateWorkspaceDb(key);
  if (!db.analyses[cleanSym]) {
    return { deleted: false, analyses: { ...db.analyses } };
  }
  const next = { ...db.analyses };
  delete next[cleanSym];
  db.analyses = next;
  scheduleWorkspaceSave(key);
  return {
    deleted: true,
    analyses: { ...db.analyses },
  };
}

export function getWatchlistDrawings(
  userChatId?: string,
): Record<string, WatchlistChartDrawing[]> {
  return { ...(getWorkspaceDbReadOnly(userChatId).drawings ?? {}) };
}

export function setWatchlistSymbolDrawings(
  symbol: string,
  rawDrawings: unknown,
  userChatId?: string,
): WatchlistChartDrawing[] {
  const cleanSym = symbol.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const key = normalizeWorkspaceKey(userChatId);
  const db = getOrCreateWorkspaceDb(key);
  const cleaned = sanitizeDrawingList(rawDrawings);
  const next = { ...(db.drawings ?? {}) };
  if (cleaned.length > 0) {
    next[cleanSym] = cleaned;
  } else {
    delete next[cleanSym];
  }
  db.drawings = next;
  scheduleWorkspaceSave(key);
  return cleaned;
}

export function claimUnownedDataForOwner(ownerChatId: string): void {
  const cleanOwner = ownerChatId.trim();
  if (!cleanOwner || isWebWorkspaceId(cleanOwner)) return;
  const unownedDb = workspaceCache.get(UNOWNED_BUCKET_KEY);
  if (!unownedDb) return;
  const unownedHasSessionAlarms =
    Boolean(unownedDb.tradingSessions) &&
    SESSION_IDS.some(
      (id) =>
        Boolean(unownedDb.tradingSessions?.alertOnOpen?.[id]) ||
        (unownedDb.tradingSessions?.preOpenMinutes?.[id]?.length ?? 0) > 0,
    );
  const unownedFiredSessions = Array.isArray(unownedDb.firedSessionAlerts)
    ? unownedDb.firedSessionAlerts
    : [];
  const unownedFiredMacros = Array.isArray(unownedDb.firedMacroAlerts)
    ? unownedDb.firedMacroAlerts
    : [];

  if (
    unownedDb.alarms.length === 0 &&
    unownedDb.logs.length === 0 &&
    Object.keys(unownedDb.analyses).length === 0 &&
    Object.keys(unownedDb.drawings ?? {}).length === 0 &&
    !unownedHasSessionAlarms &&
    unownedFiredSessions.length === 0 &&
    unownedFiredMacros.length === 0
  ) {
    return;
  }

  const ownerDb = getOrCreateWorkspaceDb(cleanOwner);
  let changed = false;

  for (const a of unownedDb.alarms) {
    if (!ownerDb.alarms.some((existing) => existing.id === a.id)) {
      const claimed: PriceAlarm = { ...a, ownerChatId: cleanOwner };
      ownerDb.alarms.push(claimed);
      alarmWorkspaceIndex.set(claimed.id, cleanOwner);
      alarmObjectIndex.set(claimed.id, claimed);
      changed = true;
    } else {
      alarmWorkspaceIndex.delete(a.id);
      alarmObjectIndex.delete(a.id);
    }
  }
  for (const l of unownedDb.logs) {
    if (!ownerDb.logs.some((existing) => existing.id === l.id)) {
      ownerDb.logs.push({ ...l, ownerChatId: cleanOwner });
      changed = true;
    }
  }
  for (const [sym, item] of Object.entries(unownedDb.analyses)) {
    if (!ownerDb.analyses[sym]) {
      ownerDb.analyses[sym] = item;
      changed = true;
    }
  }
  for (const [sym, list] of Object.entries(unownedDb.drawings ?? {})) {
    if (!ownerDb.drawings?.[sym] && list.length > 0) {
      ownerDb.drawings = { ...(ownerDb.drawings ?? {}), [sym]: list };
      changed = true;
    }
  }

  // Claim or disarm unowned session/macro alarm triggers so they cannot double-fire alongside the owner workspace
  if (unownedHasSessionAlarms && unownedDb.tradingSessions) {
    const ownerHasSessionAlarms =
      Boolean(ownerDb.tradingSessions) &&
      SESSION_IDS.some(
        (id) =>
          Boolean(ownerDb.tradingSessions?.alertOnOpen?.[id]) ||
          (ownerDb.tradingSessions?.preOpenMinutes?.[id]?.length ?? 0) > 0,
      );
    if (!ownerHasSessionAlarms) {
      ownerDb.tradingSessions = sanitizeTradingSessionsState(
        unownedDb.tradingSessions,
        ownerDb.preferences.language,
      );
    }
    unownedDb.tradingSessions = createDefaultTradingSessionsState(
      unownedDb.preferences.language,
    );
    changed = true;
  }

  if (unownedFiredSessions.length > 0) {
    const mergedFired = new Set([
      ...(ownerDb.firedSessionAlerts ?? []),
      ...unownedFiredSessions,
    ]);
    ownerDb.firedSessionAlerts = Array.from(mergedFired).slice(-80);
    unownedDb.firedSessionAlerts = [];
    changed = true;
  }

  if (unownedFiredMacros.length > 0) {
    const mergedMacro = new Set([
      ...(ownerDb.firedMacroAlerts ?? []),
      ...unownedFiredMacros,
    ]);
    ownerDb.firedMacroAlerts = Array.from(mergedMacro).slice(-150);
    unownedDb.firedMacroAlerts = [];
    changed = true;
  }

  unownedDb.alarms = [];
  unownedDb.logs = [];
  unownedDb.analyses = {};
  unownedDb.drawings = {};
  if (changed) {
    ownerDb.logs = ownerDb.logs.slice(0, 200);
    scheduleWorkspaceSave(cleanOwner);
    scheduleWorkspaceSave(UNOWNED_BUCKET_KEY);
  }
}

export function getAlarms(
  ownerChatId?: string,
  includeUnowned = false,
): PriceAlarm[] {
  const cleanUser = ownerChatId?.trim();
  if (!cleanUser) {
    const all: PriceAlarm[] = [];
    for (const db of workspaceCache.values()) {
      for (const a of db.alarms) {
        all.push(a);
      }
    }
    return all;
  }

  const userDb = getWorkspaceDbReadOnly(cleanUser);
  if (!includeUnowned || isWebWorkspaceId(cleanUser)) {
    return userDb.alarms;
  }

  const unownedDb = workspaceCache.get(UNOWNED_BUCKET_KEY);
  if (!unownedDb || unownedDb.alarms.length === 0) {
    return userDb.alarms;
  }
  return [...userDb.alarms, ...unownedDb.alarms];
}

export function getAlarmById(id: string): PriceAlarm | undefined {
  const cached = alarmObjectIndex.get(id);
  if (cached) return cached;

  const ownerKey = alarmWorkspaceIndex.get(id);
  if (ownerKey) {
    const db = workspaceCache.get(ownerKey);
    const found = db?.alarms.find((a) => a.id === id);
    if (found) {
      alarmObjectIndex.set(id, found);
      return found;
    }
  }
  for (const [key, db] of workspaceCache.entries()) {
    const found = db.alarms.find((a) => a.id === id);
    if (found) {
      alarmWorkspaceIndex.set(id, key);
      alarmObjectIndex.set(id, found);
      return found;
    }
  }
  return undefined;
}

export function createAlarm(alarm: PriceAlarm): PriceAlarm {
  const key = normalizeWorkspaceKey(alarm.ownerChatId);
  const db = getOrCreateWorkspaceDb(key);
  db.alarms = [alarm, ...db.alarms.filter((a) => a.id !== alarm.id)];
  alarmWorkspaceIndex.set(alarm.id, key);
  alarmObjectIndex.set(alarm.id, alarm);
  scheduleWorkspaceSave(key);
  return alarm;
}

export function updateAlarmLastPriceInMemory(
  id: string,
  lastEvaluatedPrice: number,
): void {
  const indexed = alarmObjectIndex.get(id);
  if (indexed) {
    indexed.lastEvaluatedPrice = lastEvaluatedPrice;
    return;
  }
  const ownerKey = alarmWorkspaceIndex.get(id);
  if (!ownerKey) return;
  const db = workspaceCache.get(ownerKey);
  if (!db) return;
  const item = db.alarms.find((a) => a.id === id);
  if (item) {
    item.lastEvaluatedPrice = lastEvaluatedPrice;
    alarmObjectIndex.set(id, item);
  }
}

export function updateAlarm(
  id: string,
  patch: Partial<PriceAlarm>,
): PriceAlarm | null {
  let ownerKey = alarmWorkspaceIndex.get(id);
  let db = ownerKey ? workspaceCache.get(ownerKey) : undefined;
  let index = db ? db.alarms.findIndex((a) => a.id === id) : -1;

  if (index === -1) {
    for (const [k, candidate] of workspaceCache.entries()) {
      const idx = candidate.alarms.findIndex((a) => a.id === id);
      if (idx !== -1) {
        ownerKey = k;
        db = candidate;
        index = idx;
        alarmWorkspaceIndex.set(id, k);
        break;
      }
    }
  }

  if (!db || !ownerKey || index === -1) return null;
  const updated: PriceAlarm = { ...db.alarms[index], ...patch };
  db.alarms = [
    ...db.alarms.slice(0, index),
    updated,
    ...db.alarms.slice(index + 1),
  ];
  alarmObjectIndex.set(id, updated);
  scheduleWorkspaceSave(ownerKey);
  return updated;
}

export function deleteAlarm(id: string): boolean {
  let ownerKey = alarmWorkspaceIndex.get(id);
  let db = ownerKey ? workspaceCache.get(ownerKey) : undefined;

  if (!db || !db.alarms.some((a) => a.id === id)) {
    for (const [k, candidate] of workspaceCache.entries()) {
      if (candidate.alarms.some((a) => a.id === id)) {
        ownerKey = k;
        db = candidate;
        break;
      }
    }
  }

  if (!db || !ownerKey) return false;
  const before = db.alarms.length;
  db.alarms = db.alarms.filter((a) => a.id !== id);
  alarmWorkspaceIndex.delete(id);
  alarmObjectIndex.delete(id);
  if (db.alarms.length !== before) {
    scheduleWorkspaceSave(ownerKey);
    return true;
  }
  return false;
}

export function getLogs(
  ownerChatId?: string,
  includeUnowned = false,
): NotificationLog[] {
  const cleanUser = ownerChatId?.trim();
  if (!cleanUser) {
    const all: NotificationLog[] = [];
    for (const db of workspaceCache.values()) {
      for (const l of db.logs) all.push(l);
    }
    return all
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, 200);
  }

  const userDb = getWorkspaceDbReadOnly(cleanUser);
  if (!includeUnowned || isWebWorkspaceId(cleanUser)) {
    return userDb.logs;
  }

  const unownedDb = workspaceCache.get(UNOWNED_BUCKET_KEY);
  if (!unownedDb || unownedDb.logs.length === 0) {
    return userDb.logs;
  }
  return [...userDb.logs, ...unownedDb.logs]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 200);
}

function deleteNotificationImagesForIds(ids: string[]): void {
  for (const id of ids) {
    if (!SAFE_LOG_ID_REGEX.test(id)) continue;
    try {
      const target = path.join(NOTIFICATION_IMAGES_DIR, `${id}.png`);
      if (fs.existsSync(target)) {
        fs.unlinkSync(target);
      }
    } catch {
      // Ignore cleanup failures
    }
  }
}

let notificationImageWriteChain: Promise<void> = Promise.resolve();

export function saveNotificationImage(logId: string, png: Buffer): boolean {
  if (!SAFE_LOG_ID_REGEX.test(logId) || !png || png.length === 0) return false;
  const filePath = path.join(NOTIFICATION_IMAGES_DIR, `${logId}.png`);
  notificationImageWriteChain = notificationImageWriteChain
    .catch(() => {})
    .then(async () => {
      try {
        await fs.promises.mkdir(NOTIFICATION_IMAGES_DIR, { recursive: true });
        await fs.promises.writeFile(filePath, png);

        // Keep disk footprint bounded to the newest 80 chart snapshots without blocking the event loop
        const names = (await fs.promises.readdir(NOTIFICATION_IMAGES_DIR)).filter(
          (name) => name.endsWith('.png'),
        );
        if (names.length <= 80) return;

        const withMtime = await Promise.all(
          names.map(async (name) => {
            const full = path.join(NOTIFICATION_IMAGES_DIR, name);
            try {
              const st = await fs.promises.stat(full);
              return { full, mtime: st.mtimeMs };
            } catch {
              return { full, mtime: 0 };
            }
          }),
        );
        withMtime.sort((a, b) => b.mtime - a.mtime);
        await Promise.all(
          withMtime.slice(80).map((stale) => fs.promises.unlink(stale.full).catch(() => {})),
        );
      } catch (err) {
        console.error('saveNotificationImage error:', err);
      }
    });
  return true;
}

export function readNotificationImage(
  logId: string,
  ownerChatId?: string,
  includeUnowned = false,
): Buffer | null {
  if (!SAFE_LOG_ID_REGEX.test(logId)) return null;
  const accessibleLogs = getLogs(ownerChatId, includeUnowned);
  const owned = accessibleLogs.some((l) => l.id === logId);
  if (!owned) return null;
  try {
    const filePath = path.join(NOTIFICATION_IMAGES_DIR, `${logId}.png`);
    if (!fs.existsSync(filePath)) return null;
    return fs.readFileSync(filePath);
  } catch {
    return null;
  }
}

export function addLog(log: NotificationLog): NotificationLog {
  const key = normalizeWorkspaceKey(log.ownerChatId);
  const db = getOrCreateWorkspaceDb(key);
  const next = [log, ...db.logs];
  if (next.length > 200) {
    const evicted = next.slice(200).map((l) => l.id);
    deleteNotificationImagesForIds(evicted);
  }
  db.logs = next.slice(0, 200);
  scheduleWorkspaceSave(key);
  return log;
}

export function clearLogs(
  ownerChatId?: string,
  includeUnowned = false,
): void {
  const cleanUser = ownerChatId?.trim();
  if (!cleanUser) {
    for (const [key, db] of workspaceCache.entries()) {
      if (db.logs.length > 0) {
        deleteNotificationImagesForIds(db.logs.map((l) => l.id));
        db.logs = [];
        scheduleWorkspaceSave(key);
      }
    }
    return;
  }

  if (isWebWorkspaceId(cleanUser) && !workspaceCache.has(cleanUser)) {
    return;
  }

  const db = getOrCreateWorkspaceDb(cleanUser);
  if (db.logs.length > 0) {
    deleteNotificationImagesForIds(db.logs.map((l) => l.id));
    db.logs = [];
    scheduleWorkspaceSave(cleanUser);
  }

  if (includeUnowned && !isWebWorkspaceId(cleanUser)) {
    const unownedDb = workspaceCache.get(UNOWNED_BUCKET_KEY);
    if (unownedDb && unownedDb.logs.length > 0) {
      deleteNotificationImagesForIds(unownedDb.logs.map((l) => l.id));
      unownedDb.logs = [];
      scheduleWorkspaceSave(UNOWNED_BUCKET_KEY);
    }
  }
}

export function hasPersistedPreferences(userChatId?: string): boolean {
  const cleanUser = userChatId?.trim();
  if (!cleanUser) return true;
  const key = normalizeWorkspaceKey(cleanUser);
  if (workspaceCache.has(key)) return true;
  const filePath = resolveWorkspaceFilePath(key);
  return Boolean(filePath && fs.existsSync(filePath));
}

export function getPreferences(userChatId?: string): AppPreferences {
  const cleanUser = userChatId?.trim();
  if (!cleanUser) return state.preferences;
  return getWorkspaceDbReadOnly(cleanUser).preferences;
}

export function updatePreferences(
  patch: Partial<AppPreferences>,
  userChatId?: string,
): AppPreferences {
  const cleanUser = userChatId?.trim();
  const base = getPreferences(cleanUser);
  const next: AppPreferences = {
    language:
      patch.language === 'en' || patch.language === 'fa'
        ? patch.language
        : base.language,
    theme:
      patch.theme === 'light' || patch.theme === 'dark'
        ? patch.theme
        : base.theme,
  };
  if (!cleanUser) {
    state.preferences = next;
    saveToDisk();
  } else {
    const db = getOrCreateWorkspaceDb(cleanUser);
    db.preferences = next;
    if (next.language !== base.language) {
      const fromDefaultChecklists = createDefaultSessionChecklists(base.language);
      const toDefaultChecklists = createDefaultSessionChecklists(next.language);
      if (db.tradingSessions) {
        for (const sid of SESSION_IDS) {
          const currentList = db.tradingSessions.sessionChecklists[sid];
          if (!Array.isArray(currentList)) continue;
          const fromMap = new Map(fromDefaultChecklists[sid].map((i) => [i.id, i.label]));
          const toMap = new Map(toDefaultChecklists[sid].map((i) => [i.id, i.label]));
          for (const item of currentList) {
            const oldDef = fromMap.get(item.id);
            const newDef = toMap.get(item.id);
            if (oldDef && newDef && item.label === oldDef) {
              item.label = newDef;
            }
          }
        }
      }
      const fromWlName = base.language === 'en' ? 'Main Watchlist' : 'واچ‌لیست اصلی';
      const toWlName = next.language === 'en' ? 'Main Watchlist' : 'واچ‌لیست اصلی';
      for (const wl of db.watchlists) {
        if (wl.name === fromWlName) {
          wl.name = toWlName;
        }
      }
    }
    scheduleWorkspaceSave(cleanUser);
  }
  return next;
}

// --- Audit / Owner Activity Reporting ---

export function addAuditEvent(input: {
  actorChatId?: string;
  actorName?: string;
  actorUsername?: string;
  actorRole?: TelegramRole;
  action: AuditAction;
  target?: string;
  detail?: string;
  source: 'web' | 'bot' | 'system';
}): AuditEvent {
  const ev: AuditEvent = {
    id: crypto.randomUUID(),
    actorChatId: input.actorChatId,
    actorName: input.actorName?.trim() || 'User',
    actorUsername: input.actorUsername,
    actorRole: input.actorRole,
    action: input.action,
    target: input.target?.trim() || undefined,
    detail: (input.detail ?? '').slice(0, 240),
    source: input.source,
    createdAt: new Date().toISOString(),
  };
  state.auditEvents = [ev, ...state.auditEvents].slice(0, 400);
  saveToDisk();
  return ev;
}

export function getAuditEvents(): AuditEvent[] {
  return state.auditEvents;
}

export function clearAuditEvents(): void {
  state.auditEvents = [];
  saveToDisk();
}

// --- Multi-User & Admin Access Registry (RBAC) ---

function cleanUsername(username?: string): string | undefined {
  if (!username) return undefined;
  const cleaned = username.trim().replace(/^@+/, '');
  return cleaned || undefined;
}

export function getAccessUsers(): TelegramAccessUser[] {
  return state.accessUsers;
}

export function findAccessUserByChatId(
  chatId: string,
): TelegramAccessUser | undefined {
  const trimmed = chatId.trim();
  return state.accessUsers.find(
    (u) => u.chatId === trimmed || u.id === trimmed,
  );
}

export function findAccessUserByTarget(
  target: string,
): TelegramAccessUser | undefined {
  const trimmed = target.trim();
  if (!trimmed) return undefined;
  if (trimmed.startsWith('@')) {
    const unameLower = trimmed.slice(1).toLowerCase();
    return state.accessUsers.find(
      (u) =>
        u.username?.toLowerCase() === unameLower ||
        u.id === `uname:${unameLower}`,
    );
  }
  const byId = state.accessUsers.find(
    (u) => u.id === trimmed || u.chatId === trimmed,
  );
  if (byId) return byId;
  const unameLower = trimmed.toLowerCase();
  return state.accessUsers.find(
    (u) =>
      u.username?.toLowerCase() === unameLower ||
      u.id === `uname:${unameLower}`,
  );
}

export function upsertAccessUser(input: {
  chatId?: string;
  username?: string;
  firstName?: string;
  lastName?: string;
  role: TelegramRole;
  addedBy?: string;
}): TelegramAccessUser {
  const now = new Date().toISOString();
  const chatId = input.chatId?.trim() || undefined;
  const username = cleanUsername(input.username);
  const unameLower = username?.toLowerCase();

  let existingIdx = state.accessUsers.findIndex(
    (u) =>
      (chatId && (u.chatId === chatId || u.id === chatId)) ||
      (unameLower &&
        (u.username?.toLowerCase() === unameLower ||
          u.id === `uname:${unameLower}`)),
  );

  // Deduplicate if both an id record and a uname: record exist
  if (chatId && unameLower) {
    const byChat = state.accessUsers.findIndex(
      (u) => u.chatId === chatId || u.id === chatId,
    );
    const byUname = state.accessUsers.findIndex(
      (u) => u.id === `uname:${unameLower}`,
    );
    if (byChat !== -1 && byUname !== -1 && byChat !== byUname) {
      state.accessUsers = state.accessUsers.filter((_, idx) => idx !== byUname);
      existingIdx = state.accessUsers.findIndex(
        (u) => u.chatId === chatId || u.id === chatId,
      );
    }
  }

  if (existingIdx !== -1) {
    const prev = state.accessUsers[existingIdx];
    const resolvedId = chatId || prev.chatId || prev.id;
    const updated: TelegramAccessUser = {
      ...prev,
      id: resolvedId,
      chatId: chatId || prev.chatId,
      username: username || prev.username,
      firstName: input.firstName?.trim() || prev.firstName,
      lastName: input.lastName?.trim() || prev.lastName,
      role: input.role,
      addedBy: input.addedBy || prev.addedBy,
      updatedAt: now,
    };
    state.accessUsers = [
      ...state.accessUsers.slice(0, existingIdx),
      updated,
      ...state.accessUsers.slice(existingIdx + 1),
    ];
    saveToDisk();
    return updated;
  }

  const newId = chatId || (unameLower ? `uname:${unameLower}` : `u:${Date.now()}`);
  const created: TelegramAccessUser = {
    id: newId,
    chatId,
    username,
    firstName: input.firstName?.trim() || undefined,
    lastName: input.lastName?.trim() || undefined,
    role: input.role,
    addedBy: input.addedBy,
    createdAt: now,
    updatedAt: now,
  };
  state.accessUsers = [created, ...state.accessUsers];
  saveToDisk();
  return created;
}

export function syncTelegramUserInteraction(input: {
  chatId: string;
  username?: string;
  firstName?: string;
  lastName?: string;
  defaultRoleIfNew: TelegramRole;
}): { user: TelegramAccessUser; isNewlyCreated: boolean } {
  const chatId = input.chatId.trim();
  const username = cleanUsername(input.username);
  const unameLower = username?.toLowerCase();

  const existing = state.accessUsers.find(
    (u) =>
      u.chatId === chatId ||
      u.id === chatId ||
      (unameLower &&
        (u.username?.toLowerCase() === unameLower ||
          u.id === `uname:${unameLower}`)),
  );

  if (existing) {
    const nextUsername = username || existing.username;
    const nextFirstName = input.firstName?.trim() || existing.firstName;
    const nextLastName = input.lastName?.trim() || existing.lastName;
    const nextChatId = chatId || existing.chatId;
    const resolvedId = nextChatId || existing.id;

    if (
      existing.id === resolvedId &&
      existing.chatId === nextChatId &&
      existing.username === nextUsername &&
      existing.firstName === nextFirstName &&
      existing.lastName === nextLastName
    ) {
      return { user: existing, isNewlyCreated: false };
    }

    const updated = upsertAccessUser({
      chatId,
      username: nextUsername,
      firstName: nextFirstName,
      lastName: nextLastName,
      role: existing.role,
    });
    return { user: updated, isNewlyCreated: false };
  }

  const created = upsertAccessUser({
    chatId,
    username,
    firstName: input.firstName,
    lastName: input.lastName,
    role: input.defaultRoleIfNew,
  });
  return { user: created, isNewlyCreated: true };
}

export function removeAccessUser(idOrTarget: string): boolean {
  const target = findAccessUserByTarget(idOrTarget);
  if (!target) return false;
  const before = state.accessUsers.length;
  state.accessUsers = state.accessUsers.filter((u) => u.id !== target.id);
  if (state.accessUsers.length !== before) {
    saveToDisk();
    return true;
  }
  return false;
}

export function getStoredTelegramSettings(): PersistedTelegramSettings {
  return state.telegramSettings;
}

export function updateStoredTelegramSettings(
  patch: Partial<PersistedTelegramSettings>,
): PersistedTelegramSettings {
  const next: PersistedTelegramSettings = {
    botToken:
      typeof patch.botToken === 'string'
        ? patch.botToken
        : state.telegramSettings.botToken,
    chatId:
      typeof patch.chatId === 'string'
        ? patch.chatId
        : state.telegramSettings.chatId,
    ownerChatId:
      typeof patch.ownerChatId === 'string'
        ? patch.ownerChatId
        : state.telegramSettings.ownerChatId,
    ownerClaimedAt:
      typeof patch.ownerClaimedAt === 'string'
        ? patch.ownerClaimedAt
        : state.telegramSettings.ownerClaimedAt,
    botUsername:
      typeof patch.botUsername === 'string'
        ? patch.botUsername
        : state.telegramSettings.botUsername,
    botName:
      typeof patch.botName === 'string'
        ? patch.botName
        : state.telegramSettings.botName,
    publicUrl:
      typeof patch.publicUrl === 'string'
        ? patch.publicUrl
        : state.telegramSettings.publicUrl,
    lastUpdateOffset:
      typeof patch.lastUpdateOffset === 'number' &&
      Number.isFinite(patch.lastUpdateOffset) &&
      patch.lastUpdateOffset >= 0
        ? Math.floor(patch.lastUpdateOffset)
        : state.telegramSettings.lastUpdateOffset,
  };
  state.telegramSettings = next;
  saveToDisk();
  return next;
}

// --- Crypto Portfolios Persistence ---

export function getPortfoliosState(userChatId?: string): {
  portfolios: CryptoPortfolio[];
  activePortfolioId: string;
} {
  const db = getWorkspaceDbReadOnly(userChatId);
  const portfolios = db.portfolios ?? [];
  const activePortfolioId =
    db.activePortfolioId && portfolios.some((p) => p.id === db.activePortfolioId)
      ? db.activePortfolioId
      : portfolios[0]?.id ?? '';
  return {
    portfolios,
    activePortfolioId,
  };
}

export function createPortfolio(
  input: {
    name: string;
    strategy?: PortfolioStrategy;
    holdings?: Array<{
      symbol: string;
      baseAsset?: string;
      nameFa?: string;
      nameEn?: string;
      quantity: number;
      avgBuyPrice: number;
      targetPrice?: number | null;
      stopLossPrice?: number | null;
      note?: string;
    }>;
  },
  userChatId?: string,
): {
  created: CryptoPortfolio;
  portfolios: CryptoPortfolio[];
  activePortfolioId: string;
} {
  const key = normalizeWorkspaceKey(userChatId);
  const db = getOrCreateWorkspaceDb(key);
  const existing = db.portfolios ?? [];
  const now = new Date().toISOString();
  const strategy: PortfolioStrategy = VALID_PORTFOLIO_STRATEGIES.has(
    input.strategy as PortfolioStrategy,
  )
    ? (input.strategy as PortfolioStrategy)
    : 'custom';
  const sanitizedHoldings = Array.isArray(input.holdings)
    ? input.holdings
        .map((h) =>
          sanitizePortfolioHolding({
            ...h,
            id: crypto.randomUUID(),
            addedAt: now,
            updatedAt: now,
          }),
        )
        .filter((h): h is PortfolioHolding => Boolean(h))
    : [];

  const created: CryptoPortfolio = {
    id: `pf_${crypto.randomUUID().slice(0, 8)}`,
    name: input.name.trim().slice(0, 60) || 'My Portfolio',
    strategy,
    holdings: sanitizedHoldings,
    createdAt: now,
    updatedAt: now,
  };

  db.portfolios = [created, ...existing];
  db.activePortfolioId = created.id;
  scheduleWorkspaceSave(key);
  return {
    created,
    portfolios: db.portfolios,
    activePortfolioId: created.id,
  };
}

export function setActivePortfolio(
  id: string,
  userChatId?: string,
): {
  portfolios: CryptoPortfolio[];
  activePortfolioId: string;
} | null {
  const key = normalizeWorkspaceKey(userChatId);
  const db = getOrCreateWorkspaceDb(key);
  const portfolios = db.portfolios ?? [];
  if (!portfolios.some((p) => p.id === id)) return null;
  db.activePortfolioId = id;
  scheduleWorkspaceSave(key);
  return {
    portfolios,
    activePortfolioId: id,
  };
}

export function updatePortfolio(
  id: string,
  patch: {
    name?: string;
    strategy?: PortfolioStrategy;
    holdings?: Array<Partial<PortfolioHolding>>;
  },
  userChatId?: string,
): {
  portfolio: CryptoPortfolio;
  portfolios: CryptoPortfolio[];
  activePortfolioId: string;
} | null {
  const key = normalizeWorkspaceKey(userChatId);
  const db = getOrCreateWorkspaceDb(key);
  const portfolios = db.portfolios ?? [];
  const idx = portfolios.findIndex((p) => p.id === id);
  if (idx === -1) return null;

  const target = portfolios[idx];
  const now = new Date().toISOString();
  const nextName =
    typeof patch.name === 'string' && patch.name.trim()
      ? patch.name.trim().slice(0, 60)
      : target.name;
  const nextStrategy: PortfolioStrategy =
    patch.strategy && VALID_PORTFOLIO_STRATEGIES.has(patch.strategy)
      ? patch.strategy
      : target.strategy;
  const nextHoldings = Array.isArray(patch.holdings)
    ? patch.holdings
        .map((h) => sanitizePortfolioHolding({ ...h, updatedAt: now }))
        .filter((h): h is PortfolioHolding => Boolean(h))
    : target.holdings;

  const updated: CryptoPortfolio = {
    ...target,
    name: nextName,
    strategy: nextStrategy,
    holdings: nextHoldings,
    updatedAt: now,
  };

  const nextList = portfolios.map((p, i) => (i === idx ? updated : p));
  db.portfolios = nextList;
  const activePortfolioId =
    db.activePortfolioId && nextList.some((p) => p.id === db.activePortfolioId)
      ? db.activePortfolioId
      : nextList[0]?.id ?? '';
  db.activePortfolioId = activePortfolioId;
  scheduleWorkspaceSave(key);
  return {
    portfolio: updated,
    portfolios: nextList,
    activePortfolioId,
  };
}

export function recordPortfolioSnapshot(
  portfolioId: string,
  snapshot: PortfolioHistoryPoint,
  userChatId?: string,
): PortfolioHistoryPoint[] | null {
  const key = normalizeWorkspaceKey(userChatId);
  const db = getOrCreateWorkspaceDb(key);
  const portfolios = db.portfolios ?? [];
  const idx = portfolios.findIndex((p) => p.id === portfolioId);
  if (idx === -1) return null;
  const clean = sanitizePortfolioSnapshot({ ...snapshot, isRecordedSnapshot: true });
  if (!clean) return null;

  const target = portfolios[idx];
  const existing = Array.isArray(target.snapshots) ? [...target.snapshots] : [];
  const existingDateIdx = existing.findIndex((s) => s.date === clean.date);
  let changed = false;

  if (existingDateIdx >= 0) {
    const prev = existing[existingDateIdx];
    if (
      Math.abs(prev.totalValue - clean.totalValue) > 0.01 ||
      Math.abs(prev.totalCost - clean.totalCost) > 0.01 ||
      prev.assets.length !== clean.assets.length
    ) {
      existing[existingDateIdx] = clean;
      changed = true;
    }
  } else {
    existing.push(clean);
    changed = true;
  }

  if (changed) {
    const sorted = existing
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(-180);
    const updated: CryptoPortfolio = {
      ...target,
      snapshots: sorted,
    };
    db.portfolios = portfolios.map((p, i) => (i === idx ? updated : p));
    scheduleWorkspaceSave(key);
    return sorted;
  }
  return existing;
}

export function deletePortfolio(
  id: string,
  userChatId?: string,
): {
  portfolios: CryptoPortfolio[];
  activePortfolioId: string;
} | null {
  const key = normalizeWorkspaceKey(userChatId);
  const db = getOrCreateWorkspaceDb(key);
  const portfolios = db.portfolios ?? [];
  const filtered = portfolios.filter((p) => p.id !== id);
  if (filtered.length === portfolios.length) return null;
  db.portfolios = filtered;
  db.activePortfolioId =
    db.activePortfolioId && filtered.some((p) => p.id === db.activePortfolioId)
      ? db.activePortfolioId
      : filtered[0]?.id ?? '';
  scheduleWorkspaceSave(key);
  return {
    portfolios: filtered,
    activePortfolioId: db.activePortfolioId,
  };
}

export interface AddPortfolioHoldingInput {
  symbol: string;
  baseAsset: string;
  nameFa: string;
  nameEn: string;
  quantity: number;
  avgBuyPrice: number;
  purchasedAt?: string;
  targetPrice?: number | null;
  stopLossPrice?: number | null;
  clearTargetPrice?: boolean;
  clearStopLossPrice?: boolean;
  note?: string;
  mergeExisting?: boolean;
}

function applyHoldingToPortfolio(
  portfolio: CryptoPortfolio,
  input: AddPortfolioHoldingInput,
  now: string,
): { holding: PortfolioHolding; portfolio: CryptoPortfolio } | null {
  const sanitizedTarget = input.clearTargetPrice
    ? null
    : sanitizeOptionalPrice(input.targetPrice);
  const sanitizedStopLoss = input.clearStopLossPrice
    ? null
    : sanitizeOptionalPrice(input.stopLossPrice);
  const lotDate =
    typeof input.purchasedAt === 'string' && input.purchasedAt.trim()
      ? input.purchasedAt.trim()
      : now;

  if (input.mergeExisting) {
    const existingIdx = portfolio.holdings.findIndex(
      (h) => h.symbol === input.symbol && (h.status ?? 'active') === 'active',
    );
    if (existingIdx !== -1) {
      const prev = portfolio.holdings[existingIdx];
      const prevLots = sanitizePortfolioBuyLots(
        prev.buyLots,
        prev.quantity,
        prev.avgBuyPrice,
        prev.addedAt || now,
      );
      const newLot: PortfolioBuyLot = {
        id: crypto.randomUUID(),
        quantity: input.quantity,
        buyPrice: input.avgBuyPrice,
        usdAmount: input.quantity * input.avgBuyPrice,
        purchasedAt: lotDate,
        note: input.note ? input.note.trim().slice(0, 120) : '',
      };
      const nextLots = [...prevLots, newLot].slice(-60);
      const nextQty = nextLots.reduce((acc, l) => acc + l.quantity, 0);
      const totalCost = nextLots.reduce(
        (acc, l) => acc + l.quantity * l.buyPrice,
        0,
      );
      const weightedPrice = nextQty > 0 ? totalCost / nextQty : input.avgBuyPrice;
      const nextTarget = input.clearTargetPrice
        ? null
        : sanitizedTarget !== null
          ? sanitizedTarget
          : prev.targetPrice ?? null;
      const targetChanged = nextTarget !== (prev.targetPrice ?? null);
      const merged: PortfolioHolding = {
        ...prev,
        quantity: nextQty,
        avgBuyPrice: weightedPrice,
        buyLots: nextLots,
        targetPrice: nextTarget,
        targetReachedPrice:
          targetChanged || nextTarget === null
            ? null
            : prev.targetReachedPrice ?? null,
        targetReachedAt:
          targetChanged || nextTarget === null
            ? null
            : prev.targetReachedAt ?? null,
        stopLossPrice: input.clearStopLossPrice
          ? null
          : sanitizedStopLoss !== null
            ? sanitizedStopLoss
            : prev.stopLossPrice,
        note: input.note ? input.note.trim().slice(0, 140) : prev.note,
        updatedAt: now,
      };
      return {
        holding: merged,
        portfolio: {
          ...portfolio,
          holdings: portfolio.holdings.map((h, i) =>
            i === existingIdx ? merged : h,
          ),
          updatedAt: now,
        },
      };
    }
  }

  const holding = sanitizePortfolioHolding({
    id: crypto.randomUUID(),
    symbol: input.symbol,
    baseAsset: input.baseAsset,
    nameFa: input.nameFa,
    nameEn: input.nameEn,
    quantity: input.quantity,
    avgBuyPrice: input.avgBuyPrice,
    buyLots: [
      {
        id: crypto.randomUUID(),
        quantity: input.quantity,
        buyPrice: input.avgBuyPrice,
        usdAmount: input.quantity * input.avgBuyPrice,
        purchasedAt: lotDate,
        note: input.note ? input.note.trim().slice(0, 120) : '',
      },
    ],
    targetPrice: sanitizedTarget,
    stopLossPrice: sanitizedStopLoss,
    note: input.note,
    addedAt: lotDate,
    updatedAt: now,
  });
  if (!holding) return null;

  return {
    holding,
    portfolio: {
      ...portfolio,
      holdings: [holding, ...portfolio.holdings],
      updatedAt: now,
    },
  };
}

export function addPortfolioHolding(
  portfolioId: string,
  input: AddPortfolioHoldingInput,
  userChatId?: string,
): {
  holding: PortfolioHolding;
  portfolio: CryptoPortfolio;
  portfolios: CryptoPortfolio[];
} | null {
  const key = normalizeWorkspaceKey(userChatId);
  const db = getOrCreateWorkspaceDb(key);
  const portfolios = db.portfolios ?? [];
  const idx = portfolios.findIndex((p) => p.id === portfolioId);
  if (idx === -1) return null;

  const now = new Date().toISOString();
  const applied = applyHoldingToPortfolio(portfolios[idx], input, now);
  if (!applied) return null;

  db.portfolios = portfolios.map((p, i) =>
    i === idx ? applied.portfolio : p,
  );
  scheduleWorkspaceSave(key);
  return {
    holding: applied.holding,
    portfolio: applied.portfolio,
    portfolios: db.portfolios,
  };
}

export function addPortfolioHoldingsBatch(
  portfolioId: string,
  inputs: AddPortfolioHoldingInput[],
  userChatId?: string,
): {
  holdings: PortfolioHolding[];
  portfolio: CryptoPortfolio;
  portfolios: CryptoPortfolio[];
} | null {
  const key = normalizeWorkspaceKey(userChatId);
  const db = getOrCreateWorkspaceDb(key);
  const portfolios = db.portfolios ?? [];
  const idx = portfolios.findIndex((p) => p.id === portfolioId);
  if (idx === -1) return null;

  const now = new Date().toISOString();
  let currentPortfolio = portfolios[idx];
  const savedHoldings: PortfolioHolding[] = [];

  for (const item of inputs) {
    const applied = applyHoldingToPortfolio(currentPortfolio, item, now);
    if (!applied) continue;
    currentPortfolio = applied.portfolio;
    savedHoldings.push(applied.holding);
  }

  if (savedHoldings.length === 0) return null;

  db.portfolios = portfolios.map((p, i) =>
    i === idx ? currentPortfolio : p,
  );
  scheduleWorkspaceSave(key);
  return {
    holdings: savedHoldings,
    portfolio: currentPortfolio,
    portfolios: db.portfolios,
  };
}

export function updatePortfolioHolding(
  portfolioId: string,
  holdingId: string,
  patch: {
    quantity?: number;
    avgBuyPrice?: number;
    buyLots?: PortfolioBuyLot[];
    addedAt?: string;
    targetPrice?: number | null;
    resetTarget?: boolean;
    stopLossPrice?: number | null;
    spotAlarmSound?: string;
    status?: PortfolioHoldingStatus;
    note?: string;
  },
  userChatId?: string,
): {
  holding: PortfolioHolding;
  portfolio: CryptoPortfolio;
  portfolios: CryptoPortfolio[];
} | null {
  const key = normalizeWorkspaceKey(userChatId);
  const db = getOrCreateWorkspaceDb(key);
  const portfolios = db.portfolios ?? [];
  const pIdx = portfolios.findIndex((p) => p.id === portfolioId);
  if (pIdx === -1) return null;

  const portfolio = portfolios[pIdx];
  const hIdx = portfolio.holdings.findIndex((h) => h.id === holdingId);
  if (hIdx === -1) return null;

  const current = portfolio.holdings[hIdx];
  const now = new Date().toISOString();

  let nextBuyLots = current.buyLots;
  let nextQty =
    patch.quantity !== undefined ? Number(patch.quantity) : current.quantity;
  let nextBuy =
    patch.avgBuyPrice !== undefined
      ? Number(patch.avgBuyPrice)
      : current.avgBuyPrice;
  let nextAddedAt =
    typeof patch.addedAt === 'string' && patch.addedAt.trim()
      ? patch.addedAt.trim()
      : current.addedAt || now;

  if (Array.isArray(patch.buyLots) && patch.buyLots.length > 0) {
    const cleanedLots = sanitizePortfolioBuyLots(
      patch.buyLots,
      current.quantity,
      current.avgBuyPrice,
      nextAddedAt,
    );
    if (cleanedLots.length > 0) {
      nextBuyLots = cleanedLots;
      const totalQty = cleanedLots.reduce((acc, l) => acc + l.quantity, 0);
      const totalCost = cleanedLots.reduce(
        (acc, l) => acc + l.quantity * l.buyPrice,
        0,
      );
      if (totalQty > 0) {
        nextQty = totalQty;
        nextBuy = totalCost / totalQty;
      }
      // If addedAt wasn't explicitly overridden, sync with earliest lot purchasedAt
      if (!patch.addedAt) {
        const sortedDates = cleanedLots
          .map((l) => l.purchasedAt)
          .filter(Boolean)
          .sort();
        if (sortedDates[0]) {
          nextAddedAt = sortedDates[0];
        }
      }
    }
  } else if (patch.quantity !== undefined || patch.avgBuyPrice !== undefined) {
    // If single quantity/avgBuyPrice was edited and there is only 1 lot, keep the single lot in sync
    const existingLots = sanitizePortfolioBuyLots(
      current.buyLots,
      current.quantity,
      current.avgBuyPrice,
      nextAddedAt,
    );
    if (existingLots.length <= 1 && nextQty > 0 && nextBuy >= 0) {
      nextBuyLots = [
        {
          id: existingLots[0]?.id ?? crypto.randomUUID(),
          quantity: nextQty,
          buyPrice: nextBuy,
          usdAmount: nextQty * nextBuy,
          purchasedAt: nextAddedAt,
          note: existingLots[0]?.note ?? '',
        },
      ];
    }
  }

  if (!Number.isFinite(nextQty) || nextQty <= 0) return null;
  if (!Number.isFinite(nextBuy) || nextBuy < 0) return null;

  const nextStatus: PortfolioHoldingStatus =
    patch.status === 'active'
      ? 'active'
      : patch.status === 'stopped_out'
        ? 'stopped_out'
        : current.status === 'stopped_out'
          ? 'stopped_out'
          : 'active';

  const nextTargetPrice =
    patch.targetPrice !== undefined
      ? sanitizeOptionalPrice(patch.targetPrice)
      : current.targetPrice ?? null;
  const targetPriceChanged =
    patch.targetPrice !== undefined &&
    nextTargetPrice !== (current.targetPrice ?? null);
  const shouldClearTargetHit =
    nextTargetPrice === null ||
    targetPriceChanged ||
    Boolean(patch.resetTarget) ||
    patch.status === 'active';

  const updatedHolding: PortfolioHolding = {
    ...current,
    quantity: nextQty,
    avgBuyPrice: nextBuy,
    buyLots: nextBuyLots,
    addedAt: nextAddedAt,
    targetPrice: nextTargetPrice,
    targetReachedPrice: shouldClearTargetHit
      ? null
      : current.targetReachedPrice ?? null,
    targetReachedAt: shouldClearTargetHit
      ? null
      : current.targetReachedAt ?? null,
    stopLossPrice:
      patch.stopLossPrice !== undefined
        ? sanitizeOptionalPrice(patch.stopLossPrice)
        : current.stopLossPrice,
    spotAlarmSound:
      patch.spotAlarmSound !== undefined
        ? patch.spotAlarmSound.trim().slice(0, 32) || undefined
        : current.spotAlarmSound,
    status: nextStatus,
    stoppedOutPrice: nextStatus === 'active' ? null : current.stoppedOutPrice ?? null,
    stoppedOutAt: nextStatus === 'active' ? null : current.stoppedOutAt ?? null,
    note:
      patch.note !== undefined
        ? patch.note.trim().slice(0, 140)
        : current.note,
    updatedAt: now,
  };

  const updatedPortfolio: CryptoPortfolio = {
    ...portfolio,
    holdings: portfolio.holdings.map((h, i) =>
      i === hIdx ? updatedHolding : h,
    ),
    updatedAt: now,
  };
  db.portfolios = portfolios.map((p, i) =>
    i === pIdx ? updatedPortfolio : p,
  );
  scheduleWorkspaceSave(key);
  return {
    holding: updatedHolding,
    portfolio: updatedPortfolio,
    portfolios: db.portfolios,
  };
}

export interface ActivePortfolioStopLossTarget {
  workspaceKey: string;
  portfolioId: string;
  portfolioName: string;
  holding: PortfolioHolding;
  language: AppLanguage;
}

export function listActivePortfolioStopLossHoldings(): ActivePortfolioStopLossTarget[] {
  const result: ActivePortfolioStopLossTarget[] = [];
  for (const [workspaceKey, db] of workspaceCache.entries()) {
    const portfolios = db.portfolios;
    if (!Array.isArray(portfolios) || portfolios.length === 0) continue;
    for (const pf of portfolios) {
      if (!Array.isArray(pf.holdings) || pf.holdings.length === 0) continue;
      for (const h of pf.holdings) {
        if (
          (h.status ?? 'active') === 'active' &&
          typeof h.stopLossPrice === 'number' &&
          Number.isFinite(h.stopLossPrice) &&
          h.stopLossPrice > 0
        ) {
          result.push({
            workspaceKey,
            portfolioId: pf.id,
            portfolioName: pf.name,
            holding: h,
            language: db.preferences.language,
          });
        }
      }
    }
  }
  return result;
}

export function listActivePortfolioTargetHoldings(): ActivePortfolioStopLossTarget[] {
  const result: ActivePortfolioStopLossTarget[] = [];
  for (const [workspaceKey, db] of workspaceCache.entries()) {
    const portfolios = db.portfolios;
    if (!Array.isArray(portfolios) || portfolios.length === 0) continue;
    for (const pf of portfolios) {
      if (!Array.isArray(pf.holdings) || pf.holdings.length === 0) continue;
      for (const h of pf.holdings) {
        if (
          (h.status ?? 'active') === 'active' &&
          !h.targetReachedAt &&
          typeof h.targetPrice === 'number' &&
          Number.isFinite(h.targetPrice) &&
          h.targetPrice > 0
        ) {
          result.push({
            workspaceKey,
            portfolioId: pf.id,
            portfolioName: pf.name,
            holding: h,
            language: db.preferences.language,
          });
        }
      }
    }
  }
  return result;
}

export function getPortfolioHoldingById(
  workspaceKey: string,
  portfolioId: string,
  holdingId: string,
): { portfolioName: string; holding: PortfolioHolding } | null {
  const db = workspaceCache.get(workspaceKey);
  if (!db || !Array.isArray(db.portfolios)) return null;
  const pf = db.portfolios.find((p) => p.id === portfolioId);
  if (!pf || !Array.isArray(pf.holdings)) return null;
  const h = pf.holdings.find((item) => item.id === holdingId);
  if (!h) return null;
  return { portfolioName: pf.name, holding: h };
}

export function markPortfolioHoldingStoppedOut(
  workspaceKey: string,
  portfolioId: string,
  holdingId: string,
  stoppedOutPrice: number,
  stoppedOutAt = new Date().toISOString(),
): { holding: PortfolioHolding; portfolio: CryptoPortfolio } | null {
  const db = workspaceCache.get(workspaceKey);
  if (!db || !Array.isArray(db.portfolios)) return null;
  const pIdx = db.portfolios.findIndex((p) => p.id === portfolioId);
  if (pIdx === -1) return null;
  const pf = db.portfolios[pIdx];
  const hIdx = pf.holdings.findIndex((h) => h.id === holdingId);
  if (hIdx === -1) return null;
  const current = pf.holdings[hIdx];
  if ((current.status ?? 'active') === 'stopped_out') return null;

  const updatedHolding: PortfolioHolding = {
    ...current,
    status: 'stopped_out',
    stoppedOutPrice,
    stoppedOutAt,
    updatedAt: stoppedOutAt,
  };
  const updatedPortfolio: CryptoPortfolio = {
    ...pf,
    holdings: pf.holdings.map((h, i) => (i === hIdx ? updatedHolding : h)),
    updatedAt: stoppedOutAt,
  };
  db.portfolios = portfoliosReplaceAt(db.portfolios, pIdx, updatedPortfolio);
  scheduleWorkspaceSave(workspaceKey);
  return { holding: updatedHolding, portfolio: updatedPortfolio };
}

export function markPortfolioHoldingTargetReached(
  workspaceKey: string,
  portfolioId: string,
  holdingId: string,
  reachedPrice: number,
  reachedAt = new Date().toISOString(),
): { holding: PortfolioHolding; portfolio: CryptoPortfolio } | null {
  const db = workspaceCache.get(workspaceKey);
  if (!db || !Array.isArray(db.portfolios)) return null;
  const pIdx = db.portfolios.findIndex((p) => p.id === portfolioId);
  if (pIdx === -1) return null;
  const pf = db.portfolios[pIdx];
  const hIdx = pf.holdings.findIndex((h) => h.id === holdingId);
  if (hIdx === -1) return null;
  const current = pf.holdings[hIdx];
  if ((current.status ?? 'active') !== 'active') return null;
  if (current.targetReachedAt) return null;

  const updatedHolding: PortfolioHolding = {
    ...current,
    targetReachedPrice: reachedPrice,
    targetReachedAt: reachedAt,
    updatedAt: reachedAt,
  };
  const updatedPortfolio: CryptoPortfolio = {
    ...pf,
    holdings: pf.holdings.map((h, i) => (i === hIdx ? updatedHolding : h)),
    updatedAt: reachedAt,
  };
  db.portfolios = portfoliosReplaceAt(db.portfolios, pIdx, updatedPortfolio);
  scheduleWorkspaceSave(workspaceKey);
  return { holding: updatedHolding, portfolio: updatedPortfolio };
}

function portfoliosReplaceAt(
  list: CryptoPortfolio[],
  idx: number,
  next: CryptoPortfolio,
): CryptoPortfolio[] {
  return list.map((p, i) => (i === idx ? next : p));
}

export function deletePortfolioHolding(
  portfolioId: string,
  holdingId: string,
  userChatId?: string,
): {
  portfolio: CryptoPortfolio;
  portfolios: CryptoPortfolio[];
} | null {
  const key = normalizeWorkspaceKey(userChatId);
  const db = getOrCreateWorkspaceDb(key);
  const portfolios = db.portfolios ?? [];
  const pIdx = portfolios.findIndex((p) => p.id === portfolioId);
  if (pIdx === -1) return null;

  const portfolio = portfolios[pIdx];
  const filtered = portfolio.holdings.filter((h) => h.id !== holdingId);
  if (filtered.length === portfolio.holdings.length) return null;

  const updatedPortfolio: CryptoPortfolio = {
    ...portfolio,
    holdings: filtered,
    updatedAt: new Date().toISOString(),
  };
  db.portfolios = portfolios.map((p, i) =>
    i === pIdx ? updatedPortfolio : p,
  );
  scheduleWorkspaceSave(key);
  return {
    portfolio: updatedPortfolio,
    portfolios: db.portfolios,
  };
}

// --- Trading Sessions & Trade Scenarios ---

function createDefaultSessionChecklists(
  lang: AppLanguage = DEFAULT_PREFERENCES.language,
): Record<TradingSessionId, SessionChecklistItem[]> {
  if (lang === 'en') {
    return {
      sydney: [
        { id: 'syd-1', label: 'Check weekly opening gaps & early Asia liquidity range', checked: false },
        { id: 'syd-2', label: 'Mark Previous Day High / Low (PDH / PDL)', checked: false },
      ],
      tokyo: [
        { id: 'tok-1', label: 'Map Asian High / Low levels for potential London sweeps', checked: false },
        { id: 'tok-2', label: 'Avoid impulsive entries during wide spread conditions', checked: false },
      ],
      london: [
        { id: 'lon-1', label: 'Watch for Asian High/Low liquidity sweep (London Sweep)', checked: false },
        { id: 'lon-2', label: 'Align 4H bias with 1H market structure', checked: false },
        { id: 'lon-3', label: 'Check EUR / GBP high-impact calendar releases', checked: false },
      ],
      new_york: [
        { id: 'ny-1', label: 'Track London-NY overlap & Wall Street cash open reaction', checked: false },
        { id: 'ny-2', label: 'Check US macro calendar (CPI / NFP / FOMC)', checked: false },
        { id: 'ny-3', label: 'Confirm minimum 1:2 R:R before pulling trigger', checked: false },
      ],
    };
  }
  return {
    sydney: [
      { id: 'syd-1', label: 'بررسی گپ و نقدینگی ابتدای هفته / رنج آسیا', checked: false },
      { id: 'syd-2', label: 'مشخص‌کردن سقف و کف روز قبل (PDH / PDL)', checked: false },
    ],
    tokyo: [
      { id: 'tok-1', label: 'ثبت محدوده Asian High / Asian Low برای شکار استاپ در لندن', checked: false },
      { id: 'tok-2', label: 'پرهیز از ورودهای عجولانه در اسپرد بالا', checked: false },
    ],
    london: [
      { id: 'lon-1', label: 'بررسی هانت نقدینگی سقف/کف آسیا (London Sweep)', checked: false },
      { id: 'lon-2', label: 'هم‌راستایی ساختار تایم‌فریم ۴ ساعته و ۱ ساعته', checked: false },
      { id: 'lon-3', label: 'بررسی اخبار مهم اقتصادی یورو و پوند', checked: false },
    ],
    new_york: [
      { id: 'ny-1', label: 'بررسی هم‌پوشانی لندن و نیویورک و واکنش به باز شدن وال‌استریت', checked: false },
      { id: 'ny-2', label: 'چک‌کردن تقویم داده‌های آمریکا (CPI / NFP / FOMC)', checked: false },
      { id: 'ny-3', label: 'تاییدیه ریسک به ریوارد حداقل ۱:۲ پیش از تریگر', checked: false },
    ],
  };
}

function sanitizePreOpenMinutesList(raw: unknown): number[] {
  if (!Array.isArray(raw)) return [];
  const valid = new Set<number>();
  for (const item of raw) {
    const n = Math.round(Number(item));
    if (Number.isFinite(n) && n >= 1 && n <= 180) {
      valid.add(n);
    }
  }
  return Array.from(valid).sort((a, b) => a - b).slice(0, 6);
}

function createDefaultTradingSessionsState(
  lang: AppLanguage = DEFAULT_PREFERENCES.language,
): TradingSessionsState {
  return {
    timezoneMode: 'tehran',
    includeWeekends: true,
    sessionNotes: {
      sydney: '',
      tokyo: '',
      london: '',
      new_york: '',
    },
    sessionChecklists: createDefaultSessionChecklists(lang),
    alertOnOpen: {
      sydney: false,
      tokyo: false,
      london: false,
      new_york: false,
    },
    preOpenMinutes: {
      sydney: [],
      tokyo: [],
      london: [],
      new_york: [],
    },
    updatedAt: new Date().toISOString(),
  };
}

function sanitizeTradingSessionsState(
  raw: unknown,
  lang: AppLanguage = DEFAULT_PREFERENCES.language,
): TradingSessionsState {
  const defaults = createDefaultTradingSessionsState(lang);
  if (!raw || typeof raw !== 'object') return defaults;
  const obj = raw as Partial<TradingSessionsState>;
  const timezoneMode: SessionTimezoneMode = VALID_TIMEZONE_MODES.has(
    obj.timezoneMode as SessionTimezoneMode,
  )
    ? (obj.timezoneMode as SessionTimezoneMode)
    : defaults.timezoneMode;
  const includeWeekends =
    typeof obj.includeWeekends === 'boolean'
      ? obj.includeWeekends
      : defaults.includeWeekends;

  const sessionNotes: Record<TradingSessionId, string> = { ...defaults.sessionNotes };
  const sessionChecklists: Record<TradingSessionId, SessionChecklistItem[]> = {
    ...defaults.sessionChecklists,
  };
  const alertOnOpen: Record<TradingSessionId, boolean> = { ...defaults.alertOnOpen };
  const preOpenMinutes: Record<TradingSessionId, number[]> = {
    sydney: [],
    tokyo: [],
    london: [],
    new_york: [],
  };

  for (const id of SESSION_IDS) {
    const rawNote = obj.sessionNotes?.[id];
    if (typeof rawNote === 'string') {
      sessionNotes[id] = rawNote.slice(0, 1500);
    }
    const rawList = obj.sessionChecklists?.[id];
    if (Array.isArray(rawList)) {
      sessionChecklists[id] = rawList
        .filter((item): item is SessionChecklistItem => Boolean(item) && typeof item.label === 'string')
        .map((item) => ({
          id: typeof item.id === 'string' && item.id.trim() ? item.id.trim() : crypto.randomUUID(),
          label: item.label.trim().slice(0, 180),
          checked: Boolean(item.checked),
        }))
        .filter((item) => item.label.length > 0)
        .slice(0, 30);
    }
    if (typeof obj.alertOnOpen?.[id] === 'boolean') {
      alertOnOpen[id] = obj.alertOnOpen[id];
    }
    preOpenMinutes[id] = sanitizePreOpenMinutesList(obj.preOpenMinutes?.[id]);
  }

  return {
    timezoneMode,
    includeWeekends,
    sessionNotes,
    sessionChecklists,
    alertOnOpen,
    preOpenMinutes,
    updatedAt:
      typeof obj.updatedAt === 'string' && obj.updatedAt
        ? obj.updatedAt
        : defaults.updatedAt,
  };
}

function sanitizeScenarioChecklist(raw: unknown): ScenarioConditionCheck[] {
  if (!Array.isArray(raw)) return [];
  const out: ScenarioConditionCheck[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Partial<ScenarioConditionCheck>;
    const text = typeof obj.text === 'string' ? obj.text.trim().slice(0, 180) : '';
    if (!text) continue;
    out.push({
      id: typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : crypto.randomUUID(),
      text,
      met: Boolean(obj.met),
    });
    if (out.length >= 20) break;
  }
  return out;
}

function sanitizeScenarioImage(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 1_800_000) return undefined;
  return SCENARIO_IMAGE_REGEX.test(trimmed) ? trimmed : undefined;
}

function sanitizeScenarioImages(rawImages: unknown, legacyImage: unknown): string[] {
  const out: string[] = [];
  if (Array.isArray(rawImages)) {
    for (const item of rawImages) {
      const clean = sanitizeScenarioImage(item);
      if (clean && !out.includes(clean)) out.push(clean);
      if (out.length >= 8) break;
    }
  }
  if (out.length === 0) {
    const fallback = sanitizeScenarioImage(legacyImage);
    if (fallback) out.push(fallback);
  }
  return out;
}

function sanitizeScenarioBranches(raw: unknown): ScenarioBranch[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out: ScenarioBranch[] = [];
  for (let i = 0; i < raw.length && out.length < 12; i += 1) {
    const item = raw[i];
    if (!item || typeof item !== 'object') continue;
    const obj = item as Partial<ScenarioBranch>;
    const key = String.fromCharCode(65 + out.length);
    const title =
      typeof obj.title === 'string' ? obj.title.trim().slice(0, 120) : '';
    const condition =
      typeof obj.condition === 'string' ? obj.condition.slice(0, 600) : '';
    const images = sanitizeScenarioImages(obj.images, obj.image);
    const firstImage = images[0];
    const priceLevel = sanitizeOptionalPrice(obj.priceLevel);
    out.push({
      id:
        typeof obj.id === 'string' && obj.id.trim()
          ? obj.id.trim().slice(0, 60)
          : crypto.randomUUID(),
      key,
      title,
      condition,
      ...(firstImage ? { image: firstImage } : {}),
      ...(images.length > 0 ? { images } : {}),
      ...(priceLevel !== null ? { priceLevel } : {}),
    });
  }
  return out;
}

function sanitizeTradeScenario(raw: unknown): TradeScenario | null {
  if (!raw || typeof raw !== 'object') return null;
  const item = raw as Partial<TradeScenario>;
  const rawSym =
    typeof item.symbol === 'string'
      ? item.symbol.trim().toUpperCase().replace(/[^A-Z0-9]/g, '')
      : '';
  const symbol = rawSym ? (rawSym.endsWith('USDT') ? rawSym : `${rawSym}USDT`) : 'BTCUSDT';
  const baseAsset =
    (typeof item.baseAsset === 'string'
      ? item.baseAsset.trim().toUpperCase().replace(/[^A-Z0-9]/g, '')
      : '') || symbol.slice(0, -4);
  const title =
    typeof item.title === 'string' && item.title.trim()
      ? item.title.trim().slice(0, 120)
      : `${baseAsset} Setup`;
  const timeframe: ChartInterval = VALID_ANALYSIS_TF.has(item.timeframe as ChartInterval)
    ? (item.timeframe as ChartInterval)
    : '1h';
  const sessionTag: ScenarioSessionTag = VALID_SCENARIO_SESSIONS.has(
    item.sessionTag as ScenarioSessionTag,
  )
    ? (item.sessionTag as ScenarioSessionTag)
    : 'any';
  const bias: ScenarioBias = VALID_SCENARIO_BIASES.has(item.bias as ScenarioBias)
    ? (item.bias as ScenarioBias)
    : 'bullish';
  const status: ScenarioStatus = VALID_SCENARIO_STATUSES.has(item.status as ScenarioStatus)
    ? (item.status as ScenarioStatus)
    : 'planned';
  const direction: ScenarioDirection = VALID_SCENARIO_DIRECTIONS.has(
    item.direction as ScenarioDirection,
  )
    ? (item.direction as ScenarioDirection)
    : 'long';
  const altDirection: ScenarioDirection | 'wait' =
    item.altDirection === 'long' || item.altDirection === 'short' || item.altDirection === 'wait'
      ? item.altDirection
      : 'wait';
  const planCDirection: ScenarioDirection | 'wait' =
    item.planCDirection === 'long' || item.planCDirection === 'short' || item.planCDirection === 'wait'
      ? item.planCDirection
      : 'wait';
  const executedPlan: 'none' | 'plan_a' | 'plan_b' | 'plan_c' =
    item.executedPlan === 'plan_a' ||
    item.executedPlan === 'plan_b' ||
    item.executedPlan === 'plan_c' ||
    item.executedPlan === 'none'
      ? item.executedPlan
      : 'none';
  const now = new Date().toISOString();
  const planBTitle =
    typeof item.planBTitle === 'string' && item.planBTitle.trim()
      ? item.planBTitle.trim().slice(0, 120)
      : undefined;
  const planCTitle =
    typeof item.planCTitle === 'string' && item.planCTitle.trim()
      ? item.planCTitle.trim().slice(0, 120)
      : undefined;
  const planAImage = sanitizeScenarioImage(item.planAImage);
  const planBImage = sanitizeScenarioImage(item.planBImage);
  const planCImage = sanitizeScenarioImage(item.planCImage);
  const branches = sanitizeScenarioBranches(item.branches);

  return {
    id: typeof item.id === 'string' && item.id.trim() ? item.id.trim() : crypto.randomUUID(),
    symbol,
    baseAsset,
    title,
    timeframe,
    sessionTag,
    bias,
    status,
    contextNote: typeof item.contextNote === 'string' ? item.contextNote.slice(0, 1500) : '',
    direction,
    ifCondition: typeof item.ifCondition === 'string' ? item.ifCondition.slice(0, 600) : '',
    entryPrice: sanitizeOptionalPrice(item.entryPrice),
    stopLoss: sanitizeOptionalPrice(item.stopLoss),
    takeProfit1: sanitizeOptionalPrice(item.takeProfit1),
    takeProfit2: sanitizeOptionalPrice(item.takeProfit2),
    checklist: sanitizeScenarioChecklist(item.checklist),
    invalidationPrice: sanitizeOptionalPrice(item.invalidationPrice),
    elseCondition: typeof item.elseCondition === 'string' ? item.elseCondition.slice(0, 600) : '',
    altDirection,
    altEntryPrice: sanitizeOptionalPrice(item.altEntryPrice),
    altStopLoss: sanitizeOptionalPrice(item.altStopLoss),
    altTakeProfit: sanitizeOptionalPrice(item.altTakeProfit),
    planCPrice: sanitizeOptionalPrice(item.planCPrice),
    planCDirection,
    planCCondition:
      typeof item.planCCondition === 'string' ? item.planCCondition.slice(0, 600) : '',
    ...(planBTitle ? { planBTitle } : {}),
    ...(planCTitle ? { planCTitle } : {}),
    ...(planAImage ? { planAImage } : {}),
    ...(planBImage ? { planBImage } : {}),
    ...(planCImage ? { planCImage } : {}),
    ...(branches ? { branches } : {}),
    executedPlan,
    reviewNote: typeof item.reviewNote === 'string' ? item.reviewNote.slice(0, 1000) : '',
    createdAt: typeof item.createdAt === 'string' && item.createdAt ? item.createdAt : now,
    updatedAt: typeof item.updatedAt === 'string' && item.updatedAt ? item.updatedAt : now,
  };
}

function sanitizeTradeScenarios(raw: unknown): TradeScenario[] {
  if (!Array.isArray(raw)) return [];
  const out: TradeScenario[] = [];
  for (const item of raw) {
    const clean = sanitizeTradeScenario(item);
    if (clean) out.push(clean);
    if (out.length >= 200) break;
  }
  return out;
}

export function getTradingSessionsState(userChatId?: string): TradingSessionsState {
  const key = normalizeWorkspaceKey(userChatId);
  const db = getOrCreateWorkspaceDb(key);
  if (!db.tradingSessions) {
    db.tradingSessions = createDefaultTradingSessionsState(db.preferences.language);
    scheduleWorkspaceSave(key);
  }
  return db.tradingSessions;
}

export function updateTradingSessionsState(
  patch: Partial<TradingSessionsState>,
  userChatId?: string,
): TradingSessionsState {
  const key = normalizeWorkspaceKey(userChatId);
  const db = getOrCreateWorkspaceDb(key);
  const current =
    db.tradingSessions ?? createDefaultTradingSessionsState(db.preferences.language);

  const merged: TradingSessionsState = sanitizeTradingSessionsState(
    {
      timezoneMode: patch.timezoneMode ?? current.timezoneMode,
      includeWeekends:
        typeof patch.includeWeekends === 'boolean'
          ? patch.includeWeekends
          : current.includeWeekends,
      sessionNotes: {
        ...current.sessionNotes,
        ...(patch.sessionNotes ?? {}),
      },
      sessionChecklists: {
        ...current.sessionChecklists,
        ...(patch.sessionChecklists ?? {}),
      },
      alertOnOpen: {
        ...current.alertOnOpen,
        ...(patch.alertOnOpen ?? {}),
      },
      preOpenMinutes: {
        ...current.preOpenMinutes,
        ...(patch.preOpenMinutes ?? {}),
      },
      updatedAt: new Date().toISOString(),
    },
    db.preferences.language,
  );

  db.tradingSessions = merged;
  scheduleWorkspaceSave(key);
  return merged;
}

export function listSessionAlarmWorkspaces(): Array<{
  workspaceKey: string;
  tradingSessions: TradingSessionsState;
  language: AppLanguage;
}> {
  const result: Array<{
    workspaceKey: string;
    tradingSessions: TradingSessionsState;
    language: AppLanguage;
  }> = [];

  for (const [workspaceKey, db] of workspaceCache.entries()) {
    const ts = db.tradingSessions;
    if (!ts) continue;
    const hasAny = SESSION_IDS.some(
      (id) =>
        Boolean(ts.alertOnOpen?.[id]) ||
        (ts.preOpenMinutes?.[id]?.length ?? 0) > 0,
    );
    if (!hasAny) continue;
    result.push({
      workspaceKey,
      tradingSessions: ts,
      language: db.preferences.language,
    });
  }

  // Prioritize authenticated numeric Telegram workspaces over legacy/browser workspaces
  // so cross-workspace delivery deduplication always honors the owner's primary settings.
  const rankKey = (k: string): number =>
    /^-?\d{5,20}$/.test(k) ? 0 : k === UNOWNED_BUCKET_KEY || k === 'local' ? 1 : 2;
  result.sort((a, b) => rankKey(a.workspaceKey) - rankKey(b.workspaceKey));

  return result;
}

export function hasSessionAlertFired(workspaceKey: string, fireKey: string): boolean {
  const db = workspaceCache.get(workspaceKey);
  if (!db || !Array.isArray(db.firedSessionAlerts)) return false;
  return db.firedSessionAlerts.includes(fireKey);
}

export function markSessionAlertFired(workspaceKey: string, fireKey: string): void {
  const db = workspaceCache.get(workspaceKey);
  if (!db) return;
  const list = Array.isArray(db.firedSessionAlerts) ? [...db.firedSessionAlerts] : [];
  if (list.includes(fireKey)) return;
  list.push(fireKey);
  db.firedSessionAlerts = list.slice(-80);
  scheduleWorkspaceSave(workspaceKey);
}

export function getTradeScenarios(userChatId?: string): TradeScenario[] {
  const key = normalizeWorkspaceKey(userChatId);
  const db = getOrCreateWorkspaceDb(key);
  if (!Array.isArray(db.tradeScenarios)) {
    db.tradeScenarios = [];
  }
  return db.tradeScenarios;
}

export function createTradeScenario(
  input: Partial<TradeScenario>,
  userChatId?: string,
): TradeScenario | null {
  const key = normalizeWorkspaceKey(userChatId);
  const db = getOrCreateWorkspaceDb(key);
  const now = new Date().toISOString();
  const clean = sanitizeTradeScenario({
    ...input,
    id: crypto.randomUUID(),
    createdAt: now,
    updatedAt: now,
  });
  if (!clean) return null;
  db.tradeScenarios = [clean, ...(db.tradeScenarios ?? [])].slice(0, 200);
  scheduleWorkspaceSave(key);
  return clean;
}

export function updateTradeScenario(
  id: string,
  patch: Partial<TradeScenario>,
  userChatId?: string,
): TradeScenario | null {
  const key = normalizeWorkspaceKey(userChatId);
  const db = getOrCreateWorkspaceDb(key);
  const list = db.tradeScenarios ?? [];
  const idx = list.findIndex((s) => s.id === id);
  if (idx === -1) return null;
  const current = list[idx];
  const updated = sanitizeTradeScenario({
    ...current,
    ...patch,
    id: current.id,
    createdAt: current.createdAt,
    updatedAt: new Date().toISOString(),
  });
  if (!updated) return null;
  db.tradeScenarios = list.map((s, i) => (i === idx ? updated : s));
  scheduleWorkspaceSave(key);
  return updated;
}

export function deleteTradeScenario(
  id: string,
  userChatId?: string,
): TradeScenario[] | null {
  const key = normalizeWorkspaceKey(userChatId);
  const db = getOrCreateWorkspaceDb(key);
  const list = db.tradeScenarios ?? [];
  const filtered = list.filter((s) => s.id !== id);
  if (filtered.length === list.length) return null;
  db.tradeScenarios = filtered;
  scheduleWorkspaceSave(key);
  return filtered;
}

export function normalizeScenarioChannelId(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  let val = raw.trim();
  if (!val) return '';
  val = val.replace(/^https?:\/\/(t\.me|telegram\.me)\//i, '').trim();
  val = val.split(/[/?#\s]/)[0] ?? '';
  if (!val) return '';
  if (/^-?\d{5,20}$/.test(val)) return val;
  if (val.startsWith('@')) {
    const clean = val.slice(1).replace(/[^a-zA-Z0-9_]/g, '');
    return clean.length >= 4 ? `@${clean}` : '';
  }
  const cleanUser = val.replace(/[^a-zA-Z0-9_]/g, '');
  return cleanUser.length >= 4 ? `@${cleanUser}` : '';
}

export function getScenarioChannelId(userChatId?: string): string {
  const key = normalizeWorkspaceKey(userChatId);
  const db = getWorkspaceDbReadOnly(key);
  return normalizeScenarioChannelId(db.scenarioChannelId);
}

export function setScenarioChannelId(
  rawChannelId: unknown,
  userChatId?: string,
): string {
  const key = normalizeWorkspaceKey(userChatId);
  const db = getOrCreateWorkspaceDb(key);
  const normalized = normalizeScenarioChannelId(rawChannelId);
  db.scenarioChannelId = normalized;
  scheduleWorkspaceSave(key);
  return normalized;
}

export function getTradeExcelState(
  userChatId?: string,
): UserTradeExcelState | null {
  const key = normalizeWorkspaceKey(userChatId);
  const db = getWorkspaceDbReadOnly(key);
  return db.tradeExcel ?? null;
}

export function updateTradeExcelState(
  payload: unknown,
  userChatId?: string,
): UserTradeExcelState {
  const key = normalizeWorkspaceKey(userChatId);
  const db = getOrCreateWorkspaceDb(key);
  const clean =
    sanitizeTradeExcelState(payload) ?? {
      excelMode: 'live',
      rowsByMode: { live: [], backtest: [], forward: [], prop: [] },
      settings: {},
      updatedAt: new Date().toISOString(),
    };

  // When a client falls back to a stripped payload (e.g. after 413 body limit),
  // preserve existing per-row images already saved on the server instead of wiping them.
  const preserveImages =
    Boolean(payload && typeof payload === 'object' && (payload as Record<string, unknown>).preserveExistingImages);
  if (preserveImages && db.tradeExcel?.rowsByMode) {
    const prevRbm = db.tradeExcel.rowsByMode;
    (['live', 'backtest', 'forward', 'prop'] as const).forEach((mode) => {
      const prevList = Array.isArray(prevRbm[mode]) ? prevRbm[mode] : [];
      if (prevList.length === 0) return;
      const prevImgsById = new Map<string, unknown[]>();
      for (const item of prevList) {
        if (item && typeof item === 'object') {
          const rec = item as Record<string, unknown>;
          if (typeof rec.id === 'string' && Array.isArray(rec.images) && rec.images.length > 0) {
            prevImgsById.set(rec.id, rec.images);
          }
        }
      }
      if (prevImgsById.size === 0) return;
      clean.rowsByMode[mode] = clean.rowsByMode[mode].map((item) => {
        if (!item || typeof item !== 'object') return item;
        const rec = item as Record<string, unknown>;
        const id = typeof rec.id === 'string' ? rec.id : '';
        if (id && rec.images === undefined && prevImgsById.has(id)) {
          return { ...rec, images: prevImgsById.get(id) };
        }
        return item;
      });
    });
  }

  clean.updatedAt = new Date().toISOString();
  db.tradeExcel = clean;
  scheduleWorkspaceSave(key);
  return clean;
}

export function getTradeChecklistState(
  userChatId?: string,
): UserTradeChecklistState | null {
  const key = normalizeWorkspaceKey(userChatId);
  const db = getWorkspaceDbReadOnly(key);
  return db.tradeChecklist ?? null;
}

export function updateTradeChecklistState(
  payload: unknown,
  userChatId?: string,
): UserTradeChecklistState {
  const key = normalizeWorkspaceKey(userChatId);
  const db = getOrCreateWorkspaceDb(key);
  const clean =
    sanitizeTradeChecklistState(payload) ?? {
      customLists: [],
      activeListId: 'default-trade-checklist',
      answersByList: {},
      savedEntries: [],
      calcState: {},
      updatedAt: new Date().toISOString(),
    };
  clean.updatedAt = new Date().toISOString();
  db.tradeChecklist = clean;
  scheduleWorkspaceSave(key);
  return clean;
}

function createDefaultMacroNewsAlarmsState(): MacroNewsAlarmsState {
  return {
    timezoneMode: 'tehran',
    alertOnStart: true,
    defaultPreMinutes: [10],
    globalNote: '',
    eventOverrides: {},
    updatedAt: new Date().toISOString(),
  };
}

function sanitizeMacroNewsAlarmsState(raw: unknown): MacroNewsAlarmsState {
  const defaults = createDefaultMacroNewsAlarmsState();
  if (!raw || typeof raw !== 'object') return defaults;
  const obj = raw as Partial<MacroNewsAlarmsState>;

  const timezoneMode: SessionTimezoneMode = VALID_TIMEZONE_MODES.has(
    obj.timezoneMode as SessionTimezoneMode,
  )
    ? (obj.timezoneMode as SessionTimezoneMode)
    : defaults.timezoneMode;

  const defaultPreMinutes = Array.isArray(obj.defaultPreMinutes)
    ? sanitizePreOpenMinutesList(obj.defaultPreMinutes)
    : defaults.defaultPreMinutes;

  const globalNote =
    typeof obj.globalNote === 'string' ? obj.globalNote.slice(0, 1500) : '';

  const eventOverrides: Record<string, MacroEventAlarmOverride> = {};
  if (obj.eventOverrides && typeof obj.eventOverrides === 'object' && !Array.isArray(obj.eventOverrides)) {
    const entries = Object.entries(obj.eventOverrides).slice(0, 160);
    for (const [rawKey, rawVal] of entries) {
      const evId = rawKey.trim().slice(0, 140);
      if (!evId || !rawVal || typeof rawVal !== 'object') continue;
      const ov = rawVal as MacroEventAlarmOverride;
      const cleanOv: MacroEventAlarmOverride = {};
      if (typeof ov.enabled === 'boolean') {
        cleanOv.enabled = ov.enabled;
      }
      if (Array.isArray(ov.preMinutes)) {
        cleanOv.preMinutes = sanitizePreOpenMinutesList(ov.preMinutes);
      }
      if (typeof ov.note === 'string') {
        const trimmed = ov.note.slice(0, 800);
        if (trimmed.length > 0) cleanOv.note = trimmed;
      }
      if (
        cleanOv.enabled !== undefined ||
        cleanOv.preMinutes !== undefined ||
        cleanOv.note !== undefined
      ) {
        eventOverrides[evId] = cleanOv;
      }
    }
  }

  return {
    timezoneMode,
    alertOnStart: true,
    defaultPreMinutes,
    globalNote,
    eventOverrides,
    updatedAt:
      typeof obj.updatedAt === 'string' && obj.updatedAt
        ? obj.updatedAt
        : defaults.updatedAt,
  };
}

export function getMacroNewsAlarmsState(userChatId?: string): MacroNewsAlarmsState {
  const key = normalizeWorkspaceKey(userChatId);
  const db = getWorkspaceDbReadOnly(key);
  return db.macroNewsAlarms ?? createDefaultMacroNewsAlarmsState();
}

export function updateMacroNewsAlarmsState(
  patch: Partial<MacroNewsAlarmsState> & {
    clearEventOverrideId?: string;
    patchEventOverride?: {
      eventId: string;
      override: MacroEventAlarmOverride | null;
    };
  },
  userChatId?: string,
): MacroNewsAlarmsState {
  const key = normalizeWorkspaceKey(userChatId);
  const db = getOrCreateWorkspaceDb(key);
  const current = db.macroNewsAlarms ?? createDefaultMacroNewsAlarmsState();
  const nextOverrides: Record<string, MacroEventAlarmOverride> = {
    ...current.eventOverrides,
  };

  if (typeof patch.clearEventOverrideId === 'string' && patch.clearEventOverrideId.trim()) {
    delete nextOverrides[patch.clearEventOverrideId.trim().slice(0, 140)];
  }

  if (patch.eventOverrides && typeof patch.eventOverrides === 'object') {
    for (const [evId, ov] of Object.entries(patch.eventOverrides)) {
      if (!evId.trim() || !ov || typeof ov !== 'object') continue;
      nextOverrides[evId.trim().slice(0, 140)] = {
        ...nextOverrides[evId.trim().slice(0, 140)],
        ...ov,
      };
    }
  }

  if (patch.patchEventOverride && typeof patch.patchEventOverride.eventId === 'string') {
    const evId = patch.patchEventOverride.eventId.trim().slice(0, 140);
    if (evId) {
      if (patch.patchEventOverride.override === null) {
        delete nextOverrides[evId];
      } else {
        const mergedOv: MacroEventAlarmOverride = {
          ...(nextOverrides[evId] ?? {}),
          ...patch.patchEventOverride.override,
        };
        if (
          typeof mergedOv.note === 'string' &&
          mergedOv.note.trim().length === 0
        ) {
          delete mergedOv.note;
        }
        nextOverrides[evId] = mergedOv;
      }
    }
  }

  const merged = sanitizeMacroNewsAlarmsState({
    timezoneMode: patch.timezoneMode ?? current.timezoneMode,
    alertOnStart: true,
    defaultPreMinutes:
      patch.defaultPreMinutes !== undefined
        ? patch.defaultPreMinutes
        : current.defaultPreMinutes,
    globalNote:
      patch.globalNote !== undefined ? patch.globalNote : current.globalNote,
    eventOverrides: nextOverrides,
    updatedAt: new Date().toISOString(),
  });

  db.macroNewsAlarms = merged;
  scheduleWorkspaceSave(key);
  return merged;
}

export function listMacroAlarmWorkspaces(): Array<{
  workspaceKey: string;
  macroNewsAlarms: MacroNewsAlarmsState;
  language: AppLanguage;
}> {
  const primaryOwnerId = getPrimaryOwnerChatIdFromStore();
  if (
    primaryOwnerId &&
    /^-?\d{5,20}$/.test(primaryOwnerId) &&
    !workspaceCache.has(primaryOwnerId)
  ) {
    getOrCreateWorkspaceDb(primaryOwnerId);
  }

  const result: Array<{
    workspaceKey: string;
    macroNewsAlarms: MacroNewsAlarmsState;
    language: AppLanguage;
  }> = [];

  for (const [workspaceKey, db] of workspaceCache.entries()) {
    if (workspaceKey === '__unowned__' && !db.macroNewsAlarms) {
      continue;
    }
    const state = db.macroNewsAlarms ?? createDefaultMacroNewsAlarmsState();
    result.push({
      workspaceKey,
      macroNewsAlarms: state,
      language: db.preferences.language,
    });
  }

  const rankKey = (k: string): number =>
    /^-?\d{5,20}$/.test(k) ? 0 : k === UNOWNED_BUCKET_KEY || k === 'local' ? 1 : 2;
  result.sort((a, b) => rankKey(a.workspaceKey) - rankKey(b.workspaceKey));

  return result;
}

export function hasMacroAlertFired(workspaceKey: string, fireKey: string): boolean {
  const db = workspaceCache.get(workspaceKey);
  if (!db || !Array.isArray(db.firedMacroAlerts)) return false;
  return db.firedMacroAlerts.includes(fireKey);
}

export function markMacroAlertFired(workspaceKey: string, fireKey: string): void {
  const db = workspaceCache.get(workspaceKey);
  if (!db) return;
  const list = Array.isArray(db.firedMacroAlerts) ? [...db.firedMacroAlerts] : [];
  if (list.includes(fireKey)) return;
  list.push(fireKey);
  db.firedMacroAlerts = list.slice(-150);
  scheduleWorkspaceSave(workspaceKey);
}



