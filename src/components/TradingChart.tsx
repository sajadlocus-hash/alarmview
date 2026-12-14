import {
  AreaSeries,
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  HistogramSeries,
  LineSeries,
  LineStyle,
  PriceScaleMode,
  createChart,
  type AutoscaleInfo,
  type IChartApi,
  type IPriceLine,
  type ISeriesApi,
  type Time,
} from 'lightweight-charts';
import {
  ArrowDownRight,
  ArrowUpRight,
  Bell,
  CandlestickChart,
  Check,
  ChevronsRight,
  Clock,
  GripVertical,
  Image as ImageIcon,
  Loader2,
  Maximize2,
  MessageSquareText,
  Plus,
  X,
  Zap,
} from 'lucide-react';
import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import type {
  AlarmCondition,
  AlarmTriggerMode,
  AppLanguage,
  AppTheme,
  CandleBar,
  ChartInterval,
  PriceAlarm,
} from '../../shared/types';
import {
  computeRsiLiveState,
  computeRsiSeries,
  computeSmaSeries,
  evaluateRsiFromLiveState,
} from '../../shared/indicators';
import {
  formatBaseVolume,
  formatCountdown,
  formatPrice,
  formatTimeframeDisplay,
  getCandleRemainingSeconds,
  getIntervalSeconds,
  getPricePrecision,
} from '../lib/format';
import { buildScopedStorageKey } from '../lib/scopedStorage';
import { getTranslations } from '../lib/i18n';
import { RsiBandPrimitive } from '../lib/rsiBandPrimitive';

const QUICK_TIMEFRAME_OPTIONS: ChartInterval[] = [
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

interface TradingChartProps {
  symbol: string;
  bars: CandleBar[];
  interval: ChartInterval;
  chartType: 'candles' | 'area';
  showVolume: boolean;
  alarms: PriceAlarm[];
  currentPrice?: number;
  loading: boolean;
  loadingMoreHistory?: boolean;
  hasMoreHistory?: boolean;
  error: string | null;
  lang: AppLanguage;
  theme: AppTheme;
  userScopeKey?: string;
  onSelectPrice: (price: number) => void;
  onQuickCreateAlarm: (input: {
    targetPrice: number;
    condition: AlarmCondition;
    triggerMode?: AlarmTriggerMode;
    confirmTimeframe?: ChartInterval;
    timeframes: ChartInterval[];
    textOnly?: boolean;
    showSma7?: boolean;
    showRsi?: boolean;
    note: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  onMoveAlarm: (alarm: PriceAlarm, newPrice: number) => void;
  onDeleteAlarm?: (alarmId: string) => void;
  onCandleClose?: () => void;
  onSelectInterval?: (tf: ChartInterval) => void;
  onLoadOlderHistory?: (oldestBarTime: number) => void;
}

interface OhlcReadout {
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  isBull: boolean;
}

interface AlarmCoord {
  alarm: PriceAlarm;
  y: number;
}

interface LastPriceCoord {
  y: number;
  isBull: boolean;
}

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

function TradingChart({
  symbol,
  bars,
  interval,
  chartType,
  showVolume,
  alarms,
  currentPrice,
  loading,
  loadingMoreHistory = false,
  hasMoreHistory = true,
  error,
  lang,
  theme,
  userScopeKey,
  onSelectPrice,
  onQuickCreateAlarm,
  onMoveAlarm,
  onDeleteAlarm,
  onCandleClose,
  onSelectInterval,
  onLoadOlderHistory,
}: TradingChartProps) {
  const t = getTranslations(lang);
  const themeRef = useRef<AppTheme>(theme);
  themeRef.current = theme;

  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const seriesRef = useRef<ISeriesApi<'Candlestick'> | ISeriesApi<'Area'> | null>(
    null,
  );
  const volumeSeriesRef = useRef<ISeriesApi<'Histogram'> | null>(null);
  const sma7SeriesRef = useRef<ISeriesApi<'Line'> | null>(null);
  const rsiSeriesRef = useRef<ISeriesApi<'Line'> | null>(null);
  const priceLinesRef = useRef<Map<string, IPriceLine>>(new Map());
  const fittedDatasetRef = useRef<string>('');
  const prevDatasetMetaRef = useRef<{
    key: string;
    firstTime: number;
    length: number;
  } | null>(null);
  const isApplyingDataRef = useRef<boolean>(false);
  const syncRafRef = useRef<number | null>(null);
  const hoverRafRef = useRef<number | null>(null);
  const pendingHoverRef = useRef<{ price: number; y: number } | null>(null);
  const lastOhlcKeyRef = useRef<string>('');
  const lastIndKeyRef = useRef<string>('');

  const onSelectPriceRef = useRef(onSelectPrice);
  onSelectPriceRef.current = onSelectPrice;
  const onMoveAlarmRef = useRef(onMoveAlarm);
  onMoveAlarmRef.current = onMoveAlarm;
  const onDeleteAlarmRef = useRef(onDeleteAlarm);
  onDeleteAlarmRef.current = onDeleteAlarm;
  const onCandleCloseRef = useRef(onCandleClose);
  onCandleCloseRef.current = onCandleClose;
  const onLoadOlderHistoryRef = useRef(onLoadOlderHistory);
  onLoadOlderHistoryRef.current = onLoadOlderHistory;
  const loadingMoreHistoryRef = useRef(loadingMoreHistory);
  loadingMoreHistoryRef.current = loadingMoreHistory;
  const hasMoreHistoryRef = useRef(hasMoreHistory);
  hasMoreHistoryRef.current = hasMoreHistory;
  const [isScrolledBack, setIsScrolledBack] = useState<boolean>(false);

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
    return Array.from(byTime.values()).sort((a, b) => a.time - b.time);
  }, [bars]);

  const [hoveredOhlc, setHoveredOhlc] = useState<OhlcReadout | null>(null);
  const [hoveredIndicators, setHoveredIndicators] = useState<{
    sma7: number | null;
    rsi14: number | null;
  } | null>(null);
  const [hoverPrice, setHoverPrice] = useState<number | null>(null);
  const [hoverY, setHoverY] = useState<number | null>(null);
  const [priceScaleWidth, setPriceScaleWidth] = useState<number>(64);
  const [chartWidth, setChartWidth] = useState<number>(800);
  const [chartHeight, setChartHeight] = useState<number>(460);
  const [pane0Height, setPane0Height] = useState<number>(432);
  const pane0HeightRef = useRef<number>(432);
  pane0HeightRef.current = pane0Height;
  const [alarmCoords, setAlarmCoords] = useState<AlarmCoord[]>([]);
  const [lastPriceCoord, setLastPriceCoord] = useState<LastPriceCoord | null>(
    null,
  );
  const [hoveredAlarmId, setHoveredAlarmId] = useState<string | null>(null);
  const [isPlusHovered, setIsPlusHovered] = useState<boolean>(false);
  const [touchPinned, setTouchPinned] = useState<boolean>(false);
  const logScaleStorageKey = buildScopedStorageKey(
    'alarmview_chart_log_scale',
    userScopeKey,
  );
  const sma7StorageKey = buildScopedStorageKey(
    'alarmview_chart_sma7',
    userScopeKey,
  );
  const rsiStorageKey = buildScopedStorageKey(
    'alarmview_chart_rsi',
    userScopeKey,
  );

  const [isLogScale, setIsLogScale] = useState<boolean>(() => {
    try {
      const stored = window.localStorage.getItem(logScaleStorageKey);
      return stored === null ? true : stored === '1';
    } catch {
      return true;
    }
  });
  const [isAutoScale, setIsAutoScale] = useState<boolean>(true);
  const [showSma7, setShowSma7] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(sma7StorageKey) === '1';
    } catch {
      return false;
    }
  });
  const [showRsi, setShowRsi] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(rsiStorageKey) === '1';
    } catch {
      return false;
    }
  });
  const showSma7Ref = useRef<boolean>(showSma7);
  showSma7Ref.current = showSma7;
  const showRsiRef = useRef<boolean>(showRsi);
  showRsiRef.current = showRsi;
  const isLogScaleRef = useRef<boolean>(isLogScale);
  isLogScaleRef.current = isLogScale;
  const isAutoScaleRef = useRef<boolean>(isAutoScale);
  isAutoScaleRef.current = isAutoScale;
  const lastPointerTypeRef = useRef<'mouse' | 'touch' | 'pen'>('mouse');
  const touchPinnedRef = useRef(false);
  touchPinnedRef.current = touchPinned;

  const [quickDraft, setQuickDraft] = useState<{
    price: number;
    y: number;
    condition: 'above' | 'below';
    triggerMode: AlarmTriggerMode;
    confirmTimeframe: ChartInterval;
    timeframes: ChartInterval[];
    textOnly: boolean;
    showSma7: boolean;
    showRsi: boolean;
    note: string;
  } | null>(null);
  const [quickSubmitting, setQuickSubmitting] = useState<boolean>(false);
  const [quickError, setQuickError] = useState<string | null>(null);
  const [dragState, setDragState] = useState<{
    alarm: PriceAlarm;
    currentPrice: number;
    y: number;
  } | null>(null);

  const lastBar =
    normalizedBars.length > 0
      ? normalizedBars[normalizedBars.length - 1]
      : null;
  const lastBarRef = useRef<CandleBar | null>(lastBar);
  lastBarRef.current = lastBar;

  const [remainingSec, setRemainingSec] = useState<number>(() =>
    getCandleRemainingSeconds(interval, lastBar?.time),
  );

  const dragRef = useRef<{
    alarm: PriceAlarm;
    startY: number;
    currentPrice: number;
    moved: boolean;
  } | null>(null);
  const dragCleanupRef = useRef<(() => void) | null>(null);
  const plusHoverRef = useRef(false);
  const quickDraftRef = useRef(quickDraft);
  quickDraftRef.current = quickDraft;
  const quickOpenedAtRef = useRef<number>(0);
  const hoverYRef = useRef<number | null>(null);
  hoverYRef.current = hoverY;

  const visibleAlarms = useMemo(
    () =>
      alarms.filter(
        (a) =>
          a.status === 'active' &&
          a.triggerMode !== 'candle_close' &&
          a.targetPrice > 0,
      ),
    [alarms],
  );
  const visibleAlarmsRef = useRef(visibleAlarms);
  visibleAlarmsRef.current = visibleAlarms;

  const barByTime = useMemo(() => {
    const map = new Map<number, CandleBar>();
    for (const b of normalizedBars) {
      map.set(b.time, b);
    }
    return map;
  }, [normalizedBars]);

  const barByTimeRef = useRef(barByTime);
  barByTimeRef.current = barByTime;

  const sma7Values = useMemo(
    () => computeSmaSeries(normalizedBars, 7),
    [normalizedBars],
  );
  const rsi14Values = useMemo(
    () => computeRsiSeries(normalizedBars, 14),
    [normalizedBars],
  );
  const rsiLiveState = useMemo(
    () => computeRsiLiveState(normalizedBars, 14),
    [normalizedBars],
  );

  const normalizedBarsRef = useRef<CandleBar[]>([]);
  const prevNormalizedBarsRef = useRef<CandleBar[] | null>(null);
  if (prevNormalizedBarsRef.current !== normalizedBars) {
    prevNormalizedBarsRef.current = normalizedBars;
    normalizedBarsRef.current = [...normalizedBars];
  }
  const sma7ValuesRef = useRef(sma7Values);
  sma7ValuesRef.current = sma7Values;
  const rsi14ValuesRef = useRef(rsi14Values);
  rsi14ValuesRef.current = rsi14Values;
  const rsiLiveStateRef = useRef(rsiLiveState);
  rsiLiveStateRef.current = rsiLiveState;

  const [liveTickRsi14, setLiveTickRsi14] = useState<number | null>(null);
  const [liveTickSma7, setLiveTickSma7] = useState<number | null>(null);

  useEffect(() => {
    setLiveTickRsi14(null);
    setLiveTickSma7(null);
  }, [normalizedBars]);

  const { sma7ByTime, rsi14ByTime, latestSma7, latestRsi14 } = useMemo(() => {
    const smaMap = new Map<number, number>();
    const rsiMap = new Map<number, number>();
    let lastSma: number | null = null;
    let lastRsi: number | null = null;
    for (let i = 0; i < normalizedBars.length; i += 1) {
      const tSec = normalizedBars[i].time;
      const sVal = sma7Values[i];
      if (sVal !== null && Number.isFinite(sVal)) {
        smaMap.set(tSec, sVal);
        lastSma = sVal;
      }
      const rVal = rsi14Values[i];
      if (rVal !== null && Number.isFinite(rVal)) {
        rsiMap.set(tSec, rVal);
        lastRsi = rVal;
      }
    }
    return {
      sma7ByTime: smaMap,
      rsi14ByTime: rsiMap,
      latestSma7: lastSma,
      latestRsi14: lastRsi,
    };
  }, [normalizedBars, rsi14Values, sma7Values]);

  const sma7ByTimeRef = useRef(sma7ByTime);
  sma7ByTimeRef.current = sma7ByTime;
  const rsi14ByTimeRef = useRef(rsi14ByTime);
  rsi14ByTimeRef.current = rsi14ByTime;

  const displaySma7 = hoveredIndicators
    ? hoveredIndicators.sma7
    : (liveTickSma7 ?? latestSma7);
  const displayRsi14 = hoveredIndicators
    ? hoveredIndicators.rsi14
    : (liveTickRsi14 ?? latestRsi14);

  const displayOhlc: OhlcReadout | null =
    hoveredOhlc ??
    (lastBar
      ? {
          open: lastBar.open,
          high: lastBar.high,
          low: lastBar.low,
          close: lastBar.close,
          volume: lastBar.volume,
          isBull: lastBar.close >= lastBar.open,
        }
      : null);

  // Live 1-second candle close countdown timer
  useEffect(() => {
    setRemainingSec(getCandleRemainingSeconds(interval, lastBar?.time));
    const step = getIntervalSeconds(interval);
    let prevRemaining = getCandleRemainingSeconds(interval, lastBar?.time);

    const timer = window.setInterval(() => {
      const next = getCandleRemainingSeconds(interval, lastBarRef.current?.time);
      const rolloverThreshold = interval === '1M' ? 27 * 86400 : step - 3;
      if (prevRemaining <= 2 && next >= rolloverThreshold) {
        onCandleCloseRef.current?.();
      }
      prevRemaining = next;
      setRemainingSec(next);
    }, 1000);

    return () => window.clearInterval(timer);
  }, [interval, lastBar?.time]);

  const countdownText = formatCountdown(remainingSec);

  const syncAlarmCoords = useCallback(() => {
    const chart = chartRef.current;
    const series = seriesRef.current;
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
    const width = container.clientWidth || 800;
    const height = container.clientHeight || 460;
    const rawPane0H = chart.paneSize(0).height;
    const nextPane0H =
      rawPane0H > 0 ? Math.min(height, rawPane0H) : Math.max(120, height - 28);
    setChartWidth((prev) => (prev === width ? prev : width));
    setChartHeight((prev) => (prev === height ? prev : height));
    setPane0Height((prev) => (Math.abs(prev - nextPane0H) < 1 ? prev : nextPane0H));

    const nextCoords: AlarmCoord[] = [];
    for (const alarm of visibleAlarmsRef.current) {
      const target =
        dragRef.current?.alarm.id === alarm.id
          ? dragRef.current.currentPrice
          : alarm.targetPrice;
      const y = series.priceToCoordinate(target);
      if (y !== null && Number.isFinite(y)) {
        nextCoords.push({ alarm, y: Number(y) });
      }
    }

    setAlarmCoords((prev) => {
      if (
        prev.length === nextCoords.length &&
        prev.every(
          (p, i) =>
            p.alarm.id === nextCoords[i].alarm.id &&
            p.alarm.targetPrice === nextCoords[i].alarm.targetPrice &&
            p.alarm.status === nextCoords[i].alarm.status &&
            p.alarm.condition === nextCoords[i].alarm.condition &&
            Math.abs(p.y - nextCoords[i].y) < 0.5,
        )
      ) {
        return prev;
      }
      return nextCoords;
    });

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
    if (quickDraftRef.current) {
      const qy = series.priceToCoordinate(quickDraftRef.current.price);
      if (qy !== null && Number.isFinite(qy)) {
        const nextY = Number(qy);
        setQuickDraft((prev) =>
          prev && Math.abs(prev.y - nextY) >= 0.5 ? { ...prev, y: nextY } : prev,
        );
      }
    } else if (hoverYRef.current !== null && !dragRef.current) {
      const resynced = series.coordinateToPrice(hoverYRef.current);
      if (
        resynced !== null &&
        Number.isFinite(Number(resynced)) &&
        Number(resynced) > 0
      ) {
        const num = Number(resynced);
        const { precision } = getPricePrecision(num);
        const snapped = Number(num.toFixed(precision));
        setHoverPrice((prev) => (prev === snapped ? prev : snapped));
      }
    }
  }, []);

  useEffect(() => {
    setQuickDraft(null);
    setQuickError(null);
    setTouchPinned(false);
    lastOhlcKeyRef.current = '';
    lastIndKeyRef.current = '';
    setHoveredOhlc(null);
    setHoveredIndicators(null);
    setHoverPrice(null);
    setHoverY(null);
  }, [symbol]);

  useEffect(() => {
    if (!quickDraft) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !quickSubmitting) {
        quickDraftRef.current = null;
        setQuickDraft(null);
        setQuickError(null);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [quickDraft, quickSubmitting]);

  const scheduleSyncCoords = useCallback(() => {
    if (syncRafRef.current !== null) return;
    syncRafRef.current = window.requestAnimationFrame(() => {
      syncRafRef.current = null;
      syncAlarmCoords();
    });
  }, [syncAlarmCoords]);

  // Mount chart instance once
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let isDisposed = false;
    const palette = getChartPalette(themeRef.current);
    const chart = createChart(container, {
      layout: {
        background: { type: ColorType.Solid, color: palette.bg },
        textColor: palette.textColor,
        fontFamily: "'JetBrains Mono', monospace",
        fontSize: 11,
      },
      grid: {
        vertLines: { visible: false },
        horzLines: { visible: false },
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: {
          color: palette.vertCrosshair,
          width: 1,
          style: LineStyle.Dashed,
          labelBackgroundColor: palette.vertLabelBg,
        },
        horzLine: {
          color: '#2962FF',
          width: 1,
          style: LineStyle.Dashed,
          labelBackgroundColor: '#2962FF',
        },
      },
      rightPriceScale: {
        borderColor: palette.borderColor,
        mode: isLogScaleRef.current
          ? PriceScaleMode.Logarithmic
          : PriceScaleMode.Normal,
        autoScale: isAutoScaleRef.current,
        scaleMargins: {
          top: 0.08,
          bottom: 0.25,
        },
      },
      timeScale: {
        borderColor: palette.borderColor,
        timeVisible: true,
        secondsVisible: false,
        rightOffset: 8,
        barSpacing: 9,
        minBarSpacing: 0.4,
        fixLeftEdge: false,
        fixRightEdge: false,
        lockVisibleTimeRangeOnResize: true,
      },
      handleScroll: {
        mouseWheel: true,
        pressedMouseMove: true,
        horzTouchDrag: true,
        vertTouchDrag: true,
      },
      handleScale: {
        axisPressedMouseMove: true,
        mouseWheel: true,
        pinch: true,
      },
      width: Math.max(container.clientWidth || 0, 300),
      height: Math.max(container.clientHeight || 0, 440),
    });

    chartRef.current = chart;
    const initWidth = Math.max(container.clientWidth || 0, 300);
    const initHeight = Math.max(container.clientHeight || 0, 440);
    setChartWidth(initWidth);
    setChartHeight(initHeight);
    setPane0Height(Math.max(120, initHeight - 28));

    const handleLogicalRangeChange = (range: { from: number; to: number } | null) => {
      if (isDisposed || chartRef.current !== chart) return;
      scheduleSyncCoords();
      if (isApplyingDataRef.current || !range) return;
      const list = normalizedBarsRef.current;
      if (list.length === 0) return;

      const scrolledLeft = range.to < list.length - 12;
      setIsScrolledBack((prev) => (prev === scrolledLeft ? prev : scrolledLeft));

      // Auto-load older historical candles when panning/zooming near the left edge
      if (
        range.from < 80 &&
        hasMoreHistoryRef.current &&
        !loadingMoreHistoryRef.current &&
        onLoadOlderHistoryRef.current
      ) {
        onLoadOlderHistoryRef.current(list[0].time);
      }
    };
    chart.timeScale().subscribeVisibleLogicalRangeChange(handleLogicalRangeChange);

    const resizeObserver = new ResizeObserver((entries) => {
      if (isDisposed || chartRef.current !== chart) return;
      for (const entry of entries) {
        const { width, height } = entry.contentRect;
        if (width > 0 && height > 0) {
          try {
            chart.applyOptions({ width, height });
            setChartWidth(width);
            setChartHeight(height);
            const p0H = chart.paneSize(0).height;
            if (p0H > 0) {
              setPane0Height(Math.min(height, p0H));
            }
            scheduleSyncCoords();
          } catch {
            // Ignore resize after chart disposal
          }
        }
      }
    });
    resizeObserver.observe(container);

    return () => {
      isDisposed = true;
      if (syncRafRef.current !== null) {
        window.cancelAnimationFrame(syncRafRef.current);
        syncRafRef.current = null;
      }
      if (hoverRafRef.current !== null) {
        window.cancelAnimationFrame(hoverRafRef.current);
        hoverRafRef.current = null;
      }
      resizeObserver.disconnect();
      chartRef.current = null;
      seriesRef.current = null;
      volumeSeriesRef.current = null;
      sma7SeriesRef.current = null;
      rsiSeriesRef.current = null;
      priceLinesRef.current.clear();
      try {
        chart.timeScale().unsubscribeVisibleLogicalRangeChange(handleLogicalRangeChange);
      } catch {
        // Ignore
      }
      try {
        chart.remove();
      } catch {
        // Ignore
      }
    };
  }, [scheduleSyncCoords]);

  // Fast theme & locale switching without rebuilding chart
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;
    const palette = getChartPalette(theme);
    chart.applyOptions({
      layout: {
        background: { type: ColorType.Solid, color: palette.bg },
        textColor: palette.textColor,
      },
      localization: {
        locale: lang === 'en' ? 'en-US' : 'fa-IR',
      },
      crosshair: {
        vertLine: {
          color: palette.vertCrosshair,
          labelBackgroundColor: palette.vertLabelBg,
        },
      },
      rightPriceScale: {
        borderColor: palette.borderColor,
      },
      timeScale: {
        borderColor: palette.borderColor,
      },
    });
    if (chart.panes().length > 1) {
      chart.priceScale('right', 1).applyOptions({
        borderColor: palette.borderColor,
      });
    }
  }, [theme, lang]);

  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;
    const intraday = interval !== '1d' && interval !== '1w' && interval !== '1M';
    chart.applyOptions({
      timeScale: {
        timeVisible: intraday,
      },
    });
  }, [interval]);

  // Create/swap main & volume series ONLY when chartType or showVolume changes (no tear-down on live ticks)
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;

    if (sma7SeriesRef.current) {
      try {
        chart.removeSeries(sma7SeriesRef.current);
      } catch {
        // Ignore
      }
      sma7SeriesRef.current = null;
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
    if (seriesRef.current) {
      chart.removeSeries(seriesRef.current);
      seriesRef.current = null;
      priceLinesRef.current.clear();
    }
    if (volumeSeriesRef.current) {
      chart.removeSeries(volumeSeriesRef.current);
      volumeSeriesRef.current = null;
    }
    fittedDatasetRef.current = '';

    chart.priceScale('right').applyOptions({
      mode: isLogScaleRef.current
        ? PriceScaleMode.Logarithmic
        : PriceScaleMode.Normal,
      autoScale: isAutoScaleRef.current,
      scaleMargins: {
        top: 0.08,
        bottom: showVolume ? 0.25 : 0.12,
      },
    });

    const series =
      chartType === 'candles'
        ? chart.addSeries(CandlestickSeries, {
            upColor: '#089981',
            downColor: '#F23645',
            borderUpColor: '#089981',
            borderDownColor: '#F23645',
            wickUpColor: '#089981',
            wickDownColor: '#F23645',
          })
        : chart.addSeries(AreaSeries, {
            lineColor: '#2962FF',
            topColor: 'rgba(41, 98, 255, 0.30)',
            bottomColor: 'rgba(41, 98, 255, 0.02)',
            lineWidth: 2,
          });

    seriesRef.current = series;

    if (showVolume) {
      const volSeries = chart.addSeries(HistogramSeries, {
        priceFormat: { type: 'volume' },
        priceScaleId: 'volume',
        lastValueVisible: false,
        priceLineVisible: false,
      });
      chart.priceScale('volume', 0).applyOptions({
        scaleMargins: {
          top: 0.80,
          bottom: 0,
        },
      });
      volumeSeriesRef.current = volSeries;
    }

    const handleCrosshairMove = (param: {
      time?: unknown;
      point?: { x: number; y: number };
      seriesData: Map<unknown, unknown>;
    }) => {
      if (
        dragRef.current ||
        plusHoverRef.current ||
        quickDraftRef.current ||
        touchPinnedRef.current ||
        !param.point ||
        !seriesRef.current
      ) {
        return;
      }

      if (param.point.y <= pane0HeightRef.current - 6) {
        const price = seriesRef.current.coordinateToPrice(param.point.y);
        if (price !== null && Number.isFinite(Number(price)) && Number(price) > 0) {
          const { precision } = getPricePrecision(Number(price));
          pendingHoverRef.current = {
            price: Number(Number(price).toFixed(precision)),
            y: param.point.y,
          };
          if (hoverRafRef.current === null) {
            hoverRafRef.current = window.requestAnimationFrame(() => {
              hoverRafRef.current = null;
              if (
                plusHoverRef.current ||
                quickDraftRef.current ||
                dragRef.current ||
                touchPinnedRef.current
              ) {
                return;
              }
              const pending = pendingHoverRef.current;
              if (pending) {
                setHoverPrice(pending.price);
                setHoverY(pending.y);
              }
            });
          }
        }
      } else {
        pendingHoverRef.current = null;
        setHoverPrice(null);
        setHoverY(null);
      }

      if (typeof param.time === 'number') {
        const hSma = sma7ByTimeRef.current.get(param.time) ?? null;
        const hRsi = rsi14ByTimeRef.current.get(param.time) ?? null;
        const indKey = `${hSma ?? ''}|${hRsi ?? ''}`;
        if (indKey !== lastIndKeyRef.current) {
          lastIndKeyRef.current = indKey;
          setHoveredIndicators({ sma7: hSma, rsi14: hRsi });
        }
      } else if (lastIndKeyRef.current !== '') {
        lastIndKeyRef.current = '';
        setHoveredIndicators(null);
      }

      const matchedBar =
        typeof param.time === 'number'
          ? barByTimeRef.current.get(param.time)
          : undefined;
      const volData = volumeSeriesRef.current
        ? (param.seriesData.get(volumeSeriesRef.current) as
            | { value?: number }
            | undefined)
        : undefined;
      const barData = param.seriesData.get(seriesRef.current) as
        | {
            open?: number;
            high?: number;
            low?: number;
            close?: number;
            value?: number;
          }
        | undefined;

      if (barData && typeof barData.open === 'number') {
        const closeVal = barData.close ?? barData.open;
        const volVal = volData?.value ?? matchedBar?.volume ?? 0;
        const ohlcKey = `${barData.open}|${barData.high}|${barData.low}|${closeVal}|${volVal}`;
        if (ohlcKey !== lastOhlcKeyRef.current) {
          lastOhlcKeyRef.current = ohlcKey;
          setHoveredOhlc({
            open: barData.open,
            high: barData.high ?? barData.open,
            low: barData.low ?? barData.open,
            close: closeVal,
            volume: volVal,
            isBull: closeVal >= barData.open,
          });
        }
      } else if (barData && typeof barData.value === 'number') {
        const volVal = volData?.value ?? matchedBar?.volume ?? 0;
        const ohlcKey = `A|${barData.value}|${volVal}`;
        if (ohlcKey !== lastOhlcKeyRef.current) {
          lastOhlcKeyRef.current = ohlcKey;
          setHoveredOhlc({
            open: barData.value,
            high: barData.value,
            low: barData.value,
            close: barData.value,
            volume: volVal,
            isBull: matchedBar ? matchedBar.close >= matchedBar.open : true,
          });
        }
      }
    };

    const handleClick = (param: { point?: { x: number; y: number } }) => {
      if (
        dragRef.current ||
        quickDraftRef.current ||
        !param.point ||
        !seriesRef.current ||
        param.point.y > pane0HeightRef.current - 6
      ) {
        return;
      }
      const clicked = seriesRef.current.coordinateToPrice(param.point.y);
      if (
        clicked !== null &&
        Number.isFinite(Number(clicked)) &&
        Number(clicked) > 0
      ) {
        const { precision } = getPricePrecision(Number(clicked));
        const snapped = Number(Number(clicked).toFixed(precision));
        onSelectPriceRef.current(snapped);
        if (lastPointerTypeRef.current === 'touch') {
          setHoverPrice(snapped);
          setHoverY(param.point.y);
          setTouchPinned(true);
        }
      }
    };

    chart.subscribeCrosshairMove(handleCrosshairMove);
    chart.subscribeClick(handleClick);

    return () => {
      if (chartRef.current !== chart) return;
      try {
        chart.unsubscribeCrosshairMove(handleCrosshairMove);
        chart.unsubscribeClick(handleClick);
      } catch {
        // Ignore
      }
    };
  }, [chartType, showVolume]);

  // Independent SMA(7) overlay series on Pane 0 (toggles without losing zoom)
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;

    if (sma7SeriesRef.current) {
      try {
        chart.removeSeries(sma7SeriesRef.current);
      } catch {
        // Ignore
      }
      sma7SeriesRef.current = null;
    }

    if (!showSma7) return;

    const refBars = normalizedBarsRef.current;
    const refClose =
      refBars.length > 0 ? refBars[refBars.length - 1].close : currentPrice ?? 1;
    const smaSeries = chart.addSeries(
      LineSeries,
      {
        color: '#F59E0B',
        lineWidth: 2,
        crosshairMarkerVisible: true,
        crosshairMarkerRadius: 3,
        lastValueVisible: true,
        priceLineVisible: false,
        title: 'SMA 7',
        priceFormat: {
          type: 'price',
          ...getPricePrecision(refClose),
        },
      },
      0,
    );
    sma7SeriesRef.current = smaSeries;

    const smaVals = sma7ValuesRef.current;
    const points: Array<{ time: Time; value: number }> = [];
    for (let i = 0; i < refBars.length; i += 1) {
      const val = smaVals[i];
      if (val !== null && Number.isFinite(val)) {
        points.push({ time: refBars[i].time as Time, value: val });
      }
    }
    smaSeries.setData(points);

    return () => {
      if (chartRef.current !== chart) return;
      if (sma7SeriesRef.current === smaSeries) {
        try {
          chart.removeSeries(smaSeries);
        } catch {
          // Ignore
        }
        sma7SeriesRef.current = null;
      }
    };
  }, [showSma7, chartType, showVolume]);

  // Independent RSI(14) bottom pane (Pane 1): continuous purple line + soft 30..70 band (no green/red fills)
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;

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

    if (!showRsi) {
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

    const rsiAutoscale = (original: () => AutoscaleInfo | null) => {
      const res = original();
      const rMin = res?.priceRange?.minValue ?? 30;
      const rMax = res?.priceRange?.maxValue ?? 70;
      return {
        priceRange: {
          minValue: Math.min(20, rMin),
          maxValue: Math.max(80, rMax),
        },
      };
    };

    const refBars = normalizedBarsRef.current;
    const rsiVals = rsi14ValuesRef.current;
    const points: Array<{ time: Time; value: number }> = [];
    for (let i = 0; i < refBars.length; i += 1) {
      const val = rsiVals[i];
      if (val !== null && Number.isFinite(val)) {
        points.push({ time: refBars[i].time as Time, value: val });
      }
    }

    // Clean TradingView purple (#7E57C2) RSI curve with soft 30..70 channel and no green/red fill strips
    const rsiSeries = chart.addSeries(
      LineSeries,
      {
        color: '#7E57C2',
        lineWidth: 2,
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
      70,
      30,
      themeRef.current === 'dark'
        ? 'rgba(126, 87, 194, 0.11)'
        : 'rgba(126, 87, 194, 0.08)',
    );
    rsiSeries.attachPrimitive(bandPrimitive);

    rsiSeries.createPriceLine({
      price: 70,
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
      price: 30,
      color: 'rgba(120, 123, 134, 0.55)',
      lineWidth: 1,
      lineStyle: LineStyle.Dashed,
      axisLabelVisible: false,
      title: '',
    });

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
      scaleMargins: {
        top: 0.12,
        bottom: 0.12,
      },
    });

    rsiSeriesRef.current = rsiSeries;

    rsiSeries.setData(points);

    scheduleSyncCoords();
    const rafId = window.requestAnimationFrame(() => scheduleSyncCoords());

    return () => {
      window.cancelAnimationFrame(rafId);
      if (chartRef.current !== chart) return;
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
  }, [showRsi, chartType, showVolume, scheduleSyncCoords]);

  // Stream/update candle & volume data in-place without resetting zoom on live 15s updates
  useEffect(() => {
    const chart = chartRef.current;
    const series = seriesRef.current;
    if (!chart || !series) return;

    if (normalizedBars.length === 0) {
      prevDatasetMetaRef.current = null;
      series.setData([]);
      volumeSeriesRef.current?.setData([]);
      sma7SeriesRef.current?.setData([]);
      rsiSeriesRef.current?.setData([]);
      scheduleSyncCoords();
      return;
    }

    const datasetKey = `${symbol}|${interval}|${chartType}|${showVolume}`;
    const isNewDataset = fittedDatasetRef.current !== datasetKey;
    const prevMeta = prevDatasetMetaRef.current;
    const prevRange = !isNewDataset ? chart.timeScale().getVisibleLogicalRange() : null;
    let prependedCount = 0;
    if (
      !isNewDataset &&
      prevMeta &&
      prevMeta.key === datasetKey &&
      normalizedBars[0].time < prevMeta.firstTime
    ) {
      const firstPrevIdx = normalizedBars.findIndex(
        (b) => b.time >= prevMeta.firstTime,
      );
      if (firstPrevIdx > 0) {
        prependedCount = firstPrevIdx;
      }
    }

    const referencePrice = normalizedBars[normalizedBars.length - 1].close;
    const priceFmt = {
      type: 'price' as const,
      ...getPricePrecision(referencePrice),
    };
    series.applyOptions({
      priceFormat: priceFmt,
    });

    isApplyingDataRef.current = true;
    try {
      if (chartType === 'candles') {
        (series as ISeriesApi<'Candlestick'>).setData(
          normalizedBars.map((b) => ({
            time: b.time as Time,
            open: b.open,
            high: b.high,
            low: b.low,
            close: b.close,
          })),
        );
      } else {
        (series as ISeriesApi<'Area'>).setData(
          normalizedBars.map((b) => ({
            time: b.time as Time,
            value: b.close,
          })),
        );
      }

      if (showVolume && volumeSeriesRef.current) {
        const lastBarIdx = normalizedBars.length - 1;
        volumeSeriesRef.current.setData(
          normalizedBars.map((b, idx) => {
            const isLast = idx === lastBarIdx;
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

      if (showSma7 && sma7SeriesRef.current) {
        sma7SeriesRef.current.applyOptions({ priceFormat: priceFmt });
        const smaPts: Array<{ time: Time; value: number }> = [];
        for (let i = 0; i < normalizedBars.length; i += 1) {
          const val = sma7Values[i];
          if (val !== null && Number.isFinite(val)) {
            smaPts.push({ time: normalizedBars[i].time as Time, value: val });
          }
        }
        sma7SeriesRef.current.setData(smaPts);
      }

      if (showRsi && rsiSeriesRef.current) {
        const rsiPts: Array<{ time: Time; value: number }> = [];
        for (let i = 0; i < normalizedBars.length; i += 1) {
          const val = rsi14Values[i];
          if (val !== null && Number.isFinite(val)) {
            rsiPts.push({ time: normalizedBars[i].time as Time, value: val });
          }
        }
        rsiSeriesRef.current.setData(rsiPts);
      }

      if (isNewDataset) {
        fittedDatasetRef.current = datasetKey;
        // Re-enable vertical auto-scale on symbol/timeframe change so candles are always centered & visible
        isAutoScaleRef.current = true;
        setIsAutoScale(true);
        chart.priceScale('right').applyOptions({ autoScale: true });

        const total = normalizedBars.length;
        const containerW = containerRef.current?.clientWidth || 800;
        const rightW = chart.priceScale('right').width() || 64;
        const plotW = Math.max(240, containerW - rightW);
        const targetBarSpacing = containerW < 640 ? 7.5 : 9.5;
        const visibleCount = Math.max(
          45,
          Math.min(125, Math.floor(plotW / targetBarSpacing)),
        );

        if (total <= visibleCount) {
          chart.timeScale().fitContent();
        } else {
          chart.timeScale().setVisibleLogicalRange({
            from: total - visibleCount,
            to: total + 8,
          });
        }
        setIsScrolledBack(false);
      } else if (prependedCount > 0 && prevRange) {
        // Shift logical window right by the exact number of newly prepended older candles (zero jump)
        chart.timeScale().setVisibleLogicalRange({
          from: prevRange.from + prependedCount,
          to: prevRange.to + prependedCount,
        });
      }

      prevDatasetMetaRef.current = {
        key: datasetKey,
        firstTime: normalizedBars[0].time,
        length: normalizedBars.length,
      };
    } finally {
      isApplyingDataRef.current = false;
    }

    scheduleSyncCoords();
  }, [
    normalizedBars,
    sma7Values,
    rsi14Values,
    symbol,
    interval,
    chartType,
    showVolume,
    showSma7,
    showRsi,
    scheduleSyncCoords,
  ]);

  // Smooth real-time tick update on the active candle + live SMA7/RSI14 whenever currentPrice updates
  useEffect(() => {
    const series = seriesRef.current;
    if (!series) return;
    if (!currentPrice || !Number.isFinite(currentPrice) || currentPrice <= 0) {
      return;
    }
    const list = normalizedBarsRef.current;
    if (list.length === 0) return;

    const lastIdx = list.length - 1;
    const last = list[lastIdx];
    const nextBar: CandleBar = {
      ...last,
      close: currentPrice,
      high: Math.max(last.high, currentPrice),
      low: Math.min(last.low, currentPrice),
    };
    const nextList = [...list];
    nextList[lastIdx] = nextBar;
    normalizedBarsRef.current = nextList;

    try {
      if (chartType === 'candles') {
        (series as ISeriesApi<'Candlestick'>).update({
          time: nextBar.time as Time,
          open: nextBar.open,
          high: nextBar.high,
          low: nextBar.low,
          close: nextBar.close,
        });
      } else {
        (series as ISeriesApi<'Area'>).update({
          time: nextBar.time as Time,
          value: nextBar.close,
        });
      }

      if (showVolume && volumeSeriesRef.current) {
        volumeSeriesRef.current.update({
          time: nextBar.time as Time,
          value: nextBar.volume,
          color:
            nextBar.close >= nextBar.open
              ? 'rgba(8, 153, 129, 0.85)'
              : 'rgba(242, 54, 69, 0.85)',
        });
      }

      // Live O(1) SMA(7) update matching TradingView real-time candle tick
      if (list.length >= 7) {
        let sum7 = currentPrice;
        for (let i = lastIdx - 6; i < lastIdx; i += 1) {
          sum7 += list[i].close;
        }
        const liveSma = sum7 / 7;
        sma7ByTimeRef.current.set(nextBar.time, liveSma);
        setLiveTickSma7(liveSma);
        if (showSma7Ref.current && sma7SeriesRef.current) {
          sma7SeriesRef.current.update({
            time: nextBar.time as Time,
            value: liveSma,
          });
        }
      }

      // Live O(1) Wilder RSI(14) update matching TradingView real-time candle tick
      const liveRsiState = rsiLiveStateRef.current;
      if (liveRsiState) {
        const liveRsi = evaluateRsiFromLiveState(liveRsiState, currentPrice);
        if (Number.isFinite(liveRsi)) {
          rsi14ByTimeRef.current.set(nextBar.time, liveRsi);
          setLiveTickRsi14(liveRsi);
          if (showRsiRef.current && rsiSeriesRef.current) {
            rsiSeriesRef.current.update({
              time: nextBar.time as Time,
              value: liveRsi,
            });
          }
        }
      }
    } catch {
      // Ignore transient update mismatch while switching symbols/intervals
    }

    scheduleSyncCoords();
  }, [currentPrice, chartType, showVolume, scheduleSyncCoords]);

  // Sync interactive alarm price lines cleanly without touching series
  useEffect(() => {
    const series = seriesRef.current;
    if (!series) return;

    for (const line of priceLinesRef.current.values()) {
      series.removePriceLine(line);
    }
    priceLinesRef.current.clear();

    for (const alarm of visibleAlarms) {
      const isDraggingThis = dragRef.current?.alarm.id === alarm.id;
      const effectivePrice =
        isDraggingThis && dragRef.current
          ? dragRef.current.currentPrice
          : alarm.targetPrice;
      const color =
        alarm.status === 'triggered'
          ? '#F59E0B'
          : alarm.condition === 'below'
            ? '#F23645'
            : '#2962FF';

      const line = series.createPriceLine({
        price: effectivePrice,
        color,
        lineWidth: 1,
        lineStyle:
          alarm.status === 'triggered' ? LineStyle.Dotted : LineStyle.Dashed,
        axisLabelVisible: true,
        title: isDraggingThis
          ? `↕ ${formatPrice(effectivePrice)}`
          : alarm.status === 'triggered'
            ? `✓ ${formatPrice(effectivePrice)}`
            : `🔔 ${formatPrice(effectivePrice)}`,
      });
      priceLinesRef.current.set(alarm.id, line);
    }

    scheduleSyncCoords();
  }, [
    visibleAlarms,
    chartType,
    showVolume,
    normalizedBars.length,
    scheduleSyncCoords,
  ]);

  const computeSnappedPriceFromY = (y: number): number | null => {
    const series = seriesRef.current;
    if (!series) return null;
    const raw = series.coordinateToPrice(y);
    if (raw === null || !Number.isFinite(Number(raw)) || Number(raw) <= 0) {
      return null;
    }
    const num = Number(raw);
    const { precision } = getPricePrecision(num);
    return Number(num.toFixed(precision));
  };

  const handleWrapperPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    lastPointerTypeRef.current =
      (e.pointerType as 'mouse' | 'touch' | 'pen') || 'mouse';
  };

  const updateDragFromClientY = useCallback(
    (clientY: number) => {
      const active = dragRef.current;
      const wrapper = wrapperRef.current;
      const series = seriesRef.current;
      if (!active || !wrapper || !series) return;

      const rect = wrapper.getBoundingClientRect();
      const relY = clientY - rect.top;
      const maxPane0Y = Math.max(40, pane0HeightRef.current - 10);
      const clampedY = Math.max(12, Math.min(maxPane0Y, relY));
      const raw = series.coordinateToPrice(clampedY);
      if (raw === null || !Number.isFinite(Number(raw)) || Number(raw) <= 0) {
        return;
      }
      const num = Number(raw);
      const { precision } = getPricePrecision(num);
      const nextPrice = Number(num.toFixed(precision));

      if (Math.abs(relY - active.startY) > 3) {
        active.moved = true;
      }
      active.currentPrice = nextPrice;

      const line = priceLinesRef.current.get(active.alarm.id);
      line?.applyOptions({
        price: nextPrice,
        title: `↕ ${formatPrice(nextPrice)}`,
      });

      setDragState({
        alarm: active.alarm,
        currentPrice: nextPrice,
        y: clampedY,
      });
      scheduleSyncCoords();
    },
    [scheduleSyncCoords],
  );

  const endActiveDrag = useCallback(() => {
    if (dragCleanupRef.current) {
      const cleanup = dragCleanupRef.current;
      dragCleanupRef.current = null;
      cleanup();
    }

    const active = dragRef.current;
    if (!active) return;

    const chart = chartRef.current;
    try {
      chart?.applyOptions({ handleScroll: true, handleScale: true });
    } catch {
      // Ignore
    }

    dragRef.current = null;
    setDragState(null);

    if (active.moved && active.currentPrice !== active.alarm.targetPrice) {
      onMoveAlarmRef.current(active.alarm, active.currentPrice);
    } else {
      if (chart && seriesRef.current) {
        const line = priceLinesRef.current.get(active.alarm.id);
        try {
          line?.applyOptions({
            price: active.alarm.targetPrice,
            title:
              active.alarm.status === 'triggered'
                ? `✓ ${formatPrice(active.alarm.targetPrice)}`
                : `🔔 ${formatPrice(active.alarm.targetPrice)}`,
          });
        } catch {
          // Ignore
        }
      }
      onSelectPriceRef.current(active.alarm.targetPrice);
    }
    if (chart) {
      scheduleSyncCoords();
    }
  }, [scheduleSyncCoords]);

  useEffect(() => {
    return () => {
      if (dragCleanupRef.current) {
        dragCleanupRef.current();
        dragCleanupRef.current = null;
      }
    };
  }, []);

  const handleWrapperPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    lastPointerTypeRef.current =
      (e.pointerType as 'mouse' | 'touch' | 'pen') || 'mouse';
    const wrapper = wrapperRef.current;
    if (!wrapper || !seriesRef.current) return;

    if (dragRef.current) {
      e.preventDefault();
      updateDragFromClientY(e.clientY);
      return;
    }

    const rect = wrapper.getBoundingClientRect();
    const relY = e.clientY - rect.top;

    if (
      plusHoverRef.current ||
      quickDraftRef.current ||
      e.pointerType === 'touch'
    ) {
      return;
    }

    if (relY >= 8 && relY <= Math.max(40, pane0HeightRef.current - 8)) {
      const hovered = computeSnappedPriceFromY(relY);
      if (hovered !== null) {
        pendingHoverRef.current = { price: hovered, y: relY };
        if (hoverRafRef.current === null) {
          hoverRafRef.current = window.requestAnimationFrame(() => {
            hoverRafRef.current = null;
            if (
              plusHoverRef.current ||
              quickDraftRef.current ||
              dragRef.current ||
              touchPinnedRef.current
            ) {
              return;
            }
            const pending = pendingHoverRef.current;
            if (pending) {
              setHoverPrice(pending.price);
              setHoverY(pending.y);
            }
          });
        }
      }
    } else {
      pendingHoverRef.current = null;
      setHoverPrice(null);
      setHoverY(null);
    }
  };

  const handleWrapperPointerLeave = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (
      e.pointerType === 'touch' ||
      lastPointerTypeRef.current === 'touch' ||
      touchPinnedRef.current
    ) {
      return;
    }
    if (dragRef.current || quickDraftRef.current) return;
    plusHoverRef.current = false;
    setIsPlusHovered(false);
    pendingHoverRef.current = null;
    lastOhlcKeyRef.current = '';
    lastIndKeyRef.current = '';
    setHoverPrice(null);
    setHoverY(null);
    setHoveredOhlc(null);
    setHoveredIndicators(null);
    setHoveredAlarmId(null);
  };

  const startAlarmDrag = (
    e: ReactPointerEvent<HTMLElement>,
    alarm: PriceAlarm,
    currentY: number,
  ) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    const wrapper = wrapperRef.current;
    const chart = chartRef.current;
    if (!wrapper || !chart) return;

    if (dragCleanupRef.current) {
      dragCleanupRef.current();
      dragCleanupRef.current = null;
    }

    setTouchPinned(false);
    chart.applyOptions({ handleScroll: false, handleScale: false });

    const rect = wrapper.getBoundingClientRect();
    const initialRelY = e.clientY - rect.top;

    dragRef.current = {
      alarm,
      startY: Number.isFinite(initialRelY) ? initialRelY : currentY,
      currentPrice: alarm.targetPrice,
      moved: false,
    };
    setDragState({
      alarm,
      currentPrice: alarm.targetPrice,
      y: currentY,
    });

    const onWindowPointerMove = (ev: PointerEvent) => {
      if (!dragRef.current) return;
      if (ev.cancelable) ev.preventDefault();
      updateDragFromClientY(ev.clientY);
    };

    const onWindowTouchMove = (ev: TouchEvent) => {
      if (!dragRef.current) return;
      if (ev.cancelable) ev.preventDefault();
      const touch = ev.touches[0];
      if (touch) {
        updateDragFromClientY(touch.clientY);
      }
    };

    const onWindowEnd = () => {
      endActiveDrag();
    };

    const prevBodyTouchAction = document.body.style.touchAction;
    const prevBodyOverscroll = document.body.style.overscrollBehavior;
    document.body.style.touchAction = 'none';
    document.body.style.overscrollBehavior = 'none';

    window.addEventListener('pointermove', onWindowPointerMove, {
      passive: false,
    });
    window.addEventListener('pointerup', onWindowEnd);
    window.addEventListener('pointercancel', onWindowEnd);
    window.addEventListener('touchmove', onWindowTouchMove, { passive: false });
    window.addEventListener('touchend', onWindowEnd);
    window.addEventListener('touchcancel', onWindowEnd);

    dragCleanupRef.current = () => {
      document.body.style.touchAction = prevBodyTouchAction;
      document.body.style.overscrollBehavior = prevBodyOverscroll;
      window.removeEventListener('pointermove', onWindowPointerMove);
      window.removeEventListener('pointerup', onWindowEnd);
      window.removeEventListener('pointercancel', onWindowEnd);
      window.removeEventListener('touchmove', onWindowTouchMove);
      window.removeEventListener('touchend', onWindowEnd);
      window.removeEventListener('touchcancel', onWindowEnd);
    };
  };

  const finishAlarmDrag = () => {
    endActiveDrag();
    scheduleSyncCoords();
  };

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

  const handleFitAllHistory = () => {
    const chart = chartRef.current;
    if (!chart) return;
    isAutoScaleRef.current = true;
    setIsAutoScale(true);
    chart.priceScale('right').applyOptions({ autoScale: true });
    chart.timeScale().fitContent();
    scheduleSyncCoords();
  };

  const handleScrollToLatest = () => {
    const chart = chartRef.current;
    const total = normalizedBarsRef.current.length;
    if (!chart || total === 0) return;
    const containerW = containerRef.current?.clientWidth || 800;
    const rightW = chart.priceScale('right').width() || 64;
    const plotW = Math.max(240, containerW - rightW);
    const targetBarSpacing = containerW < 640 ? 7.5 : 9.5;
    const visibleCount = Math.max(
      45,
      Math.min(125, Math.floor(plotW / targetBarSpacing)),
    );
    isAutoScaleRef.current = true;
    setIsAutoScale(true);
    chart.priceScale('right').applyOptions({ autoScale: true });
    if (total <= visibleCount) {
      chart.timeScale().fitContent();
    } else {
      chart.timeScale().setVisibleLogicalRange({
        from: total - visibleCount,
        to: total + 8,
      });
    }
    setIsScrolledBack(false);
    scheduleSyncCoords();
  };

  const handleToggleSma7 = () => {
    const next = !showSma7;
    showSma7Ref.current = next;
    setShowSma7(next);
    try {
      window.localStorage.setItem(sma7StorageKey, next ? '1' : '0');
    } catch {
      // Ignore storage errors
    }
  };

  const handleToggleRsi = () => {
    const next = !showRsi;
    showRsiRef.current = next;
    setShowRsi(next);
    try {
      window.localStorage.setItem(rsiStorageKey, next ? '1' : '0');
    } catch {
      // Ignore storage errors
    }
  };

  const baseAsset = symbol.replace(/USDT$/, '');

  const getQuickTimeframeLabel = (tf: ChartInterval): string => {
    switch (tf) {
      case '1m':
        return t.alarmPanel.tf1m;
      case '5m':
        return t.alarmPanel.tf5m;
      case '15m':
        return t.alarmPanel.tf15m;
      case '30m':
        return t.alarmPanel.tf30m;
      case '1h':
        return t.alarmPanel.tf1h;
      case '4h':
        return t.alarmPanel.tf4h;
      case '1d':
        return t.alarmPanel.tf1d;
      case '1w':
        return t.alarmPanel.tf1w;
      case '1M':
        return t.alarmPanel.tf1M;
    }
  };

  const openQuickAlarmPrompt = (price: number, y: number) => {
    if (!Number.isFinite(price) || price <= 0) return;
    const liveRef = currentPrice ?? lastBarRef.current?.close ?? price;
    const autoCondition: 'above' | 'below' = price >= liveRef ? 'above' : 'below';
    if (hoverRafRef.current !== null) {
      window.cancelAnimationFrame(hoverRafRef.current);
      hoverRafRef.current = null;
    }
    pendingHoverRef.current = null;
    plusHoverRef.current = false;
    setIsPlusHovered(false);
    setTouchPinned(false);
    setQuickError(null);
    quickOpenedAtRef.current = performance.now();
    const nextDraft = {
      price,
      y,
      condition: autoCondition,
      triggerMode: 'instant' as AlarmTriggerMode,
      confirmTimeframe: interval,
      timeframes: [interval],
      textOnly: false,
      showSma7: showSma7Ref.current,
      showRsi: showRsiRef.current,
      note: '',
    };
    quickDraftRef.current = nextDraft;
    setQuickDraft(nextDraft);
    onSelectPriceRef.current(price);
  };

  const toggleQuickTimeframe = (tf: ChartInterval) => {
    setQuickDraft((prev) => {
      if (!prev) return prev;
      const exists = prev.timeframes.includes(tf);
      if (exists) {
        if (prev.timeframes.length <= 1) return prev;
        return {
          ...prev,
          timeframes: prev.timeframes.filter((x) => x !== tf),
        };
      }
      return {
        ...prev,
        timeframes: QUICK_TIMEFRAME_OPTIONS.filter(
          (item) => item === tf || prev.timeframes.includes(item),
        ),
      };
    });
  };

  const handleConfirmQuickAlarm = async () => {
    if (!quickDraft || quickSubmitting) return;
    setQuickSubmitting(true);
    setQuickError(null);
    try {
      const baseTfs =
        quickDraft.timeframes.length > 0 ? quickDraft.timeframes : [interval];
      const isCandleClose = quickDraft.triggerMode === 'candle_close';
      const finalTfs: ChartInterval[] = isCandleClose
        ? [quickDraft.confirmTimeframe]
        : baseTfs;
      const res = await onQuickCreateAlarm({
        targetPrice: isCandleClose ? 0 : quickDraft.price,
        condition: isCandleClose ? 'cross' : quickDraft.condition,
        triggerMode: quickDraft.triggerMode,
        confirmTimeframe: isCandleClose
          ? quickDraft.confirmTimeframe
          : undefined,
        timeframes: finalTfs,
        textOnly: quickDraft.textOnly,
        showSma7: !quickDraft.textOnly && quickDraft.showSma7,
        showRsi: !quickDraft.textOnly && quickDraft.showRsi,
        note: quickDraft.note.trim(),
      });
      if (res.ok) {
        quickDraftRef.current = null;
        setQuickDraft(null);
        setQuickError(null);
      } else {
        setQuickError(res.error ?? t.toasts.serverError);
      }
    } catch {
      setQuickError(t.toasts.serverError);
    } finally {
      setQuickSubmitting(false);
    }
  };

  // Compute staggered horizontal offsets when adjacent alarm handle pills are within 24px vertically
  const renderedAlarms = useMemo(() => {
    const visible = alarmCoords
      .map(({ alarm, y }) => {
        const isDraggingThis = dragState?.alarm.id === alarm.id;
        const displayY = isDraggingThis && dragState ? dragState.y : y;
        const displayPrice =
          isDraggingThis && dragState ? dragState.currentPrice : alarm.targetPrice;
        return { alarm, displayY, displayPrice, isDraggingThis };
      })
      .filter((item) => item.displayY >= 6 && item.displayY <= pane0Height - 10)
      .sort((a, b) => a.displayY - b.displayY);

    const laneLastY: number[] = [];
    const laneStep = 122;
    const maxLanes = Math.max(1, Math.floor((chartWidth - priceScaleWidth - 24) / laneStep));
    return visible.map((item) => {
      let lane = 0;
      while (
        lane < maxLanes - 1 &&
        laneLastY[lane] !== undefined &&
        Math.abs(item.displayY - laneLastY[lane]) < 28
      ) {
        lane++;
      }
      laneLastY[lane] = item.displayY;
      return {
        ...item,
        leftOffset: 8 + lane * laneStep,
      };
    });
  }, [alarmCoords, dragState, pane0Height, chartWidth, priceScaleWidth]);

  const quickPopoverWidth = Math.min(332, Math.max(220, chartWidth - 24));
  const quickPopoverRight = Math.max(
    12,
    Math.min(priceScaleWidth + 16, Math.max(12, chartWidth - quickPopoverWidth - 12)),
  );

  return (
    <div
      ref={wrapperRef}
      onPointerDown={handleWrapperPointerDown}
      onPointerMove={handleWrapperPointerMove}
      onPointerUp={finishAlarmDrag}
      onPointerCancel={finishAlarmDrag}
      onPointerLeave={handleWrapperPointerLeave}
      onDoubleClick={scheduleSyncCoords}
      onWheel={scheduleSyncCoords}
      className={`relative flex-1 min-h-[420px] sm:min-h-[440px] w-full max-w-full bg-white dark:bg-[#000000] select-none overflow-hidden ${
        dragState ? 'touch-none' : 'touch-pan-y'
      }`}
    >
      {/* Top-left Multi-Color OHLC, Volume, Candle Close & Separate Indicator Toggles */}
      <div
        className="pointer-events-none absolute top-3 left-3 z-20 flex flex-col items-start gap-1.5 text-xs"
        dir="ltr"
      >
        <div className="flex flex-wrap items-center gap-2">
          {displayOhlc && (
            <div className="flex flex-wrap items-center gap-3 bg-white/95 dark:bg-[#08090D]/90 px-2.5 py-1 rounded-md border border-slate-200 dark:border-[#1D212E] font-mono-num text-[11px]">
              <span className="text-slate-500 dark:text-[#94A3B8]">
                O{' '}
                <span className="text-slate-900 dark:text-[#F4F4F5] font-medium">
                  {formatPrice(displayOhlc.open)}
                </span>
              </span>
              <span className="text-slate-500 dark:text-[#94A3B8]">
                H{' '}
                <span className="text-[#089981] font-medium">
                  {formatPrice(displayOhlc.high)}
                </span>
              </span>
              <span className="text-slate-500 dark:text-[#94A3B8]">
                L{' '}
                <span className="text-[#F23645] font-medium">
                  {formatPrice(displayOhlc.low)}
                </span>
              </span>
              <span className="text-slate-500 dark:text-[#94A3B8]">
                C{' '}
                <span
                  className={`font-semibold ${
                    displayOhlc.isBull ? 'text-[#089981]' : 'text-[#F23645]'
                  }`}
                >
                  {formatPrice(displayOhlc.close)}
                </span>
              </span>
              <span className="inline-flex items-center gap-1 text-sky-600 dark:text-[#38BDF8]">
                <span>{t.chart.volumeLabel}</span>
                <span
                  dir="ltr"
                  className={`font-medium ${
                    displayOhlc.isBull ? 'text-[#089981]' : 'text-[#F23645]'
                  }`}
                >
                  {formatBaseVolume(displayOhlc.volume)}
                </span>
              </span>
              <span
                className="inline-flex items-center gap-1 text-amber-600 dark:text-[#FBBF24] border-l border-slate-200 dark:border-[#262B3A] pl-2.5"
                title={t.chart.candleCloseTooltip}
              >
                <Clock className="w-3 h-3" />
                <span className="font-semibold">{countdownText}</span>
              </span>
            </div>
          )}
          {dragState ? (
            <div className="bg-blue-50 dark:bg-[#2962FF]/25 text-blue-700 dark:text-white border border-[#2962FF] px-2.5 py-1 rounded-md font-mono-num text-[11px] font-medium">
              {t.chart.movingAlarmPrefix} ${formatPrice(dragState.currentPrice)}
            </div>
          ) : (
            hoverPrice !== null && (
              <div className="bg-sky-50 dark:bg-[#0EA5E9]/15 text-sky-700 dark:text-[#7DD3FC] border border-sky-400/50 dark:border-[#0EA5E9]/40 px-2.5 py-1 rounded-md font-mono-num text-[11px] font-medium">
                {t.chart.quickAlarmPrefix} ${formatPrice(hoverPrice)}
              </div>
            )
          )}
        </div>

        {/* Two Completely Separate TradingView-Style Indicator Toggles (SMA 7 & RSI 14) */}
        <div
          onPointerDown={(e) => e.stopPropagation()}
          onMouseDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
          className="pointer-events-auto flex flex-wrap items-center gap-1.5"
        >
          <button
            type="button"
            onClick={handleToggleSma7}
            aria-pressed={showSma7}
            title={
              lang === 'fa'
                ? 'نمایش یا مخفی‌سازی میانگین متحرک ساده ۷ کندلی (SMA 7)'
                : 'Toggle Simple Moving Average (SMA 7)'
            }
            className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border font-mono-num text-[11px] transition-colors cursor-pointer select-none ${
              showSma7
                ? 'bg-amber-50/95 border-amber-400/70 text-amber-800 dark:bg-[#08090D]/90 dark:border-[#F59E0B]/55 dark:text-[#FBBF24]'
                : 'bg-white/90 border-slate-200 text-slate-500 hover:text-slate-900 dark:bg-[#08090D]/85 dark:border-[#1D212E] dark:text-[#94A3B8] dark:hover:text-white'
            }`}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                showSma7 ? 'bg-[#F59E0B]' : 'bg-slate-400 dark:bg-[#475569]'
              }`}
            />
            <span className="font-semibold">SMA 7</span>
            {showSma7 && displaySma7 !== null && (
              <span className="font-medium text-amber-700 dark:text-[#FDE68A]">
                ${formatPrice(displaySma7)}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={handleToggleRsi}
            aria-pressed={showRsi}
            title={
              lang === 'fa'
                ? 'نمایش یا مخفی‌سازی اندیکاتور RSI (14) در پنل مجزا'
                : 'Toggle RSI (14) Sub-Pane'
            }
            className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border font-mono-num text-[11px] transition-colors cursor-pointer select-none ${
              showRsi
                ? 'bg-violet-50/95 border-violet-400/70 text-violet-800 dark:bg-[#08090D]/90 dark:border-[#8B5CF6]/55 dark:text-[#C4B5FD]'
                : 'bg-white/90 border-slate-200 text-slate-500 hover:text-slate-900 dark:bg-[#08090D]/85 dark:border-[#1D212E] dark:text-[#94A3B8] dark:hover:text-white'
            }`}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                showRsi ? 'bg-[#8B5CF6]' : 'bg-slate-400 dark:bg-[#475569]'
              }`}
            />
            <span className="font-semibold">RSI 14</span>
            {showRsi && displayRsi14 !== null && (
              <span
                className={`font-semibold ${
                  displayRsi14 >= 70
                    ? 'text-[#F23645]'
                    : displayRsi14 <= 30
                      ? 'text-[#089981]'
                      : 'text-violet-700 dark:text-[#DDD6FE]'
                }`}
              >
                {displayRsi14.toFixed(2)}
              </span>
            )}
          </button>

          {loadingMoreHistory && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-indigo-400/40 bg-indigo-50/95 dark:bg-[#0B1020]/90 text-indigo-700 dark:text-indigo-300 text-[11px] font-medium">
              <Loader2 className="w-3 h-3 animate-spin" />
              <span>{lang === 'fa' ? 'در حال بارگذاری کندل‌های قبل...' : 'Loading history...'}</span>
            </span>
          )}
        </div>
      </div>

      {/* Subtle Usage Hint */}
      <div className="pointer-events-none absolute top-3 right-20 z-20 hidden 2xl:block text-[11px] text-slate-500 dark:text-[#94A3B8] bg-white/95 dark:bg-[#08090D]/90 px-2.5 py-1 rounded-md border border-slate-200 dark:border-[#1D212E]">
        {t.chart.hint}
      </div>

      {/* Volume Pane Sub-label (always stays inside Pane 0 above Volume histogram) */}
      {showVolume && displayOhlc && (
        <div
          dir="ltr"
          className="pointer-events-none absolute left-3 z-20 text-[11px] font-mono-num px-2 py-0.5 rounded bg-white/90 dark:bg-[#08090D]/85 border border-slate-200 dark:border-[#1D212E]"
          style={{
            top: `${Math.max(
              66,
              Math.round(pane0Height * (showRsi ? 0.76 : 0.80)) - 24,
            )}px`,
          }}
        >
          <span className="text-sky-600 dark:text-[#38BDF8]">
            {t.chart.volumeLabel} ({baseAsset}){' '}
          </span>
          <span
            className={
              displayOhlc.isBull
                ? 'text-[#089981] font-semibold'
                : 'text-[#F23645] font-semibold'
            }
          >
            {formatBaseVolume(displayOhlc.volume)}
          </span>
        </div>
      )}

      {/* RSI (14) Dedicated Bottom Pane Legend Overlay (TradingView style) */}
      {showRsi && (
        <div
          dir="ltr"
          className="pointer-events-none absolute left-3 z-20 inline-flex items-center gap-1.5 text-[11px] font-mono-num px-2 py-0.5 rounded bg-white/90 dark:bg-[#08090D]/85 border border-slate-200 dark:border-[#1D212E]"
          style={{
            top: `${Math.max(100, Math.min(chartHeight - 36, pane0Height + 6))}px`,
          }}
        >
          <span className="font-semibold text-slate-900 dark:text-[#E2E8F0]">
            RSI
          </span>
          <span className="text-slate-500 dark:text-[#848E9C]">14 close</span>
          {displayRsi14 !== null && (
            <span className="font-semibold text-[#7E57C2] dark:text-[#9575CD]">
              {displayRsi14.toFixed(2)}
            </span>
          )}
        </div>
      )}

      {/* TradingView Lightweight Chart Container (strictly LTR) */}
      <div
        ref={containerRef}
        dir="ltr"
        className={`h-full w-full ${
          dragState ? 'cursor-ns-resize pointer-events-none' : 'cursor-crosshair'
        }`}
      />

      {/* GPU-Composited Candle Close Countdown below live price tag */}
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

      {/* Floating Jump-to-Latest Button when panned back in history */}
      {isScrolledBack && (
        <button
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onMouseDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            handleScrollToLatest();
          }}
          title={
            lang === 'fa'
              ? 'بازگشت به آخرین کندل زنده'
              : 'Jump to latest candle'
          }
          style={{ right: `${priceScaleWidth + 10}px` }}
          className="absolute bottom-8 z-30 h-7 px-2 rounded-full border border-slate-300 dark:border-white/[0.14] bg-white/95 dark:bg-[#141722]/95 text-slate-700 dark:text-zinc-200 hover:border-[#2962FF] hover:text-[#2962FF] dark:hover:text-[#60A5FA] shadow-md inline-flex items-center gap-1 text-[11px] font-medium transition-colors cursor-pointer"
        >
          <ChevronsRight className="w-3.5 h-3.5" />
        </button>
      )}

      {/* TradingView-style Bottom-Right Price Scale Controls (fit / log / auto) */}
      <div
        dir="ltr"
        onPointerDown={(e) => e.stopPropagation()}
        onMouseDown={(e) => e.stopPropagation()}
        onClick={(e) => e.stopPropagation()}
        onDoubleClick={(e) => e.stopPropagation()}
        className="absolute bottom-0.5 right-1 z-30 inline-flex items-center gap-0.5 rounded-[5px] border border-slate-200 dark:border-[#1E2330] bg-white/95 dark:bg-[#08090D]/95 p-0.5 shadow-sm"
      >
        <button
          type="button"
          onClick={handleFitAllHistory}
          title={
            lang === 'fa'
              ? 'نمایش کل کندل‌های بارگذاری‌شده'
              : 'Fit all loaded candles'
          }
          className="h-[20px] px-1.5 rounded-[3px] text-[10px] font-mono-num font-semibold tracking-tight leading-none text-slate-500 dark:text-[#94A3B8] hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#161B26] transition-colors cursor-pointer select-none inline-flex items-center gap-0.5"
        >
          <Maximize2 className="w-2.5 h-2.5" />
        </button>
        <button
          type="button"
          onClick={handleToggleLogScale}
          aria-pressed={isLogScale}
          title={
            lang === 'fa'
              ? 'مقیاس لگاریتمی چارت (Log)'
              : 'Logarithmic Price Scale (Log)'
          }
          className={`h-[20px] px-1.5 rounded-[3px] text-[10px] font-mono-num font-semibold tracking-tight leading-none transition-colors cursor-pointer select-none ${
            isLogScale
              ? 'bg-[#2962FF] text-white shadow-xs'
              : 'text-slate-500 dark:text-[#94A3B8] hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#161B26]'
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
          className={`h-[20px] px-1.5 rounded-[3px] text-[10px] font-mono-num font-semibold tracking-tight leading-none transition-colors cursor-pointer select-none ${
            isAutoScale
              ? 'bg-[#2962FF] text-white shadow-xs'
              : 'text-slate-500 dark:text-[#94A3B8] hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#161B26]'
          }`}
        >
          auto
        </button>
      </div>

      {/* GPU-Composited Interactive Draggable Alarm Lines & Handles */}
      {renderedAlarms.map(({ alarm, displayY, displayPrice, isDraggingThis, leftOffset }) => {
        const isHoveredThis = hoveredAlarmId === alarm.id;

        const accentColor =
          alarm.status === 'triggered'
            ? 'border-amber-500 text-amber-700 dark:border-[#F59E0B] dark:text-[#FCD34D]'
            : alarm.condition === 'below'
              ? 'border-[#F23645] text-rose-700 dark:text-[#FCA5A5]'
              : 'border-[#2962FF] text-blue-700 dark:text-[#60A5FA]';

        return (
          <div key={alarm.id}>
            <div
              onPointerDown={(e) => startAlarmDrag(e, alarm, displayY)}
              onTouchStart={(e) => {
                e.stopPropagation();
              }}
              onMouseEnter={() => setHoveredAlarmId(alarm.id)}
              onMouseLeave={() =>
                setHoveredAlarmId((prev) => (prev === alarm.id ? null : prev))
              }
              title={`${t.chart.dragHintPrefix} $${formatPrice(displayPrice)}`}
              style={{
                transform: `translate3d(0, ${displayY - 8}px, 0)`,
                top: 0,
                right: `${priceScaleWidth}px`,
                left: 0,
              }}
              className={`gpu-layer absolute z-10 h-[16px] cursor-ns-resize touch-none select-none transition-colors duration-150 ${
                isDraggingThis || isHoveredThis ? 'bg-[#2962FF]/15' : 'bg-transparent'
              }`}
            />

            <div
              onMouseEnter={() => setHoveredAlarmId(alarm.id)}
              onMouseLeave={() =>
                setHoveredAlarmId((prev) => (prev === alarm.id ? null : prev))
              }
              style={{
                transform: `translate3d(0, ${displayY - 13}px, 0)`,
                top: 0,
                left: `${leftOffset}px`,
              }}
              dir="ltr"
              className={`gpu-layer absolute h-[26px] inline-flex items-stretch rounded-md border bg-white dark:bg-[#0B0E14] text-[11px] font-mono-num font-medium shadow-sm touch-none select-none overflow-hidden transition-colors duration-150 ${accentColor} ${
                isDraggingThis || isHoveredThis
                  ? 'z-30 ring-2 ring-[#2962FF] bg-slate-100 dark:bg-[#161B26] shadow-md'
                  : 'z-20 hover:bg-slate-50 dark:hover:bg-[#161B26]'
              }`}
            >
              <button
                type="button"
                onPointerDown={(e) => startAlarmDrag(e, alarm, displayY)}
                onTouchStart={(e) => {
                  e.stopPropagation();
                }}
                onContextMenu={(e) => e.preventDefault()}
                title={`${t.chart.dragHintPrefix} ($${formatPrice(displayPrice)})`}
                className="inline-flex items-center gap-1 pl-1.5 pr-2 h-full cursor-ns-resize touch-none select-none"
              >
                <GripVertical className="w-3.5 h-3.5 opacity-80 shrink-0" />
                {alarm.triggerMode === 'candle_close' && alarm.confirmTimeframe ? (
                  <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-amber-500 dark:text-[#FBBF24] shrink-0">
                    <CandlestickChart className="w-3 h-3 shrink-0" />
                    <span>{alarm.confirmTimeframe.toUpperCase()}</span>
                  </span>
                ) : (
                  <Bell className="w-3 h-3 shrink-0" />
                )}
                <span>${formatPrice(displayPrice)}</span>
              </button>

              {onDeleteAlarm && (
                <button
                  type="button"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                  }}
                  onTouchStart={(e) => {
                    e.stopPropagation();
                  }}
                  onClick={(e) => {
                    e.stopPropagation();
                    e.preventDefault();
                    onDeleteAlarmRef.current?.(alarm.id);
                  }}
                  aria-label={t.alarmPanel.deleteTooltip}
                  title={t.alarmPanel.deleteTooltip}
                  className="inline-flex items-center justify-center w-6 h-full border-l border-current/25 text-current/80 hover:text-white hover:bg-[#F23645] active:bg-[#D92D3A] transition-colors cursor-pointer touch-manipulation"
                >
                  <X className="w-3.5 h-3.5 stroke-[2.4]" />
                </button>
              )}
            </div>
          </div>
        );
      })}

      {/* GPU-Composited Horizontal Preview Guide Line & Floating '+' Quick-Alarm Button */}
      {!dragState &&
        !quickDraft &&
        hoverY !== null &&
        hoverPrice !== null &&
        hoverY >= 10 &&
        hoverY <= pane0Height - 8 && (
          <>
            {/* Full-width placement line so level never gets lost even while hovering '+' */}
            <div
              style={{
                transform: `translate3d(0, ${hoverY}px, 0)`,
                top: 0,
                left: 0,
                right: `${priceScaleWidth + 6}px`,
              }}
              className={`gpu-layer pointer-events-none absolute z-20 border-t transition-colors duration-100 ${
                isPlusHovered
                  ? 'border-[#38BDF8] border-solid shadow-[0_0_8px_rgba(56,189,248,0.55)]'
                  : 'border-[#2962FF]/75 dark:border-[#60A5FA]/80 border-dashed'
              }`}
            />

            <button
              type="button"
              dir="ltr"
              onPointerEnter={() => {
                if (hoverRafRef.current !== null) {
                  window.cancelAnimationFrame(hoverRafRef.current);
                  hoverRafRef.current = null;
                }
                pendingHoverRef.current = null;
                plusHoverRef.current = true;
                setIsPlusHovered(true);
              }}
              onPointerLeave={() => {
                plusHoverRef.current = false;
                setIsPlusHovered(false);
              }}
              onMouseDown={(e) => {
                e.stopPropagation();
              }}
              onPointerDown={(e) => {
                if (e.pointerType === 'mouse' && e.button !== 0) return;
                e.preventDefault();
                e.stopPropagation();
                openQuickAlarmPrompt(hoverPrice, hoverY);
              }}
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                if (!quickDraftRef.current) {
                  openQuickAlarmPrompt(hoverPrice, hoverY);
                }
              }}
              title={`${t.chart.quickAddTooltipPrefix} $${formatPrice(hoverPrice)}`}
              style={{
                transform: `translate3d(0, ${Math.round(hoverY - 14)}px, 0)`,
                top: 0,
                right: `${priceScaleWidth + 6}px`,
              }}
              className={`gpu-layer absolute z-40 h-7 rounded-md bg-[#2962FF] hover:bg-[#1E53E5] text-white inline-flex items-center justify-center gap-1.5 shadow-md border cursor-pointer touch-manipulation select-none ${
                isPlusHovered || touchPinned
                  ? 'px-2 border-white ring-2 ring-[#38BDF8]/70'
                  : 'w-7 border-[#60A5FA]/60'
              }`}
            >
              {(isPlusHovered || touchPinned) && (
                <span className="text-[11px] font-mono-num font-semibold leading-none">
                  ${formatPrice(hoverPrice)}
                </span>
              )}
              <Plus className="w-4 h-4 stroke-[2.5] shrink-0" />
            </button>

            {touchPinned && (
              <div
                onPointerDown={(e) => e.stopPropagation()}
                className="absolute bottom-8 left-3 right-3 sm:left-auto sm:right-20 z-30 flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-white/95 dark:bg-[#0B0E14]/95 border border-[#2962FF] shadow-xl backdrop-blur-sm"
              >
                <span
                  className="font-mono-num text-xs font-bold text-[#2962FF] dark:text-[#38BDF8]"
                  dir="ltr"
                >
                  ${formatPrice(hoverPrice)}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      openQuickAlarmPrompt(hoverPrice, hoverY);
                    }}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#2962FF] hover:bg-[#1E53E5] text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{t.chart.pinnedPriceConfirm}</span>
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setTouchPinned(false);
                      setHoverPrice(null);
                      setHoverY(null);
                    }}
                    className="p-1.5 rounded-lg border border-slate-200 dark:border-[#232836] text-slate-500 dark:text-[#94A3B8] hover:text-slate-900 dark:hover:text-white cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}
          </>
        )}

      {/* Locked Horizontal Line & Timeframe Prompt Popover when '+' is Clicked */}
      {quickDraft && (
        <>
          <div
            onPointerDown={(e) => {
              e.stopPropagation();
              if (performance.now() - quickOpenedAtRef.current < 250) return;
              if (!quickSubmitting) {
                quickDraftRef.current = null;
                setQuickDraft(null);
                setQuickError(null);
              }
            }}
            onClick={(e) => e.stopPropagation()}
            className="absolute inset-0 z-40 bg-slate-950/20 dark:bg-black/45"
          />

          {quickDraft.y >= 6 && quickDraft.y <= pane0Height - 8 && (
            <>
              <div
                style={{
                  transform: `translate3d(0, ${quickDraft.y}px, 0)`,
                  top: 0,
                  left: 0,
                  right: `${priceScaleWidth}px`,
                }}
                className="gpu-layer pointer-events-none absolute z-40 border-t-2 border-[#38BDF8] shadow-[0_0_10px_rgba(56,189,248,0.65)]"
              />
              <div
                dir="ltr"
                style={{
                  transform: `translate3d(0, ${quickDraft.y - 11}px, 0)`,
                  top: 0,
                  right: '2px',
                  width: `${Math.max(54, priceScaleWidth - 4)}px`,
                }}
                className="gpu-layer pointer-events-none absolute z-40 h-[22px] flex items-center justify-center rounded bg-[#2962FF] text-white text-[11px] font-mono-num font-semibold shadow-md"
              >
                {formatPrice(quickDraft.price)}
              </div>
            </>
          )}

          <div
            onPointerDown={(e) => e.stopPropagation()}
            onMouseDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !quickSubmitting) {
                e.preventDefault();
                void handleConfirmQuickAlarm();
              }
            }}
            style={
              chartWidth < 640
                ? {
                    top: '12px',
                    left: `${Math.max(8, Math.round((chartWidth - quickPopoverWidth) / 2))}px`,
                    width: `${quickPopoverWidth}px`,
                  }
                : {
                    top: `${Math.max(12, Math.min(Math.max(12, chartHeight - 470), quickDraft.y - 120))}px`,
                    right: `${quickPopoverRight}px`,
                    width: `${quickPopoverWidth}px`,
                  }
            }
            className="animate-view-enter absolute z-50 max-h-[calc(100%-24px)] overflow-y-auto rounded-xl border border-slate-200 dark:border-[#232836] bg-white dark:bg-[#0B0E14] shadow-2xl p-4 space-y-3"
          >
            <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-200 dark:border-[#1B1F2A]">
              <div className="min-w-0">
                <h3 className="text-xs font-semibold text-slate-950 dark:text-white truncate">
                  {t.chart.quickModalTitle}
                </h3>
                <div
                  className="flex items-center gap-1.5 mt-0.5 text-xs font-mono-num"
                  dir="ltr"
                >
                  <span className="font-semibold text-slate-700 dark:text-[#CBD5E1]">
                    {baseAsset}/USDT
                  </span>
                  <span className="text-slate-400 dark:text-[#64748B]">·</span>
                  {quickDraft.triggerMode === 'candle_close' ? (
                    <span className="font-bold text-amber-600 dark:text-[#FBBF24]">
                      {lang === 'fa'
                        ? `کلوز ${formatTimeframeDisplay(quickDraft.confirmTimeframe)}`
                        : `${formatTimeframeDisplay(quickDraft.confirmTimeframe)} Close`}
                    </span>
                  ) : (
                    <span className="font-bold text-[#2962FF] dark:text-[#38BDF8]">
                      ${formatPrice(quickDraft.price)}
                    </span>
                  )}
                </div>
              </div>
              <button
                type="button"
                disabled={quickSubmitting}
                onClick={() => {
                  quickDraftRef.current = null;
                  setQuickDraft(null);
                  setQuickError(null);
                }}
                className="p-1.5 rounded-md text-slate-400 hover:text-slate-700 dark:text-[#94A3B8] dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#161B26] transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Trigger Mode: Price Target vs Unconditional Candle Close */}
            <div className="space-y-1.5">
              <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 dark:bg-[#000000] border border-slate-200 dark:border-[#232836] rounded-lg">
                <button
                  type="button"
                  onClick={() =>
                    setQuickDraft((prev) =>
                      prev ? { ...prev, triggerMode: 'instant' } : prev,
                    )
                  }
                  className={`flex items-center justify-center gap-1 py-1.5 px-2 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    quickDraft.triggerMode === 'instant'
                      ? 'bg-[#2962FF] text-white'
                      : 'text-slate-600 dark:text-[#94A3B8] hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <Zap className="w-3 h-3 shrink-0" />
                  <span>{lang === 'fa' ? 'تاچ قیمت' : 'Price Target'}</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setQuickDraft((prev) =>
                      prev
                        ? {
                            ...prev,
                            triggerMode: 'candle_close',
                            confirmTimeframe: interval,
                            timeframes: [interval],
                          }
                        : prev,
                    )
                  }
                  className={`flex items-center justify-center gap-1 py-1.5 px-2 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    quickDraft.triggerMode === 'candle_close'
                      ? 'bg-amber-600 text-white dark:bg-amber-500 dark:text-slate-950 font-semibold'
                      : 'text-slate-600 dark:text-[#94A3B8] hover:text-amber-700 dark:hover:text-[#FBBF24]'
                  }`}
                >
                  <CandlestickChart className="w-3 h-3 shrink-0" />
                  <span>{lang === 'fa' ? 'بسته شدن کندل' : 'Candle Close'}</span>
                </button>
              </div>

              {quickDraft.triggerMode === 'candle_close' ? (
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[10.5px] text-amber-700 dark:text-[#FBBF24]">
                    <span>
                      {lang === 'fa'
                        ? 'به محض بسته شدن کندل:'
                        : 'Notify on candle close:'}
                    </span>
                    <span className="font-mono-num font-bold" dir="ltr">
                      {formatTimeframeDisplay(quickDraft.confirmTimeframe)}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    {QUICK_TIMEFRAME_OPTIONS.map((tf) => {
                      const active = quickDraft.confirmTimeframe === tf;
                      return (
                        <button
                          key={tf}
                          type="button"
                          onClick={() => {
                            setQuickDraft((prev) =>
                              prev
                                ? {
                                    ...prev,
                                    confirmTimeframe: tf,
                                    timeframes: [tf],
                                  }
                                : prev,
                            );
                            onSelectInterval?.(tf);
                          }}
                          className={`py-1 px-1.5 rounded-md border text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                            active
                              ? 'bg-amber-500/15 border-amber-500 text-amber-700 dark:text-[#FBBF24] font-semibold'
                              : 'bg-slate-50 border-slate-200 text-slate-500 hover:text-slate-900 dark:bg-[#000000] dark:border-[#232836] dark:text-[#94A3B8] dark:hover:text-white'
                          }`}
                        >
                          {getQuickTimeframeLabel(tf)}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 dark:bg-[#000000] border border-slate-200 dark:border-[#232836] rounded-lg">
                  <button
                    type="button"
                    aria-label={t.alarmPanel.above}
                    title={t.alarmPanel.above}
                    onClick={() =>
                      setQuickDraft((prev) =>
                        prev ? { ...prev, condition: 'above' } : prev,
                      )
                    }
                    className={`flex items-center justify-center py-1.5 px-2 rounded-md transition-colors cursor-pointer ${
                      quickDraft.condition === 'above'
                        ? 'bg-emerald-600 text-white dark:bg-[#089981]'
                        : 'text-slate-600 dark:text-[#94A3B8] hover:text-emerald-700 dark:hover:text-[#34D399]'
                    }`}
                  >
                    <ArrowUpRight className="w-4 h-4 stroke-[2.4] shrink-0" />
                  </button>
                  <button
                    type="button"
                    aria-label={t.alarmPanel.below}
                    title={t.alarmPanel.below}
                    onClick={() =>
                      setQuickDraft((prev) =>
                        prev ? { ...prev, condition: 'below' } : prev,
                      )
                    }
                    className={`flex items-center justify-center py-1.5 px-2 rounded-md transition-colors cursor-pointer ${
                      quickDraft.condition === 'below'
                        ? 'bg-rose-600 text-white dark:bg-[#F23645]'
                        : 'text-slate-600 dark:text-[#94A3B8] hover:text-rose-700 dark:hover:text-[#FDA4AF]'
                    }`}
                  >
                    <ArrowDownRight className="w-4 h-4 stroke-[2.4] shrink-0" />
                  </button>
                </div>
              )}
            </div>

            {/* Delivery Format & Timeframe Selection Prompt */}
            <div className="space-y-2">
              <p className="text-xs font-medium text-slate-800 dark:text-[#E2E8F0] leading-relaxed">
                {quickDraft.triggerMode === 'candle_close'
                  ? t.alarmPanel.deliveryModeLabel
                  : t.chart.quickModalQuestion}
              </p>

              <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 dark:bg-[#000000] border border-slate-200 dark:border-[#232836] rounded-lg">
                <button
                  type="button"
                  onClick={() =>
                    setQuickDraft((prev) =>
                      prev ? { ...prev, textOnly: false } : prev,
                    )
                  }
                  className={`flex items-center justify-center gap-1 py-1.5 px-2 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    !quickDraft.textOnly
                      ? 'bg-[#2962FF] text-white'
                      : 'text-slate-600 dark:text-[#94A3B8] hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <ImageIcon className="w-3.5 h-3.5 shrink-0" />
                  <span>{t.alarmPanel.modeChartBtn}</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setQuickDraft((prev) =>
                      prev ? { ...prev, textOnly: true } : prev,
                    )
                  }
                  className={`flex items-center justify-center gap-1 py-1.5 px-2 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    quickDraft.textOnly
                      ? 'bg-[#2962FF] text-white'
                      : 'text-slate-600 dark:text-[#94A3B8] hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <MessageSquareText className="w-3.5 h-3.5 shrink-0" />
                  <span>{t.chart.quickTextOnlyLabel}</span>
                </button>
              </div>

              {!quickDraft.textOnly && (
                <div className="space-y-2.5">
                  {quickDraft.triggerMode !== 'candle_close' && (
                    <div className="grid grid-cols-3 gap-1.5">
                      {QUICK_TIMEFRAME_OPTIONS.map((tf) => {
                        const checked = quickDraft.timeframes.includes(tf);
                        return (
                          <button
                            key={tf}
                            type="button"
                            role="checkbox"
                            aria-checked={checked}
                            onClick={() => toggleQuickTimeframe(tf)}
                            className={`flex items-center gap-1.5 px-2 py-1.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                              checked
                                ? 'bg-blue-50 border-[#2962FF] text-blue-700 dark:bg-[#2962FF]/18 dark:border-[#2962FF] dark:text-[#60A5FA]'
                                : 'bg-slate-50 border-slate-200 text-slate-500 hover:text-slate-900 dark:bg-[#000000] dark:border-[#232836] dark:text-[#94A3B8] dark:hover:text-white'
                            }`}
                          >
                            <span
                              className={`w-3.5 h-3.5 rounded-[4px] flex items-center justify-center shrink-0 border transition-colors ${
                                checked
                                  ? 'bg-[#2962FF] border-[#2962FF] text-white'
                                  : 'border-slate-300 dark:border-[#475569] bg-transparent'
                              }`}
                            >
                              {checked && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                            </span>
                            <span className="truncate">{getQuickTimeframeLabel(tf)}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {/* Two Completely Separate Indicator Checkboxes for Both Price Target & Candle Close Telegram Snapshots */}
                  <div className="space-y-1.5 pt-1 border-t border-slate-200 dark:border-[#1B1F2A]">
                    <p className="text-[11px] font-medium text-slate-600 dark:text-[#94A3B8]">
                      {lang === 'fa'
                        ? 'اندیکاتورهای روی تصویر چارت (جداگانه):'
                        : 'Indicators on Telegram chart snapshot:'}
                    </p>
                    <div className="grid grid-cols-2 gap-1.5" dir="ltr">
                      <button
                        type="button"
                        role="checkbox"
                        aria-checked={quickDraft.showSma7}
                        onClick={() =>
                          setQuickDraft((prev) =>
                            prev ? { ...prev, showSma7: !prev.showSma7 } : prev,
                          )
                        }
                        className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-mono-num font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                          quickDraft.showSma7
                            ? 'bg-amber-50 border-amber-500 text-amber-800 dark:bg-[#F59E0B]/15 dark:border-[#F59E0B] dark:text-[#FBBF24]'
                            : 'bg-slate-50 border-slate-200 text-slate-500 hover:text-slate-900 dark:bg-[#000000] dark:border-[#232836] dark:text-[#94A3B8] dark:hover:text-white'
                        }`}
                      >
                        <span
                          className={`w-3.5 h-3.5 rounded-[4px] flex items-center justify-center shrink-0 border transition-colors ${
                            quickDraft.showSma7
                              ? 'bg-[#F59E0B] border-[#F59E0B] text-white'
                              : 'border-slate-300 dark:border-[#475569] bg-transparent'
                          }`}
                        >
                          {quickDraft.showSma7 && (
                            <Check className="w-2.5 h-2.5 stroke-[3]" />
                          )}
                        </span>
                        <span>SMA 7</span>
                      </button>

                      <button
                        type="button"
                        role="checkbox"
                        aria-checked={quickDraft.showRsi}
                        onClick={() =>
                          setQuickDraft((prev) =>
                            prev ? { ...prev, showRsi: !prev.showRsi } : prev,
                          )
                        }
                        className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-mono-num font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                          quickDraft.showRsi
                            ? 'bg-violet-50 border-violet-500 text-violet-800 dark:bg-[#8B5CF6]/15 dark:border-[#8B5CF6] dark:text-[#C4B5FD]'
                            : 'bg-slate-50 border-slate-200 text-slate-500 hover:text-slate-900 dark:bg-[#000000] dark:border-[#232836] dark:text-[#94A3B8] dark:hover:text-white'
                        }`}
                      >
                        <span
                          className={`w-3.5 h-3.5 rounded-[4px] flex items-center justify-center shrink-0 border transition-colors ${
                            quickDraft.showRsi
                              ? 'bg-[#8B5CF6] border-[#8B5CF6] text-white'
                              : 'border-slate-300 dark:border-[#475569] bg-transparent'
                          }`}
                        >
                          {quickDraft.showRsi && (
                            <Check className="w-2.5 h-2.5 stroke-[3]" />
                          )}
                        </span>
                        <span>RSI (14)</span>
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Optional Note */}
            <input
              type="text"
              maxLength={120}
              value={quickDraft.note}
              onChange={(e) =>
                setQuickDraft((prev) =>
                  prev ? { ...prev, note: e.target.value } : prev,
                )
              }
              placeholder={t.alarmPanel.notePlaceholder}
              className="w-full h-9 px-3 bg-slate-50 dark:bg-[#000000] border border-slate-200 dark:border-[#232836] rounded-lg text-xs text-slate-900 dark:text-[#F4F4F5] placeholder-slate-400 dark:placeholder-[#64748B] focus:outline-none focus:border-[#2962FF]"
            />

            {quickError && (
              <div className="text-xs px-2.5 py-1.5 rounded-lg bg-rose-50 dark:bg-[#F23645]/12 border border-rose-200 dark:border-[#F23645]/35 text-rose-700 dark:text-[#FDA4AF]">
                {quickError}
              </div>
            )}

            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                disabled={quickSubmitting}
                onClick={() => void handleConfirmQuickAlarm()}
                className="flex-1 h-9 px-3 rounded-lg bg-[#2962FF] hover:bg-[#1E53E5] disabled:opacity-60 text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
              >
                {quickSubmitting
                  ? t.chart.quickModalSaving
                  : t.chart.quickModalConfirm}
              </button>
              <button
                type="button"
                disabled={quickSubmitting}
                onClick={() => {
                  quickDraftRef.current = null;
                  setQuickDraft(null);
                  setQuickError(null);
                }}
                className="h-9 px-3 rounded-lg border border-slate-200 dark:border-[#232836] text-slate-600 dark:text-[#94A3B8] hover:text-slate-900 dark:hover:text-white text-xs font-medium transition-colors cursor-pointer whitespace-nowrap"
              >
                {t.chart.quickModalCancel}
              </button>
            </div>
          </div>
        </>
      )}

      {loading && normalizedBars.length === 0 && (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-white/90 dark:bg-[#000000]/90 text-sm text-slate-600 dark:text-[#94A3B8]">
          {t.chart.loadingCandles}
        </div>
      )}

      {error && normalizedBars.length === 0 && (
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-2 bg-white/95 dark:bg-[#000000]/95 px-4 text-center">
          <p className="text-sm text-[#F23645]">{error}</p>
          <p className="text-xs text-slate-600 dark:text-[#94A3B8]">
            {t.chart.chartRetryHint}
          </p>
        </div>
      )}
    </div>
  );
}

export default memo(TradingChart);
