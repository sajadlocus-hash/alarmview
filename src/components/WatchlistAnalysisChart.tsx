import {
  createChart,
  ColorType,
  CrosshairMode,
  HistogramSeries,
  LineSeries,
  LineStyle,
  PriceScaleMode,
  AreaSeries,
  CandlestickSeries,
  type AutoscaleInfo,
  type IChartApi,
  type IPriceLine,
  type ISeriesApi,
  type LineWidth,
  type Logical,
  type Time,
} from 'lightweight-charts';
import {
  Activity,
  AlarmClock,
  BarChart2,
  BarChart3,
  Bell,
  CandlestickChart,
  Check,
  ChevronDown,
  Clock,
  Eye,
  EyeOff,
  Plus,
  Redo2,
  RefreshCw,
  RotateCcw,
  Search,
  Settings,
  SlidersHorizontal,
  TrendingUp,
  Undo2,
  X,
} from 'lucide-react';
import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  computeMovingAverageForBars,
  computeTradingViewRsi,
} from '../../shared/indicators';
import type {
  AppLanguage,
  AppTheme,
  CandleBar,
  ChartDrawingPoint,
  ChartDrawingTool,
  ChartInterval,
  MaIndicatorConfig,
  MaType,
  MarketTicker,
  PriceAlarm,
  PriceSourceType,
  RsiIndicatorConfig,
  WatchlistAsset,
  WatchlistChartDrawing,
} from '../../shared/types';
import {
  logicalIndexToTime,
  timeToLogicalIndex,
  type ScreenPoint,
} from '../lib/chartDrawingMath';
import {
  formatBaseVolume,
  formatCountdown,
  formatPrice,
  getCandleRemainingSeconds,
  getIntervalSeconds,
  getPricePrecision,
} from '../lib/format';
import { getTranslations } from '../lib/i18n';
import { buildScopedStorageKey } from '../lib/scopedStorage';
import { RsiBandPrimitive } from '../lib/rsiBandPrimitive';
import AlarmDirectionCapsule, {
  type AlarmDirectionFilter,
} from './AlarmDirectionCapsule';
import CoinBadge from './CoinBadge';
import WatchlistDrawingLayer from './WatchlistDrawingLayer';

const ALL_TIMEFRAMES: ChartInterval[] = [
  '1m',
  '5m',
  '15m',
  '30m',
  '1h',
  '4h',
  '1d',
  '1w',
  '1M',
];

const MA_COLORS = [
  '#F59E0B',
  '#3B82F6',
  '#EC4899',
  '#10B981',
  '#A855F7',
  '#06B6D4',
  '#F97316',
  '#FFFFFF',
];

const MA_TYPES: MaType[] = ['SMA', 'EMA', 'WMA', 'RMA'];
const PRICE_SOURCES: PriceSourceType[] = [
  'close',
  'open',
  'high',
  'low',
  'hl2',
  'hlc3',
  'ohlc4',
];

const MA_CONFIGS_KEY = 'alarmview_watchlist_ma_configs_v1';
const RSI_CONFIG_KEY = 'alarmview_watchlist_rsi_config_v2';
const LEGACY_RSI_CONFIG_V1_KEY = 'alarmview_watchlist_rsi_config_v1';
const SHOW_VOLUME_KEY = 'alarmview_watchlist_show_volume_v1';
const SHOW_ALARM_LINES_KEY = 'alarmview_watchlist_show_alarm_lines_v1';

const DEFAULT_RSI_CONFIG: RsiIndicatorConfig = {
  enabled: false,
  visible: true,
  length: 14,
  source: 'close',
  maType: 'none',
  maLength: 14,
  overbought: 70,
  oversold: 30,
  color: '#7E57C2',
  maColor: '#F59E0B',
  overboughtColor: '#4CAF50',
  oversoldColor: '#F23645',
  lineWidth: 2,
};

function createDefaultMaConfig(
  index: number,
  enabled = true,
  length = 7,
  type: MaType = 'SMA',
): MaIndicatorConfig {
  return {
    id: `ma-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    enabled,
    visible: true,
    type,
    length,
    source: 'close',
    offset: 0,
    color: MA_COLORS[index % MA_COLORS.length],
    lineWidth: 2,
  };
}

function loadInitialMaConfigs(userScopeKey?: string): MaIndicatorConfig[] {
  try {
    const raw = window.localStorage.getItem(
      buildScopedStorageKey(MA_CONFIGS_KEY, userScopeKey),
    );
    if (raw) {
      const parsed = JSON.parse(raw) as MaIndicatorConfig[];
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed.map((c, idx) => ({
          id: typeof c.id === 'string' && c.id ? c.id : `ma-init-${idx}`,
          enabled: typeof c.enabled === 'boolean' ? c.enabled : true,
          visible: typeof c.visible === 'boolean' ? c.visible : true,
          type: MA_TYPES.includes(c.type) ? c.type : 'SMA',
          length:
            typeof c.length === 'number' && Number.isFinite(c.length)
              ? Math.max(1, Math.min(500, Math.round(c.length)))
              : 7,
          source: PRICE_SOURCES.includes(c.source) ? c.source : 'close',
          offset:
            typeof c.offset === 'number' && Number.isFinite(c.offset)
              ? Math.max(-50, Math.min(50, Math.round(c.offset)))
              : 0,
          color: typeof c.color === 'string' && c.color ? c.color : MA_COLORS[idx % MA_COLORS.length],
          lineWidth:
            typeof c.lineWidth === 'number' && c.lineWidth >= 1 && c.lineWidth <= 4
              ? Math.round(c.lineWidth)
              : 2,
        }));
      }
    }
    const legacySma7 =
      window.localStorage.getItem(
        buildScopedStorageKey('alarmview_watchlist_chart_sma7', userScopeKey),
      ) === '1';
    return [
      {
        id: 'ma-default-1',
        enabled: legacySma7,
        visible: true,
        type: 'SMA',
        length: 7,
        source: 'close',
        offset: 0,
        color: '#F59E0B',
        lineWidth: 2,
      },
    ];
  } catch {
    return [
      {
        id: 'ma-default-1',
        enabled: false,
        visible: true,
        type: 'SMA',
        length: 7,
        source: 'close',
        offset: 0,
        color: '#F59E0B',
        lineWidth: 2,
      },
    ];
  }
}

function loadInitialRsiConfig(userScopeKey?: string): RsiIndicatorConfig {
  try {
    const rawV2 = window.localStorage.getItem(
      buildScopedStorageKey(RSI_CONFIG_KEY, userScopeKey),
    );
    if (rawV2) {
      const parsed = JSON.parse(rawV2) as Partial<RsiIndicatorConfig>;
      return {
        ...DEFAULT_RSI_CONFIG,
        ...parsed,
        enabled:
          typeof parsed.enabled === 'boolean' ? parsed.enabled : false,
        visible: typeof parsed.visible === 'boolean' ? parsed.visible : true,
        length:
          typeof parsed.length === 'number' && Number.isFinite(parsed.length)
            ? Math.max(1, Math.min(200, Math.round(parsed.length)))
            : 14,
        source:
          parsed.source && PRICE_SOURCES.includes(parsed.source)
            ? parsed.source
            : 'close',
        maType:
          parsed.maType === 'none' ||
          (parsed.maType && MA_TYPES.includes(parsed.maType))
            ? parsed.maType
            : 'none',
        maLength:
          typeof parsed.maLength === 'number' && Number.isFinite(parsed.maLength)
            ? Math.max(1, Math.min(100, Math.round(parsed.maLength)))
            : 14,
        overbought:
          typeof parsed.overbought === 'number' && Number.isFinite(parsed.overbought)
            ? Math.max(51, Math.min(99, Math.round(parsed.overbought)))
            : 70,
        oversold:
          typeof parsed.oversold === 'number' && Number.isFinite(parsed.oversold)
            ? Math.max(1, Math.min(49, Math.round(parsed.oversold)))
            : 30,
        lineWidth:
          typeof parsed.lineWidth === 'number' &&
          parsed.lineWidth >= 1 &&
          parsed.lineWidth <= 4
            ? Math.round(parsed.lineWidth)
            : 2,
      };
    }
    const rawV1 = window.localStorage.getItem(
      buildScopedStorageKey(LEGACY_RSI_CONFIG_V1_KEY, userScopeKey),
    );
    if (rawV1) {
      const parsed = JSON.parse(rawV1) as Partial<RsiIndicatorConfig>;
      return {
        ...DEFAULT_RSI_CONFIG,
        enabled:
          typeof parsed.enabled === 'boolean' ? parsed.enabled : false,
        visible: typeof parsed.visible === 'boolean' ? parsed.visible : true,
        length:
          typeof parsed.length === 'number' && Number.isFinite(parsed.length)
            ? Math.max(1, Math.min(200, Math.round(parsed.length)))
            : 14,
        source:
          parsed.source && PRICE_SOURCES.includes(parsed.source)
            ? parsed.source
            : 'close',
        overbought:
          typeof parsed.overbought === 'number' && Number.isFinite(parsed.overbought)
            ? Math.max(51, Math.min(99, Math.round(parsed.overbought)))
            : 70,
        oversold:
          typeof parsed.oversold === 'number' && Number.isFinite(parsed.oversold)
            ? Math.max(1, Math.min(49, Math.round(parsed.oversold)))
            : 30,
        lineWidth:
          typeof parsed.lineWidth === 'number' &&
          parsed.lineWidth >= 1 &&
          parsed.lineWidth <= 4
            ? Math.round(parsed.lineWidth)
            : 2,
      };
    }
    const legacyRsi =
      window.localStorage.getItem(
        buildScopedStorageKey('alarmview_watchlist_chart_rsi', userScopeKey),
      ) === '1';
    return { ...DEFAULT_RSI_CONFIG, enabled: legacyRsi };
  } catch {
    return DEFAULT_RSI_CONFIG;
  }
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '').trim();
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) {
      return `rgba(${r}, ${g}, ${b}, ${alpha})`;
    }
  }
  if (clean.length === 6) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) {
      return `rgba(${r}, ${g}, ${b}, ${alpha})`;
    }
  }
  return `rgba(126, 87, 194, ${alpha})`;
}

interface SymbolSearchItem {
  symbol: string;
  baseAsset: string;
  nameFa: string;
  nameEn: string;
  inWatchlist?: boolean;
}

interface WatchlistAnalysisChartProps {
  asset: WatchlistAsset | null;
  ticker?: MarketTicker;
  tickers: MarketTicker[];
  alarms: PriceAlarm[];
  watchlistSymbols: Set<string>;
  interval: ChartInterval;
  lang: AppLanguage;
  theme: AppTheme;
  userScopeKey?: string;
  authHeaders: (extra?: Record<string, string>) => Record<string, string>;
  onSelectInterval: (tf: ChartInterval) => void;
  onSelectCoinFromChart: (asset: WatchlistAsset) => void;
  onAddSymbol: (symbol: string) => Promise<{ ok: boolean; error?: string }>;
}

interface OhlcReadout {
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  isBull: boolean;
}

interface LastPriceCoord {
  y: number;
  isBull: boolean;
}

type EditingIndicatorTarget =
  | { kind: 'ma'; id: string }
  | { kind: 'rsi' }
  | null;

function getChartPalette(theme: AppTheme) {
  if (theme === 'light') {
    return {
      bg: '#FFFFFF',
      textColor: '#475569',
      borderColor: '#E2E8F0',
      vertCrosshair: '#94A3B8',
      vertLabelBg: '#0F172A',
    };
  }
  return {
    bg: '#000000',
    textColor: '#94A3B8',
    borderColor: '#1B1F2A',
    vertCrosshair: '#475569',
    vertLabelBg: '#111827',
  };
}

function WatchlistAnalysisChart({
  asset,
  ticker,
  tickers,
  alarms,
  watchlistSymbols,
  interval,
  lang,
  theme,
  userScopeKey,
  authHeaders,
  onSelectInterval,
  onSelectCoinFromChart,
  onAddSymbol,
}: WatchlistAnalysisChartProps) {
  const drawingsStorageKey = `alarmview_watchlist_drawings_v1_${userScopeKey || 'ws_guest'}`;
  const maStorageKey = buildScopedStorageKey(MA_CONFIGS_KEY, userScopeKey);
  const rsiStorageKey = buildScopedStorageKey(RSI_CONFIG_KEY, userScopeKey);
  const showVolumeStorageKey = buildScopedStorageKey(SHOW_VOLUME_KEY, userScopeKey);
  const showAlarmLinesStorageKey = buildScopedStorageKey(SHOW_ALARM_LINES_KEY, userScopeKey);
  const logScaleStorageKey = buildScopedStorageKey(
    'alarmview_watchlist_chart_log_scale',
    userScopeKey,
  );
  const authHeadersRef = useRef(authHeaders);
  authHeadersRef.current = authHeaders;

  const t = getTranslations(lang);
  const wa = t.watchlistAnalysis;
  const themeRef = useRef<AppTheme>(theme);
  themeRef.current = theme;

  const [chartType, setChartType] = useState<'candles' | 'area'>('candles');
  const [showVolume, setShowVolume] = useState<boolean>(() => {
    try {
      const stored = window.localStorage.getItem(showVolumeStorageKey);
      return stored === null ? true : stored === '1';
    } catch {
      return true;
    }
  });
  const [isLogScale, setIsLogScale] = useState<boolean>(() => {
    try {
      const stored = window.localStorage.getItem(logScaleStorageKey);
      return stored === null ? true : stored === '1';
    } catch {
      return true;
    }
  });
  const [isAutoScale, setIsAutoScale] = useState<boolean>(true);
  const [showAlarmLines, setShowAlarmLines] = useState<boolean>(() => {
    try {
      const stored = window.localStorage.getItem(showAlarmLinesStorageKey);
      return stored === null ? true : stored === '1';
    } catch {
      return true;
    }
  });

  // TradingView-standard configurable MA & RSI indicator states
  const [maConfigs, setMaConfigs] = useState<MaIndicatorConfig[]>(() =>
    loadInitialMaConfigs(userScopeKey),
  );
  const [rsiConfig, setRsiConfig] = useState<RsiIndicatorConfig>(() =>
    loadInitialRsiConfig(userScopeKey),
  );

  useEffect(() => {
    try {
      window.localStorage.setItem(maStorageKey, JSON.stringify(maConfigs));
    } catch {
      // Ignore quota errors
    }
  }, [maConfigs, maStorageKey]);

  useEffect(() => {
    try {
      window.localStorage.setItem(rsiStorageKey, JSON.stringify(rsiConfig));
    } catch {
      // Ignore quota errors
    }
  }, [rsiConfig, rsiStorageKey]);

  useEffect(() => {
    try {
      window.localStorage.setItem(showVolumeStorageKey, showVolume ? '1' : '0');
    } catch {
      // Ignore
    }
  }, [showVolume, showVolumeStorageKey]);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        showAlarmLinesStorageKey,
        showAlarmLines ? '1' : '0',
      );
    } catch {
      // Ignore
    }
  }, [showAlarmLines, showAlarmLinesStorageKey]);

  const isLogScaleRef = useRef(isLogScale);
  isLogScaleRef.current = isLogScale;
  const isAutoScaleRef = useRef(isAutoScale);
  isAutoScaleRef.current = isAutoScale;

  // Top toolbar popovers & modals
  const [tfMenuOpen, setTfMenuOpen] = useState<boolean>(false);
  const [tfMenuPos, setTfMenuPos] = useState<{ top: number; left: number } | null>(null);
  const tfMenuRef = useRef<HTMLDivElement | null>(null);
  const tfBtnRef = useRef<HTMLButtonElement | null>(null);
  const tfPopoverRef = useRef<HTMLDivElement | null>(null);
  const [chartEpoch, setChartEpoch] = useState<number>(0);

  const [symbolModalOpen, setSymbolModalOpen] = useState<boolean>(false);
  const [symbolSearchQuery, setSymbolSearchQuery] = useState<string>('');
  const [symbolResults, setSymbolResults] = useState<SymbolSearchItem[]>([]);
  const [symbolSearching, setSymbolSearching] = useState<boolean>(false);
  const [addingSymbolFromModal, setAddingSymbolFromModal] = useState<
    string | null
  >(null);

  const [indicatorsModalOpen, setIndicatorsModalOpen] =
    useState<boolean>(false);
  const [indicatorsSearchQuery, setIndicatorsSearchQuery] =
    useState<string>('');
  const [editingIndicator, setEditingIndicator] =
    useState<EditingIndicatorTarget>(null);
  const [settingsTab, setSettingsTab] = useState<'inputs' | 'style'>('inputs');

  const [alertsModalOpen, setAlertsModalOpen] = useState<boolean>(false);
  const [alertsTab, setAlertsTab] = useState<'all' | 'current' | 'triggered'>(
    'all',
  );
  const [alertsDirFilter, setAlertsDirFilter] =
    useState<AlarmDirectionFilter>('all');

  const [bars, setBars] = useState<CandleBar[]>([]);
  const [chartSource, setChartSource] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [hoverOhlc, setHoverOhlc] = useState<OhlcReadout | null>(null);
  const [hoveredTime, setHoveredTime] = useState<number | null>(null);

  const [priceScaleWidth, setPriceScaleWidth] = useState<number>(64);
  const [chartWidth, setChartWidth] = useState<number>(720);
  const [chartHeight, setChartHeight] = useState<number>(540);
  const [pane0Height, setPane0Height] = useState<number>(512);
  const pane0HeightRef = useRef<number>(512);
  pane0HeightRef.current = pane0Height;
  const [renderTick, setRenderTick] = useState<number>(0);
  const [lastPriceCoord, setLastPriceCoord] = useState<LastPriceCoord | null>(
    null,
  );

  // Interactive Watchlist Chart Drawing State (persisted per symbol)
  const [activeDrawingTool, setActiveDrawingTool] =
    useState<ChartDrawingTool>('cursor');
  const [drawingsBySymbol, setDrawingsBySymbol] = useState<
    Record<string, WatchlistChartDrawing[]>
  >(() => {
    try {
      const raw = window.localStorage.getItem(drawingsStorageKey);
      if (!raw) return {};
      const parsed = JSON.parse(raw) as Record<string, WatchlistChartDrawing[]>;
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  });
  const undoStackRef = useRef<Record<string, WatchlistChartDrawing[][]>>({});
  const redoStackRef = useRef<Record<string, WatchlistChartDrawing[][]>>({});
  const [historyVersion, setHistoryVersion] = useState<number>(0);
  const saveDrawingsTimersRef = useRef<Map<string, number>>(new Map());
  const dirtyDrawingsSymbolsRef = useRef<Set<string>>(new Set());

  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const mainSeriesRef = useRef<ISeriesApi<'Candlestick' | 'Area'> | null>(null);
  const volumeSeriesRef = useRef<ISeriesApi<'Histogram'> | null>(null);
  const maSeriesMapRef = useRef<Map<string, ISeriesApi<'Line'>>>(new Map());
  const rsiSeriesRef = useRef<ISeriesApi<'Line'> | null>(null);
  const rsiMaSeriesRef = useRef<ISeriesApi<'Line'> | null>(null);
  const alarmPriceLinesRef = useRef<IPriceLine[]>([]);

  const abortRef = useRef<AbortController | null>(null);
  const reqSeqRef = useRef<number>(0);
  const fittedKeyRef = useRef<string>('');
  const syncRafRef = useRef<number | null>(null);
  const lastOhlcKeyRef = useRef<string>('');
  const lastHoverTimeRef = useRef<number | null>(null);

  const symbol = asset?.symbol ?? '';
  const hasAsset = Boolean(asset);
  const symbolRef = useRef<string>(symbol);
  symbolRef.current = symbol;

  const tickerMap = useMemo(() => {
    const map = new Map<string, MarketTicker>();
    for (const tk of tickers) map.set(tk.symbol, tk);
    return map;
  }, [tickers]);

  const effectiveTicker = ticker ?? (symbol ? tickerMap.get(symbol) : undefined);
  const effectiveTickerPriceRef = useRef<number | undefined>(
    effectiveTicker?.price,
  );
  effectiveTickerPriceRef.current = effectiveTicker?.price;

  const lastKlinesFetchedAtRef = useRef<number>(0);
  const lastAppliedSeriesSigRef = useRef<string>('');

  // Normalize, deduplicate, sort bars, and reflect fresh live ticker close on the tail candle
  const normalizedBars = useMemo<CandleBar[]>(() => {
    if (!Array.isArray(bars) || bars.length === 0) return [];
    const byTime = new Map<number, CandleBar>();
    for (const raw of bars) {
      if (
        !raw ||
        !Number.isFinite(raw.time) ||
        !Number.isFinite(raw.open) ||
        !Number.isFinite(raw.high) ||
        !Number.isFinite(raw.low) ||
        !Number.isFinite(raw.close) ||
        raw.open <= 0 ||
        raw.high <= 0 ||
        raw.low <= 0 ||
        raw.close <= 0
      ) {
        continue;
      }
      const high = Math.max(raw.high, raw.open, raw.close);
      const low = Math.min(raw.low, raw.open, raw.close);
      const volume =
        Number.isFinite(raw.volume) && raw.volume >= 0 ? raw.volume : 0;
      byTime.set(raw.time, {
        time: raw.time,
        open: raw.open,
        high,
        low,
        close: raw.close,
        volume,
      });
    }
    const sorted = Array.from(byTime.values()).sort((a, b) => a.time - b.time);
    if (
      sorted.length > 0 &&
      effectiveTicker &&
      effectiveTicker.symbol === symbol &&
      Number.isFinite(effectiveTicker.price) &&
      effectiveTicker.price > 0
    ) {
      const tickerTs = effectiveTicker.updatedAt
        ? Date.parse(effectiveTicker.updatedAt)
        : NaN;
      const tickerIsFresh =
        !Number.isFinite(tickerTs) ||
        lastKlinesFetchedAtRef.current === 0 ||
        tickerTs >= lastKlinesFetchedAtRef.current - 5000;
      if (tickerIsFresh) {
        const tail = sorted[sorted.length - 1];
        sorted[sorted.length - 1] = {
          ...tail,
          close: effectiveTicker.price,
          high: Math.max(tail.high, effectiveTicker.price),
          low: Math.min(tail.low, effectiveTicker.price),
        };
      }
    }
    return sorted;
  }, [bars, symbol, effectiveTicker]);

  const normalizedBarsRef = useRef(normalizedBars);
  normalizedBarsRef.current = normalizedBars;

  const lastBar =
    normalizedBars.length > 0
      ? normalizedBars[normalizedBars.length - 1]
      : null;
  const lastBarRef = useRef<CandleBar | null>(lastBar);
  lastBarRef.current = lastBar;

  const barsByTime = useMemo(() => {
    const map = new Map<number, CandleBar>();
    for (const b of normalizedBars) map.set(b.time, b);
    return map;
  }, [normalizedBars]);
  const barsByTimeRef = useRef(barsByTime);
  barsByTimeRef.current = barsByTime;

  // Compute all enabled MA series values using TradingView math
  const maComputedMap = useMemo(() => {
    const out = new Map<
      string,
      {
        values: Array<number | null>;
        byTime: Map<number, number>;
        latest: number | null;
      }
    >();
    for (const cfg of maConfigs) {
      if (!cfg.enabled) continue;
      const values = computeMovingAverageForBars(normalizedBars, {
        type: cfg.type,
        length: cfg.length,
        source: cfg.source,
        offset: cfg.offset,
      });
      const byTime = new Map<number, number>();
      let latest: number | null = null;
      for (let i = 0; i < normalizedBars.length; i += 1) {
        const val = values[i];
        if (val !== null && Number.isFinite(val)) {
          byTime.set(normalizedBars[i].time, val);
          latest = val;
        }
      }
      out.set(cfg.id, { values, byTime, latest });
    }
    return out;
  }, [maConfigs, normalizedBars]);

  // Compute TradingView RSI + RSI MA smoothing line
  const rsiComputed = useMemo(() => {
    if (!rsiConfig.enabled) {
      return {
        rsiPts: [] as Array<{ time: Time; value: number }>,
        rsiMaPts: [] as Array<{ time: Time; value: number }>,
        rsiByTime: new Map<number, number>(),
        rsiMaByTime: new Map<number, number>(),
        latestRsi: null as number | null,
        latestRsiMa: null as number | null,
      };
    }
    const { rsi, rsiMa } = computeTradingViewRsi(normalizedBars, {
      length: rsiConfig.length,
      source: rsiConfig.source,
      maType: rsiConfig.maType,
      maLength: rsiConfig.maLength,
    });
    const rsiPts: Array<{ time: Time; value: number }> = [];
    const rsiMaPts: Array<{ time: Time; value: number }> = [];
    const rsiByTime = new Map<number, number>();
    const rsiMaByTime = new Map<number, number>();
    let latestRsi: number | null = null;
    let latestRsiMa: number | null = null;

    for (let i = 0; i < normalizedBars.length; i += 1) {
      const tSec = normalizedBars[i].time;
      const rv = rsi[i];
      if (rv !== null && Number.isFinite(rv)) {
        rsiPts.push({ time: tSec as Time, value: rv });
        rsiByTime.set(tSec, rv);
        latestRsi = rv;
      }
      const mv = rsiMa[i];
      if (mv !== null && Number.isFinite(mv)) {
        rsiMaPts.push({ time: tSec as Time, value: mv });
        rsiMaByTime.set(tSec, mv);
        latestRsiMa = mv;
      }
    }
    return { rsiPts, rsiMaPts, rsiByTime, rsiMaByTime, latestRsi, latestRsiMa };
  }, [normalizedBars, rsiConfig]);

  const maComputedMapRef = useRef(maComputedMap);
  maComputedMapRef.current = maComputedMap;
  const rsiComputedRef = useRef(rsiComputed);
  rsiComputedRef.current = rsiComputed;

  const displayRsi =
    hoveredTime !== null
      ? rsiComputed.rsiByTime.get(hoveredTime) ?? null
      : rsiComputed.latestRsi;
  const displayRsiMa =
    hoveredTime !== null
      ? rsiComputed.rsiMaByTime.get(hoveredTime) ?? null
      : rsiComputed.latestRsiMa;

  const [remainingSec, setRemainingSec] = useState<number>(() =>
    getCandleRemainingSeconds(interval, lastBar?.time),
  );
  const countdownText = formatCountdown(remainingSec);

  // Alarms summaries for the top-bar Alerts pill & modal
  const activeAlarms = useMemo(
    () => alarms.filter((a) => a.status === 'active'),
    [alarms],
  );
  const triggeredAlarms = useMemo(
    () => alarms.filter((a) => a.status === 'triggered'),
    [alarms],
  );
  const currentCoinAlarms = useMemo(
    () => (symbol ? alarms.filter((a) => a.symbol === symbol) : []),
    [alarms, symbol],
  );
  const currentCoinActiveAlarms = useMemo(
    () => activeAlarms.filter((a) => a.symbol === symbol),
    [activeAlarms, symbol],
  );

  // Group active alarms by coin so user immediately sees "رو چیا الارم دارم"
  const activeCoinsSummary = useMemo(() => {
    const map = new Map<
      string,
      { symbol: string; baseAsset: string; count: number }
    >();
    for (const al of activeAlarms) {
      const prev = map.get(al.symbol);
      if (prev) {
        prev.count += 1;
      } else {
        map.set(al.symbol, {
          symbol: al.symbol,
          baseAsset: al.baseAsset,
          count: 1,
        });
      }
    }
    return Array.from(map.values());
  }, [activeAlarms]);

  // Close timeframe dropdown on outside click, Escape, scroll, or resize
  useEffect(() => {
    if (!tfMenuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (
        tfMenuRef.current?.contains(target) ||
        tfPopoverRef.current?.contains(target)
      ) {
        return;
      }
      setTfMenuOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setTfMenuOpen(false);
    };
    const onViewportChange = () => setTfMenuOpen(false);
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', onViewportChange);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', onViewportChange);
    };
  }, [tfMenuOpen]);

  // Live symbol search query via /api/market/search
  useEffect(() => {
    if (!symbolModalOpen) return;
    const controller = new AbortController();
    const q = symbolSearchQuery.trim();
    const timer = window.setTimeout(async () => {
      setSymbolSearching(true);
      try {
        const res = await fetch(
          `/api/market/search?q=${encodeURIComponent(q)}&limit=35`,
          {
            signal: controller.signal,
            headers: authHeaders(),
          },
        );
        if (!res.ok) throw new Error('Search failed');
        const data = (await res.json()) as { results?: SymbolSearchItem[] };
        setSymbolResults(Array.isArray(data.results) ? data.results : []);
      } catch (err) {
        if ((err as { name?: string })?.name !== 'AbortError') {
          setSymbolResults([]);
        }
      } finally {
        setSymbolSearching(false);
      }
    }, q ? 140 : 0);

    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [authHeaders, symbolModalOpen, symbolSearchQuery]);

  // Global Escape handler for top-bar modals
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (editingIndicator) {
        setEditingIndicator(null);
      } else if (symbolModalOpen) {
        setSymbolModalOpen(false);
      } else if (indicatorsModalOpen) {
        setIndicatorsModalOpen(false);
      } else if (alertsModalOpen) {
        setAlertsModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    alertsModalOpen,
    editingIndicator,
    indicatorsModalOpen,
    symbolModalOpen,
  ]);

  // Fetch klines independently for Watchlist Analysis chart
  const fetchKlines = useCallback(
    async (
      sym: string,
      tf: ChartInterval,
      showSpinner: boolean,
      fresh = false,
    ) => {
      if (!sym) return;
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      const seq = ++reqSeqRef.current;

      if (showSpinner) {
        setLoading(true);
        setError(null);
      }

      try {
        const res = await fetch(
          `/api/market/klines?symbol=${encodeURIComponent(sym)}&interval=${encodeURIComponent(tf)}${fresh ? '&fresh=1' : ''}`,
          {
            cache: 'no-store',
            signal: controller.signal,
            headers: authHeaders(),
          },
        );
        if (!res.ok) {
          const data = (await res.json().catch(() => ({}))) as {
            error?: string;
          };
          throw new Error(data.error || t.chart.chartFetchFailed);
        }
        const data = (await res.json()) as {
          bars?: CandleBar[];
          source?: string;
        };
        if (seq !== reqSeqRef.current) return;
        lastKlinesFetchedAtRef.current = Date.now();
        setBars(Array.isArray(data.bars) ? data.bars : []);
        setChartSource(data.source ?? '');
        setError(null);
      } catch (err) {
        if ((err as { name?: string })?.name === 'AbortError') return;
        if (seq !== reqSeqRef.current) return;
        if (showSpinner) {
          setError(
            err instanceof Error ? err.message : t.chart.chartFetchFailed,
          );
        }
      } finally {
        if (seq === reqSeqRef.current && showSpinner) {
          setLoading(false);
        }
      }
    },
    [authHeaders, t.chart.chartFetchFailed],
  );

  // Immediately reset stale bars & hover readouts when symbol changes
  useEffect(() => {
    lastKlinesFetchedAtRef.current = 0;
    setBars([]);
    setChartSource('');
    setHoverOhlc(null);
    setHoveredTime(null);
    lastOhlcKeyRef.current = '';
    lastHoverTimeRef.current = null;
    fittedKeyRef.current = '';
  }, [symbol]);

  useEffect(() => {
    if (!symbol) {
      setBars([]);
      return;
    }
    setHoverOhlc(null);
    setHoveredTime(null);
    lastOhlcKeyRef.current = '';
    lastHoverTimeRef.current = null;
    void fetchKlines(symbol, interval, true, true);
    const refreshMs = interval === '1m' || interval === '5m' ? 4000 : 10000;
    const timer = window.setInterval(() => {
      if (document.hidden) return;
      void fetchKlines(symbol, interval, false, true);
    }, refreshMs);

    const handleVisibility = () => {
      if (!document.hidden) {
        void fetchKlines(symbol, interval, false, true);
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      abortRef.current?.abort();
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [fetchKlines, interval, symbol]);

  // Live 1s candle close countdown timer with automatic bar refresh at candle rollover
  const fetchKlinesRef = useRef(fetchKlines);
  fetchKlinesRef.current = fetchKlines;
  const intervalRef = useRef(interval);
  intervalRef.current = interval;

  useEffect(() => {
    setRemainingSec(getCandleRemainingSeconds(interval, lastBar?.time));
    const step = getIntervalSeconds(interval);
    let prevRemaining = getCandleRemainingSeconds(interval, lastBar?.time);

    const timer = window.setInterval(() => {
      const next = getCandleRemainingSeconds(interval, lastBarRef.current?.time);
      const rolloverThreshold = interval === '1M' ? 27 * 86400 : step - 3;
      if (prevRemaining <= 2 && next >= rolloverThreshold && symbolRef.current) {
        void fetchKlinesRef.current(
          symbolRef.current,
          intervalRef.current,
          false,
          true,
        );
      }
      prevRemaining = next;
      setRemainingSec(next);
    }, 1000);

    return () => window.clearInterval(timer);
  }, [interval, lastBar?.time]);

  // Persist drawings locally immediately + hydrate/sync cleanly with workspace backend
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch('/api/watchlist/drawings', {
          headers: authHeadersRef.current(),
        });
        if (!res.ok) return;
        const data = (await res.json()) as {
          drawings?: Record<string, WatchlistChartDrawing[]>;
        };
        if (cancelled || !data.drawings || typeof data.drawings !== 'object') {
          return;
        }
        setDrawingsBySymbol((prev) => {
          const merged = { ...prev };
          let changed = false;
          for (const [sym, srvList] of Object.entries(data.drawings ?? {})) {
            if (dirtyDrawingsSymbolsRef.current.has(sym)) continue;
            if (!merged[sym] || merged[sym].length === 0) {
              merged[sym] = srvList;
              changed = true;
            }
          }
          if (changed) {
            try {
              window.localStorage.setItem(
                drawingsStorageKey,
                JSON.stringify(merged),
              );
            } catch {
              // Ignore storage quota errors
            }
          }
          return changed ? merged : prev;
        });
        } catch {
          // Offline / local fallback already loaded
        }
    })();
    return () => {
      cancelled = true;
    };
  }, [drawingsStorageKey]);

  const pushDrawingSync = useCallback(
    (sym: string, list: WatchlistChartDrawing[]) => {
      if (!sym) return;
      dirtyDrawingsSymbolsRef.current.add(sym);
      const existing = saveDrawingsTimersRef.current.get(sym);
      if (existing !== undefined) {
        window.clearTimeout(existing);
      }
      const timerId = window.setTimeout(() => {
        saveDrawingsTimersRef.current.delete(sym);
        void fetch(`/api/watchlist/drawings/${encodeURIComponent(sym)}`, {
          method: 'PUT',
          headers: authHeadersRef.current({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({ drawings: list }),
        }).catch(() => {
          // Persisted in localStorage regardless
        });
      }, 350);
      saveDrawingsTimersRef.current.set(sym, timerId);
    },
    [],
  );

  const handleChangeDrawings = useCallback(
    (next: WatchlistChartDrawing[], recordUndo = true) => {
      if (!symbol) return;
      setDrawingsBySymbol((prev) => {
        const current = prev[symbol] ?? [];
        if (recordUndo) {
          const stack = undoStackRef.current[symbol] ?? [];
          undoStackRef.current[symbol] = [...stack.slice(-29), current];
          redoStackRef.current[symbol] = [];
          setHistoryVersion((v) => v + 1);
        }
        const updated = { ...prev };
        if (next.length > 0) {
          updated[symbol] = next;
        } else {
          delete updated[symbol];
        }
        try {
          window.localStorage.setItem(
            drawingsStorageKey,
            JSON.stringify(updated),
          );
        } catch {
          // Ignore storage errors
        }
        return updated;
      });
      pushDrawingSync(symbol, next);
    },
    [drawingsStorageKey, pushDrawingSync, symbol],
  );

  const handleUndoDrawing = useCallback(() => {
    if (!symbol) return;
    const stack = undoStackRef.current[symbol];
    if (!stack || stack.length === 0) return;
    const previous = stack[stack.length - 1];
    undoStackRef.current[symbol] = stack.slice(0, -1);

    setDrawingsBySymbol((prev) => {
      const current = prev[symbol] ?? [];
      const redoStack = redoStackRef.current[symbol] ?? [];
      redoStackRef.current[symbol] = [...redoStack.slice(-29), current];
      setHistoryVersion((v) => v + 1);

      const updated = { ...prev };
      if (previous.length > 0) {
        updated[symbol] = previous;
      } else {
        delete updated[symbol];
      }
      try {
        window.localStorage.setItem(
          drawingsStorageKey,
          JSON.stringify(updated),
        );
      } catch {
        // Ignore storage errors
      }
      return updated;
    });
    pushDrawingSync(symbol, previous);
  }, [drawingsStorageKey, pushDrawingSync, symbol]);

  const handleRedoDrawing = useCallback(() => {
    if (!symbol) return;
    const redoStack = redoStackRef.current[symbol];
    if (!redoStack || redoStack.length === 0) return;
    const nextState = redoStack[redoStack.length - 1];
    redoStackRef.current[symbol] = redoStack.slice(0, -1);

    setDrawingsBySymbol((prev) => {
      const current = prev[symbol] ?? [];
      const undoStack = undoStackRef.current[symbol] ?? [];
      undoStackRef.current[symbol] = [...undoStack.slice(-29), current];
      setHistoryVersion((v) => v + 1);

      const updated = { ...prev };
      if (nextState.length > 0) {
        updated[symbol] = nextState;
      } else {
        delete updated[symbol];
      }
      try {
        window.localStorage.setItem(
          drawingsStorageKey,
          JSON.stringify(updated),
        );
      } catch {
        // Ignore storage errors
      }
      return updated;
    });
    pushDrawingSync(symbol, nextState);
  }, [drawingsStorageKey, pushDrawingSync, symbol]);

  const currentDrawings = useMemo(
    () => (symbol ? drawingsBySymbol[symbol] ?? [] : []),
    [drawingsBySymbol, symbol],
  );
  const canUndoDrawings = Boolean(
    symbol &&
      (undoStackRef.current[symbol]?.length ?? 0) > 0 &&
      historyVersion >= 0,
  );
  const canRedoDrawings = Boolean(
    symbol &&
      (redoStackRef.current[symbol]?.length ?? 0) > 0 &&
      historyVersion >= 0,
  );

  const toScreenCoord = useCallback((pt: ChartDrawingPoint): ScreenPoint | null => {
    const chart = chartRef.current;
    const series = mainSeriesRef.current;
    const b = normalizedBarsRef.current;
    if (!chart || !series || b.length === 0) return null;
    const logical = timeToLogicalIndex(b, pt.time, intervalRef.current);
    if (logical === null) return null;
    const x = chart.timeScale().logicalToCoordinate(logical as Logical);
    const y = series.priceToCoordinate(pt.price);
    if (x === null || y === null || !Number.isFinite(x) || !Number.isFinite(y)) {
      return null;
    }
    return { x: Number(x), y: Number(y) };
  }, []);

  const toDataCoord = useCallback(
    (x: number, y: number): ChartDrawingPoint | null => {
      const chart = chartRef.current;
      const series = mainSeriesRef.current;
      const b = normalizedBarsRef.current;
      if (!chart || !series || b.length === 0) return null;
      const rawLogical = chart.timeScale().coordinateToLogical(x);
      const rawPrice = series.coordinateToPrice(y);
      if (
        rawLogical === null ||
        rawPrice === null ||
        !Number.isFinite(rawLogical) ||
        !Number.isFinite(rawPrice) ||
        rawPrice <= 0
      ) {
        return null;
      }
      const tSec = logicalIndexToTime(b, Number(rawLogical), intervalRef.current);
      if (tSec === null) return null;
      return { time: tSec, price: Number(rawPrice) };
    },
    [],
  );

  const syncOverlayCoords = useCallback(() => {
    const chart = chartRef.current;
    const series = mainSeriesRef.current;
    const container = containerRef.current;
    if (!chart || !series || !container) return;

    const rightScale = chart.priceScale('right');
    const psWidth = rightScale.width();
    if (psWidth > 0) {
      setPriceScaleWidth((prev) =>
        Math.abs(prev - psWidth) >= 1 ? psWidth : prev,
      );
    }
    const actualAuto = rightScale.options().autoScale;
    setIsAutoScale((prev) => (prev === actualAuto ? prev : actualAuto));

    const width = container.clientWidth || 720;
    const height = container.clientHeight || 540;
    const rawPane0H = chart.paneSize(0).height;
    const nextPane0H =
      rawPane0H > 0 ? Math.min(height, rawPane0H) : Math.max(140, height - 28);
    setChartWidth((prev) => (prev === width ? prev : width));
    setChartHeight((prev) => (prev === height ? prev : height));
    setPane0Height((prev) =>
      Math.abs(prev - nextPane0H) < 1 ? prev : nextPane0H,
    );
    setRenderTick((tick) => (tick + 1) % 100000);

    const latest = lastBarRef.current;
    if (latest) {
      const ly = series.priceToCoordinate(latest.close);
      if (ly !== null && Number.isFinite(ly)) {
        const yNum = Number(ly);
        const isBull = latest.close >= latest.open;
        setLastPriceCoord((prev) => {
          if (prev && prev.isBull === isBull && Math.abs(prev.y - yNum) < 0.5) {
            return prev;
          }
          return { y: yNum, isBull };
        });
      } else {
        setLastPriceCoord((prev) => (prev === null ? prev : null));
      }
    } else {
      setLastPriceCoord((prev) => (prev === null ? prev : null));
    }
  }, []);

  const scheduleSyncCoords = useCallback(() => {
    if (syncRafRef.current !== null) return;
    syncRafRef.current = window.requestAnimationFrame(() => {
      syncRafRef.current = null;
      syncOverlayCoords();
    });
  }, [syncOverlayCoords]);

  // Mount chart instance whenever container becomes available (handles initial null asset)
  useEffect(() => {
    if (!hasAsset) return;
    const el = containerRef.current;
    if (!el) return;

    let isDisposed = false;
    const pal = getChartPalette(themeRef.current);
    const chart = createChart(el, {
      layout: {
        background: { type: ColorType.Solid, color: pal.bg },
        textColor: pal.textColor,
        fontFamily: "'JetBrains Mono', monospace",
        fontSize: 11,
      },
      localization: {
        locale: lang === 'en' ? 'en-US' : 'fa-IR',
      },
      grid: {
        vertLines: { visible: false },
        horzLines: { visible: false },
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: {
          color: pal.vertCrosshair,
          width: 1,
          style: LineStyle.Dashed,
          labelBackgroundColor: pal.vertLabelBg,
        },
        horzLine: {
          color: '#2962FF',
          width: 1,
          style: LineStyle.Dashed,
          labelBackgroundColor: '#2962FF',
        },
      },
      rightPriceScale: {
        borderColor: pal.borderColor,
        mode: isLogScaleRef.current
          ? PriceScaleMode.Logarithmic
          : PriceScaleMode.Normal,
        autoScale: isAutoScaleRef.current,
        scaleMargins: { top: 0.08, bottom: 0.25 },
      },
      timeScale: {
        borderColor: pal.borderColor,
        timeVisible: true,
        secondsVisible: false,
        rightOffset: 10,
      },
      width: Math.max(el.clientWidth || 0, 300),
      height: Math.max(el.clientHeight || 0, 420),
      handleScroll: true,
      handleScale: true,
    });

    chartRef.current = chart;
    setChartEpoch((n) => n + 1);
    const initH = Math.max(el.clientHeight || 0, 420);
    setChartHeight(initH);
    setPane0Height(Math.max(140, initH - 28));

    const handleRangeChange = () => {
      if (isDisposed || chartRef.current !== chart) return;
      scheduleSyncCoords();
    };
    chart.timeScale().subscribeVisibleLogicalRangeChange(handleRangeChange);

    // Crosshair hover OHLCV + indicator time tracking
    chart.subscribeCrosshairMove((param) => {
      if (isDisposed || chartRef.current !== chart) return;
      const nextTime = typeof param.time === 'number' ? param.time : null;
      if (nextTime !== lastHoverTimeRef.current) {
        lastHoverTimeRef.current = nextTime;
        setHoveredTime(nextTime);
      }

      if (nextTime === null) {
        if (lastOhlcKeyRef.current !== '') {
          lastOhlcKeyRef.current = '';
          setHoverOhlc(null);
        }
        return;
      }
      const b = barsByTimeRef.current.get(nextTime);
      if (!b) {
        if (lastOhlcKeyRef.current !== '') {
          lastOhlcKeyRef.current = '';
          setHoverOhlc(null);
        }
        return;
      }
      const key = `${b.open}|${b.high}|${b.low}|${b.close}|${b.volume}`;
      if (key !== lastOhlcKeyRef.current) {
        lastOhlcKeyRef.current = key;
        setHoverOhlc({
          open: b.open,
          high: b.high,
          low: b.low,
          close: b.close,
          volume: b.volume,
          isBull: b.close >= b.open,
        });
      }
    });

    const ro = new ResizeObserver((entries) => {
      if (isDisposed || chartRef.current !== chart) return;
      const entry = entries[0];
      if (!entry) return;
      const { width, height } = entry.contentRect;
      if (width > 0 && height > 0) {
        try {
          chart.applyOptions({
            width: Math.floor(width),
            height: Math.floor(height),
          });
          setChartWidth(Math.floor(width));
          setChartHeight(Math.floor(height));
          const p0H = chart.paneSize(0).height;
          if (p0H > 0) {
            setPane0Height(Math.min(Math.floor(height), p0H));
          }
          scheduleSyncCoords();
        } catch {
          // Ignore resize after chart disposal
        }
      }
    });
    ro.observe(el);

    let pointerPressed = false;
    const onElPointerDown = () => {
      pointerPressed = true;
    };
    const onWindowPointerUp = () => {
      if (pointerPressed) {
        pointerPressed = false;
        if (!isDisposed && chartRef.current === chart) {
          scheduleSyncCoords();
        }
      }
    };
    const onElPointerMove = () => {
      if (pointerPressed && !isDisposed && chartRef.current === chart) {
        scheduleSyncCoords();
      }
    };
    const onElWheel = () => {
      if (!isDisposed && chartRef.current === chart) {
        scheduleSyncCoords();
      }
    };
    el.addEventListener('pointerdown', onElPointerDown, {
      capture: true,
      passive: true,
    });
    el.addEventListener('pointermove', onElPointerMove, {
      capture: true,
      passive: true,
    });
    el.addEventListener('wheel', onElWheel, { capture: true, passive: true });
    window.addEventListener('pointerup', onWindowPointerUp, {
      capture: true,
      passive: true,
    });

    return () => {
      isDisposed = true;
      if (syncRafRef.current !== null) {
        window.cancelAnimationFrame(syncRafRef.current);
        syncRafRef.current = null;
      }
      el.removeEventListener('pointerdown', onElPointerDown, { capture: true });
      el.removeEventListener('pointermove', onElPointerMove, { capture: true });
      el.removeEventListener('wheel', onElWheel, { capture: true });
      window.removeEventListener('pointerup', onWindowPointerUp, {
        capture: true,
      });
      ro.disconnect();
      maSeriesMapRef.current.clear();
      rsiMaSeriesRef.current = null;
      rsiSeriesRef.current = null;
      alarmPriceLinesRef.current = [];
      mainSeriesRef.current = null;
      volumeSeriesRef.current = null;
      chartRef.current = null;
      try {
        chart.timeScale().unsubscribeVisibleLogicalRangeChange(handleRangeChange);
      } catch {
        // Ignore
      }
      try {
        chart.remove();
      } catch {
        // Ignore
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasAsset]);

  // Update theme & locale colors reactively
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;
    const pal = getChartPalette(theme);
    chart.applyOptions({
      layout: {
        background: { type: ColorType.Solid, color: pal.bg },
        textColor: pal.textColor,
      },
      localization: {
        locale: lang === 'en' ? 'en-US' : 'fa-IR',
      },
      crosshair: {
        vertLine: {
          color: pal.vertCrosshair,
          labelBackgroundColor: pal.vertLabelBg,
        },
      },
      rightPriceScale: {
        borderColor: pal.borderColor,
      },
      timeScale: {
        borderColor: pal.borderColor,
      },
    });
    if (chart.panes().length > 1) {
      chart.priceScale('right', 1).applyOptions({
        borderColor: pal.borderColor,
      });
    }
  }, [theme, lang, chartEpoch]);

  // Sync intraday time visibility on interval changes
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;
    const intraday =
      interval !== '1d' && interval !== '1w' && interval !== '1M';
    chart.applyOptions({
      timeScale: {
        timeVisible: intraday,
      },
    });
  }, [interval, chartEpoch]);

  // Rebuild main & volume series when chartType or showVolume changes
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;

    for (const s of maSeriesMapRef.current.values()) {
      try {
        chart.removeSeries(s);
      } catch {
        // Ignore
      }
    }
    maSeriesMapRef.current.clear();

    if (rsiMaSeriesRef.current) {
      try {
        chart.removeSeries(rsiMaSeriesRef.current);
      } catch {
        // Ignore
      }
      rsiMaSeriesRef.current = null;
    }
    if (rsiSeriesRef.current) {
      try {
        chart.removeSeries(rsiSeriesRef.current);
      } catch {
        // Ignore
      }
      rsiSeriesRef.current = null;
      try {
        if (chart.panes().length > 1) {
          chart.removePane(1);
        }
      } catch {
        // Ignore
      }
    }
    alarmPriceLinesRef.current = [];
    if (mainSeriesRef.current) {
      try {
        chart.removeSeries(mainSeriesRef.current);
      } catch {
        // Ignore
      }
      mainSeriesRef.current = null;
    }
    if (volumeSeriesRef.current) {
      try {
        chart.removeSeries(volumeSeriesRef.current);
      } catch {
        // Ignore
      }
      volumeSeriesRef.current = null;
    }
    fittedKeyRef.current = '';

    const refClose =
      normalizedBarsRef.current[normalizedBarsRef.current.length - 1]?.close ??
      effectiveTicker?.price ??
      1;
    const { precision, minMove } = getPricePrecision(refClose);

    chart.priceScale('right').applyOptions({
      mode: isLogScaleRef.current
        ? PriceScaleMode.Logarithmic
        : PriceScaleMode.Normal,
      autoScale: isAutoScaleRef.current,
      scaleMargins: { top: 0.08, bottom: showVolume ? 0.25 : 0.12 },
    });

    if (chartType === 'candles') {
      mainSeriesRef.current = chart.addSeries(CandlestickSeries, {
        upColor: '#089981',
        downColor: '#F23645',
        borderUpColor: '#089981',
        borderDownColor: '#F23645',
        wickUpColor: '#089981',
        wickDownColor: '#F23645',
        priceFormat: { type: 'price', precision, minMove },
      });
    } else {
      mainSeriesRef.current = chart.addSeries(AreaSeries, {
        lineColor: '#2962FF',
        topColor: 'rgba(41, 98, 255, 0.30)',
        bottomColor: 'rgba(41, 98, 255, 0.02)',
        lineWidth: 2,
        priceFormat: { type: 'price', precision, minMove },
      });
    }

    if (showVolume) {
      const volSeries = chart.addSeries(HistogramSeries, {
        priceFormat: { type: 'volume' },
        priceScaleId: 'volume',
        lastValueVisible: false,
        priceLineVisible: false,
      });
      chart.priceScale('volume', 0).applyOptions({
        scaleMargins: { top: 0.80, bottom: 0 },
      });
      volumeSeriesRef.current = volSeries;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chartType, showVolume, chartEpoch]);

  // Dynamic Multiple Moving Average overlays on Pane 0
  const maStructureKey = useMemo(
    () =>
      maConfigs
        .map(
          (c) =>
            `${c.id}|${c.enabled ? 1 : 0}|${c.visible ? 1 : 0}|${c.type}|${c.length}|${c.color}|${c.lineWidth}`,
        )
        .join(';'),
    [maConfigs],
  );

  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;

    for (const s of maSeriesMapRef.current.values()) {
      try {
        chart.removeSeries(s);
      } catch {
        // Ignore
      }
    }
    maSeriesMapRef.current.clear();

    const refBars = normalizedBarsRef.current;
    const refClose =
      refBars.length > 0
        ? refBars[refBars.length - 1].close
        : effectiveTickerPriceRef.current ?? 1;
    const priceFmt = { type: 'price' as const, ...getPricePrecision(refClose) };

    for (const cfg of maConfigs) {
      if (!cfg.enabled || !cfg.visible) continue;
      const lineSeries = chart.addSeries(
        LineSeries,
        {
          color: cfg.color,
          lineWidth: Math.max(1, Math.min(4, cfg.lineWidth)) as LineWidth,
          crosshairMarkerVisible: true,
          crosshairMarkerRadius: 3,
          lastValueVisible: true,
          priceLineVisible: false,
          title: `${cfg.type} ${cfg.length}`,
          priceFormat: priceFmt,
        },
        0,
      );
      maSeriesMapRef.current.set(cfg.id, lineSeries);

      const computed = maComputedMapRef.current.get(cfg.id);
      if (computed) {
        const pts: Array<{ time: Time; value: number }> = [];
        for (let i = 0; i < refBars.length; i += 1) {
          const val = computed.values[i];
          if (val !== null && Number.isFinite(val)) {
            pts.push({ time: refBars[i].time as Time, value: val });
          }
        }
        lineSeries.setData(pts);
      }
    }

    const currentMap = maSeriesMapRef.current;
    return () => {
      if (chartRef.current !== chart) return;
      for (const [id, s] of Array.from(currentMap.entries())) {
        try {
          chart.removeSeries(s);
        } catch {
          // Ignore
        }
        currentMap.delete(id);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [maStructureKey, chartType, showVolume, chartEpoch]);

  // Independent RSI Pane 1 with TradingView purple line + soft 30..70 channel + optional RSI MA line (no green/red fills)
  const rsiStructureKey = `${rsiConfig.enabled ? 1 : 0}|${rsiConfig.visible ? 1 : 0}|${rsiConfig.length}|${rsiConfig.maLength}|${rsiConfig.overbought}|${rsiConfig.oversold}|${rsiConfig.color}|${rsiConfig.maColor}|${rsiConfig.lineWidth}|${rsiConfig.maType}`;

  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;

    if (rsiMaSeriesRef.current) {
      try {
        chart.removeSeries(rsiMaSeriesRef.current);
      } catch {
        // Ignore
      }
      rsiMaSeriesRef.current = null;
    }
    if (rsiSeriesRef.current) {
      try {
        chart.removeSeries(rsiSeriesRef.current);
      } catch {
        // Ignore
      }
      rsiSeriesRef.current = null;
      try {
        if (chart.panes().length > 1) {
          chart.removePane(1);
        }
      } catch {
        // Ignore
      }
    }

    if (!rsiConfig.enabled || !rsiConfig.visible) {
      try {
        chart.priceScale('right', 0).applyOptions({
          scaleMargins: {
            top: 0.08,
            bottom: showVolume ? 0.25 : 0.12,
          },
        });
        if (showVolume) {
          chart.priceScale('volume', 0).applyOptions({
            scaleMargins: {
              top: 0.80,
              bottom: 0,
            },
          });
        }
      } catch {
        // Ignore
      }
      scheduleSyncCoords();
      return;
    }

    const ob = rsiConfig.overbought;
    const os = rsiConfig.oversold;
    const lw = Math.max(1, Math.min(4, rsiConfig.lineWidth)) as LineWidth;

    const rsiAutoscale = (original: () => AutoscaleInfo | null) => {
      const res = original();
      const rMin = res?.priceRange?.minValue ?? os;
      const rMax = res?.priceRange?.maxValue ?? ob;
      return {
        priceRange: {
          minValue: Math.min(Math.max(0, os - 10), rMin),
          maxValue: Math.max(Math.min(100, ob + 10), rMax),
        },
      };
    };

    const computed = rsiComputedRef.current;

    // Clean TradingView purple RSI curve with soft 30..70 channel and no green/red zone fills
    const rsiSeries = chart.addSeries(
      LineSeries,
      {
        color: rsiConfig.color,
        lineWidth: lw,
        crosshairMarkerVisible: true,
        crosshairMarkerRadius: 3,
        lastValueVisible: true,
        priceLineVisible: false,
        title: '',
        priceFormat: {
          type: 'price',
          precision: 2,
          minMove: 0.01,
        },
        autoscaleInfoProvider: rsiAutoscale,
      },
      1,
    );

    const bandPrimitive = new RsiBandPrimitive(
      ob,
      os,
      themeRef.current === 'dark'
        ? hexToRgba(rsiConfig.color, 0.11)
        : hexToRgba(rsiConfig.color, 0.08),
    );
    rsiSeries.attachPrimitive(bandPrimitive);

    rsiSeries.createPriceLine({
      price: ob,
      color: 'rgba(120, 123, 134, 0.55)',
      lineWidth: 1,
      lineStyle: LineStyle.Dashed,
      axisLabelVisible: false,
      title: '',
    });
    rsiSeries.createPriceLine({
      price: 50,
      color: 'rgba(120, 123, 134, 0.35)',
      lineWidth: 1,
      lineStyle: LineStyle.Dashed,
      axisLabelVisible: false,
      title: '',
    });
    rsiSeries.createPriceLine({
      price: os,
      color: 'rgba(120, 123, 134, 0.55)',
      lineWidth: 1,
      lineStyle: LineStyle.Dashed,
      axisLabelVisible: false,
      title: '',
    });

    let rsiMaSeries: ISeriesApi<'Line'> | null = null;
    if (rsiConfig.maType !== 'none') {
      rsiMaSeries = chart.addSeries(
        LineSeries,
        {
          color: rsiConfig.maColor,
          lineWidth: 1,
          crosshairMarkerVisible: false,
          lastValueVisible: false,
          priceLineVisible: false,
          title: `${rsiConfig.maType} ${rsiConfig.maLength}`,
          priceFormat: {
            type: 'price',
            precision: 2,
            minMove: 0.01,
          },
          autoscaleInfoProvider: rsiAutoscale,
        },
        1,
      );
      rsiMaSeriesRef.current = rsiMaSeries;
    }

    const panes = chart.panes();
    if (panes.length >= 2) {
      panes[0].setStretchFactor(3.2);
      panes[1].setStretchFactor(1);
    }

    chart.priceScale('right', 0).applyOptions({
      scaleMargins: {
        top: 0.06,
        bottom: showVolume ? 0.28 : 0.10,
      },
    });
    if (showVolume) {
      chart.priceScale('volume', 0).applyOptions({
        scaleMargins: {
          top: 0.76,
          bottom: 0.01,
        },
      });
    }

    const pal = getChartPalette(themeRef.current);
    chart.priceScale('right', 1).applyOptions({
      borderColor: pal.borderColor,
      scaleMargins: { top: 0.12, bottom: 0.12 },
    });

    rsiSeriesRef.current = rsiSeries;

    rsiSeries.setData(computed.rsiPts);
    if (rsiMaSeries) {
      rsiMaSeries.setData(computed.rsiMaPts);
    }

    scheduleSyncCoords();
    const rafId = window.requestAnimationFrame(() => scheduleSyncCoords());

    return () => {
      window.cancelAnimationFrame(rafId);
      if (chartRef.current !== chart) return;
      if (rsiMaSeries && rsiMaSeriesRef.current === rsiMaSeries) {
        try {
          chart.removeSeries(rsiMaSeries);
        } catch {
          // Ignore
        }
        rsiMaSeriesRef.current = null;
      }
      if (rsiSeriesRef.current === rsiSeries) {
        try {
          chart.removeSeries(rsiSeries);
        } catch {
          // Ignore
        }
        rsiSeriesRef.current = null;
        try {
          if (chart.panes().length > 1) {
            chart.removePane(1);
          }
        } catch {
          // Ignore
        }
      }
      scheduleSyncCoords();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rsiStructureKey, chartType, showVolume, chartEpoch, scheduleSyncCoords]);

  // Sync active alarm lines on Pane 0 when toggled on
  useEffect(() => {
    const mainSeries = mainSeriesRef.current;
    if (!mainSeries) return;

    for (const pl of alarmPriceLinesRef.current) {
      try {
        mainSeries.removePriceLine(pl);
      } catch {
        // Ignore
      }
    }
    alarmPriceLinesRef.current = [];

    if (!showAlarmLines || currentCoinActiveAlarms.length === 0) return;

    const created: IPriceLine[] = [];
    for (const al of currentCoinActiveAlarms) {
      const color =
        al.condition === 'above'
          ? '#F59E0B'
          : al.condition === 'below'
            ? '#38BDF8'
            : '#A855F7';
      const pl = mainSeries.createPriceLine({
        price: al.targetPrice,
        color,
        lineWidth: 1,
        lineStyle: LineStyle.Dashed,
        axisLabelVisible: true,
        title: `${al.condition === 'above' ? '▲' : al.condition === 'below' ? '▼' : '◆'} ${al.note ? al.note.slice(0, 14) : 'Alarm'}`,
      });
      created.push(pl);
    }
    alarmPriceLinesRef.current = created;

    return () => {
      if (!chartRef.current || mainSeriesRef.current !== mainSeries) return;
      for (const pl of created) {
        try {
          mainSeries.removePriceLine(pl);
        } catch {
          // Ignore
        }
      }
      alarmPriceLinesRef.current = [];
    };
  }, [
    showAlarmLines,
    currentCoinActiveAlarms,
    chartType,
    showVolume,
    symbol,
    chartEpoch,
  ]);

  // Stream/update candles, volume, MAs & RSI in-place without resetting zoom
  useEffect(() => {
    const mainSeries = mainSeriesRef.current;
    const chart = chartRef.current;
    if (!mainSeries || !chart) return;

    if (normalizedBars.length === 0) {
      lastAppliedSeriesSigRef.current = '';
      mainSeries.setData([]);
      volumeSeriesRef.current?.setData([]);
      for (const s of maSeriesMapRef.current.values()) s.setData([]);
      rsiSeriesRef.current?.setData([]);
      rsiMaSeriesRef.current?.setData([]);
      scheduleSyncCoords();
      return;
    }

    const lastIdx = normalizedBars.length - 1;
    const tail = normalizedBars[lastIdx];
    const first = normalizedBars[0];
    const priceFmt = {
      type: 'price' as const,
      ...getPricePrecision(tail.close),
    };
    const structuralSig = `${symbol}|${interval}|${chartType}|${showVolume ? 1 : 0}|${chartEpoch}|${normalizedBars.length}|${first.time}|${tail.time}`;
    const canIncrementalUpdate =
      lastAppliedSeriesSigRef.current === structuralSig &&
      fittedKeyRef.current === `${symbol}:${interval}:${chartType}:${showVolume}`;

    if (canIncrementalUpdate) {
      if (chartType === 'candles') {
        mainSeries.update({
          time: tail.time as Time,
          open: tail.open,
          high: tail.high,
          low: tail.low,
          close: tail.close,
        });
      } else {
        mainSeries.update({
          time: tail.time as Time,
          value: tail.close,
        });
      }

      if (volumeSeriesRef.current) {
        volumeSeriesRef.current.update({
          time: tail.time as Time,
          value: tail.volume,
          color:
            tail.close >= tail.open
              ? 'rgba(8, 153, 129, 0.85)'
              : 'rgba(242, 54, 69, 0.85)',
        });
      }
    } else {
      mainSeries.applyOptions({ priceFormat: priceFmt });

      if (chartType === 'candles') {
        mainSeries.setData(
          normalizedBars.map((b) => ({
            time: b.time as Time,
            open: b.open,
            high: b.high,
            low: b.low,
            close: b.close,
          })),
        );
      } else {
        mainSeries.setData(
          normalizedBars.map((b) => ({
            time: b.time as Time,
            value: b.close,
          })),
        );
      }

      if (volumeSeriesRef.current) {
        volumeSeriesRef.current.setData(
          normalizedBars.map((b, idx) => {
            const isLast = idx === lastIdx;
            return {
              time: b.time as Time,
              value: b.volume,
              color:
                b.close >= b.open
                  ? isLast
                    ? 'rgba(8, 153, 129, 0.85)'
                    : 'rgba(8, 153, 129, 0.60)'
                  : isLast
                    ? 'rgba(242, 54, 69, 0.85)'
                    : 'rgba(242, 54, 69, 0.60)',
            };
          }),
        );
      }
      lastAppliedSeriesSigRef.current = structuralSig;
    }

    for (const cfg of maConfigs) {
      if (!cfg.enabled || !cfg.visible) continue;
      const series = maSeriesMapRef.current.get(cfg.id);
      const computed = maComputedMap.get(cfg.id);
      if (!series || !computed) continue;
      if (!canIncrementalUpdate) {
        series.applyOptions({ priceFormat: priceFmt });
      }
      const pts: Array<{ time: Time; value: number }> = [];
      for (let i = 0; i < normalizedBars.length; i += 1) {
        const val = computed.values[i];
        if (val !== null && Number.isFinite(val)) {
          pts.push({ time: normalizedBars[i].time as Time, value: val });
        }
      }
      series.setData(pts);
    }

    if (rsiConfig.enabled && rsiConfig.visible && rsiSeriesRef.current) {
      rsiSeriesRef.current.setData(rsiComputed.rsiPts);
      if (rsiMaSeriesRef.current) {
        rsiMaSeriesRef.current.setData(rsiComputed.rsiMaPts);
      }
    }

    const fitKey = `${symbol}:${interval}:${chartType}:${showVolume}`;
    if (fittedKeyRef.current !== fitKey) {
      fittedKeyRef.current = fitKey;
      chart.timeScale().fitContent();
    }

    scheduleSyncCoords();
  }, [
    normalizedBars,
    maConfigs,
    maComputedMap,
    rsiConfig.enabled,
    rsiConfig.visible,
    rsiConfig.oversold,
    rsiComputed,
    chartType,
    interval,
    showVolume,
    symbol,
    chartEpoch,
    scheduleSyncCoords,
  ]);

  const handleToggleLogScale = () => {
    const next = !isLogScale;
    isLogScaleRef.current = next;
    setIsLogScale(next);
    try {
      window.localStorage.setItem(logScaleStorageKey, next ? '1' : '0');
    } catch {
      // Ignore storage errors
    }
    const chart = chartRef.current;
    if (chart) {
      chart.priceScale('right').applyOptions({
        mode: next ? PriceScaleMode.Logarithmic : PriceScaleMode.Normal,
      });
      scheduleSyncCoords();
    }
  };

  const handleToggleAutoScale = () => {
    const next = !isAutoScale;
    isAutoScaleRef.current = next;
    setIsAutoScale(next);
    const chart = chartRef.current;
    if (chart) {
      chart.priceScale('right').applyOptions({
        autoScale: next,
      });
      scheduleSyncCoords();
    }
  };

  const updateMaConfig = useCallback(
    (id: string, patch: Partial<MaIndicatorConfig>) => {
      setMaConfigs((prev) =>
        prev.map((c) => (c.id === id ? { ...c, ...patch } : c)),
      );
    },
    [],
  );

  const removeMaConfig = useCallback((id: string) => {
    setMaConfigs((prev) => {
      if (prev.length <= 1) {
        return prev.map((c) => (c.id === id ? { ...c, enabled: false } : c));
      }
      return prev.filter((c) => c.id !== id);
    });
    setEditingIndicator((cur) =>
      cur?.kind === 'ma' && cur.id === id ? null : cur,
    );
  }, []);

  const handleAddNewMa = useCallback((type: MaType = 'EMA', length = 20) => {
    setMaConfigs((prev) => {
      // If the single disabled starter MA matches, just enable it cleanly
      if (prev.length === 1 && !prev[0].enabled && prev[0].type === type) {
        return [{ ...prev[0], enabled: true, visible: true, length }];
      }
      return [...prev, createDefaultMaConfig(prev.length, true, length, type)];
    });
  }, []);

  const handleJumpToCoin = useCallback(
    (sym: string, baseAsset: string, nameEn?: string, nameFa?: string) => {
      onSelectCoinFromChart({
        symbol: sym,
        baseAsset,
        nameEn: nameEn || baseAsset,
        nameFa: nameFa || baseAsset,
      });
      setSymbolModalOpen(false);
      setAlertsModalOpen(false);
    },
    [onSelectCoinFromChart],
  );

  const handleSaveSymbolFromSearch = useCallback(
    async (item: SymbolSearchItem) => {
      setAddingSymbolFromModal(item.symbol);
      try {
        const res = await onAddSymbol(item.symbol);
        if (res.ok) {
          handleJumpToCoin(item.symbol, item.baseAsset, item.nameEn, item.nameFa);
        }
      } finally {
        setAddingSymbolFromModal(null);
      }
    },
    [handleJumpToCoin, onAddSymbol],
  );

  const activeOhlc = useMemo<OhlcReadout | null>(() => {
    if (hoverOhlc) return hoverOhlc;
    if (!lastBar) return null;
    return {
      open: lastBar.open,
      high: lastBar.high,
      low: lastBar.low,
      close: lastBar.close,
      volume: lastBar.volume,
      isBull: lastBar.close >= lastBar.open,
    };
  }, [hoverOhlc, lastBar]);

  const editingMa =
    editingIndicator?.kind === 'ma'
      ? maConfigs.find((c) => c.id === editingIndicator.id) ?? null
      : null;

  const filteredIndicatorItems = useMemo(() => {
    const q = indicatorsSearchQuery.trim().toLowerCase();
    const items = [
      {
        key: 'sma',
        title: 'Moving Average Simple (SMA)',
        keywords: 'sma simple moving average میانگین',
      },
      {
        key: 'ema',
        title: 'Moving Average Exponential (EMA)',
        keywords: 'ema exponential moving average میانگین نمایی',
      },
      {
        key: 'wma',
        title: 'Moving Average Weighted (WMA)',
        keywords: 'wma weighted moving average وزنی',
      },
      {
        key: 'rsi',
        title: 'Relative Strength Index (RSI)',
        keywords: 'rsi relative strength index قدرت نسبی',
      },
      {
        key: 'volume',
        title: 'Volume (VOL)',
        keywords: 'volume vol حجم معاملات',
      },
    ];
    if (!q) return items;
    return items.filter(
      (it) =>
        it.title.toLowerCase().includes(q) ||
        it.keywords.toLowerCase().includes(q),
    );
  }, [indicatorsSearchQuery]);

  if (!asset) {
    return (
      <section
        dir={lang === 'fa' ? 'rtl' : 'ltr'}
        className="flex-1 flex flex-col items-center justify-center min-h-[420px] bg-white dark:bg-[#000000] p-6 text-center"
      >
        <CandlestickChart className="w-9 h-9 text-slate-300 dark:text-[#232836] mb-2" />
        <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
          {wa.emptyCoinsTitle}
        </p>
        <p className="text-xs text-slate-500 dark:text-[#94A3B8] mt-1 max-w-sm">
          {wa.emptyCoinsHint}
        </p>
      </section>
    );
  }

  const isSavedInWatchlist = watchlistSymbols.has(asset.symbol);
  const enabledMaConfigs = maConfigs.filter((c) => c.enabled);

  return (
    <section className="flex-1 flex flex-col min-w-0 bg-white dark:bg-[#000000] relative">
      {/* Unified Pure-Black Obsidian Capsule Chart Toolbar */}
      <div
        dir="ltr"
        className="relative z-20 h-10 px-2 sm:px-3 bg-white/95 dark:bg-[#000000] border-b border-slate-200/90 dark:border-white/[0.08] flex items-center justify-between gap-2 overflow-x-auto no-scrollbar"
      >
        {/* Left Control Cluster: Symbol Search, +, Timeframe, Chart Style, Indicators, Alert, Undo/Redo */}
        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
          {/* Symbol Search Pill */}
          <button
            type="button"
            onClick={() => {
              setSymbolSearchQuery('');
              setSymbolModalOpen(true);
            }}
            title={wa.symbolSearchTitle}
            className="h-7 px-2.5 inline-flex items-center gap-1.5 rounded-full bg-slate-100/90 hover:bg-slate-200/80 dark:bg-[#17171B] dark:hover:bg-[#222227] border border-slate-200/90 dark:border-white/[0.08] transition-colors cursor-pointer"
          >
            <CoinBadge baseAsset={asset.baseAsset} size="xs" />
            <span className="font-display text-xs font-bold text-slate-900 dark:text-[#F4F4F5] tracking-tight">
              {asset.symbol}
            </span>
            <Search className="w-3 h-3 text-slate-400 dark:text-[#8E8E93]" />
          </button>

          {/* + Add / Compare Symbol */}
          <button
            type="button"
            onClick={() => {
              if (!isSavedInWatchlist) {
                void onAddSymbol(asset.symbol);
              } else {
                setSymbolSearchQuery('');
                setSymbolModalOpen(true);
              }
            }}
            title={
              !isSavedInWatchlist
                ? wa.addToListAction
                : wa.symbolSearchTitle
            }
            className={`w-7 h-7 inline-flex items-center justify-center rounded-full border transition-all cursor-pointer ${
              !isSavedInWatchlist
                ? 'border-indigo-500/80 bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 hover:bg-indigo-500/25'
                : 'border-slate-200/90 dark:border-white/[0.08] bg-slate-100/90 dark:bg-[#17171B] text-slate-600 dark:text-zinc-300 hover:bg-slate-200/80 dark:hover:bg-[#222227]'
            }`}
          >
            <Plus className="w-3.5 h-3.5" />
          </button>

          <div className="w-px h-4 bg-slate-200/90 dark:bg-white/[0.08] mx-0.5" />

          {/* Timeframe Trigger + Quick 3x3 Popover */}
          <div ref={tfMenuRef} className="relative">
            <button
              ref={tfBtnRef}
              type="button"
              onClick={() => {
                setTfMenuOpen((prev) => {
                  const next = !prev;
                  if (next && tfBtnRef.current) {
                    const r = tfBtnRef.current.getBoundingClientRect();
                    setTfMenuPos({
                      top: Math.round(r.bottom + 6),
                      left: Math.max(
                        8,
                        Math.min(
                          Math.round(window.innerWidth - 204),
                          Math.round(r.left),
                        ),
                      ),
                    });
                  }
                  return next;
                });
              }}
              className={`h-7 px-2.5 inline-flex items-center gap-1 rounded-full border text-xs font-mono-num font-semibold transition-all cursor-pointer ${
                tfMenuOpen
                  ? 'border-indigo-500/80 bg-indigo-500/15 text-indigo-600 dark:text-indigo-300'
                  : 'border-slate-200/90 dark:border-white/[0.08] bg-slate-100/90 dark:bg-[#17171B] text-slate-700 dark:text-zinc-200 hover:bg-slate-200/80 dark:hover:bg-[#222227]'
              }`}
            >
              <span>{interval}</span>
              <ChevronDown
                className={`w-3 h-3 text-slate-400 dark:text-[#8E8E93] transition-transform ${
                  tfMenuOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {tfMenuOpen && tfMenuPos && (
              <div
                ref={tfPopoverRef}
                dir="ltr"
                style={{ top: `${tfMenuPos.top}px`, left: `${tfMenuPos.left}px` }}
                className="fixed z-50 w-[192px] p-1.5 rounded-2xl bg-white dark:bg-[#141418] border border-slate-200/90 dark:border-white/[0.08] shadow-2xl grid grid-cols-3 gap-1"
              >
                {ALL_TIMEFRAMES.map((tf) => (
                  <button
                    key={tf}
                    type="button"
                    onClick={() => {
                      onSelectInterval(tf);
                      setTfMenuOpen(false);
                    }}
                    className={`py-1.5 px-2 text-xs font-mono-num rounded-full text-center transition-all cursor-pointer ${
                      interval === tf
                        ? 'bg-indigo-500 text-white font-semibold shadow-[0_0_12px_rgba(99,102,241,0.3)]'
                        : 'text-slate-700 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-[#23232B]'
                    }`}
                  >
                    {tf}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="w-px h-4 bg-slate-200/90 dark:bg-white/[0.08] mx-0.5" />

          {/* Chart Style (Candles / Area) */}
          <div className="inline-flex items-center gap-0.5 p-0.5 rounded-full bg-slate-100/90 dark:bg-[#141418] border border-slate-200/90 dark:border-white/[0.08]">
            <button
              type="button"
              onClick={() => setChartType('candles')}
              title={t.chart.candlesTitle}
              className={`h-6 w-6 inline-flex items-center justify-center rounded-full transition-all cursor-pointer ${
                chartType === 'candles'
                  ? 'bg-slate-900 dark:bg-[#23232B] text-[#EBD090] dark:text-[#E6C884]'
                  : 'text-slate-500 dark:text-[#8E8E93] hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <CandlestickChart className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setChartType('area')}
              title={t.chart.areaTitle}
              className={`h-6 w-6 inline-flex items-center justify-center rounded-full transition-all cursor-pointer ${
                chartType === 'area'
                  ? 'bg-slate-900 dark:bg-[#23232B] text-[#EBD090] dark:text-[#E6C884]'
                  : 'text-slate-500 dark:text-[#8E8E93] hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <BarChart2 className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="w-px h-4 bg-slate-200/90 dark:bg-white/[0.08] mx-0.5" />

          {/* Indicators Button */}
          <button
            type="button"
            onClick={() => setIndicatorsModalOpen(true)}
            className={`h-7 px-2.5 inline-flex items-center gap-1.5 rounded-full border text-xs font-medium transition-all cursor-pointer ${
              indicatorsModalOpen || enabledMaConfigs.length > 0 || rsiConfig.enabled
                ? 'border-indigo-500/70 bg-indigo-500/15 text-indigo-700 dark:text-indigo-300'
                : 'border-slate-200/90 dark:border-white/[0.08] bg-slate-100/90 dark:bg-[#17171B] text-slate-600 dark:text-zinc-300 hover:bg-slate-200/80 dark:hover:bg-[#222227]'
            }`}
          >
            <TrendingUp className="w-3.5 h-3.5 shrink-0" />
            <span className="whitespace-nowrap">{wa.indicatorsBtn}</span>
            <ChevronDown className="w-3 h-3 opacity-70" />
          </button>

          {/* Alert Button with Active Badge */}
          <button
            type="button"
            onClick={() => setAlertsModalOpen(true)}
            className="relative h-7 px-2.5 inline-flex items-center gap-1.5 rounded-full border border-slate-200/90 dark:border-white/[0.08] bg-slate-100/90 dark:bg-[#17171B] hover:bg-slate-200/80 dark:hover:bg-[#222227] text-xs font-medium text-slate-700 dark:text-zinc-200 transition-all cursor-pointer"
          >
            <AlarmClock className="w-3.5 h-3.5 text-slate-500 dark:text-[#E6C884]" />
            <span className="whitespace-nowrap">{wa.alertsBtn}</span>
            {activeAlarms.length > 0 && (
              <span className="min-w-[16px] h-[16px] px-1 inline-flex items-center justify-center rounded-full bg-rose-500 text-[10px] font-mono-num font-bold text-white leading-none">
                {activeAlarms.length}
              </span>
            )}
          </button>

          <div className="w-px h-4 bg-slate-200/90 dark:bg-white/[0.08] mx-0.5" />

          {/* Undo & Redo Circular Buttons */}
          <div className="inline-flex items-center gap-1">
            <button
              type="button"
              onClick={handleUndoDrawing}
              disabled={!canUndoDrawings}
              title={wa.drawUndo}
              className="h-7 w-7 inline-flex items-center justify-center rounded-full border border-slate-200/90 dark:border-white/[0.08] bg-slate-100/90 dark:bg-[#17171B] text-slate-600 dark:text-zinc-300 hover:bg-slate-200/80 dark:hover:bg-[#222227] disabled:opacity-30 disabled:pointer-events-none transition-colors cursor-pointer"
            >
              <Undo2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleRedoDrawing}
              disabled={!canRedoDrawings}
              title={wa.redoTooltip}
              className="h-7 w-7 inline-flex items-center justify-center rounded-full border border-slate-200/90 dark:border-white/[0.08] bg-slate-100/90 dark:bg-[#17171B] text-slate-600 dark:text-zinc-300 hover:bg-slate-200/80 dark:hover:bg-[#222227] disabled:opacity-30 disabled:pointer-events-none transition-colors cursor-pointer"
            >
              <Redo2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Right Live Price + 24h% + Refresh Cluster */}
        <div className="flex items-center gap-2.5 shrink-0">
          <div className="hidden md:flex items-baseline gap-2">
            <span className="font-mono-num text-xs font-semibold text-slate-950 dark:text-[#F4F4F5]">
              {effectiveTicker
                ? `$${formatPrice(effectiveTicker.price)}`
                : lastBar
                  ? `$${formatPrice(lastBar.close)}`
                  : '—'}
            </span>
            {effectiveTicker && (
              <span
                className={`font-mono-num text-[11px] font-semibold ${
                  effectiveTicker.change24h >= 0
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-rose-600 dark:text-rose-400'
                }`}
              >
                {effectiveTicker.change24h >= 0 ? '+' : ''}
                {effectiveTicker.change24h.toFixed(2)}%
              </span>
            )}
          </div>

          {effectiveTicker && (
            <div className="hidden 2xl:flex items-center gap-3 text-[11px] text-slate-500 dark:text-[#8E8E93] border-l border-slate-200/90 dark:border-white/[0.08] pl-2.5">
              <span>
                H{' '}
                <strong className="font-mono-num text-emerald-600 dark:text-emerald-400">
                  {formatPrice(effectiveTicker.high24h)}
                </strong>
              </span>
              <span>
                L{' '}
                <strong className="font-mono-num text-rose-600 dark:text-rose-400">
                  {formatPrice(effectiveTicker.low24h)}
                </strong>
              </span>
              {chartSource && (
                <span className="text-slate-700 dark:text-[#E6C884] font-medium">
                  {chartSource}
                </span>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={() => void fetchKlines(symbol, interval, false, true)}
            title={wa.refreshChartTooltip}
            className="h-7 w-7 inline-flex items-center justify-center rounded-full border border-slate-200/90 dark:border-white/[0.08] bg-slate-100/90 dark:bg-[#17171B] text-slate-500 dark:text-zinc-300 hover:text-slate-950 dark:hover:text-white hover:bg-slate-200/80 dark:hover:bg-[#222227] transition-colors cursor-pointer"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`}
            />
          </button>
        </div>
      </div>

      {/* Interactive Watchlist Chart Canvas + Pinnable Drawing Layer */}
      <WatchlistDrawingLayer
        symbol={symbol}
        interval={interval}
        bars={normalizedBars}
        plotWidth={Math.max(0, chartWidth - priceScaleWidth)}
        pane0Height={pane0Height}
        lang={lang}
        theme={theme}
        userScopeKey={userScopeKey}
        activeTool={activeDrawingTool}
        onChangeTool={setActiveDrawingTool}
        drawings={currentDrawings}
        onChangeDrawings={handleChangeDrawings}
        onUndo={handleUndoDrawing}
        onRedo={handleRedoDrawing}
        canUndo={canUndoDrawings}
        canRedo={canRedoDrawings}
        toScreen={toScreenCoord}
        toData={toDataCoord}
        renderTick={renderTick}
      >
        {/* Top-left TradingView Inline OHLCV + Active Indicator Legends */}
        <div
          dir="ltr"
          className="pointer-events-none absolute top-2.5 left-3 z-20 flex flex-col items-start gap-1 text-xs"
        >
          {activeOhlc && (
            <div className="flex flex-wrap items-center gap-2.5 bg-white/95 dark:bg-[#08090D]/90 px-2 py-0.5 rounded border border-slate-200 dark:border-[#1D212E] font-mono-num text-[11px]">
              <span className="font-display font-bold text-slate-800 dark:text-slate-200">
                {asset.symbol} · {interval}
              </span>
              <span className="text-slate-500 dark:text-[#94A3B8]">
                O{' '}
                <span className="text-slate-900 dark:text-[#F4F4F5] font-medium">
                  {formatPrice(activeOhlc.open)}
                </span>
              </span>
              <span className="text-slate-500 dark:text-[#94A3B8]">
                H{' '}
                <span className="text-[#089981] font-medium">
                  {formatPrice(activeOhlc.high)}
                </span>
              </span>
              <span className="text-slate-500 dark:text-[#94A3B8]">
                L{' '}
                <span className="text-[#F23645] font-medium">
                  {formatPrice(activeOhlc.low)}
                </span>
              </span>
              <span className="text-slate-500 dark:text-[#94A3B8]">
                C{' '}
                <span
                  className={`font-semibold ${
                    activeOhlc.isBull ? 'text-[#089981]' : 'text-[#F23645]'
                  }`}
                >
                  {formatPrice(activeOhlc.close)}
                </span>
              </span>
              <span
                className="inline-flex items-center gap-1 text-amber-600 dark:text-[#FBBF24] border-l border-slate-200 dark:border-[#262B3A] pl-2"
                title={t.chart.candleCloseTooltip}
              >
                <Clock className="w-3 h-3" />
                <span className="font-semibold">{countdownText}</span>
              </span>
            </div>
          )}

          {/* Active MA Indicator Legend Rows with Eye / Settings / Delete */}
          {enabledMaConfigs.map((cfg) => {
            const comp = maComputedMap.get(cfg.id);
            const val =
              hoveredTime !== null
                ? comp?.byTime.get(hoveredTime) ?? null
                : comp?.latest ?? null;

            return (
              <div
                key={cfg.id}
                className="pointer-events-auto group inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-white/90 dark:bg-[#08090D]/85 border border-slate-200/80 dark:border-[#1D212E] font-mono-num text-[11px] transition-colors hover:border-[#2962FF]/50"
              >
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{
                    backgroundColor: cfg.visible ? cfg.color : '#64748B',
                  }}
                />
                <span
                  className={`font-semibold ${
                    cfg.visible
                      ? 'text-slate-800 dark:text-slate-200'
                      : 'text-slate-400 line-through'
                  }`}
                >
                  {cfg.type} {cfg.length} {cfg.source}
                  {cfg.offset !== 0 ? ` ${cfg.offset}` : ''}
                </span>
                {cfg.visible && val !== null && (
                  <span className="font-medium" style={{ color: cfg.color }}>
                    {formatPrice(val)}
                  </span>
                )}
                <div className="inline-flex items-center gap-0.5 ml-1 opacity-70 group-hover:opacity-100">
                  <button
                    type="button"
                    onClick={() =>
                      updateMaConfig(cfg.id, { visible: !cfg.visible })
                    }
                    className="p-0.5 rounded text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                  >
                    {cfg.visible ? (
                      <Eye className="w-3 h-3" />
                    ) : (
                      <EyeOff className="w-3 h-3" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSettingsTab('inputs');
                      setEditingIndicator({ kind: 'ma', id: cfg.id });
                    }}
                    title={wa.indicatorSettingsTitle}
                    className="p-0.5 rounded text-slate-400 hover:text-[#2962FF] cursor-pointer"
                  >
                    <Settings className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => removeMaConfig(cfg.id)}
                    className="p-0.5 rounded text-slate-400 hover:text-rose-500 cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Volume Pane Sub-label */}
        {showVolume && activeOhlc && (
          <div
            dir="ltr"
            className="pointer-events-auto group absolute left-3 z-20 inline-flex items-center gap-1.5 text-[11px] font-mono-num px-2 py-0.5 rounded bg-white/90 dark:bg-[#08090D]/85 border border-slate-200 dark:border-[#1D212E]"
            style={{
              top: `${Math.max(
                76,
                Math.round(
                  pane0Height *
                    (rsiConfig.enabled && rsiConfig.visible ? 0.76 : 0.80),
                ) - 24,
              )}px`,
            }}
          >
            <span className="text-sky-600 dark:text-[#38BDF8]">
              {t.chart.volumeLabel} ({asset.baseAsset})
            </span>
            <span
              className={
                activeOhlc.isBull
                  ? 'text-[#089981] font-semibold'
                  : 'text-[#F23645] font-semibold'
              }
            >
              {formatBaseVolume(activeOhlc.volume)}
            </span>
            <button
              type="button"
              onClick={() => setShowVolume(false)}
              className="p-0.5 rounded text-slate-400 opacity-0 group-hover:opacity-100 hover:text-rose-500 cursor-pointer"
            >
              <X className="w-3 h-3" />
            </button>
          </div>
        )}

        {/* RSI Dedicated Bottom Pane Inline Legend with Eye / Settings / Delete (TradingView style) */}
        {rsiConfig.enabled && (
          <div
            dir="ltr"
            className="pointer-events-auto group absolute left-3 z-20 inline-flex items-center gap-1.5 text-[11px] font-mono-num px-2 py-0.5 rounded bg-white/90 dark:bg-[#08090D]/85 border border-slate-200 dark:border-[#1D212E]"
            style={{
              top: `${Math.max(100, Math.min(chartHeight - 36, pane0Height + 6))}px`,
            }}
          >
            <span
              className={`font-semibold text-slate-900 dark:text-[#E2E8F0] ${
                rsiConfig.visible ? '' : 'line-through opacity-50'
              }`}
            >
              RSI
            </span>
            <span
              className={`text-slate-500 dark:text-[#848E9C] ${
                rsiConfig.visible ? '' : 'line-through opacity-50'
              }`}
            >
              {rsiConfig.length} {rsiConfig.source}
              {rsiConfig.maType !== 'none'
                ? ` · ${rsiConfig.maType} ${rsiConfig.maLength}`
                : ''}
            </span>
            {rsiConfig.visible && displayRsi !== null && (
              <span
                className="font-semibold"
                style={{ color: rsiConfig.color }}
              >
                {displayRsi.toFixed(2)}
              </span>
            )}
            {rsiConfig.visible &&
              rsiConfig.maType !== 'none' &&
              displayRsiMa !== null && (
                <span style={{ color: rsiConfig.maColor }}>
                  {displayRsiMa.toFixed(2)}
                </span>
              )}
            <div className="inline-flex items-center gap-0.5 ml-1 opacity-70 group-hover:opacity-100">
              <button
                type="button"
                onClick={() =>
                  setRsiConfig((prev) => ({ ...prev, visible: !prev.visible }))
                }
                className="p-0.5 rounded text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
              >
                {rsiConfig.visible ? (
                  <Eye className="w-3 h-3" />
                ) : (
                  <EyeOff className="w-3 h-3" />
                )}
              </button>
              <button
                type="button"
                onClick={() => {
                  setSettingsTab('inputs');
                  setEditingIndicator({ kind: 'rsi' });
                }}
                title={wa.indicatorSettingsTitle}
                className="p-0.5 rounded text-slate-400 hover:text-[#2962FF] cursor-pointer"
              >
                <Settings className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={() =>
                  setRsiConfig((prev) => ({ ...prev, enabled: false }))
                }
                className="p-0.5 rounded text-slate-400 hover:text-rose-500 cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          </div>
        )}

        {/* GPU-Composited Candle Close Countdown right below live price tag */}
        {lastPriceCoord !== null &&
          lastPriceCoord.y >= 10 &&
          lastPriceCoord.y <= pane0Height - 22 && (
            <div
              dir="ltr"
              style={{
                transform: `translate3d(0, ${Math.max(20, Math.min(pane0Height - 22, lastPriceCoord.y + 9))}px, 0)`,
                top: 0,
                right: '2px',
                width: `${Math.max(54, priceScaleWidth - 4)}px`,
              }}
              title={t.chart.candleCloseTooltip}
              className={`gpu-layer pointer-events-none absolute z-20 h-[17px] flex items-center justify-center rounded-b-[3px] text-[10px] font-mono-num font-semibold text-white shadow-sm ${
                lastPriceCoord.isBull ? 'bg-[#089981]' : 'bg-[#F23645]'
              }`}
            >
              {countdownText}
            </div>
          )}

        {/* TradingView-style Bottom-Right Price Scale Controls (log / auto) */}
        <div
          dir="ltr"
          className="absolute bottom-0.5 right-1 z-30 inline-flex items-center gap-0.5 rounded-full border border-slate-200/90 dark:border-white/[0.1] bg-white/95 dark:bg-[#141418]/95 p-0.5 shadow-lg backdrop-blur-[2px]"
        >
          <button
            type="button"
            onClick={handleToggleLogScale}
            aria-pressed={isLogScale}
            title={
              lang === 'fa'
                ? 'مقیاس لگاریتمی چارت (Log)'
                : 'Logarithmic Price Scale (Log)'
            }
            className={`h-[20px] px-2 rounded-full text-[10px] font-mono-num font-semibold tracking-tight leading-none transition-colors cursor-pointer select-none ${
              isLogScale
                ? 'bg-indigo-500 text-white shadow-xs'
                : 'text-slate-500 dark:text-[#8E8E93] hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#23232B]'
            }`}
          >
            log
          </button>
          <button
            type="button"
            onClick={handleToggleAutoScale}
            aria-pressed={isAutoScale}
            title={
              lang === 'fa'
                ? 'مقیاس خودکار چارت (Auto)'
                : 'Auto Scale (Fits Data to Screen)'
            }
            className={`h-[20px] px-2 rounded-full text-[10px] font-mono-num font-semibold tracking-tight leading-none transition-colors cursor-pointer select-none ${
              isAutoScale
                ? 'bg-indigo-500 text-white shadow-xs'
                : 'text-slate-500 dark:text-[#8E8E93] hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#23232B]'
            }`}
          >
            auto
          </button>
        </div>

        {/* Loading Overlay */}
        {loading && normalizedBars.length === 0 && (
          <div
            dir={lang === 'fa' ? 'rtl' : 'ltr'}
            className="absolute inset-0 z-20 flex items-center justify-center bg-white/85 dark:bg-[#000000]/85 text-xs text-slate-500 dark:text-[#94A3B8]"
          >
            {t.chart.loadingCandles}
          </div>
        )}

        {/* Error Overlay */}
        {error && normalizedBars.length === 0 && !loading && (
          <div
            dir={lang === 'fa' ? 'rtl' : 'ltr'}
            className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-2 bg-white/95 dark:bg-[#000000]/95 p-4 text-center"
          >
            <p className="text-xs font-semibold text-rose-600 dark:text-[#FDA4AF]">
              {error}
            </p>
            <button
              type="button"
              onClick={() => void fetchKlines(symbol, interval, true, true)}
              className="px-3 py-1.5 rounded-lg bg-[#2962FF] text-white text-xs font-medium cursor-pointer"
            >
              {wa.refreshChartTooltip}
            </button>
          </div>
        )}

        <div
          ref={containerRef}
          dir="ltr"
          className="w-full h-full min-h-[420px] lg:min-h-[540px] cursor-crosshair"
        />
      </WatchlistDrawingLayer>

      {/* 1. Symbol Search Modal */}
      {symbolModalOpen && (
        <div
          dir={lang === 'fa' ? 'rtl' : 'ltr'}
          className="fixed inset-0 z-50 flex items-start justify-center pt-16 px-4 bg-black/60 backdrop-blur-[2px]"
          onClick={() => setSymbolModalOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-2xl bg-white dark:bg-[#0E1118] border border-slate-200 dark:border-[#232836] shadow-2xl overflow-hidden flex flex-col max-h-[75vh]"
          >
            <div className="px-4 py-3 border-b border-slate-200 dark:border-[#1E2330] flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                {wa.symbolSearchTitle}
              </h3>
              <button
                type="button"
                onClick={() => setSymbolModalOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 border-b border-slate-200 dark:border-[#1E2330]">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
                <input
                  type="text"
                  autoFocus
                  value={symbolSearchQuery}
                  onChange={(e) => setSymbolSearchQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key !== 'Enter') return;
                    if (symbolResults.length > 0) {
                      const top = symbolResults[0];
                      handleJumpToCoin(
                        top.symbol,
                        top.baseAsset,
                        top.nameEn,
                        top.nameFa,
                      );
                      return;
                    }
                    const cleanBase = symbolSearchQuery
                      .trim()
                      .toUpperCase()
                      .replace(/[^A-Z0-9]/g, '')
                      .replace(/(USDT|USD|PERP|USDC)$/, '');
                    if (cleanBase.length >= 2) {
                      handleJumpToCoin(`${cleanBase}USDT`, cleanBase);
                    }
                  }}
                  placeholder={wa.symbolSearchPlaceholder}
                  className="w-full h-9 ps-9 pe-3 rounded-xl text-xs bg-slate-50 dark:bg-[#080A0F] border border-slate-200 dark:border-[#232836] text-slate-900 dark:text-white focus:outline-none focus:border-[#2962FF]"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-[#171B26]">
              {symbolSearching && symbolResults.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500">
                  ...
                </div>
              ) : symbolResults.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500 dark:text-[#94A3B8]">
                  {wa.symbolSearchEmpty}
                </div>
              ) : (
                symbolResults.map((item) => {
                  const tk = tickerMap.get(item.symbol);
                  const saved = watchlistSymbols.has(item.symbol) || item.inWatchlist;
                  const isAdding = addingSymbolFromModal === item.symbol;
                  return (
                    <div
                      key={item.symbol}
                      onClick={() =>
                        handleJumpToCoin(
                          item.symbol,
                          item.baseAsset,
                          item.nameEn,
                          item.nameFa,
                        )
                      }
                      className="px-4 py-2.5 flex items-center justify-between gap-2 hover:bg-slate-50 dark:hover:bg-[#141824] cursor-pointer"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <CoinBadge baseAsset={item.baseAsset} size="sm" />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="font-display text-xs font-bold text-slate-900 dark:text-white">
                              {item.symbol}
                            </span>
                            {saved && (
                              <span className="px-1.5 py-0.5 rounded text-[9px] font-semibold bg-emerald-500/10 text-emerald-600 dark:text-[#34D399]">
                                {wa.inWatchlistBadge}
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-[#94A3B8] truncate">
                            {lang === 'en' ? item.nameEn : item.nameFa}
                          </div>
                        </div>
                      </div>

                      <div
                        className="flex items-center gap-2 shrink-0"
                        onClick={(ev) => ev.stopPropagation()}
                      >
                        {tk && (
                          <div className="text-end font-mono-num" dir="ltr">
                            <div className="text-xs font-semibold text-slate-900 dark:text-white">
                              ${formatPrice(tk.price)}
                            </div>
                            <div
                              className={`text-[10px] ${
                                tk.change24h >= 0
                                  ? 'text-emerald-600 dark:text-[#34D399]'
                                  : 'text-rose-600 dark:text-[#FB7185]'
                              }`}
                            >
                              {tk.change24h >= 0 ? '+' : ''}
                              {tk.change24h.toFixed(2)}%
                            </div>
                          </div>
                        )}

                        {!saved && (
                          <button
                            type="button"
                            disabled={isAdding}
                            onClick={() => void handleSaveSymbolFromSearch(item)}
                            title={wa.addToListAction}
                            className="h-7 px-2 inline-flex items-center gap-1 rounded-lg bg-[#2962FF]/10 hover:bg-[#2962FF]/20 text-[#2962FF] dark:text-[#60A5FA] text-[11px] font-semibold cursor-pointer"
                          >
                            <Plus className="w-3 h-3" />
                            <span>{t.watchlist.addBtn}</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* 2. Indicators Library Modal */}
      {indicatorsModalOpen && (
        <div
          dir={lang === 'fa' ? 'rtl' : 'ltr'}
          className="fixed inset-0 z-50 flex items-start justify-center pt-16 px-4 bg-black/60 backdrop-blur-[2px]"
          onClick={() => setIndicatorsModalOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-2xl bg-white dark:bg-[#0E1118] border border-slate-200 dark:border-[#232836] shadow-2xl overflow-hidden flex flex-col max-h-[80vh]"
          >
            <div className="px-4 py-3 border-b border-slate-200 dark:border-[#1E2330] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="w-4 h-4 text-[#2962FF]" />
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  {wa.indicatorsTitle}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIndicatorsModalOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 border-b border-slate-200 dark:border-[#1E2330]">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
                <input
                  type="text"
                  autoFocus
                  value={indicatorsSearchQuery}
                  onChange={(e) => setIndicatorsSearchQuery(e.target.value)}
                  placeholder={wa.indicatorsSearchPlaceholder}
                  className="w-full h-9 ps-9 pe-3 rounded-xl text-xs bg-slate-50 dark:bg-[#080A0F] border border-slate-200 dark:border-[#232836] text-slate-900 dark:text-white focus:outline-none focus:border-[#2962FF]"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-3 flex flex-col gap-3">
              {/* Built-in Library Items */}
              <div className="flex flex-col gap-1">
                {filteredIndicatorItems.map((item) => {
                  const isRsi = item.key === 'rsi';
                  const isVol = item.key === 'volume';
                  const active = isRsi
                    ? rsiConfig.enabled
                    : isVol
                      ? showVolume
                      : enabledMaConfigs.some(
                          (m) => m.type.toLowerCase() === item.key,
                        );
                  return (
                    <div
                      key={item.key}
                      onClick={() => {
                        if (isRsi) {
                          setRsiConfig((prev) => ({
                            ...prev,
                            enabled: !prev.enabled,
                            visible: true,
                          }));
                        } else if (isVol) {
                          setShowVolume((prev) => !prev);
                        } else if (item.key === 'sma') {
                          handleAddNewMa('SMA', 7);
                        } else if (item.key === 'ema') {
                          handleAddNewMa('EMA', 20);
                        } else if (item.key === 'wma') {
                          handleAddNewMa('WMA', 20);
                        }
                      }}
                      className={`px-3 py-2 rounded-xl border flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                        active
                          ? 'border-[#2962FF]/40 bg-[#2962FF]/[0.06] dark:bg-[#2962FF]/[0.10]'
                          : 'border-slate-200 dark:border-[#1E2330] hover:bg-slate-50 dark:hover:bg-[#141824]'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        {isRsi ? (
                          <Activity className="w-4 h-4 text-[#7E57C2] shrink-0" />
                        ) : isVol ? (
                          <BarChart3 className="w-4 h-4 text-[#38BDF8] shrink-0" />
                        ) : (
                          <TrendingUp className="w-4 h-4 text-[#F59E0B] shrink-0" />
                        )}
                        <span className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                          {item.title}
                        </span>
                      </div>
                      <span
                        className={`text-[11px] font-semibold px-2 py-0.5 rounded-md ${
                          active
                            ? 'bg-[#2962FF] text-white'
                            : 'bg-slate-100 dark:bg-[#181C27] text-slate-600 dark:text-[#94A3B8]'
                        }`}
                      >
                        {isRsi || isVol
                          ? active
                            ? 'ON'
                            : 'OFF'
                          : `+ ${t.watchlist.addBtn}`}
                      </span>
                    </div>
                  );
                })}
              </div>

              {/* Active / Configured Indicators List with Edit & Remove */}
              <div className="pt-2 border-t border-slate-200 dark:border-[#1E2330]">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[11px] font-semibold text-slate-500 dark:text-[#94A3B8]">
                    {wa.activeIndicatorsLabel}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleAddNewMa('SMA', 7)}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#2962FF] dark:text-[#60A5FA] hover:underline cursor-pointer"
                  >
                    <Plus className="w-3 h-3" />
                    <span>{wa.addMaBtn}</span>
                  </button>
                </div>

                <div className="flex flex-col gap-1.5">
                  {maConfigs.map((cfg) => (
                    <div
                      key={cfg.id}
                      className="px-2.5 py-1.5 rounded-xl bg-slate-50 dark:bg-[#080A0F] border border-slate-200 dark:border-[#1E2330] flex items-center justify-between gap-2"
                    >
                      <button
                        type="button"
                        onClick={() =>
                          updateMaConfig(cfg.id, {
                            enabled: !cfg.enabled,
                            visible: true,
                          })
                        }
                        className="flex items-center gap-2 min-w-0 cursor-pointer"
                      >
                        <span
                          className={`w-3.5 h-3.5 rounded inline-flex items-center justify-center border ${
                            cfg.enabled
                              ? 'bg-[#2962FF] border-[#2962FF] text-white'
                              : 'border-slate-300 dark:border-[#334155]'
                          }`}
                        >
                          {cfg.enabled && <Check className="w-2.5 h-2.5" />}
                        </span>
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: cfg.color }}
                        />
                        <span className="font-mono-num text-xs font-semibold text-slate-900 dark:text-white">
                          {cfg.type} ({cfg.length}, {cfg.source})
                        </span>
                      </button>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setSettingsTab('inputs');
                            setEditingIndicator({ kind: 'ma', id: cfg.id });
                          }}
                          title={wa.indicatorSettingsTitle}
                          className="p-1 rounded-lg text-slate-400 hover:text-[#2962FF] hover:bg-[#2962FF]/10 cursor-pointer"
                        >
                          <Settings className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => removeMaConfig(cfg.id)}
                          className="p-1 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}

                  {/* RSI Configuration Entry */}
                  <div className="px-2.5 py-1.5 rounded-xl bg-slate-50 dark:bg-[#080A0F] border border-slate-200 dark:border-[#1E2330] flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setRsiConfig((prev) => ({
                          ...prev,
                          enabled: !prev.enabled,
                          visible: true,
                        }))
                      }
                      className="flex items-center gap-2 min-w-0 cursor-pointer"
                    >
                      <span
                        className={`w-3.5 h-3.5 rounded inline-flex items-center justify-center border ${
                          rsiConfig.enabled
                            ? 'bg-[#2962FF] border-[#2962FF] text-white'
                            : 'border-slate-300 dark:border-[#334155]'
                        }`}
                      >
                        {rsiConfig.enabled && <Check className="w-2.5 h-2.5" />}
                      </span>
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: rsiConfig.color }}
                      />
                      <span className="font-mono-num text-xs font-semibold text-slate-900 dark:text-white">
                        RSI ({rsiConfig.length}, {rsiConfig.source}
                        {rsiConfig.maType !== 'none'
                          ? `, ${rsiConfig.maType} ${rsiConfig.maLength}`
                          : ''}
                        )
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setSettingsTab('inputs');
                        setEditingIndicator({ kind: 'rsi' });
                      }}
                      title={wa.indicatorSettingsTitle}
                      className="p-1 rounded-lg text-slate-400 hover:text-[#2962FF] hover:bg-[#2962FF]/10 cursor-pointer"
                    >
                      <Settings className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 3. Indicator Settings Modal (Inputs & Style — TradingView Standard) */}
      {editingIndicator && (editingMa || editingIndicator.kind === 'rsi') && (
        <div
          dir={lang === 'fa' ? 'rtl' : 'ltr'}
          className="fixed inset-0 z-[60] flex items-center justify-center px-4 bg-black/65 backdrop-blur-[2px]"
          onClick={() => setEditingIndicator(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl bg-white dark:bg-[#0E1118] border border-slate-200 dark:border-[#232836] shadow-2xl overflow-hidden flex flex-col"
          >
            <div className="px-4 py-3 border-b border-slate-200 dark:border-[#1E2330] flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                {editingMa
                  ? `${editingMa.type} (${editingMa.length}) — ${wa.indicatorSettingsTitle}`
                  : `RSI (${rsiConfig.length}) — ${wa.indicatorSettingsTitle}`}
              </h3>
              <button
                type="button"
                onClick={() => setEditingIndicator(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Inputs / Style Tabs */}
            <div className="px-4 pt-2 border-b border-slate-200 dark:border-[#1E2330] flex items-center gap-4">
              <button
                type="button"
                onClick={() => setSettingsTab('inputs')}
                className={`pb-2 text-xs font-semibold border-b-2 transition-colors cursor-pointer ${
                  settingsTab === 'inputs'
                    ? 'border-[#2962FF] text-[#2962FF] dark:text-[#60A5FA]'
                    : 'border-transparent text-slate-500 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {wa.indInputsTab}
              </button>
              <button
                type="button"
                onClick={() => setSettingsTab('style')}
                className={`pb-2 text-xs font-semibold border-b-2 transition-colors cursor-pointer ${
                  settingsTab === 'style'
                    ? 'border-[#2962FF] text-[#2962FF] dark:text-[#60A5FA]'
                    : 'border-transparent text-slate-500 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {wa.indStyleTab}
              </button>
            </div>

            <div className="p-4 flex flex-col gap-3 text-xs">
              {editingMa ? (
                settingsTab === 'inputs' ? (
                  <>
                    <label className="flex items-center justify-between gap-3">
                      <span className="text-slate-600 dark:text-[#CBD5E1]">
                        {wa.indTypeLabel}
                      </span>
                      <select
                        value={editingMa.type}
                        onChange={(e) =>
                          updateMaConfig(editingMa.id, {
                            type: e.target.value as MaType,
                          })
                        }
                        className="w-36 h-8 px-2 rounded-lg bg-slate-50 dark:bg-[#080A0F] border border-slate-200 dark:border-[#232836] text-slate-900 dark:text-white font-mono-num"
                      >
                        {MA_TYPES.map((mt) => (
                          <option key={mt} value={mt}>
                            {mt}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="flex items-center justify-between gap-3">
                      <span className="text-slate-600 dark:text-[#CBD5E1]">
                        {wa.indLengthLabel}
                      </span>
                      <input
                        type="number"
                        min={1}
                        max={500}
                        value={editingMa.length}
                        onChange={(e) => {
                          const v = Number(e.target.value);
                          if (Number.isFinite(v)) {
                            updateMaConfig(editingMa.id, {
                              length: Math.max(1, Math.min(500, Math.round(v))),
                            });
                          }
                        }}
                        className="w-36 h-8 px-2.5 rounded-lg bg-slate-50 dark:bg-[#080A0F] border border-slate-200 dark:border-[#232836] text-slate-900 dark:text-white font-mono-num"
                      />
                    </label>

                    <label className="flex items-center justify-between gap-3">
                      <span className="text-slate-600 dark:text-[#CBD5E1]">
                        {wa.indSourceLabel}
                      </span>
                      <select
                        value={editingMa.source}
                        onChange={(e) =>
                          updateMaConfig(editingMa.id, {
                            source: e.target.value as PriceSourceType,
                          })
                        }
                        className="w-36 h-8 px-2 rounded-lg bg-slate-50 dark:bg-[#080A0F] border border-slate-200 dark:border-[#232836] text-slate-900 dark:text-white font-mono-num"
                      >
                        {PRICE_SOURCES.map((src) => (
                          <option key={src} value={src}>
                            {src}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="flex items-center justify-between gap-3">
                      <span className="text-slate-600 dark:text-[#CBD5E1]">
                        {wa.indOffsetLabel}
                      </span>
                      <input
                        type="number"
                        min={-50}
                        max={50}
                        value={editingMa.offset}
                        onChange={(e) => {
                          const v = Number(e.target.value);
                          if (Number.isFinite(v)) {
                            updateMaConfig(editingMa.id, {
                              offset: Math.max(-50, Math.min(50, Math.round(v))),
                            });
                          }
                        }}
                        className="w-36 h-8 px-2.5 rounded-lg bg-slate-50 dark:bg-[#080A0F] border border-slate-200 dark:border-[#232836] text-slate-900 dark:text-white font-mono-num"
                      />
                    </label>
                  </>
                ) : (
                  <>
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-slate-600 dark:text-[#CBD5E1]">
                        {wa.indColorLabel}
                      </span>
                      <div className="flex items-center gap-1.5">
                        {MA_COLORS.map((col) => (
                          <button
                            key={col}
                            type="button"
                            onClick={() =>
                              updateMaConfig(editingMa.id, { color: col })
                            }
                            className={`w-5 h-5 rounded-full border cursor-pointer ${
                              editingMa.color.toLowerCase() === col.toLowerCase()
                                ? 'ring-2 ring-[#2962FF] border-white'
                                : 'border-slate-300 dark:border-[#2B3142]'
                            }`}
                            style={{ backgroundColor: col }}
                          />
                        ))}
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-3">
                      <span className="text-slate-600 dark:text-[#CBD5E1]">
                        {wa.indWidthLabel}
                      </span>
                      <div className="inline-flex items-center gap-1">
                        {[1, 2, 3, 4].map((w) => (
                          <button
                            key={w}
                            type="button"
                            onClick={() =>
                              updateMaConfig(editingMa.id, { lineWidth: w })
                            }
                            className={`h-7 w-8 rounded-md font-mono-num text-xs border cursor-pointer ${
                              editingMa.lineWidth === w
                                ? 'border-[#2962FF] bg-[#2962FF]/15 text-[#2962FF] dark:text-[#60A5FA] font-bold'
                                : 'border-slate-200 dark:border-[#232836] text-slate-500'
                            }`}
                          >
                            {w}px
                          </button>
                        ))}
                      </div>
                    </div>
                  </>
                )
              ) : settingsTab === 'inputs' ? (
                <>
                  <label className="flex items-center justify-between gap-3">
                    <span className="text-slate-600 dark:text-[#CBD5E1]">
                      {wa.indLengthLabel}
                    </span>
                    <input
                      type="number"
                      min={1}
                      max={200}
                      value={rsiConfig.length}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        if (Number.isFinite(v)) {
                          setRsiConfig((prev) => ({
                            ...prev,
                            length: Math.max(1, Math.min(200, Math.round(v))),
                          }));
                        }
                      }}
                      className="w-36 h-8 px-2.5 rounded-lg bg-slate-50 dark:bg-[#080A0F] border border-slate-200 dark:border-[#232836] text-slate-900 dark:text-white font-mono-num"
                    />
                  </label>

                  <label className="flex items-center justify-between gap-3">
                    <span className="text-slate-600 dark:text-[#CBD5E1]">
                      {wa.indSourceLabel}
                    </span>
                    <select
                      value={rsiConfig.source}
                      onChange={(e) =>
                        setRsiConfig((prev) => ({
                          ...prev,
                          source: e.target.value as PriceSourceType,
                        }))
                      }
                      className="w-36 h-8 px-2 rounded-lg bg-slate-50 dark:bg-[#080A0F] border border-slate-200 dark:border-[#232836] text-slate-900 dark:text-white font-mono-num"
                    >
                      {PRICE_SOURCES.map((src) => (
                        <option key={src} value={src}>
                          {src}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="flex items-center justify-between gap-3">
                    <span className="text-slate-600 dark:text-[#CBD5E1]">
                      {wa.indMaTypeLabel}
                    </span>
                    <select
                      value={rsiConfig.maType}
                      onChange={(e) =>
                        setRsiConfig((prev) => ({
                          ...prev,
                          maType: e.target.value as MaType | 'none',
                        }))
                      }
                      className="w-36 h-8 px-2 rounded-lg bg-slate-50 dark:bg-[#080A0F] border border-slate-200 dark:border-[#232836] text-slate-900 dark:text-white font-mono-num"
                    >
                      <option value="none">{lang === 'fa' ? 'بدون میانگین' : 'None'}</option>
                      {MA_TYPES.map((mt) => (
                        <option key={mt} value={mt}>
                          {mt}
                        </option>
                      ))}
                    </select>
                  </label>

                  {rsiConfig.maType !== 'none' && (
                    <label className="flex items-center justify-between gap-3">
                      <span className="text-slate-600 dark:text-[#CBD5E1]">
                        {wa.indMaLengthLabel}
                      </span>
                      <input
                        type="number"
                        min={1}
                        max={100}
                        value={rsiConfig.maLength}
                        onChange={(e) => {
                          const v = Number(e.target.value);
                          if (Number.isFinite(v)) {
                            setRsiConfig((prev) => ({
                              ...prev,
                              maLength: Math.max(
                                1,
                                Math.min(100, Math.round(v)),
                              ),
                            }));
                          }
                        }}
                        className="w-36 h-8 px-2.5 rounded-lg bg-slate-50 dark:bg-[#080A0F] border border-slate-200 dark:border-[#232836] text-slate-900 dark:text-white font-mono-num"
                      />
                    </label>
                  )}

                  <label className="flex items-center justify-between gap-3">
                    <span className="text-slate-600 dark:text-[#CBD5E1]">
                      {wa.indOverboughtLabel}
                    </span>
                    <input
                      type="number"
                      min={51}
                      max={99}
                      value={rsiConfig.overbought}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        if (Number.isFinite(v)) {
                          setRsiConfig((prev) => ({
                            ...prev,
                            overbought: Math.max(
                              51,
                              Math.min(99, Math.round(v)),
                            ),
                          }));
                        }
                      }}
                      className="w-36 h-8 px-2.5 rounded-lg bg-slate-50 dark:bg-[#080A0F] border border-slate-200 dark:border-[#232836] text-slate-900 dark:text-white font-mono-num"
                    />
                  </label>

                  <label className="flex items-center justify-between gap-3">
                    <span className="text-slate-600 dark:text-[#CBD5E1]">
                      {wa.indOversoldLabel}
                    </span>
                    <input
                      type="number"
                      min={1}
                      max={49}
                      value={rsiConfig.oversold}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        if (Number.isFinite(v)) {
                          setRsiConfig((prev) => ({
                            ...prev,
                            oversold: Math.max(1, Math.min(49, Math.round(v))),
                          }));
                        }
                      }}
                      className="w-36 h-8 px-2.5 rounded-lg bg-slate-50 dark:bg-[#080A0F] border border-slate-200 dark:border-[#232836] text-slate-900 dark:text-white font-mono-num"
                    />
                  </label>
                </>
              ) : (
                <>
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-slate-600 dark:text-[#CBD5E1]">
                      {wa.indColorLabel}
                    </span>
                    <div className="flex items-center gap-1.5">
                      {['#7E57C2', '#3B82F6', '#06B6D4', '#EC4899', '#E2E8F0'].map(
                        (col) => (
                          <button
                            key={col}
                            type="button"
                            onClick={() =>
                              setRsiConfig((prev) => ({ ...prev, color: col }))
                            }
                            className={`w-5 h-5 rounded-full border cursor-pointer ${
                              rsiConfig.color.toLowerCase() === col.toLowerCase()
                                ? 'ring-2 ring-[#2962FF] border-white'
                                : 'border-slate-300 dark:border-[#2B3142]'
                            }`}
                            style={{ backgroundColor: col }}
                          />
                        ),
                      )}
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-3">
                    <span className="text-slate-600 dark:text-[#CBD5E1]">
                      {wa.indMaColorLabel}
                    </span>
                    <div className="flex items-center gap-1.5">
                      {['#F59E0B', '#EAB308', '#38BDF8', '#EC4899', '#FFFFFF'].map(
                        (col) => (
                          <button
                            key={col}
                            type="button"
                            onClick={() =>
                              setRsiConfig((prev) => ({
                                ...prev,
                                maColor: col,
                              }))
                            }
                            className={`w-5 h-5 rounded-full border cursor-pointer ${
                              rsiConfig.maColor.toLowerCase() === col.toLowerCase()
                                ? 'ring-2 ring-[#2962FF] border-white'
                                : 'border-slate-300 dark:border-[#2B3142]'
                            }`}
                            style={{ backgroundColor: col }}
                          />
                        ),
                      )}
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-3">
                    <span className="text-slate-600 dark:text-[#CBD5E1]">
                      {wa.indWidthLabel}
                    </span>
                    <div className="inline-flex items-center gap-1">
                      {[1, 2, 3, 4].map((w) => (
                        <button
                          key={w}
                          type="button"
                          onClick={() =>
                            setRsiConfig((prev) => ({ ...prev, lineWidth: w }))
                          }
                          className={`h-7 w-8 rounded-md font-mono-num text-xs border cursor-pointer ${
                            rsiConfig.lineWidth === w
                              ? 'border-[#2962FF] bg-[#2962FF]/15 text-[#2962FF] dark:text-[#60A5FA] font-bold'
                              : 'border-slate-200 dark:border-[#232836] text-slate-500'
                          }`}
                        >
                          {w}px
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              )}
            </div>

            <div className="px-4 py-3 border-t border-slate-200 dark:border-[#1E2330] flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  if (editingMa) {
                    updateMaConfig(editingMa.id, {
                      type: 'SMA',
                      length: 7,
                      source: 'close',
                      offset: 0,
                      color: '#F59E0B',
                      lineWidth: 2,
                    });
                  } else {
                    setRsiConfig((prev) => ({
                      ...DEFAULT_RSI_CONFIG,
                      enabled: prev.enabled,
                      visible: true,
                    }));
                  }
                }}
                className="inline-flex items-center gap-1.5 text-xs text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{wa.indResetDefaults}</span>
              </button>

              <button
                type="button"
                onClick={() => setEditingIndicator(null)}
                className="h-8 px-4 rounded-lg bg-[#2962FF] hover:bg-[#1E53E5] text-white text-xs font-semibold cursor-pointer"
              >
                {wa.indDoneBtn}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 4. Alerts Viewer Modal ("ببینم رو چیا الارم دارم") */}
      {alertsModalOpen && (
        <div
          dir={lang === 'fa' ? 'rtl' : 'ltr'}
          className="fixed inset-0 z-50 flex items-start justify-center pt-16 px-4 bg-black/60 backdrop-blur-[2px]"
          onClick={() => setAlertsModalOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xl rounded-2xl bg-white dark:bg-[#0E1118] border border-slate-200 dark:border-[#232836] shadow-2xl overflow-hidden flex flex-col max-h-[78vh]"
          >
            <div className="px-4 py-3 border-b border-slate-200 dark:border-[#1E2330] flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Bell className="w-4 h-4 text-[#F23645]" />
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  {wa.alertsModalTitle}
                </h3>
                <span className="px-1.5 py-0.5 rounded-full bg-[#F23645]/15 text-[#F23645] text-[11px] font-mono-num font-bold">
                  {activeAlarms.length}
                </span>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowAlarmLines((prev) => !prev)}
                  className={`h-7 px-2.5 inline-flex items-center gap-1.5 rounded-lg border text-[11px] font-medium cursor-pointer ${
                    showAlarmLines
                      ? 'border-[#2962FF]/50 bg-[#2962FF]/10 text-[#2962FF] dark:text-[#60A5FA]'
                      : 'border-slate-200 dark:border-[#232836] text-slate-500'
                  }`}
                >
                  {showAlarmLines ? (
                    <Eye className="w-3.5 h-3.5" />
                  ) : (
                    <EyeOff className="w-3.5 h-3.5" />
                  )}
                  <span>{wa.alertsShowOnChartLabel}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setAlertsModalOpen(false)}
                  className="p-1 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Coins with Active Alarms Summary Strip */}
            {activeCoinsSummary.length > 0 && (
              <div className="px-4 py-2.5 border-b border-slate-200 dark:border-[#1E2330] bg-slate-50/70 dark:bg-[#0A0C12] flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] text-slate-500 dark:text-[#94A3B8]">
                  {wa.alertsCoinsSummaryLabel}
                </span>
                {activeCoinsSummary.map((item) => (
                  <button
                    key={item.symbol}
                    type="button"
                    onClick={() =>
                      handleJumpToCoin(item.symbol, item.baseAsset)
                    }
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[11px] font-mono-num font-semibold cursor-pointer transition-colors ${
                      item.symbol === symbol
                        ? 'border-[#2962FF] bg-[#2962FF]/15 text-[#2962FF] dark:text-[#60A5FA]'
                        : 'border-slate-200 dark:border-[#232836] bg-white dark:bg-[#111520] text-slate-700 dark:text-slate-200 hover:border-[#2962FF]/60'
                    }`}
                  >
                    <span>{item.baseAsset}</span>
                    <span className="px-1 rounded-full bg-[#F23645] text-white text-[9px] leading-tight">
                      {item.count}
                    </span>
                  </button>
                ))}
              </div>
            )}

            {/* Tabs + Directional [All | ↑ | ↓] Filter Capsule */}
            <div className="px-4 py-2 border-b border-slate-200 dark:border-[#1E2330] flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-4">
                {(
                  [
                    ['all', `${wa.alertsAllCoinsTab} (${activeAlarms.length})`],
                    [
                      'current',
                      `${wa.alertsCurrentCoinTab} (${currentCoinAlarms.length})`,
                    ],
                    [
                      'triggered',
                      `${wa.alertsTriggeredTab} (${triggeredAlarms.length})`,
                    ],
                  ] as const
                ).map(([tabKey, label]) => (
                  <button
                    key={tabKey}
                    type="button"
                    onClick={() => setAlertsTab(tabKey)}
                    className={`pb-1.5 text-xs font-semibold border-b-2 transition-colors cursor-pointer ${
                      alertsTab === tabKey
                        ? 'border-[#2962FF] text-[#2962FF] dark:text-[#60A5FA]'
                        : 'border-transparent text-slate-500 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <AlarmDirectionCapsule
                value={alertsDirFilter}
                onChange={setAlertsDirFilter}
                lang={lang}
                size="sm"
              />
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-[#171B26]">
              {(() => {
                const baseList =
                  alertsTab === 'all'
                    ? activeAlarms
                    : alertsTab === 'current'
                      ? currentCoinAlarms
                      : triggeredAlarms;
                const list =
                  alertsDirFilter === 'all'
                    ? baseList
                    : baseList.filter((al) => al.condition === alertsDirFilter);
                if (list.length === 0) {
                  return (
                    <div className="p-8 text-center text-xs text-slate-500 dark:text-[#94A3B8]">
                      {wa.alertsEmptyState}
                    </div>
                  );
                }
                return list.map((al) => {
                  const tk = tickerMap.get(al.symbol);
                  const livePrice = tk?.price;
                  const distPct =
                    livePrice && livePrice > 0
                      ? ((al.targetPrice - livePrice) / livePrice) * 100
                      : null;
                  return (
                    <div
                      key={al.id}
                      onClick={() => handleJumpToCoin(al.symbol, al.baseAsset)}
                      className="px-4 py-2.5 flex items-center justify-between gap-3 hover:bg-slate-50 dark:hover:bg-[#141824] cursor-pointer"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <CoinBadge baseAsset={al.baseAsset} size="sm" />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-display text-xs font-bold text-slate-900 dark:text-white">
                              {al.symbol}
                            </span>
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                                al.condition === 'above'
                                  ? 'bg-amber-500/15 text-amber-600 dark:text-[#FBBF24]'
                                  : al.condition === 'below'
                                    ? 'bg-sky-500/15 text-sky-600 dark:text-[#38BDF8]'
                                    : 'bg-purple-500/15 text-purple-600 dark:text-[#C084FC]'
                              }`}
                            >
                              {al.condition === 'above'
                                ? t.alarmPanel.above
                                : al.condition === 'below'
                                  ? t.alarmPanel.below
                                  : 'Cross'}
                            </span>
                            {al.triggerMode === 'candle_close' && (
                              <span className="px-1.5 py-0.5 rounded bg-indigo-500/10 text-indigo-600 dark:text-[#A5B4FC] text-[10px] font-mono-num">
                                {al.confirmTimeframe ?? 'Close'}
                              </span>
                            )}
                          </div>
                          {al.note && (
                            <div className="text-[11px] text-slate-500 dark:text-[#94A3B8] truncate">
                              {al.note}
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="text-end font-mono-num shrink-0" dir="ltr">
                        <div className="text-xs font-bold text-slate-900 dark:text-white">
                          ${formatPrice(al.targetPrice)}
                        </div>
                        {distPct !== null && (
                          <div
                            className={`text-[10px] ${
                              distPct >= 0
                                ? 'text-emerald-600 dark:text-[#34D399]'
                                : 'text-rose-600 dark:text-[#FB7185]'
                            }`}
                          >
                            {distPct >= 0 ? '+' : ''}
                            {distPct.toFixed(2)}%
                          </div>
                        )}
                      </div>
                    </div>
                  );
                });
              })()}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

export default memo(WatchlistAnalysisChart);
