import {
  CandlestickSeries,
  ColorType,
  createChart,
  HistogramSeries,
  LineStyle,
  type IChartApi,
  type IPriceLine,
  type ISeriesApi,
  type MouseEventParams,
  type UTCTimestamp,
} from 'lightweight-charts';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Bell,
  BookmarkCheck,
  BookmarkPlus,
  CandlestickChart,
  Heart,
  PlusCircle,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { type PointerEvent as ReactPointerEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import AlarmDirectionCapsule, {
  type AlarmDirectionFilter,
} from '../../components/AlarmDirectionCapsule.tsx';
import { fetchCoinDetail, fetchCoinHistory } from '../lib/api.ts';
import {
  cleanCoinSymbol,
  formatCardMetric,
  formatCompactUsd,
  formatQuotePrice,
  formatSignedDelta,
} from '../lib/formatters.ts';
import type {
  ChartTimeframe,
  CoinHistoryPoint,
  CoinItem,
  CoinSingleDetail,
  CustomCoinGroup,
  PriceAlert,
  QuoteCurrency,
  SpotChanges,
} from '../shared/types.ts';
import { CoinAvatar } from './CoinAvatar.tsx';

type ChartQuoteMode = 'USD' | 'BTC';

interface CoinDetailsDrawerProps {
  coin: CoinItem | null;
  quoteCurrency: QuoteCurrency;
  onClose: () => void;
  isFavorite: boolean;
  onToggleFavorite: (code: string) => void;
  preferredTimeframe: ChartTimeframe;
  onTimeframeChange: (tf: ChartTimeframe) => void;
  priceAlerts: PriceAlert[];
  onAddAlert: (alert: PriceAlert) => void;
  onRemoveAlert: (id: string) => void;
  customGroups?: CustomCoinGroup[];
  onToggleCoinInGroup?: (groupId: string, coinCode: string) => void;
  onOpenGroupsManager?: () => void;
  isInMainWatchlist?: boolean;
  onAddToMainWatchlist?: (code: string) => Promise<void>;
  onOpenInChart?: (code: string) => void;
  marketUpdatedAt?: number | null;
  lang?: 'fa' | 'en';
  theme?: 'dark' | 'light';
}

const TIMEFRAMES: ChartTimeframe[] = ['5m', '15m', '1h', '4h', '1d'];

interface OhlcBar {
  time: UTCTimestamp;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

function timeframeToBucketSec(tf: ChartTimeframe): number {
  switch (tf) {
    case '5m':
      return 5 * 60;
    case '15m':
      return 15 * 60;
    case '1h':
      return 60 * 60;
    case '4h':
      return 4 * 60 * 60;
    case '1d':
    default:
      return 24 * 60 * 60;
  }
}

function buildOhlcBars(points: CoinHistoryPoint[], tf: ChartTimeframe): OhlcBar[] {
  if (points.length === 0) return [];
  const sorted = [...points]
    .filter((p) => Number.isFinite(p.date) && Number.isFinite(p.rate) && p.rate > 0)
    .sort((a, b) => a.date - b.date);
  if (sorted.length === 0) return [];

  const hasExplicitOhlc = sorted.some(
    (p) => typeof p.open === 'number' && typeof p.high === 'number' && typeof p.low === 'number',
  );

  // If multiple raw ticks fall inside a timeframe bucket, aggregate them into true OHLC wicks
  const bucketSec = timeframeToBucketSec(tf);
  if (!hasExplicitOhlc && sorted.length >= 6) {
    const grouped = new Map<number, CoinHistoryPoint[]>();
    for (const pt of sorted) {
      const sec = Math.floor(pt.date / 1000);
      const bucket = Math.floor(sec / bucketSec) * bucketSec;
      const list = grouped.get(bucket);
      if (list) list.push(pt);
      else grouped.set(bucket, [pt]);
    }
    // Use bucketed aggregation only when it preserves enough candles to keep the chart rich
    if (grouped.size >= 14 && grouped.size < sorted.length) {
      const buckets = Array.from(grouped.entries()).sort((a, b) => a[0] - b[0]);
      const out: OhlcBar[] = [];
      let prevClose: number | null = null;
      for (const [bucketTime, pts] of buckets) {
        const firstRate = pts[0].rate;
        const lastRate = pts[pts.length - 1].rate;
        const open = prevClose ?? firstRate;
        let high = Math.max(open, lastRate);
        let low = Math.min(open, lastRate);
        let volSum = 0;
        for (const p of pts) {
          if (p.rate > high) high = p.rate;
          if (p.rate < low) low = p.rate;
          if (typeof p.volume === 'number' && Number.isFinite(p.volume) && p.volume > 0) {
            volSum = Math.max(volSum, p.volume);
          }
        }
        out.push({
          time: bucketTime as UTCTimestamp,
          open,
          high,
          low,
          close: lastRate,
          volume: volSum,
        });
        prevClose = lastRate;
      }
      return out;
    }
  }

  // Fallback: map each unique sample tick smoothly
  const bars: OhlcBar[] = [];
  let lastTimeSec = -1;
  let prevClose: number | null = null;

  for (let i = 0; i < sorted.length; i += 1) {
    const pt = sorted[i];
    const timeSec = Math.floor(pt.date / 1000);
    if (timeSec <= lastTimeSec) continue;
    lastTimeSec = timeSec;

    const open =
      typeof pt.open === 'number' && Number.isFinite(pt.open)
        ? pt.open
        : (prevClose ?? pt.rate);
    const close =
      typeof pt.close === 'number' && Number.isFinite(pt.close)
        ? pt.close
        : pt.rate;
    const high =
      typeof pt.high === 'number' && Number.isFinite(pt.high)
        ? Math.max(pt.high, open, close)
        : Math.max(open, close);
    const low =
      typeof pt.low === 'number' && Number.isFinite(pt.low)
        ? Math.min(pt.low, open, close)
        : Math.min(open, close);
    const vol = pt.volume ?? 0;

    bars.push({
      time: timeSec as UTCTimestamp,
      open,
      high,
      low,
      close,
      volume: Number.isFinite(vol) ? vol : 0,
    });
    prevClose = close;
  }

  return bars;
}

function getAdaptivePriceFormat(
  bars: OhlcBar[],
  currency: QuoteCurrency,
): {
  type: 'price';
  precision: number;
  minMove: number;
} {
  const sample = bars[bars.length - 1]?.close ?? bars[0]?.close ?? 1;
  const abs = Math.abs(sample);
  if (currency === 'BTC') {
    if (abs >= 1) return { type: 'price', precision: 4, minMove: 0.0001 };
    if (abs >= 0.01) return { type: 'price', precision: 6, minMove: 0.000001 };
    if (abs >= 0.0001) return { type: 'price', precision: 8, minMove: 0.00000001 };
    return { type: 'price', precision: 10, minMove: 0.0000000001 };
  }
  if (abs >= 100) return { type: 'price', precision: 2, minMove: 0.01 };
  if (abs >= 1) return { type: 'price', precision: 4, minMove: 0.0001 };
  if (abs >= 0.01) return { type: 'price', precision: 5, minMove: 0.00001 };
  if (abs >= 0.0001) return { type: 'price', precision: 6, minMove: 0.000001 };
  return { type: 'price', precision: 8, minMove: 0.00000001 };
}

interface LcwChartCardProps {
  coinCode: string;
  displaySymbol: string;
  currency: QuoteCurrency;
  activeTimeframe: ChartTimeframe;
  bars: OhlcBar[];
  sourceLabel?: string | null;
  loading: boolean;
  error: string | null;
  liveRate: number | null;
  fallbackVolume: number | null;
  alerts: PriceAlert[];
  onAddAlert: (alert: PriceAlert) => void;
  onRemoveAlert: (id: string) => void;
  onRefresh: () => void;
  compact?: boolean;
  showPairBadge?: boolean;
  lang: 'fa' | 'en';
  theme: 'dark' | 'light';
}

function LcwChartCard({
  coinCode,
  displaySymbol,
  currency,
  activeTimeframe,
  bars,
  sourceLabel = null,
  loading,
  error,
  liveRate,
  fallbackVolume,
  alerts,
  onAddAlert,
  onRemoveAlert,
  onRefresh,
  compact = false,
  showPairBadge = false,
  lang,
  theme,
}: LcwChartCardProps) {
  const [hoverOhlc, setHoverOhlc] = useState<OhlcBar | null>(null);
  const [draftLinePrice, setDraftLinePrice] = useState<number | null>(null);
  const [isDraggingLine, setIsDraggingLine] = useState(false);
  const [nearDraftLine, setNearDraftLine] = useState(false);
  const [alertsDirFilter, setAlertsDirFilter] = useState<AlarmDirectionFilter>('all');

  const chartContainerRef = useRef<HTMLDivElement | null>(null);
  const chartInstanceRef = useRef<IChartApi | null>(null);
  const mainSeriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null);
  const volSeriesRef = useRef<ISeriesApi<'Histogram'> | null>(null);
  const barByTimeRef = useRef<Map<number, OhlcBar>>(new Map());
  const latestBarsRef = useRef<OhlcBar[]>([]);
  const fittedDatasetRef = useRef<string>('');
  const draftLineRef = useRef<IPriceLine | null>(null);
  const alertLinesRef = useRef<IPriceLine[]>([]);
  const draftLinePriceRef = useRef<number | null>(null);
  const isDraggingLineRef = useRef(false);
  const lastDragEndRef = useRef(0);

  const chartHeight = compact ? 250 : 340;
  const pairLabel = currency === 'USD' ? `${displaySymbol}/USDT` : `${displaySymbol}/BTC`;

  useEffect(() => {
    draftLinePriceRef.current = draftLinePrice;
  }, [draftLinePrice]);

  useEffect(() => {
    setHoverOhlc(null);
    setDraftLinePrice(null);
    setAlertsDirFilter('all');
    fittedDatasetRef.current = '';
  }, [coinCode, currency, activeTimeframe]);

  const alertCounts = useMemo(() => {
    let above = 0;
    let below = 0;
    for (const a of alerts) {
      if (a.condition === 'above') above += 1;
      else if (a.condition === 'below') below += 1;
    }
    return { above, below };
  }, [alerts]);

  const filteredAlerts = useMemo(() => {
    if (alertsDirFilter === 'all') return alerts;
    return alerts.filter((a) => a.condition === alertsDirFilter);
  }, [alerts, alertsDirFilter]);

  // Keep latest candle synced smoothly with live rate
  const liveBars = useMemo(() => {
    if (bars.length === 0) return bars;
    if (!liveRate || !Number.isFinite(liveRate) || liveRate <= 0) return bars;
    const last = bars[bars.length - 1];
    if (Math.abs(last.close - liveRate) / Math.max(liveRate, 1e-12) < 1e-7) {
      return bars;
    }
    const updatedLast: OhlcBar = {
      ...last,
      close: liveRate,
      high: Math.max(last.high, liveRate),
      low: Math.min(last.low, liveRate),
    };
    return [...bars.slice(0, -1), updatedLast];
  }, [bars, liveRate]);

  const latestBar = liveBars.length > 0 ? liveBars[liveBars.length - 1] : null;
  const displayOhlc = hoverOhlc ?? latestBar;
  const isUpOhlc = displayOhlc ? displayOhlc.close >= displayOhlc.open : true;
  const ohlcColorCls = isUpOhlc
    ? 'text-emerald-600 dark:text-emerald-400'
    : 'text-rose-600 dark:text-rose-400';
  const barDeltaPct =
    displayOhlc && displayOhlc.open > 0
      ? ((displayOhlc.close - displayOhlc.open) / displayOhlc.open) * 100
      : null;

  const hasEnoughBars = bars.length >= 2;

  // Create chart instance once per coin/timeframe/currency/theme (never tear down on live updates)
  useEffect(() => {
    if (loading || !hasEnoughBars || !chartContainerRef.current) {
      if (chartInstanceRef.current) {
        chartInstanceRef.current.remove();
        chartInstanceRef.current = null;
        mainSeriesRef.current = null;
        volSeriesRef.current = null;
        draftLineRef.current = null;
        alertLinesRef.current = [];
      }
      return;
    }

    const container = chartContainerRef.current;
    let isDisposed = false;
    const isDark = theme === 'dark';
    const chart = createChart(container, {
      layout: {
        background: { type: ColorType.Solid, color: isDark ? '#000000' : '#FFFFFF' },
        textColor: isDark ? '#8E98A8' : '#475569',
        fontFamily: 'JetBrains Mono, monospace',
        fontSize: 11,
      },
      grid: {
        vertLines: { color: isDark ? 'rgba(255, 255, 255, 0.035)' : 'rgba(15, 23, 42, 0.05)' },
        horzLines: { color: isDark ? 'rgba(255, 255, 255, 0.045)' : 'rgba(15, 23, 42, 0.06)' },
      },
      rightPriceScale: {
        borderColor: isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(15, 23, 42, 0.1)',
        scaleMargins: {
          top: 0.1,
          bottom: 0.22,
        },
      },
      timeScale: {
        borderColor: isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(15, 23, 42, 0.1)',
        timeVisible: ['5m', '15m', '1h', '4h'].includes(activeTimeframe),
        rightOffset: 4,
        barSpacing: compact ? 6 : 7,
      },
      crosshair: {
        vertLine: {
          color: isDark ? 'rgba(255, 255, 255, 0.24)' : 'rgba(15, 23, 42, 0.25)',
          style: LineStyle.Dashed,
          labelBackgroundColor: isDark ? '#18181F' : '#0F172A',
        },
        horzLine: {
          color: isDark ? 'rgba(255, 255, 255, 0.24)' : 'rgba(15, 23, 42, 0.25)',
          style: LineStyle.Dashed,
          labelBackgroundColor: isDark ? '#18181F' : '#0F172A',
        },
      },
      width: container.clientWidth,
      height: chartHeight,
    });

    const primarySeries = chart.addSeries(CandlestickSeries, {
      upColor: '#089981',
      downColor: '#F23645',
      borderVisible: false,
      wickUpColor: '#089981',
      wickDownColor: '#F23645',
    });

    const volSeries = chart.addSeries(HistogramSeries, {
      priceFormat: { type: 'volume' },
      priceScaleId: 'volume',
    });
    chart.priceScale('volume').applyOptions({
      scaleMargins: {
        top: 0.8,
        bottom: 0,
      },
    });

    const onCrosshairMove = (param: MouseEventParams) => {
      if (isDisposed || chartInstanceRef.current !== chart) return;
      if (!param.time) {
        setHoverOhlc(null);
        return;
      }
      const match = barByTimeRef.current.get(Number(param.time));
      setHoverOhlc(match ?? null);
    };

    const onChartClick = (param: MouseEventParams) => {
      if (isDisposed || chartInstanceRef.current !== chart) return;
      if (Date.now() - lastDragEndRef.current < 220) return;
      if (!param.point) return;
      const price = primarySeries.coordinateToPrice(param.point.y);
      if (price !== null && Number.isFinite(price) && price > 0) {
        setDraftLinePrice(Number(price));
      }
    };

    chart.subscribeCrosshairMove(onCrosshairMove);
    chart.subscribeClick(onChartClick);

    chartInstanceRef.current = chart;
    mainSeriesRef.current = primarySeries;
    volSeriesRef.current = volSeries;
    draftLineRef.current = null;
    alertLinesRef.current = [];
    fittedDatasetRef.current = '';

    const resizeObserver = new ResizeObserver((entries) => {
      if (isDisposed || chartInstanceRef.current !== chart) return;
      const width = entries[0]?.contentRect.width;
      if (width && width > 0) {
        try {
          chart.applyOptions({ width: Math.floor(width) });
        } catch {
          // Ignore resize after chart disposal
        }
      }
    });
    resizeObserver.observe(container);

    return () => {
      isDisposed = true;
      resizeObserver.disconnect();
      chartInstanceRef.current = null;
      mainSeriesRef.current = null;
      volSeriesRef.current = null;
      draftLineRef.current = null;
      alertLinesRef.current = [];
      try {
        chart.unsubscribeCrosshairMove(onCrosshairMove);
        chart.unsubscribeClick(onChartClick);
        chart.remove();
      } catch {
        // Ignore disposal race
      }
    };
  }, [coinCode, activeTimeframe, loading, hasEnoughBars, currency, theme, chartHeight, compact]);

  // Update candle & volume data in-place without destroying the chart or losing zoom
  useEffect(() => {
    const chart = chartInstanceRef.current;
    const primarySeries = mainSeriesRef.current;
    const volSeries = volSeriesRef.current;
    if (!chart || !primarySeries || bars.length < 2) return;

    const dataToPlot = liveBars.length >= 2 ? liveBars : bars;
    latestBarsRef.current = dataToPlot.map((b) => ({ ...b }));
    barByTimeRef.current = new Map<number, OhlcBar>(
      latestBarsRef.current.map((b) => [Number(b.time), b]),
    );

    primarySeries.applyOptions({
      priceFormat: getAdaptivePriceFormat(dataToPlot, currency),
    });

    primarySeries.setData(
      dataToPlot.map((b) => ({
        time: b.time,
        open: b.open,
        high: b.high,
        low: b.low,
        close: b.close,
      })),
    );

    if (volSeries) {
      const hasVolume = dataToPlot.some((b) => b.volume > 0);
      volSeries.setData(
        hasVolume
          ? dataToPlot.map((b) => ({
              time: b.time,
              value: b.volume,
              color:
                b.close >= b.open
                  ? 'rgba(8, 153, 129, 0.36)'
                  : 'rgba(242, 54, 69, 0.36)',
            }))
          : [],
      );
    }

    const datasetKey = `${coinCode}|${activeTimeframe}|${currency}|${theme}`;
    if (fittedDatasetRef.current !== datasetKey) {
      fittedDatasetRef.current = datasetKey;
      chart.timeScale().fitContent();
    }
  }, [bars, coinCode, activeTimeframe, currency, theme, loading]);

  // Smooth real-time tick update on the active candle whenever liveRate updates
  useEffect(() => {
    const primarySeries = mainSeriesRef.current;
    if (!primarySeries) return;
    if (!liveRate || !Number.isFinite(liveRate) || liveRate <= 0) return;
    const list = latestBarsRef.current;
    if (list.length === 0) return;

    const lastIdx = list.length - 1;
    const last = list[lastIdx];
    const updated: OhlcBar = {
      ...last,
      close: liveRate,
      high: Math.max(last.high, liveRate),
      low: Math.min(last.low, liveRate),
    };
    list[lastIdx] = updated;
    barByTimeRef.current.set(Number(updated.time), updated);

    try {
      primarySeries.update({
        time: updated.time,
        open: updated.open,
        high: updated.high,
        low: updated.low,
        close: updated.close,
      });
      if (volSeriesRef.current && updated.volume > 0) {
        volSeriesRef.current.update({
          time: updated.time,
          value: updated.volume,
          color:
            updated.close >= updated.open
              ? 'rgba(8, 153, 129, 0.45)'
              : 'rgba(242, 54, 69, 0.45)',
        });
      }
    } catch {
      // Ignore transient series update while switching datasets
    }
  }, [liveRate]);

  // Sync saved alert price lines cleanly
  useEffect(() => {
    const series = mainSeriesRef.current;
    if (!series) return;

    for (const existing of alertLinesRef.current) {
      try {
        series.removePriceLine(existing);
      } catch {
        // Ignore already-removed line
      }
    }
    const created: IPriceLine[] = [];
    for (const alert of alerts) {
      try {
        created.push(
          series.createPriceLine({
            price: alert.targetPrice,
            color: '#f59e0b',
            lineWidth: 1,
            lineStyle: LineStyle.Dotted,
            axisLabelVisible: true,
            title: '',
          }),
        );
      } catch {
        // Ignore disposed series
      }
    }
    alertLinesRef.current = created;
  }, [alerts, hasEnoughBars, coinCode, activeTimeframe, currency, theme, loading]);

  // Sync draft orange line cleanly
  useEffect(() => {
    const series = mainSeriesRef.current;
    if (!series) return;

    if (draftLineRef.current) {
      try {
        series.removePriceLine(draftLineRef.current);
      } catch {
        // Ignore already-removed line
      }
      draftLineRef.current = null;
    }

    if (draftLinePrice !== null && Number.isFinite(draftLinePrice) && draftLinePrice > 0) {
      try {
        draftLineRef.current = series.createPriceLine({
          price: draftLinePrice,
          color: '#f59e0b',
          lineWidth: 1,
          lineStyle: LineStyle.Dashed,
          axisLabelVisible: true,
          title: '',
        });
      } catch {
        // Ignore disposed series
      }
    }
  }, [draftLinePrice, hasEnoughBars, coinCode, activeTimeframe, currency, theme, loading]);

  const handleChartPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    const series = mainSeriesRef.current;
    const price = draftLinePriceRef.current;
    if (!series || price === null) return;

    const rect = e.currentTarget.getBoundingClientRect();
    const y = e.clientY - rect.top;
    const lineY = series.priceToCoordinate(price);
    if (lineY !== null && Math.abs(y - lineY) <= 18) {
      e.preventDefault();
      e.stopPropagation();
      isDraggingLineRef.current = true;
      setIsDraggingLine(true);
      chartInstanceRef.current?.applyOptions({
        handleScroll: false,
        handleScale: false,
      });
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore capture failures
      }
    }
  };

  const handleChartPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const series = mainSeriesRef.current;
    if (!series) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const y = Math.max(8, Math.min(rect.height - 8, e.clientY - rect.top));

    if (isDraggingLineRef.current) {
      e.preventDefault();
      e.stopPropagation();
      const nextPrice = series.coordinateToPrice(y);
      if (nextPrice !== null && Number.isFinite(nextPrice) && nextPrice > 0) {
        setDraftLinePrice(Number(nextPrice));
      }
      return;
    }

    const price = draftLinePriceRef.current;
    if (price !== null) {
      const lineY = series.priceToCoordinate(price);
      const isNear = lineY !== null && Math.abs(y - lineY) <= 14;
      if (isNear !== nearDraftLine) {
        setNearDraftLine(isNear);
      }
    } else if (nearDraftLine) {
      setNearDraftLine(false);
    }
  };

  const finishLineDrag = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!isDraggingLineRef.current) return;
    isDraggingLineRef.current = false;
    setIsDraggingLine(false);
    lastDragEndRef.current = Date.now();
    chartInstanceRef.current?.applyOptions({
      handleScroll: true,
      handleScale: true,
    });
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore release failures
    }
  };

  const handleCreateAlert = () => {
    const target = draftLinePrice ?? liveRate ?? latestBar?.close ?? null;
    if (!target || !Number.isFinite(target) || target <= 0) return;
    const current = liveRate ?? latestBar?.close ?? target;
    onAddAlert({
      id: `alert_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      code: coinCode,
      targetPrice: Number(target.toPrecision(6)),
      currency,
      condition: target >= current ? 'above' : 'below',
      createdAt: Date.now(),
    });
    setDraftLinePrice(null);
  };

  return (
    <div className="rounded-2xl border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#000000] p-3.5 space-y-2.5">
      {/* OHLC + Vol + Pair Header */}
      <div className="flex items-start justify-between gap-2">
        <div className="space-y-0.5 text-[11px] font-mono-tabular min-w-0">
          {showPairBadge && (
            <div className="flex items-center gap-2 mb-1">
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                  currency === 'USD'
                    ? 'bg-emerald-500/12 border-emerald-500/30 text-emerald-600 dark:text-emerald-300'
                    : 'bg-amber-500/12 border-amber-500/30 text-amber-600 dark:text-[#E6C884]'
                }`}
              >
                {pairLabel}
              </span>
              {liveRate !== null && (
                <span className="text-xs font-bold text-slate-950 dark:text-white">
                  {formatQuotePrice(liveRate, currency)}
                </span>
              )}
            </div>
          )}

          {displayOhlc ? (
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-slate-500 dark:text-[#8E8E93]">
              <span>
                O <strong className={ohlcColorCls}>{formatQuotePrice(displayOhlc.open, currency)}</strong>
              </span>
              <span>
                H <strong className={ohlcColorCls}>{formatQuotePrice(displayOhlc.high, currency)}</strong>
              </span>
              <span>
                L <strong className={ohlcColorCls}>{formatQuotePrice(displayOhlc.low, currency)}</strong>
              </span>
              <span>
                C <strong className={ohlcColorCls}>{formatQuotePrice(displayOhlc.close, currency)}</strong>
              </span>
              {barDeltaPct !== null && Number.isFinite(barDeltaPct) && (
                <span className={`font-semibold ${ohlcColorCls}`}>
                  ({barDeltaPct >= 0 ? '+' : ''}
                  {barDeltaPct.toFixed(2)}%)
                </span>
              )}
            </div>
          ) : (
            <div className="text-slate-400 dark:text-zinc-500">O — H — L — C —</div>
          )}

          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-slate-500 dark:text-[#8E8E93]">
            <span>
              Vol{' '}
              <strong className="text-slate-900 dark:text-zinc-200">
                {displayOhlc && displayOhlc.volume > 0
                  ? formatCardMetric(displayOhlc.volume, currency)
                  : formatCompactUsd(fallbackVolume, currency)}
              </strong>
            </span>
            {sourceLabel && (
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-100 dark:bg-[#111116] border border-slate-200/80 dark:border-white/[0.07] text-slate-500 dark:text-[#A1A1AA]">
                {sourceLabel}
              </span>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          title={lang === 'fa' ? 'به‌روزرسانی چارت' : 'Refresh chart'}
          aria-label={lang === 'fa' ? 'به‌روزرسانی چارت' : 'Refresh chart'}
          className="w-7 h-7 rounded-full flex items-center justify-center bg-slate-100 dark:bg-[#111116] hover:bg-slate-200 dark:hover:bg-[#1B1B22] border border-slate-200/80 dark:border-white/[0.08] text-slate-500 dark:text-[#A1A1AA] hover:text-slate-900 dark:hover:text-white transition-colors shrink-0 cursor-pointer disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {/* Pure Black Chart Canvas */}
      <div
        className="flex items-center justify-center relative bg-white dark:bg-[#000000] rounded-xl overflow-hidden"
        style={{ minHeight: `${chartHeight}px` }}
      >
        {loading ? (
          <div
            className="w-full rounded-xl bg-slate-200/60 dark:bg-white/[0.04] animate-pulse"
            style={{ height: `${chartHeight}px` }}
          />
        ) : error ? (
          <div className="text-xs text-slate-500 dark:text-[#8E8E93] text-center px-4">{error}</div>
        ) : liveBars.length < 2 ? (
          <div className="text-xs text-slate-500 dark:text-[#8E8E93] text-center px-4">
            {lang === 'fa'
              ? 'داده تاریخی چارت برای این تایم‌فریم در دسترس نیست.'
              : 'Historical chart data unavailable from LiveCoinWatch for this timeframe.'}
          </div>
        ) : (
          <div
            ref={chartContainerRef}
            onPointerDownCapture={handleChartPointerDown}
            onPointerMove={handleChartPointerMove}
            onPointerUp={finishLineDrag}
            onPointerCancel={finishLineDrag}
            onPointerLeave={() => {
              if (!isDraggingLineRef.current) setNearDraftLine(false);
            }}
            style={{ height: `${chartHeight}px` }}
            className={`w-full select-none ${
              isDraggingLine
                ? 'cursor-grabbing touch-none'
                : nearDraftLine
                  ? 'cursor-ns-resize'
                  : 'cursor-crosshair'
            }`}
          />
        )}
      </div>

      {/* Interactive Price Line & Alert Prompt Bar */}
      <div className="pt-2 border-t border-slate-200/80 dark:border-white/[0.06] flex flex-wrap items-center justify-between gap-2 text-xs">
        <p className="text-slate-500 dark:text-[#8E8E93] leading-snug">
          {draftLinePrice !== null ? (
            <>
              {lang === 'fa' ? 'خط هدف روی ' : 'Target line at '}
              <strong className="text-amber-600 dark:text-[#E6C884] font-mono-tabular">
                {formatQuotePrice(draftLinePrice, currency)}
              </strong>
              <span className="text-slate-400 dark:text-zinc-500">
                {lang === 'fa' ? ' · برای تنظیم بکشید' : ' · drag line to adjust'}
              </span>
            </>
          ) : lang === 'fa' ? (
            'روی چارت کلیک کنید تا خط قیمت قرار بگیرد، سپس دکمه ثبت آلارم را بزنید.'
          ) : (
            'Tap the chart to place a line, drag it, then tap Set Alert.'
          )}
        </p>
        <div className="flex items-center gap-1.5">
          {draftLinePrice !== null && (
            <button
              type="button"
              onClick={() => setDraftLinePrice(null)}
              className="px-3 py-1 rounded-full border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#111116] text-slate-600 dark:text-zinc-300 text-[11px] font-medium cursor-pointer"
            >
              {lang === 'fa' ? 'پاک کردن' : 'Clear'}
            </button>
          )}
          <button
            type="button"
            onClick={handleCreateAlert}
            className="px-3 py-1 rounded-full bg-amber-500/15 border border-amber-500/35 text-amber-700 dark:text-[#E6C884] hover:bg-amber-500/25 text-[11px] font-semibold flex items-center gap-1 transition-colors cursor-pointer"
          >
            <PlusCircle className="w-3.5 h-3.5" />
            <span>{lang === 'fa' ? 'ثبت آلارم' : 'Set Alert'}</span>
          </button>
        </div>
      </div>

      {alerts.length > 0 && (
        <div className="space-y-2 pt-1.5 border-t border-slate-200/60 dark:border-white/[0.06]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-slate-500 dark:text-[#8E8E93] inline-flex items-center gap-1.5">
              <Bell className="w-3 h-3 text-amber-500 dark:text-[#E6C884]" />
              <span>{lang === 'fa' ? 'آلارم‌های ذخیره شده' : 'Saved Alarms'}</span>
              <span className="font-mono-num text-[10px] opacity-80">({filteredAlerts.length})</span>
            </span>
            <AlarmDirectionCapsule
              size="sm"
              value={alertsDirFilter}
              onChange={setAlertsDirFilter}
              lang={lang}
              aboveCount={alertCounts.above}
              belowCount={alertCounts.below}
            />
          </div>

          {filteredAlerts.length > 0 ? (
            <div className="flex flex-wrap gap-1.5">
              {filteredAlerts.map((alert) => {
                const isAbove = alert.condition === 'above';
                return (
                  <div
                    key={alert.id}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-500/10 border border-amber-500/25 text-[11px] text-amber-700 dark:text-[#E6C884] font-mono-tabular"
                  >
                    {isAbove ? (
                      <ArrowUp className="w-3 h-3 text-emerald-600 dark:text-emerald-400 stroke-[2.5] shrink-0" />
                    ) : (
                      <ArrowDown className="w-3 h-3 text-rose-600 dark:text-rose-400 stroke-[2.5] shrink-0" />
                    )}
                    <span>{formatQuotePrice(alert.targetPrice, currency)}</span>
                    <button
                      type="button"
                      aria-label={lang === 'fa' ? 'حذف آلارم قیمت' : 'Remove price alert'}
                      onClick={() => onRemoveAlert(alert.id)}
                      className="text-amber-600/70 dark:text-[#E6C884]/70 hover:text-rose-500 dark:hover:text-rose-400 ms-0.5 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="text-[11px] text-slate-400 dark:text-zinc-500">
              {lang === 'fa' ? 'آلارمی در این جهت وجود ندارد.' : 'No alarms in this direction.'}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

export function CoinDetailsDrawer({
  coin,
  quoteCurrency,
  onClose,
  isFavorite,
  onToggleFavorite,
  preferredTimeframe,
  onTimeframeChange,
  priceAlerts,
  onAddAlert,
  onRemoveAlert,
  isInMainWatchlist = false,
  onAddToMainWatchlist,
  onOpenInChart,
  lang = 'en',
  theme = 'dark',
}: CoinDetailsDrawerProps) {
  const activeTimeframe: ChartTimeframe = TIMEFRAMES.includes(preferredTimeframe)
    ? preferredTimeframe
    : '1h';

  const [chartQuoteMode, setChartQuoteMode] = useState<ChartQuoteMode>('USD');
  const [refreshTick, setRefreshTick] = useState(0);
  const [silentTick, setSilentTick] = useState(0);

  const [usdDetail, setUsdDetail] = useState<CoinSingleDetail | null>(null);
  const [btcDetail, setBtcDetail] = useState<CoinSingleDetail | null>(null);
  const [addingMainWl, setAddingMainWl] = useState(false);

  const [usdHistory, setUsdHistory] = useState<CoinHistoryPoint[]>([]);
  const [usdChartSource, setUsdChartSource] = useState<string | null>(null);
  const [usdSpotChanges, setUsdSpotChanges] = useState<SpotChanges | null>(null);
  const [loadingUsdChart, setLoadingUsdChart] = useState(false);
  const [usdChartError, setUsdChartError] = useState<string | null>(null);

  const [btcHistory, setBtcHistory] = useState<CoinHistoryPoint[]>([]);
  const [btcChartSource, setBtcChartSource] = useState<string | null>(null);
  const [btcSpotChanges, setBtcSpotChanges] = useState<SpotChanges | null>(null);
  const [loadingBtcChart, setLoadingBtcChart] = useState(false);
  const [btcChartError, setBtcChartError] = useState<string | null>(null);

  const isCoinBtc = coin ? cleanCoinSymbol(coin.code).toUpperCase() === 'BTC' : false;

  // Reset to USDT whenever user switches to a different coin
  useEffect(() => {
    setChartQuoteMode('USD');
  }, [coin?.code]);

  // Live background auto-refresh for TradingView chart candles & prices
  useEffect(() => {
    if (!coin) return;
    const pollMs =
      activeTimeframe === '5m' || activeTimeframe === '15m' ? 8000 : 15000;
    const timer = window.setInterval(() => {
      if (document.hidden) return;
      setSilentTick((t) => t + 1);
    }, pollMs);

    const onVisibility = () => {
      if (!document.hidden) {
        setSilentTick((t) => t + 1);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [coin?.code, activeTimeframe]);

  // Fetch USD detail (always needed for hero USDT price & deltas)
  useEffect(() => {
    if (!coin) {
      setUsdDetail(null);
      setBtcDetail(null);
      setUsdHistory([]);
      setBtcHistory([]);
      setUsdSpotChanges(null);
      setBtcSpotChanges(null);
      return;
    }

    let cancelled = false;
    fetchCoinDetail(coin.code, refreshTick > 0 || silentTick > 0, 'USD')
      .then((res) => {
        if (!cancelled) setUsdDetail(res);
      })
      .catch(() => {
        if (!cancelled && silentTick === 0) setUsdDetail(null);
      });

    return () => {
      cancelled = true;
    };
  }, [coin?.code, refreshTick, silentTick]);

  // Fetch BTC detail when BTC mode is selected
  useEffect(() => {
    if (!coin || chartQuoteMode !== 'BTC') return;
    let cancelled = false;
    fetchCoinDetail(coin.code, refreshTick > 0 || silentTick > 0, 'BTC')
      .then((res) => {
        if (!cancelled) setBtcDetail(res);
      })
      .catch(() => {
        if (!cancelled && silentTick === 0) setBtcDetail(null);
      });

    return () => {
      cancelled = true;
    };
  }, [coin?.code, chartQuoteMode, refreshTick, silentTick]);

  const lastUsdKeyRef = useRef<string>('');
  const lastBtcKeyRef = useRef<string>('');

  // Fetch USDT chart history when USD mode is active
  useEffect(() => {
    if (!coin || chartQuoteMode !== 'USD') return;

    const reqKey = `${coin.code}|${activeTimeframe}|USD`;
    const isDatasetSwitch = lastUsdKeyRef.current !== reqKey;
    lastUsdKeyRef.current = reqKey;
    const isSilentBackground = !isDatasetSwitch && silentTick > 0;

    let cancelled = false;
    (async () => {
      if (!isSilentBackground) {
        setLoadingUsdChart(true);
        setUsdChartError(null);
      }
      try {
        const res = await fetchCoinHistory(
          coin.code,
          activeTimeframe,
          refreshTick > 0 || silentTick > 0,
          'USD',
        );
        if (!cancelled && Array.isArray(res.history) && res.history.length > 0) {
          setUsdHistory(res.history);
          setUsdChartSource(res.source ?? null);
          setUsdSpotChanges(res.spotChanges ?? null);
          setUsdChartError(null);
        }
      } catch (err) {
        if (!cancelled && !isSilentBackground) {
          setUsdChartError(err instanceof Error ? err.message : 'Unable to load USDT chart history');
          setUsdHistory([]);
        }
      } finally {
        if (!cancelled && !isSilentBackground) setLoadingUsdChart(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [coin?.code, activeTimeframe, chartQuoteMode, refreshTick, silentTick]);

  // Fetch BTC pair chart history when BTC mode is active
  useEffect(() => {
    if (!coin || chartQuoteMode !== 'BTC') return;

    const reqKey = `${coin.code}|${activeTimeframe}|BTC`;
    const isDatasetSwitch = lastBtcKeyRef.current !== reqKey;
    lastBtcKeyRef.current = reqKey;
    const isSilentBackground = !isDatasetSwitch && silentTick > 0;

    let cancelled = false;
    (async () => {
      if (!isSilentBackground) {
        setLoadingBtcChart(true);
        setBtcChartError(null);
      }
      try {
        const res = await fetchCoinHistory(
          coin.code,
          activeTimeframe,
          refreshTick > 0 || silentTick > 0,
          'BTC',
        );
        if (!cancelled && Array.isArray(res.history) && res.history.length > 0) {
          setBtcHistory(res.history);
          setBtcChartSource(res.source ?? null);
          setBtcSpotChanges(res.spotChanges ?? null);
          setBtcChartError(null);
        }
      } catch (err) {
        if (!cancelled && !isSilentBackground) {
          setBtcChartError(err instanceof Error ? err.message : 'Unable to load BTC chart history');
          setBtcHistory([]);
        }
      } finally {
        if (!cancelled && !isSilentBackground) setLoadingBtcChart(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [coin?.code, activeTimeframe, chartQuoteMode, refreshTick, silentTick]);

  const usdBars = useMemo(
    () => buildOhlcBars(usdHistory, activeTimeframe),
    [usdHistory, activeTimeframe],
  );
  const btcBars = useMemo(
    () => buildOhlcBars(btcHistory, activeTimeframe),
    [btcHistory, activeTimeframe],
  );

  const usdAlerts = useMemo(
    () =>
      coin
        ? priceAlerts.filter(
            (a) => a.code.toUpperCase() === coin.code.toUpperCase() && a.currency === 'USD',
          )
        : [],
    [priceAlerts, coin],
  );

  const btcAlerts = useMemo(
    () =>
      coin
        ? priceAlerts.filter(
            (a) => a.code.toUpperCase() === coin.code.toUpperCase() && a.currency === 'BTC',
          )
        : [],
    [priceAlerts, coin],
  );

  const handleRefreshCharts = useCallback(() => {
    setRefreshTick((t) => t + 1);
  }, []);

  if (!coin) return null;

  const displaySymbol = cleanCoinSymbol(coin.code);

  const usdRate =
    usdDetail?.rate ??
    (quoteCurrency === 'USD' ? coin.rate : null) ??
    (usdBars.length > 0 ? usdBars[usdBars.length - 1].close : null);

  const btcRate =
    btcDetail?.rate ??
    (quoteCurrency === 'BTC' ? coin.rate : null) ??
    (btcBars.length > 0 ? btcBars[btcBars.length - 1].close : null);

  const usdVolume =
    usdDetail?.volume ??
    (quoteCurrency === 'USD' ? coin.volume : null) ??
    (usdBars.length > 0 ? usdBars[usdBars.length - 1].volume : null);

  const btcVolume =
    coin.volumeBtc ??
    btcDetail?.volume ??
    usdDetail?.volumeBtc ??
    (quoteCurrency === 'BTC' ? coin.volume : null);

  const activeHeroCurrency: QuoteCurrency = chartQuoteMode === 'BTC' ? 'BTC' : 'USD';
  const activeHeroRate = activeHeroCurrency === 'BTC' ? btcRate : usdRate;

  const activeSpotChanges = chartQuoteMode === 'BTC' ? btcSpotChanges : usdSpotChanges;
  const activeDelta =
    chartQuoteMode === 'BTC'
      ? (btcDetail?.delta ?? (quoteCurrency === 'BTC' ? coin.delta : null))
      : (usdDetail?.delta ?? (quoteCurrency === 'USD' ? coin.delta : null));

  const spotChangeItems = [
    { label: '1m', val: activeSpotChanges?.['1m'] ?? null },
    { label: '5m', val: activeSpotChanges?.['5m'] ?? null },
    { label: '15m', val: activeSpotChanges?.['15m'] ?? null },
    { label: '30m', val: activeSpotChanges?.['30m'] ?? null },
    { label: '1h', val: activeSpotChanges?.['1h'] ?? activeDelta?.hour ?? null },
    { label: '4h', val: activeSpotChanges?.['4h'] ?? null },
    { label: '1d', val: activeSpotChanges?.['1d'] ?? activeDelta?.day ?? null },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/80 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={lang === 'fa' ? `جزئیات بازار ${coin.name}` : `${coin.name} market details`}
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl h-full overflow-y-auto p-4 sm:p-6 pb-8 space-y-4 border-l border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#000000] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Navigation Header */}
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              aria-label={lang === 'fa' ? 'بازگشت به لیست بازار' : 'Back to market list'}
              onClick={onClose}
              className="w-9 h-9 -ms-1 rounded-full flex items-center justify-center text-slate-500 dark:text-[#8E8E93] hover:text-slate-950 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#141418] transition-colors shrink-0 cursor-pointer"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <CoinAvatar
              code={displaySymbol}
              name={coin.name}
              src={coin.png64 ?? coin.png32}
              color={coin.color}
              size="md"
            />
            <div className="flex items-center gap-2 min-w-0">
              <h2 className="text-xl font-bold text-slate-950 dark:text-[#F4F4F5] tracking-tight truncate">
                {displaySymbol}
              </h2>
              <span className="px-2.5 py-0.5 rounded-full bg-slate-100 dark:bg-[#141418] border border-slate-200/90 dark:border-white/[0.08] text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 font-mono-tabular shrink-0">
                {chartQuoteMode === 'BTC' ? 'BTC' : 'USDT'}
              </span>
            </div>
          </div>

          <button
            type="button"
            aria-label={
              isFavorite
                ? lang === 'fa'
                  ? 'حذف از واچ‌لیست'
                  : 'Remove from watchlist'
                : lang === 'fa'
                  ? 'افزودن به واچ‌لیست'
                  : 'Add to watchlist'
            }
            onClick={() => onToggleFavorite(coin.code)}
            className="w-9 h-9 rounded-full flex items-center justify-center text-slate-400 dark:text-[#8E8E93] hover:text-[#E6C884] hover:bg-slate-100 dark:hover:bg-[#141418] transition-colors shrink-0 cursor-pointer"
          >
            <Heart className={`w-5 h-5 ${isFavorite ? 'fill-[#E6C884] text-[#E6C884]' : ''}`} />
          </button>
        </div>

        {/* Hero Price Block & AlarmView Cross-Tab Actions */}
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="space-y-1">
            <div className="text-[34px] sm:text-[40px] leading-none font-bold text-slate-950 dark:text-[#F4F4F5] font-mono-tabular tracking-tight">
              {formatQuotePrice(activeHeroRate, activeHeroCurrency)}
            </div>
            {(btcVolume !== null && Number.isFinite(btcVolume) && btcVolume > 0) ||
            (activeHeroCurrency === 'BTC' && usdRate !== null) ? (
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-slate-500 dark:text-[#8E8E93]">
                {activeHeroCurrency === 'BTC' && usdRate !== null && (
                  <span className="font-mono-tabular text-emerald-600 dark:text-emerald-400">
                    {formatQuotePrice(usdRate, 'USD')}
                  </span>
                )}
                {btcVolume !== null && Number.isFinite(btcVolume) && btcVolume > 0 && (
                  <span className="inline-flex items-center gap-1 text-amber-600 dark:text-[#E6C884]">
                    <span>
                      {activeHeroCurrency === 'BTC' && usdRate !== null ? '· ' : ''}
                      {lang === 'fa' ? 'حجم ۲۴س:' : '24h Vol:'}
                    </span>
                    <span dir="ltr" className="font-mono-tabular font-semibold">
                      {formatCardMetric(btcVolume, 'BTC')}
                    </span>
                  </span>
                )}
              </div>
            ) : null}
          </div>

          {(onOpenInChart || onAddToMainWatchlist) && (
            <div className="flex flex-wrap items-center gap-2">
              {onOpenInChart && (
                <button
                  type="button"
                  onClick={() => {
                    onOpenInChart(displaySymbol);
                    onClose();
                  }}
                  className="px-3.5 py-1.5 rounded-full bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-xs flex items-center gap-1.5 transition-colors shadow-[0_0_20px_rgba(99,102,241,0.3)] whitespace-nowrap cursor-pointer"
                >
                  <CandlestickChart className="w-3.5 h-3.5" />
                  <span>{lang === 'fa' ? 'چارت و آلارم' : 'Open Chart & Alarms'}</span>
                </button>
              )}
              {onAddToMainWatchlist && (
                <button
                  type="button"
                  disabled={addingMainWl || isInMainWatchlist}
                  onClick={() => {
                    if (isInMainWatchlist || addingMainWl) return;
                    setAddingMainWl(true);
                    void onAddToMainWatchlist(displaySymbol).finally(() =>
                      setAddingMainWl(false),
                    );
                  }}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap border cursor-pointer ${
                    isInMainWatchlist
                      ? 'border-emerald-500/35 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 cursor-default'
                      : 'border-slate-200/90 dark:border-white/[0.1] bg-slate-100/90 dark:bg-[#111116] hover:bg-slate-200/80 dark:hover:bg-[#1A1A22] text-slate-800 dark:text-[#F4F4F5]'
                  }`}
                >
                  {isInMainWatchlist ? (
                    <BookmarkCheck className="w-3.5 h-3.5" />
                  ) : (
                    <BookmarkPlus className="w-3.5 h-3.5 text-indigo-500 dark:text-indigo-400" />
                  )}
                  <span>
                    {isInMainWatchlist
                      ? lang === 'fa'
                        ? 'در واچ‌لیست اصلی'
                        : 'In Main Watchlist'
                      : addingMainWl
                        ? lang === 'fa'
                          ? 'در حال افزودن...'
                          : 'Adding...'
                        : lang === 'fa'
                          ? 'افزودن به واچ‌لیست اصلی'
                          : 'Add to Main Watchlist'}
                  </span>
                </button>
              )}
            </div>
          )}
        </div>

        {/* Sleek USDT / BTC Capsule Toggle */}
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div
            dir="ltr"
            className="inline-flex items-center gap-1 p-1 rounded-full bg-slate-100/95 dark:bg-[#111116] border border-slate-200/90 dark:border-white/[0.08]"
          >
            <button
              type="button"
              onClick={() => setChartQuoteMode('USD')}
              className={`h-8 px-3.5 rounded-full text-xs font-bold font-mono-tabular transition-all cursor-pointer ${
                chartQuoteMode === 'USD'
                  ? 'bg-indigo-600 text-white shadow-[0_2px_12px_rgba(99,102,241,0.45)]'
                  : 'text-slate-600 dark:text-[#A1A1AA] hover:text-slate-950 dark:hover:text-white'
              }`}
            >
              USDT
            </button>
            {!isCoinBtc && (
              <button
                type="button"
                onClick={() => setChartQuoteMode('BTC')}
                className={`h-8 px-3.5 rounded-full text-xs font-bold font-mono-tabular transition-all cursor-pointer ${
                  chartQuoteMode === 'BTC'
                    ? 'bg-indigo-600 text-white shadow-[0_2px_12px_rgba(99,102,241,0.45)]'
                    : 'text-slate-600 dark:text-[#A1A1AA] hover:text-slate-950 dark:hover:text-white'
                }`}
              >
                BTC
              </button>
            )}
          </div>
        </div>

        {/* Multi-Timeframe Segmented Capsule Strip (5m, 15m, 1h, 4h, 1d) */}
        <div
          dir="ltr"
          className="grid grid-cols-5 gap-1 p-1.5 rounded-full bg-slate-100/95 dark:bg-[#111116] border border-slate-200/90 dark:border-white/[0.08] shrink-0"
        >
          {TIMEFRAMES.map((tf) => {
            const selected = activeTimeframe === tf;
            return (
              <button
                key={tf}
                type="button"
                onClick={() => onTimeframeChange(tf)}
                className={`h-9 rounded-full text-xs sm:text-[13px] font-semibold font-mono-tabular flex items-center justify-center transition-all cursor-pointer select-none ${
                  selected
                    ? 'bg-indigo-600 text-white shadow-[0_2px_12px_rgba(99,102,241,0.45)]'
                    : 'text-slate-600 dark:text-[#A1A1AA] hover:text-slate-950 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-white/[0.05]'
                }`}
              >
                {tf}
              </button>
            );
          })}
        </div>

        {/* Pure-Black Candlestick Chart (USDT or BTC) */}
        {chartQuoteMode === 'USD' ? (
          <LcwChartCard
            coinCode={coin.code}
            displaySymbol={displaySymbol}
            currency="USD"
            activeTimeframe={activeTimeframe}
            bars={usdBars}
            sourceLabel={usdChartSource}
            loading={loadingUsdChart}
            error={usdChartError}
            liveRate={usdRate}
            fallbackVolume={usdVolume}
            alerts={usdAlerts}
            onAddAlert={onAddAlert}
            onRemoveAlert={onRemoveAlert}
            onRefresh={handleRefreshCharts}
            lang={lang}
            theme={theme}
          />
        ) : (
          !isCoinBtc && (
            <LcwChartCard
              coinCode={coin.code}
              displaySymbol={displaySymbol}
              currency="BTC"
              activeTimeframe={activeTimeframe}
              bars={btcBars}
              sourceLabel={btcChartSource}
              loading={loadingBtcChart}
              error={btcChartError}
              liveRate={btcRate}
              fallbackVolume={btcVolume}
              alerts={btcAlerts}
              onAddAlert={onAddAlert}
              onRemoveAlert={onRemoveAlert}
              onRefresh={handleRefreshCharts}
              lang={lang}
              theme={theme}
            />
          )
        )}

        {/* Intraday Changes Grid Only (7d / 30d / 90d / 1y removed) */}
        <div className="space-y-2">
          <div className="flex items-baseline gap-2">
            <h3 className="text-sm font-semibold text-slate-950 dark:text-[#F4F4F5]">
              {lang === 'fa' ? 'تغییرات قیمت' : 'Changes'}
            </h3>
            <span className="text-xs text-slate-500 dark:text-[#8E8E93]">
              ({chartQuoteMode === 'BTC' ? (lang === 'fa' ? 'جفت BTC' : 'BTC pair') : 'USDT'})
            </span>
          </div>

          <div className="rounded-2xl border border-slate-200/90 dark:border-white/[0.08] bg-slate-50/90 dark:bg-[#09090C] p-4 grid grid-cols-4 gap-y-4 gap-x-2 text-center">
            {spotChangeItems.map((item) => {
              const { text, direction } = formatSignedDelta(item.val);
              const cls =
                direction === 'up'
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : direction === 'down'
                    ? 'text-rose-600 dark:text-rose-400'
                    : 'text-slate-400 dark:text-[#8E8E93]';
              const arrow = direction === 'up' ? '↗' : direction === 'down' ? '↘' : '';
              return (
                <div key={item.label} className="space-y-1">
                  <div className="text-xs text-slate-500 dark:text-[#8E8E93]">{item.label}</div>
                  <div className={`text-xs sm:text-[13px] font-semibold font-mono-tabular ${cls}`}>
                    {arrow ? `${arrow} ` : ''}
                    {text}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
