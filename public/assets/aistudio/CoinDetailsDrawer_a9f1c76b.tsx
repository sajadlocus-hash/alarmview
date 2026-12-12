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
import { ArrowLeft, Bell, Heart, PlusCircle, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { fetchCoinDetail, fetchCoinHistory } from '../lib/api.ts';
import {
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
} from '../shared/types.ts';
import { CoinAvatar } from './CoinAvatar.tsx';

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

function buildOhlcBars(points: CoinHistoryPoint[]): OhlcBar[] {
  if (points.length === 0) return [];
  const bars: OhlcBar[] = [];
  const seenTimes = new Set<number>();

  let prevClose: number | null = null;
  for (let i = 0; i < points.length; i += 1) {
    const pt = points[i];
    const timeSec = Math.floor(pt.date / 1000);
    if (seenTimes.has(timeSec)) continue;
    seenTimes.add(timeSec);

    const open = prevClose ?? pt.rate;
    const close = pt.rate;
    const high = Math.max(open, close);
    const low = Math.min(open, close);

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
  customGroups = [],
  onToggleCoinInGroup,
  onOpenGroupsManager,
}: CoinDetailsDrawerProps) {
  const [detail, setDetail] = useState<CoinSingleDetail | null>(null);
  const [history, setHistory] = useState<CoinHistoryPoint[]>([]);
  const [loadingChart, setLoadingChart] = useState(false);
  const [chartError, setChartError] = useState<string | null>(null);
  const [hoverOhlc, setHoverOhlc] = useState<OhlcBar | null>(null);
  const [draftLinePrice, setDraftLinePrice] = useState<number | null>(null);

  const chartContainerRef = useRef<HTMLDivElement | null>(null);
  const chartInstanceRef = useRef<IChartApi | null>(null);
  const mainSeriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null);
  const draftLineRef = useRef<IPriceLine | null>(null);
  const alertLinesRef = useRef<IPriceLine[]>([]);

  useEffect(() => {
    if (!coin) {
      setDetail(null);
      setHistory([]);
      setHoverOhlc(null);
      setDraftLinePrice(null);
      return;
    }

    setDraftLinePrice(null);
    let cancelled = false;
    fetchCoinDetail(coin.code, false, quoteCurrency)
      .then((res) => {
        if (!cancelled) setDetail(res);
      })
      .catch(() => {
        if (!cancelled) setDetail(null);
      });

    return () => {
      cancelled = true;
    };
  }, [coin?.code, quoteCurrency]);

  useEffect(() => {
    if (!coin) return;

    let cancelled = false;
    (async () => {
      setLoadingChart(true);
      setChartError(null);
      try {
        const res = await fetchCoinHistory(coin.code, preferredTimeframe, false, quoteCurrency);
        if (!cancelled) {
          setHistory(res.history);
          setHoverOhlc(null);
        }
      } catch (err) {
        if (!cancelled) {
          setChartError(err instanceof Error ? err.message : 'Unable to load chart history');
          setHistory([]);
        }
      } finally {
        if (!cancelled) {
          setLoadingChart(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [coin?.code, preferredTimeframe, quoteCurrency]);

  const bars = useMemo(() => buildOhlcBars(history), [history]);
  const latestBar = bars.length > 0 ? bars[bars.length - 1] : null;
  const displayOhlc = hoverOhlc ?? latestBar;

  const coinAlerts = useMemo(
    () =>
      coin
        ? priceAlerts.filter(
            (a) => a.code.toUpperCase() === coin.code.toUpperCase() && a.currency === quoteCurrency
          )
        : [],
    [priceAlerts, coin, quoteCurrency]
  );

  // Build & manage TradingView Lightweight Chart (Candles/Area + Volume Histogram)
  useEffect(() => {
    if (loadingChart || !chartContainerRef.current || bars.length < 2) {
      if (chartInstanceRef.current) {
        chartInstanceRef.current.remove();
        chartInstanceRef.current = null;
        mainSeriesRef.current = null;
        draftLineRef.current = null;
        alertLinesRef.current = [];
      }
      return;
    }

    const container = chartContainerRef.current;
    const chart = createChart(container, {
      layout: {
        background: { type: ColorType.Solid, color: 'transparent' },
        textColor: '#8e9ab0',
        fontFamily: 'JetBrains Mono, monospace',
        fontSize: 11,
      },
      grid: {
        vertLines: { color: 'rgba(255, 255, 255, 0.04)' },
        horzLines: { color: 'rgba(255, 255, 255, 0.05)' },
      },
      rightPriceScale: {
        borderColor: 'rgba(255, 255, 255, 0.08)',
        scaleMargins: {
          top: 0.14,
          bottom: 0.24,
        },
      },
      timeScale: {
        borderColor: 'rgba(255, 255, 255, 0.08)',
        timeVisible: preferredTimeframe !== '1d',
      },
      crosshair: {
        vertLine: { color: 'rgba(255, 255, 255, 0.25)', style: LineStyle.Dashed },
        horzLine: { color: 'rgba(255, 255, 255, 0.25)', style: LineStyle.Dashed },
      },
      width: container.clientWidth,
      height: 340,
    });

    const primarySeries = chart.addSeries(CandlestickSeries, {
      upColor: '#16c784',
      downColor: '#ea3943',
      borderVisible: false,
      wickUpColor: '#16c784',
      wickDownColor: '#ea3943',
    });
    primarySeries.setData(
      bars.map((b) => ({
        time: b.time,
        open: b.open,
        high: b.high,
        low: b.low,
        close: b.close,
      }))
    );

    const hasVolume = bars.some((b) => b.volume > 0);
    if (hasVolume) {
      const volSeries = chart.addSeries(HistogramSeries, {
        priceFormat: { type: 'volume' },
        priceScaleId: 'volume',
      });
      chart.priceScale('volume').applyOptions({
        scaleMargins: {
          top: 0.78,
          bottom: 0,
        },
      });
      volSeries.setData(
        bars.map((b) => ({
          time: b.time,
          value: b.volume,
          color: b.close >= b.open ? 'rgba(22, 199, 132, 0.45)' : 'rgba(234, 57, 67, 0.45)',
        }))
      );
    }

    const barByTime = new Map<number, OhlcBar>(bars.map((b) => [Number(b.time), b]));

    const onCrosshairMove = (param: MouseEventParams) => {
      if (!param.time) {
        setHoverOhlc(null);
        return;
      }
      const match = barByTime.get(Number(param.time));
      setHoverOhlc(match ?? null);
    };

    const onChartClick = (param: MouseEventParams) => {
      if (!param.point) return;
      const price = primarySeries.coordinateToPrice(param.point.y);
      if (price !== null && Number.isFinite(price) && price > 0) {
        setDraftLinePrice(Number(price));
      }
    };

    chart.subscribeCrosshairMove(onCrosshairMove);
    chart.subscribeClick(onChartClick);
    chart.timeScale().fitContent();

    chartInstanceRef.current = chart;
    mainSeriesRef.current = primarySeries;
    draftLineRef.current = null;
    alertLinesRef.current = [];

    const handleResize = () => {
      if (chartContainerRef.current && chartInstanceRef.current) {
        chartInstanceRef.current.applyOptions({ width: chartContainerRef.current.clientWidth });
      }
    };
    window.addEventListener('resize', handleResize);

    return () => {
      window.removeEventListener('resize', handleResize);
      chart.unsubscribeCrosshairMove(onCrosshairMove);
      chart.unsubscribeClick(onChartClick);
      chart.remove();
      chartInstanceRef.current = null;
      mainSeriesRef.current = null;
      draftLineRef.current = null;
      alertLinesRef.current = [];
    };
  }, [bars, preferredTimeframe, loadingChart]);

  // Sync saved alert price lines cleanly without destroying the chart
  useEffect(() => {
    const series = mainSeriesRef.current;
    if (!series) return;

    for (const existing of alertLinesRef.current) {
      series.removePriceLine(existing);
    }
    alertLinesRef.current = coinAlerts.map((alert) =>
      series.createPriceLine({
        price: alert.targetPrice,
        color: '#f59e0b',
        lineWidth: 1,
        lineStyle: LineStyle.Dotted,
        axisLabelVisible: true,
        title: '',
      })
    );
  }, [coinAlerts, bars, loadingChart]);

  // Sync draft orange price line cleanly when user taps chart
  useEffect(() => {
    const series = mainSeriesRef.current;
    if (!series) return;

    if (draftLineRef.current) {
      series.removePriceLine(draftLineRef.current);
      draftLineRef.current = null;
    }

    if (draftLinePrice !== null && Number.isFinite(draftLinePrice) && draftLinePrice > 0) {
      draftLineRef.current = series.createPriceLine({
        price: draftLinePrice,
        color: '#f59e0b',
        lineWidth: 1,
        lineStyle: LineStyle.Dashed,
        axisLabelVisible: true,
        title: '',
      });
    }
  }, [draftLinePrice, bars, loadingChart]);

  if (!coin) return null;

  const active = detail ?? coin;

  const changeItems = [
    { label: '1h', val: active.delta.hour },
    { label: '24h', val: active.delta.day },
    { label: '7d', val: active.delta.week },
    { label: '30d', val: active.delta.month },
    { label: '90d', val: active.delta.quarter },
    { label: '1y', val: active.delta.year },
  ];

  const handleCreateAlert = () => {
    const target = draftLinePrice ?? active.rate;
    if (!target || !Number.isFinite(target) || target <= 0) return;
    const current = active.rate ?? target;
    onAddAlert({
      id: `alert_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      code: active.code,
      targetPrice: Number(target.toPrecision(6)),
      currency: quoteCurrency,
      condition: target >= current ? 'above' : 'below',
      createdAt: Date.now(),
    });
    setDraftLinePrice(null);
  };

  const isUpOhlc = displayOhlc ? displayOhlc.close >= displayOhlc.open : true;
  const ohlcColorCls = isUpOhlc ? 'text-emerald-400' : 'text-rose-400';

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/70 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={`${active.name} market details`}
      onClick={onClose}
    >
      <div
        className="glass-panel w-full max-w-2xl h-full overflow-y-auto p-4 sm:p-6 flex flex-col gap-4 border-l border-white/[0.1] bg-[#0f0f12]/95"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Navigation Header (Matches Reference Screenshot) */}
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              aria-label="Back to market list"
              onClick={onClose}
              className="p-2 -ml-2 rounded-lg text-slate-300 hover:text-white hover:bg-white/[0.06] transition-colors shrink-0"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <CoinAvatar
              code={active.code}
              name={active.name}
              src={active.png64 ?? active.png32}
              color={active.color}
              size="md"
            />
            <div className="flex items-center gap-2 min-w-0">
              <h2 className="text-xl font-bold text-white tracking-tight truncate">
                {active.code}
              </h2>
              <span className="px-2 py-0.5 rounded-md bg-[#1c1c22] text-[12px] font-medium text-slate-300 font-mono-tabular shrink-0">
                {quoteCurrency}
              </span>
            </div>
          </div>

          <button
            type="button"
            aria-label={isFavorite ? 'Remove from watchlist' : 'Add to watchlist'}
            onClick={() => onToggleFavorite(active.code)}
            className="p-2 -mr-1 rounded-lg text-slate-300 hover:text-[#3fd2b6] hover:bg-white/[0.06] transition-colors shrink-0"
          >
            <Heart className={`w-5 h-5 ${isFavorite ? 'fill-[#3fd2b6] text-[#3fd2b6]' : ''}`} />
          </button>
        </div>

        {/* Hero Price Block */}
        <div className="space-y-1">
          <div className="text-[36px] sm:text-[40px] leading-none font-bold text-white font-mono-tabular tracking-tight">
            {formatQuotePrice(active.rate, quoteCurrency)}
          </div>
          <div className="text-xs text-slate-400">Spot price</div>
        </div>

        {/* Timeframe Segmented Pill Strip (5m, 15m, 1h, 4h, 1d matching Reference Screenshot) */}
        <div className="grid grid-cols-5 p-1 rounded-full bg-[#16161b] border border-white/[0.07]">
          {TIMEFRAMES.map((tf) => {
            const selected = preferredTimeframe === tf;
            return (
              <button
                key={tf}
                type="button"
                onClick={() => onTimeframeChange(tf)}
                className={`py-2 rounded-full text-xs font-medium font-mono-tabular transition-colors ${
                  selected
                    ? 'bg-[#26262f] text-white shadow-sm'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {tf}
              </button>
            );
          })}
        </div>

        {/* Deep Candlestick + Volume Glass Chart Card */}
        <div className="rounded-2xl border border-white/[0.08] bg-[#16161b] p-3.5 space-y-2.5">
          {/* OHLC + Vol Header Readout */}
          <div className="space-y-0.5 text-[11px] font-mono-tabular">
            {displayOhlc ? (
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-slate-400">
                <span>
                  O <strong className={ohlcColorCls}>{formatQuotePrice(displayOhlc.open, quoteCurrency)}</strong>
                </span>
                <span>
                  H <strong className={ohlcColorCls}>{formatQuotePrice(displayOhlc.high, quoteCurrency)}</strong>
                </span>
                <span>
                  L <strong className={ohlcColorCls}>{formatQuotePrice(displayOhlc.low, quoteCurrency)}</strong>
                </span>
                <span>
                  C <strong className={ohlcColorCls}>{formatQuotePrice(displayOhlc.close, quoteCurrency)}</strong>
                </span>
              </div>
            ) : (
              <div className="text-slate-500">O — H — L — C —</div>
            )}
            <div className="text-slate-400">
              <span>
                Vol{' '}
                <strong className="text-slate-200">
                  {displayOhlc && displayOhlc.volume > 0
                    ? `${formatCardMetric(displayOhlc.volume, quoteCurrency)}${quoteCurrency === 'BTC' ? ' BTC' : ''}`
                    : formatCompactUsd(active.volume, quoteCurrency)}
                </strong>
              </span>
            </div>
          </div>

          {/* Chart Canvas */}
          <div className="min-h-[340px] flex items-center justify-center relative">
            {loadingChart ? (
              <div className="w-full h-[340px] rounded-xl bg-slate-800/35 animate-pulse" />
            ) : chartError ? (
              <div className="text-xs text-slate-400 text-center px-4">{chartError}</div>
            ) : bars.length < 2 ? (
              <div className="text-xs text-slate-400 text-center px-4">
                Historical chart data unavailable from LiveCoinWatch for this timeframe.
              </div>
            ) : (
              <div ref={chartContainerRef} className="w-full h-[340px]" />
            )}
          </div>

          {/* Interactive Price Line & Alert Prompt Bar (Matches Reference Screenshot) */}
          <div className="pt-2 border-t border-white/[0.06] flex flex-wrap items-center justify-between gap-2 text-xs">
            <p className="text-slate-400 leading-snug">
              {draftLinePrice !== null ? (
                <>
                  Target line at{' '}
                  <strong className="text-amber-400 font-mono-tabular">
                    {formatQuotePrice(draftLinePrice, quoteCurrency)}
                  </strong>
                </>
              ) : (
                'Tap the chart to place a line, then tap Set Alert.'
              )}
            </p>
            <div className="flex items-center gap-1.5">
              {draftLinePrice !== null && (
                <button
                  type="button"
                  onClick={() => setDraftLinePrice(null)}
                  className="px-2.5 py-1 rounded-md glass-control text-slate-300 text-[11px]"
                >
                  Clear
                </button>
              )}
              <button
                type="button"
                onClick={handleCreateAlert}
                className="px-2.5 py-1 rounded-md bg-amber-500/15 border border-amber-500/30 text-amber-300 hover:bg-amber-500/25 text-[11px] font-medium flex items-center gap-1 transition-colors"
              >
                <PlusCircle className="w-3.5 h-3.5" />
                <span>Set Alert</span>
              </button>
            </div>
          </div>

          {coinAlerts.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-1">
              {coinAlerts.map((alert) => (
                <div
                  key={alert.id}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-amber-500/10 border border-amber-500/25 text-[11px] text-amber-200 font-mono-tabular"
                >
                  <Bell className="w-3 h-3 text-amber-400" />
                  <span>
                    {alert.condition === 'above' ? '≥' : '≤'}{' '}
                    {formatQuotePrice(alert.targetPrice, alert.currency)}
                  </span>
                  <button
                    type="button"
                    aria-label="Remove price alert"
                    onClick={() => onRemoveAlert(alert.id)}
                    className="text-amber-300/70 hover:text-rose-400 ml-0.5"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Changes Grid (Matching Reference Screenshot) */}
        <div className="space-y-2">
          <div className="flex items-baseline gap-2">
            <h3 className="text-base font-semibold text-white">Changes</h3>
            <span className="text-xs text-slate-400">(LiveCoinWatch)</span>
          </div>

          <div className="rounded-2xl border border-white/[0.08] bg-[#16161b] p-4 grid grid-cols-3 sm:grid-cols-6 gap-y-4 gap-x-2 text-center">
            {changeItems.map((item) => {
              const { text, direction } = formatSignedDelta(item.val);
              const cls =
                direction === 'up'
                  ? 'text-emerald-400'
                  : direction === 'down'
                    ? 'text-rose-400'
                    : 'text-slate-400';
              const arrow = direction === 'up' ? '↗' : direction === 'down' ? '↘' : '';
              return (
                <div key={item.label} className="space-y-1">
                  <div className="text-xs text-slate-400">{item.label}</div>
                  <div className={`text-xs sm:text-[13px] font-semibold font-mono-tabular ${cls}`}>
                    {arrow ? `${arrow} ` : ''}
                    {text}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Personal Categories Quick Assignment */}
        {onToggleCoinInGroup && (
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-white">Personal Categories</h3>
              {onOpenGroupsManager && (
                <button
                  type="button"
                  onClick={onOpenGroupsManager}
                  className="text-xs text-[#3fd2b6] hover:underline"
                >
                  Manage Groups
                </button>
              )}
            </div>

            {customGroups.length === 0 ? (
              <div className="rounded-xl border border-white/[0.08] bg-[#16161b] px-4 py-3 flex items-center justify-between gap-3 text-xs text-slate-400">
                <span>No personal coin groups created yet.</span>
                {onOpenGroupsManager && (
                  <button
                    type="button"
                    onClick={onOpenGroupsManager}
                    className="px-2.5 py-1 rounded-md bg-white/[0.06] hover:bg-white/[0.1] text-slate-200 font-medium shrink-0"
                  >
                    Create Group
                  </button>
                )}
              </div>
            ) : (
              <div className="flex flex-wrap gap-2">
                {customGroups.map((grp) => {
                  const inGroup = grp.coinCodes.some((c) => c.toUpperCase() === active.code.toUpperCase());
                  return (
                    <button
                      key={grp.id}
                      type="button"
                      onClick={() => onToggleCoinInGroup(grp.id, active.code)}
                      className={`px-3 py-1.5 rounded-lg border text-xs font-medium flex items-center gap-2 transition-colors ${
                        inGroup
                          ? 'border-[#3fd2b6]/60 bg-[#3fd2b6]/15 text-white'
                          : 'border-white/[0.08] bg-[#16161b] text-slate-300 hover:bg-white/[0.06]'
                      }`}
                    >
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: grp.color }}
                        aria-hidden="true"
                      />
                      <span>{grp.name}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
