import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  BellRing,
  Calendar,
  CandlestickChart,
  CheckCircle2,
  ChevronDown,
  Clock,
  LayoutGrid,
  LineChart,
  List,
  MessageSquareText,
  Plus,
  RefreshCw,
  Timer,
  Trash2,
} from 'lucide-react';
import { memo, useEffect, useMemo, useState } from 'react';
import type {
  AlarmCondition,
  AlarmStatus,
  AppLanguage,
  ChartInterval,
  MarketTicker,
  PriceAlarm,
} from '../../shared/types';
import {
  formatClockOnlyLocale,
  formatCountdown,
  formatDateOnlyLocale,
  formatPrice,
  formatTimeframeDisplay,
  getCandleRemainingSeconds,
} from '../lib/format';
import { buildScopedStorageKey } from '../lib/scopedStorage';
import { getTranslations } from '../lib/i18n';
import AlarmDirectionCapsule, {
  type AlarmDirectionFilter,
} from './AlarmDirectionCapsule';
import CoinBadge from './CoinBadge';

interface CandleCloseCountdownProps {
  interval: ChartInterval;
  lang: AppLanguage;
  compact?: boolean;
}

const CandleCloseCountdown = memo(function CandleCloseCountdown({
  interval,
  lang,
  compact = false,
}: CandleCloseCountdownProps) {
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    setNowMs(Date.now());
    const id = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(id);
  }, [interval]);

  const remSec = getCandleRemainingSeconds(interval, undefined, nowMs);
  const formatted = formatCountdown(remSec);
  const isFa = lang === 'fa';

  if (compact) {
    return (
      <span
        dir="ltr"
        className="inline-flex items-center gap-1 font-display tabular-nums text-[10.5px] font-medium text-amber-600 dark:text-[#FBBF24]"
      >
        <Timer className="w-3 h-3 shrink-0" />
        <span>{formatted}</span>
      </span>
    );
  }

  return (
    <span
      dir="ltr"
      className="inline-flex items-center gap-1.5 font-display tabular-nums text-[10.5px] font-medium text-amber-600 dark:text-[#FBBF24] shrink-0"
    >
      <Timer className="w-3 h-3 shrink-0" />
      <span className="text-[10px] text-slate-400 dark:text-[#8E8E93] font-medium">
        {isFa ? 'تا کلوز:' : 'Closes in'}
      </span>
      <span className="font-semibold">{formatted}</span>
    </span>
  );
});

interface AllAlarmsViewProps {
  alarms: PriceAlarm[];
  tickers: MarketTicker[];
  lang: AppLanguage;
  userScopeKey?: string;
  onSelectSymbolAndChart: (symbol: string, tf?: ChartInterval) => void;
  onMoveAlarm: (alarm: PriceAlarm, newPrice: number) => Promise<void>;
  onDeleteAlarm: (id: string) => void;
  onClearTriggered: () => Promise<void>;
  onGoCreate: () => void;
  onRefresh?: () => Promise<void>;
}

function getDirectionMeta(condition: AlarmCondition, isFa: boolean) {
  if (condition === 'above') {
    return {
      shortLabel: isFa ? 'بالا' : 'Long',
      icon: ArrowUp,
      glyphBg:
        'bg-emerald-500/12 dark:bg-[#26A69A]/15 text-emerald-600 dark:text-[#26A69A] border border-emerald-500/25 dark:border-[#26A69A]/30',
      textColor: 'text-emerald-600 dark:text-[#26A69A]',
      barColor: 'bg-emerald-500 dark:bg-[#26A69A]',
    };
  }
  if (condition === 'below') {
    return {
      shortLabel: isFa ? 'پایین' : 'Short',
      icon: ArrowDown,
      glyphBg:
        'bg-rose-500/12 dark:bg-[#F23645]/15 text-rose-600 dark:text-[#F23645] border border-rose-500/25 dark:border-[#F23645]/30',
      textColor: 'text-rose-600 dark:text-[#F23645]',
      barColor: 'bg-rose-500 dark:bg-[#F23645]',
    };
  }
  return {
    shortLabel: isFa ? 'عبور' : 'Cross',
    icon: ArrowUpDown,
    glyphBg:
      'bg-blue-500/12 dark:bg-[#2962FF]/15 text-blue-600 dark:text-[#60A5FA] border border-blue-500/25 dark:border-[#2962FF]/30',
    textColor: 'text-blue-600 dark:text-[#60A5FA]',
    barColor: 'bg-blue-500 dark:bg-[#2962FF]',
  };
}

function AllAlarmsView({
  alarms,
  tickers,
  lang,
  userScopeKey,
  onSelectSymbolAndChart,
  onDeleteAlarm,
  onClearTriggered,
  onGoCreate,
  onRefresh,
}: AllAlarmsViewProps) {
  const t = getTranslations(lang);
  const isFa = lang === 'fa';
  const viewModeStorageKey = buildScopedStorageKey(
    'alarmview_alarms_view_mode',
    userScopeKey,
  );

  const [statusFilter, setStatusFilter] = useState<'all' | AlarmStatus>('all');
  const [dirFilter, setDirFilter] = useState<AlarmDirectionFilter>('all');
  const [showCandleCloseOnly, setShowCandleCloseOnly] = useState(false);
  const [viewMode, setViewMode] = useState<'list' | 'card'>(() => {
    try {
      const saved = window.localStorage.getItem(viewModeStorageKey);
      return saved === 'card' ? 'card' : 'list';
    } catch {
      return 'list';
    }
  });
  const [activeVisibleCount, setActiveVisibleCount] = useState(60);
  const [candleCloseVisibleCount, setCandleCloseVisibleCount] = useState(60);
  const [triggeredVisibleCount, setTriggeredVisibleCount] = useState(60);
  const [expandedTfIds, setExpandedTfIds] = useState<Record<string, boolean>>({});
  const [clearingTriggered, setClearingTriggered] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const handleRefreshClick = async () => {
    if (refreshing || !onRefresh) return;
    setRefreshing(true);
    const minSpin = new Promise((r) => window.setTimeout(r, 400));
    try {
      await Promise.all([onRefresh(), minSpin]);
    } finally {
      setRefreshing(false);
    }
  };

  const toggleExpandedTf = (alarmId: string) => {
    setExpandedTfIds((prev) => ({ ...prev, [alarmId]: !prev[alarmId] }));
  };

  const handleSetViewMode = (mode: 'list' | 'card') => {
    setViewMode(mode);
    try {
      window.localStorage.setItem(viewModeStorageKey, mode);
    } catch {
      // Ignore storage failures
    }
  };

  const tickerMap = useMemo(
    () => new Map(tickers.map((tk) => [tk.symbol, tk])),
    [tickers],
  );

  useEffect(() => {
    setActiveVisibleCount(60);
    setCandleCloseVisibleCount(60);
    setTriggeredVisibleCount(60);
  }, [statusFilter, dirFilter, showCandleCloseOnly]);

  // Single-pass precomputed counts & grouped arrays for fast rendering
  const {
    totalCount,
    activeTotalCount,
    triggeredTotalCount,
    dirAboveCount,
    dirBelowCount,
    activeAlarms,
    candleCloseAlarms,
    triggeredAlarms,
    otherAlarms,
  } = useMemo(() => {
    let modeTotal = 0;
    let activeTotal = 0;
    let triggeredTotal = 0;
    let aboveForStatus = 0;
    let belowForStatus = 0;
    const act: PriceAlarm[] = [];
    const candleClose: PriceAlarm[] = [];
    const trig: PriceAlarm[] = [];
    const other: PriceAlarm[] = [];

    for (const a of alarms) {
      const isCandleClose = a.triggerMode === 'candle_close';
      const inCurrentMode = showCandleCloseOnly ? isCandleClose : !isCandleClose;

      if (inCurrentMode) {
        modeTotal += 1;
        if (a.status === 'active') activeTotal += 1;
        else if (a.status === 'triggered') triggeredTotal += 1;
      }

      const matchesStatus = statusFilter === 'all' || a.status === statusFilter;

      if (matchesStatus && !isCandleClose) {
        if (a.condition === 'above') aboveForStatus += 1;
        else if (a.condition === 'below') belowForStatus += 1;
      }

      if (!matchesStatus || !inCurrentMode) continue;

      if (showCandleCloseOnly) {
        if (a.status === 'active') {
          candleClose.push(a);
        } else if (a.status === 'triggered') {
          trig.push(a);
        } else {
          other.push(a);
        }
        continue;
      }

      if (dirFilter !== 'all' && a.condition !== dirFilter) continue;

      if (a.status === 'active') {
        act.push(a);
      } else if (a.status === 'triggered') {
        trig.push(a);
      } else {
        other.push(a);
      }
    }

    return {
      totalCount: modeTotal,
      activeTotalCount: activeTotal,
      triggeredTotalCount: triggeredTotal,
      dirAboveCount: aboveForStatus,
      dirBelowCount: belowForStatus,
      activeAlarms: act,
      candleCloseAlarms: candleClose,
      triggeredAlarms: trig,
      otherAlarms: other,
    };
  }, [alarms, statusFilter, dirFilter, showCandleCloseOnly]);

  const visibleActiveAlarms = useMemo(
    () => activeAlarms.slice(0, activeVisibleCount),
    [activeAlarms, activeVisibleCount],
  );

  const visibleCandleCloseAlarms = useMemo(
    () => candleCloseAlarms.slice(0, candleCloseVisibleCount),
    [candleCloseAlarms, candleCloseVisibleCount],
  );

  const visibleTriggeredAlarms = useMemo(
    () => triggeredAlarms.slice(0, triggeredVisibleCount),
    [triggeredAlarms, triggeredVisibleCount],
  );

  const showCandleCloseSection =
    showCandleCloseOnly && statusFilter !== 'triggered';

  const filteredCount =
    activeAlarms.length +
    candleCloseAlarms.length +
    triggeredAlarms.length +
    otherAlarms.length;

  const renderAlarmRow = (alarm: PriceAlarm) => {
    const confirmTf = alarm.confirmTimeframe ?? alarm.timeframes?.[0];
    const isCandleClose = alarm.triggerMode === 'candle_close';
    const isTriggered = alarm.status === 'triggered';
    const hasTargetPrice = !isCandleClose || (isTriggered && alarm.targetPrice > 0);
    const dir =
      isCandleClose && !isTriggered
        ? {
            shortLabel: confirmTf
              ? isFa
                ? `کلوز ${formatTimeframeDisplay(confirmTf)}`
                : `${formatTimeframeDisplay(confirmTf)} Close`
              : isFa
                ? 'کلوز کندل'
                : 'Candle Close',
            icon: CandlestickChart,
            glyphBg:
              'bg-amber-500/12 dark:bg-amber-500/15 text-amber-600 dark:text-[#FBBF24] border border-amber-500/25 dark:border-amber-500/30',
            textColor: 'text-amber-600 dark:text-[#FBBF24]',
            barColor: 'bg-amber-500',
          }
        : getDirectionMeta(alarm.condition, isFa);
    const DirIcon = dir.icon;

    const alarmChartTf: ChartInterval | undefined = isCandleClose
      ? confirmTf
      : (alarm.createdTimeframe ?? alarm.timeframes?.[0]);

    return (
      <div
        key={alarm.id}
        className={`group px-3.5 py-2.5 transition-colors duration-150 hover:bg-slate-50/90 dark:hover:bg-white/[0.03] ${
          isTriggered ? 'bg-amber-500/[0.025] dark:bg-amber-500/[0.02]' : ''
        }`}
      >
        <div className="flex items-center justify-between gap-2 sm:gap-3">
          {/* Start: Directional Arrow (or Candle Close Icon) + Coin + Meta */}
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <span
              title={dir.shortLabel}
              className={`w-7 h-7 rounded-full inline-flex items-center justify-center shrink-0 ${dir.glyphBg}`}
            >
              <DirIcon className="w-3.5 h-3.5 stroke-[2.4]" />
            </span>

            <button
              type="button"
              onClick={() => onSelectSymbolAndChart(alarm.symbol, alarmChartTf)}
              title={t.allAlarms.viewChartTooltip}
              className="flex items-center gap-2 min-w-0 text-start cursor-pointer group/coin"
            >
              <CoinBadge baseAsset={alarm.baseAsset} size="xs" />
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 leading-tight">
                  <span className="font-display text-xs sm:text-[13px] font-bold text-slate-950 dark:text-[#F4F4F5] group-hover/coin:text-indigo-600 dark:group-hover/coin:text-indigo-400 transition-colors">
                    {alarm.baseAsset}
                  </span>
                  {isCandleClose && (
                    <>
                      <span className="text-slate-300 dark:text-white/20 text-[10px]">
                        ·
                      </span>
                      <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-amber-600 dark:text-[#E6C884]">
                        <CandlestickChart className="w-2.5 h-2.5 shrink-0" />
                        <span>
                          {confirmTf
                            ? isFa
                              ? `کلوز ${formatTimeframeDisplay(confirmTf)}`
                              : `${formatTimeframeDisplay(confirmTf)} Close`
                            : isFa
                              ? 'کلوز کندل'
                              : 'Candle Close'}
                        </span>
                      </span>
                    </>
                  )}
                  {!alarm.textOnly && alarm.showSma7 && (
                    <>
                      <span className="text-slate-300 dark:text-white/20 text-[10px]">
                        ·
                      </span>
                      <span
                        className="text-[10px] font-mono-num font-semibold text-amber-600 dark:text-[#E6C884]"
                        dir="ltr"
                      >
                        SMA7
                      </span>
                    </>
                  )}
                  {!alarm.textOnly && alarm.showRsi && (
                    <>
                      <span className="text-slate-300 dark:text-white/20 text-[10px]">
                        ·
                      </span>
                      <span
                        className="text-[10px] font-mono-num font-semibold text-indigo-600 dark:text-indigo-400"
                        dir="ltr"
                      >
                        RSI
                      </span>
                    </>
                  )}
                </div>

                {isTriggered && (
                  <div className="flex items-center gap-1.5 text-[10px] text-slate-500 dark:text-[#8E8E93] truncate mt-0.5">
                    <span className="inline-flex items-center gap-0.5 text-amber-600 dark:text-[#E6C884] font-medium shrink-0">
                      <CheckCircle2 className="w-2.5 h-2.5" />
                      <span>{isFa ? 'زنگ خورد' : 'Hit'}</span>
                    </span>
                  </div>
                )}
              </div>
            </button>
          </div>

          {/* End: Target Price (or On Close) + Delete Action */}
          <div className="flex items-center gap-2.5 sm:gap-3 shrink-0" dir="ltr">
            <div className="flex flex-col items-end">
              <div className="flex items-center gap-1">
                {hasTargetPrice ? (
                  <span className="font-mono-num text-xs sm:text-[13px] font-bold text-slate-950 dark:text-[#F4F4F5]">
                    ${formatPrice(alarm.targetPrice)}
                  </span>
                ) : (
                  <div className="flex flex-col items-end gap-0.5">
                    <span className="text-[11px] font-semibold text-amber-600 dark:text-[#E6C884]">
                      {isFa ? 'در انتظار کلوز' : 'On Close'}
                    </span>
                    {confirmTf && (
                      <CandleCloseCountdown
                        interval={confirmTf}
                        lang={lang}
                        compact
                      />
                    )}
                  </div>
                )}
              </div>
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => onDeleteAlarm(alarm.id)}
                title={t.allAlarms.deleteTooltip}
                className="w-7 h-7 inline-flex items-center justify-center rounded-full text-slate-400 dark:text-[#8E8E93] hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 transition-colors cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  };

  const renderAlarmCard = (alarm: PriceAlarm) => {
    const confirmTf = alarm.confirmTimeframe ?? alarm.timeframes?.[0];
    const isCandleClose = alarm.triggerMode === 'candle_close';
    const isTriggered = alarm.status === 'triggered';
    const hasTargetPrice = !isCandleClose || (isTriggered && alarm.targetPrice > 0);
    const dir =
      isCandleClose && !isTriggered
        ? {
            shortLabel: confirmTf
              ? isFa
                ? `کلوز ${formatTimeframeDisplay(confirmTf)}`
                : `${formatTimeframeDisplay(confirmTf)} Close`
              : isFa
                ? 'کلوز کندل'
                : 'Candle Close',
            icon: CandlestickChart,
            glyphBg:
              'bg-amber-500/12 dark:bg-amber-500/15 text-amber-600 dark:text-[#FBBF24] border border-amber-500/25 dark:border-amber-500/30',
            textColor: 'text-amber-600 dark:text-[#FBBF24]',
            barColor: 'bg-amber-500',
          }
        : getDirectionMeta(alarm.condition, isFa);
    const DirIcon = dir.icon;

    const alarmChartTf: ChartInterval | undefined = isCandleClose
      ? confirmTf
      : (alarm.createdTimeframe ?? alarm.timeframes?.[0]);

    const ticker = tickerMap.get(alarm.symbol);
    const hasLiveTicker = Boolean(
      ticker && Number.isFinite(ticker.price) && ticker.price > 0,
    );
    const currentPrice = hasLiveTicker ? ticker!.price : 0;
    const distPct =
      hasTargetPrice && currentPrice > 0
        ? ((alarm.targetPrice - currentPrice) / currentPrice) * 100
        : null;
    const absDist = distPct !== null ? Math.abs(distPct) : null;
    const proximityFill =
      absDist !== null ? Math.max(8, Math.min(100, 100 - absDist * 4)) : 0;

    const tfList =
      isCandleClose && confirmTf
        ? [confirmTf]
        : alarm.timeframes && alarm.timeframes.length > 0
          ? alarm.timeframes
          : alarm.createdTimeframe
            ? [alarm.createdTimeframe]
            : [];
    const cardTimestampIso =
      (isTriggered && alarm.lastTriggeredAt) || alarm.createdAt;
    const dateDisplay = formatDateOnlyLocale(cardTimestampIso, lang);
    const clockDisplay = formatClockOnlyLocale(cardTimestampIso, lang);

    return (
      <div
        key={alarm.id}
        className={`rounded-2xl border p-3.5 flex flex-col justify-between gap-3 transition-colors ${
          isTriggered
            ? 'bg-amber-500/[0.03] border-amber-500/25 dark:border-amber-500/20'
            : 'bg-slate-50/70 dark:bg-[#101116] border-slate-200/85 dark:border-white/[0.08] hover:border-indigo-500/35'
        }`}
      >
        {/* Card Top: Coin + Direction + Quick Actions */}
        <div className="flex items-start justify-between gap-2">
          <button
            type="button"
            onClick={() => onSelectSymbolAndChart(alarm.symbol, alarmChartTf)}
            title={t.allAlarms.viewChartTooltip}
            className="flex items-center gap-2.5 min-w-0 text-start cursor-pointer group/coin"
          >
            <span
              className={`w-8 h-8 rounded-full inline-flex items-center justify-center shrink-0 ${dir.glyphBg}`}
            >
              <DirIcon className="w-4 h-4 stroke-[2.3]" />
            </span>

            <CoinBadge baseAsset={alarm.baseAsset} size="sm" />

            <div className="min-w-0">
              <div className="flex items-center gap-1.5 leading-tight">
                <span className="font-display text-sm font-bold text-slate-950 dark:text-[#F4F4F5] group-hover/coin:text-indigo-600 dark:group-hover/coin:text-indigo-400 transition-colors">
                  {alarm.baseAsset}
                </span>
              </div>
              <div className="flex items-center gap-1.5 text-[10.5px] text-slate-500 dark:text-[#8E8E93] font-display font-medium mt-0.5">
                <span>{alarm.symbol}</span>
                {isTriggered && (
                  <span className="inline-flex items-center gap-0.5 text-amber-600 dark:text-[#E6C884] font-medium">
                    · <CheckCircle2 className="w-2.5 h-2.5" />
                    {isFa ? 'زنگ خورد' : 'Hit'}
                  </span>
                )}
              </div>
            </div>
          </button>

          <div className="flex items-center gap-1 shrink-0" dir="ltr">
            <button
              type="button"
              onClick={() => onDeleteAlarm(alarm.id)}
              title={t.allAlarms.deleteTooltip}
              className="w-7 h-7 inline-flex items-center justify-center rounded-full text-slate-400 dark:text-[#8E8E93] hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Card Center: 3 Balanced Square Tiles (Target Price | SMA7 & RSI | Live Price) + Entry Progress */}
        <div className="space-y-2">
          <div className="grid grid-cols-[1.22fr_0.86fr_1.22fr] gap-2" dir="ltr">
            {/* Tile 1: Target Price */}
            <div className="rounded-xl bg-white dark:bg-[#17171D] border border-slate-200/80 dark:border-white/[0.06] px-2 py-2.5 flex flex-col justify-between min-h-[64px] min-w-0">
              <div className="font-display text-[10px] text-slate-400 dark:text-[#8E8E93] font-medium truncate">
                {isCandleClose && !isTriggered
                  ? isFa
                    ? 'حالت'
                    : 'Mode'
                  : isFa
                    ? 'قیمت هدف'
                    : 'Target Price'}
              </div>
              <div className="font-display tabular-nums text-[12.5px] sm:text-[13px] font-semibold text-slate-900 dark:text-[#E4E4E7] whitespace-nowrap">
                {hasTargetPrice ? (
                  `$${formatPrice(alarm.targetPrice)}`
                ) : (
                  <span className="text-xs font-medium text-amber-600 dark:text-[#FBBF24]">
                    {isFa ? 'کلوز کندل' : 'On Close'}
                  </span>
                )}
              </div>
            </div>

            {/* Tile 2: Indicators (SMA7 & RSI) */}
            <div className="rounded-xl bg-white dark:bg-[#17171D] border border-slate-200/80 dark:border-white/[0.06] px-1.5 py-2.5 flex flex-col items-center justify-between text-center min-h-[64px] min-w-0">
              <div className="font-display text-[10px] text-slate-400 dark:text-[#8E8E93] font-medium truncate w-full">
                {isFa ? 'اندیکاتور' : 'Indicators'}
              </div>
              <div className="flex flex-wrap items-center justify-center gap-1 leading-tight">
                {!alarm.textOnly && (alarm.showSma7 || alarm.showRsi) ? (
                  <>
                    {alarm.showSma7 && (
                      <span className="font-display text-[10.5px] font-medium text-amber-600 dark:text-[#E6C884]">
                        SMA7
                      </span>
                    )}
                    {alarm.showRsi && (
                      <span className="font-display text-[10.5px] font-medium text-indigo-600 dark:text-indigo-400">
                        RSI
                      </span>
                    )}
                  </>
                ) : (
                  <span className="font-display text-xs text-slate-400 dark:text-[#8E8E93]">
                    —
                  </span>
                )}
              </div>
            </div>

            {/* Tile 3: Live Price */}
            <div className="rounded-xl bg-white dark:bg-[#17171D] border border-slate-200/80 dark:border-white/[0.06] px-2 py-2.5 flex flex-col justify-between text-right min-h-[64px] min-w-0">
              <div className="inline-flex items-center justify-end gap-1 font-display text-[10px] text-slate-400 dark:text-[#8E8E93] font-medium">
                <span className="truncate">{isFa ? 'قیمت فعلی' : 'Live Price'}</span>
                {hasLiveTicker && (
                  <span
                    className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse shrink-0"
                    aria-hidden="true"
                  />
                )}
              </div>
              <div className="font-display tabular-nums text-[12.5px] sm:text-[13px] font-semibold text-slate-900 dark:text-[#E4E4E7] whitespace-nowrap">
                {currentPrice > 0 ? `$${formatPrice(currentPrice)}` : '—'}
              </div>
            </div>
          </div>

          {distPct !== null && (
            <div
              className="rounded-xl bg-white dark:bg-[#17171D] border border-slate-200/80 dark:border-white/[0.06] px-2.5 py-2 space-y-1.5"
              dir="ltr"
            >
              <div className="flex items-center justify-between text-[10.5px] font-display tabular-nums">
                <span className="text-slate-400 dark:text-[#8E8E93] font-medium">
                  {alarm.createdPrice > 0
                    ? `${isFa ? 'ثبت:' : 'Entry:'} $${formatPrice(alarm.createdPrice)}`
                    : isFa
                      ? 'فاصله تا هدف'
                      : 'Distance'}
                </span>
                <span
                  className={`font-medium ${
                    distPct >= 0
                      ? 'text-emerald-600 dark:text-[#26A69A]'
                      : 'text-rose-600 dark:text-[#F23645]'
                  }`}
                >
                  {distPct >= 0 ? `+${distPct.toFixed(2)}%` : `${distPct.toFixed(2)}%`}
                </span>
              </div>
              <div className="h-1 w-full rounded-full bg-slate-100 dark:bg-white/[0.06] overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${dir.barColor}`}
                  style={{ width: `${proximityFill}%` }}
                />
              </div>
            </div>
          )}
        </div>

        {/* Card Footer: Trigger Type & Delivery Mode + Expandable Chart Timeframes + Timestamp + Note */}
        <div className="space-y-2 text-[10.5px] font-display">
          <div className="grid grid-cols-2 gap-2" dir="ltr">
            {/* Trigger Type: Target Touch vs Candle Close */}
            <div className="rounded-xl bg-white/80 dark:bg-[#17171D]/80 border border-slate-200/75 dark:border-white/[0.06] px-2.5 py-2 flex items-center justify-between gap-1.5 min-w-0">
              <span className="text-[10px] text-slate-400 dark:text-[#8E8E93] font-medium shrink-0">
                {isFa ? 'نوع:' : 'Type:'}
              </span>
              <span
                className={`font-medium truncate ${
                  isCandleClose
                    ? 'text-amber-600 dark:text-[#FBBF24]'
                    : 'text-slate-700 dark:text-zinc-300'
                }`}
              >
                {isCandleClose
                  ? isFa
                    ? 'کلوز کندل'
                    : 'Candle Close'
                  : isFa
                    ? 'تاچ هدف'
                    : 'Target Touch'}
              </span>
            </div>

            {/* Delivery Type: Chart vs Send Message */}
            <div className="rounded-xl bg-white/80 dark:bg-[#17171D]/80 border border-slate-200/75 dark:border-white/[0.06] px-2.5 py-2 flex items-center justify-between gap-1.5 min-w-0">
              <span className="text-[10px] text-slate-400 dark:text-[#8E8E93] font-medium shrink-0">
                {isFa ? 'ارسال:' : 'Alert:'}
              </span>
              <span
                className={`inline-flex items-center gap-1 font-medium truncate ${
                  alarm.textOnly
                    ? 'text-indigo-600 dark:text-indigo-400'
                    : 'text-emerald-600 dark:text-[#26A69A]'
                }`}
              >
                {alarm.textOnly ? (
                  <>
                    <MessageSquareText className="w-3 h-3 shrink-0" />
                    <span className="truncate">
                      {isFa ? 'ارسال پیام' : 'Send Message'}
                    </span>
                  </>
                ) : (
                  <>
                    <LineChart className="w-3 h-3 shrink-0" />
                    <span className="truncate">{isFa ? 'چارت' : 'Chart'}</span>
                  </>
                )}
              </span>
            </div>
          </div>

          {/* Chart Timeframes Confirmation Row (with Expand Arrow) */}
          {(() => {
            const hasMoreTfs = !alarm.textOnly && tfList.length > 3;
            const isExpanded = Boolean(expandedTfIds[alarm.id]);
            const displayedTfs =
              isExpanded || !hasMoreTfs ? tfList : tfList.slice(0, 3);
            const displayedSummary = displayedTfs
              .map((tf) => formatTimeframeDisplay(tf))
              .join(' / ');

            return (
              <div
                className="rounded-xl bg-white/80 dark:bg-[#17171D]/80 border border-slate-200/75 dark:border-white/[0.06] px-2.5 py-2 flex items-center justify-between gap-2 text-slate-600 dark:text-[#A1A1AA]"
                dir="ltr"
              >
                <div className="flex flex-wrap items-center gap-1.5 min-w-0 flex-1">
                  <span className="text-[10px] text-slate-400 dark:text-[#8E8E93] font-medium shrink-0">
                    {isCandleClose
                      ? isFa
                        ? 'تایم‌فریم:'
                        : 'Timeframe:'
                      : isFa
                        ? 'چارت‌ها:'
                        : 'Charts:'}
                  </span>

                  {alarm.textOnly && !isCandleClose ? (
                    <span className="text-[10.5px] text-slate-500 dark:text-[#8E8E93] font-medium">
                      {isFa ? 'بدون چارت (ارسال پیام)' : 'None (Send Message)'}
                    </span>
                  ) : isExpanded ? (
                    <div className="flex flex-wrap items-center gap-1">
                      {tfList.map((tf) => (
                        <span
                          key={tf}
                          className="font-display tabular-nums text-[10.5px] font-medium px-1.5 py-0.5 rounded bg-slate-100 dark:bg-white/[0.06] text-slate-700 dark:text-zinc-300"
                        >
                          {formatTimeframeDisplay(tf)}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <span className="font-display tabular-nums text-[10.5px] font-medium text-slate-600 dark:text-zinc-300 truncate">
                      {displayedSummary || '—'}
                      {hasMoreTfs ? ` (+${tfList.length - 3})` : ''}
                    </span>
                  )}
                </div>

                {isCandleClose && confirmTf && !isTriggered && (
                  <CandleCloseCountdown interval={confirmTf} lang={lang} />
                )}

                {isCandleClose && isTriggered && (
                  <span className="font-display text-[10.5px] font-medium text-emerald-600 dark:text-emerald-400 shrink-0">
                    {isFa ? 'کلوز شد' : 'Closed'}
                  </span>
                )}

                {hasMoreTfs && (
                  <button
                    type="button"
                    onClick={() => toggleExpandedTf(alarm.id)}
                    aria-expanded={isExpanded}
                    title={
                      isExpanded
                        ? isFa
                          ? 'بستن تایم‌فریم‌ها'
                          : 'Collapse timeframes'
                        : isFa
                          ? 'نمایش همه تایم‌فریم‌ها'
                          : 'Show all timeframes'
                    }
                    className="w-5 h-5 rounded-md inline-flex items-center justify-center shrink-0 text-slate-400 dark:text-[#8E8E93] hover:text-indigo-600 dark:hover:text-indigo-400 hover:bg-slate-200/70 dark:hover:bg-white/[0.08] transition-colors cursor-pointer"
                  >
                    <ChevronDown
                      className={`w-3.5 h-3.5 transition-transform duration-150 ${
                        isExpanded ? 'rotate-180' : ''
                      }`}
                    />
                  </button>
                )}
              </div>
            );
          })()}

          <div className="grid grid-cols-2 gap-2" dir="ltr">
            <div className="rounded-xl bg-white/60 dark:bg-[#17171D]/60 border border-slate-200/65 dark:border-white/[0.05] px-2.5 py-1.5 flex items-center gap-1.5 text-[10.5px] text-slate-500 dark:text-[#8E8E93] font-display tabular-nums font-medium min-w-0">
              <Calendar className="w-3 h-3 shrink-0" />
              <span className="truncate">{dateDisplay}</span>
            </div>

            <div className="rounded-xl bg-white/60 dark:bg-[#17171D]/60 border border-slate-200/65 dark:border-white/[0.05] px-2.5 py-1.5 flex items-center justify-end gap-1.5 text-[10.5px] text-slate-500 dark:text-[#8E8E93] font-display tabular-nums font-medium min-w-0">
              <Clock className="w-3 h-3 shrink-0" />
              <span className="truncate">{clockDisplay}</span>
            </div>
          </div>

          {alarm.note && (
            <div className="rounded-xl bg-slate-100/90 dark:bg-white/[0.04] border border-slate-200/70 dark:border-white/[0.05] px-2.5 py-1.5 text-[10.5px] text-slate-600 dark:text-zinc-300 font-medium flex items-center gap-1.5 min-w-0">
              <span className="text-[10px] font-medium text-slate-400 dark:text-[#8E8E93] shrink-0">
                {isFa ? 'یادداشت:' : 'Note:'}
              </span>
              <span className="truncate">{alarm.note}</span>
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="animate-view-enter max-w-[1160px] mx-auto w-full px-3 sm:px-5 py-3.5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 px-1">
        <div className="flex items-center gap-2 min-w-0">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-indigo-500/12 border border-indigo-500/25 text-[11px] font-semibold text-indigo-600 dark:text-indigo-300">
            <BellRing className="w-3.5 h-3.5" />
            <span>
              {isFa
                ? 'آلارم‌های فیوچرز و چارت'
                : 'Futures & Chart Alarms'}
            </span>
          </span>
          <span className="text-[11px] text-slate-500 dark:text-[#8E8E93] truncate">
            {isFa
              ? 'جدا از تارگت‌های فروش و حد ضرر سبد اسپات (بخش سبد ارز)'
              : 'Separate from Spot portfolio sell targets & stops (Portfolio tab)'}
          </span>
        </div>
      </div>

      {/* Trade Excel-Style Floating Obsidian Filter Strip */}
      <div className="rounded-2xl sm:rounded-full bg-white/95 dark:bg-[#141418] border border-slate-200/90 dark:border-white/[0.08] px-3 py-2 flex flex-wrap items-center justify-between gap-2">
        {/* Direction Capsule + Candle Close + View Mode + Refresh (Top on Mobile) */}
        <div className="flex flex-wrap items-center gap-2">
          <AlarmDirectionCapsule
            value={showCandleCloseOnly ? null : dirFilter}
            onChange={(next) => {
              setShowCandleCloseOnly(false);
              setDirFilter(next);
            }}
            lang={lang}
            aboveCount={dirAboveCount}
            belowCount={dirBelowCount}
          />

          <button
            type="button"
            onClick={() => setShowCandleCloseOnly((prev) => !prev)}
            aria-pressed={showCandleCloseOnly}
            aria-label={isFa ? 'کلوز کندل' : 'Candle Close'}
            title={isFa ? 'کلوز کندل' : 'Candle Close'}
            className={`w-8 h-8 inline-flex items-center justify-center rounded-xl border transition-colors cursor-pointer shrink-0 ${
              showCandleCloseOnly
                ? 'bg-amber-500/15 border-amber-500/60 text-amber-600 dark:text-[#FBBF24] ring-1 ring-amber-500/30'
                : 'bg-slate-100/95 dark:bg-[#171923] border-slate-200/90 dark:border-white/[0.08] text-slate-600 dark:text-[#9CA3AF] hover:text-amber-600 dark:hover:text-[#FBBF24]'
            }`}
          >
            <CandlestickChart className="w-4 h-4" />
          </button>

          <div
            dir="ltr"
            role="group"
            aria-label={isFa ? 'نحوه نمایش' : 'View mode'}
            className="inline-flex items-center p-0.5 rounded-xl bg-slate-100/95 dark:bg-[#171923] border border-slate-200/90 dark:border-white/[0.08] shrink-0"
          >
            <button
              type="button"
              onClick={() => handleSetViewMode('list')}
              aria-pressed={viewMode === 'list'}
              aria-label={isFa ? 'نمایش لیستی' : 'List view'}
              title={isFa ? 'نمایش لیستی' : 'List view'}
              className={`w-7 h-7 inline-flex items-center justify-center rounded-[10px] transition-colors cursor-pointer ${
                viewMode === 'list'
                  ? 'bg-slate-800 dark:bg-[#3A4154] text-white shadow-sm'
                  : 'text-slate-500 dark:text-[#9CA3AF] hover:text-slate-950 dark:hover:text-white'
              }`}
            >
              <List className="w-3.5 h-3.5" />
            </button>

            <span
              aria-hidden="true"
              className="w-px h-3.5 bg-slate-200/90 dark:bg-white/[0.1] mx-0.5"
            />

            <button
              type="button"
              onClick={() => handleSetViewMode('card')}
              aria-pressed={viewMode === 'card'}
              aria-label={isFa ? 'نمایش کارتی' : 'Card view'}
              title={isFa ? 'نمایش کارتی' : 'Card view'}
              className={`w-7 h-7 inline-flex items-center justify-center rounded-[10px] transition-colors cursor-pointer ${
                viewMode === 'card'
                  ? 'bg-slate-800 dark:bg-[#3A4154] text-white shadow-sm'
                  : 'text-slate-500 dark:text-[#9CA3AF] hover:text-slate-950 dark:hover:text-white'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
            </button>
          </div>

          {onRefresh && (
            <button
              type="button"
              onClick={() => void handleRefreshClick()}
              disabled={refreshing}
              aria-label={isFa ? 'بروزرسانی اطلاعات' : 'Refresh data'}
              title={isFa ? 'بروزرسانی اطلاعات' : 'Refresh data'}
              className="w-8 h-8 inline-flex items-center justify-center rounded-xl border bg-slate-100/95 dark:bg-[#171923] border-slate-200/90 dark:border-white/[0.08] text-slate-600 dark:text-[#9CA3AF] hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors cursor-pointer disabled:opacity-60 shrink-0"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`}
              />
            </button>
          )}
        </div>

        {/* Status Segmented Capsule (Styled Identically to Direction Capsule, Positioned Below on Mobile) */}
        <div
          dir="ltr"
          role="group"
          aria-label={isFa ? 'فیلتر وضعیت آلارم' : 'Filter alarms by status'}
          className="inline-flex items-center p-0.5 rounded-xl bg-slate-100/95 dark:bg-[#171923] border border-slate-200/90 dark:border-white/[0.08] shrink-0"
        >
          {(
            [
              { id: 'all', label: isFa ? 'همه' : 'All', count: totalCount },
              {
                id: 'active',
                label: isFa ? 'ست‌شده' : 'Set',
                count: activeTotalCount,
              },
              {
                id: 'triggered',
                label: isFa ? 'زنگ‌خورده' : 'Hit',
                count: triggeredTotalCount,
              },
            ] as const
          ).map((tab, idx) => (
            <div key={tab.id} className="inline-flex items-center">
              {idx > 0 && (
                <span
                  aria-hidden="true"
                  className="w-px h-3.5 bg-slate-200/90 dark:bg-white/[0.1] mx-0.5"
                />
              )}
              <button
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`h-7 px-3 inline-flex items-center justify-center gap-1.5 text-xs rounded-[10px] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  statusFilter === tab.id
                    ? 'bg-slate-800 dark:bg-[#3A4154] text-white shadow-sm'
                    : 'text-slate-600 dark:text-[#9CA3AF] hover:text-slate-950 dark:hover:text-white'
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`font-mono-num text-[10px] ${
                    statusFilter === tab.id
                      ? 'text-white/90'
                      : 'opacity-80'
                  }`}
                >
                  {tab.count}
                </span>
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Main Content: Grouped Set Alarms, Candle Close & Triggered Alarms */}
      {filteredCount === 0 && !showCandleCloseSection ? (
        <div className="bg-white/95 dark:bg-[#141418] border border-slate-200/90 dark:border-white/[0.08] rounded-2xl p-8 text-center space-y-2.5">
          <p className="text-sm font-medium text-slate-900 dark:text-[#F4F4F5]">
            {alarms.length === 0
              ? t.allAlarms.emptyNone
              : t.allAlarms.emptyFiltered}
          </p>
          <p className="text-xs text-slate-500 dark:text-[#8E8E93]">
            {t.allAlarms.emptyHint}
          </p>
          <div className="flex items-center justify-center gap-2 pt-1">
            {(statusFilter !== 'all' ||
              dirFilter !== 'all' ||
              showCandleCloseOnly) && (
              <button
                type="button"
                onClick={() => {
                  setStatusFilter('all');
                  setDirFilter('all');
                  setShowCandleCloseOnly(false);
                }}
                className="px-3.5 py-1.5 rounded-full border border-slate-200/90 dark:border-white/[0.08] bg-slate-100/90 dark:bg-[#17171B] text-xs font-medium text-slate-700 dark:text-[#F4F4F5] hover:bg-slate-200/80 dark:hover:bg-[#222227] cursor-pointer transition-colors"
              >
                {isFa ? 'نمایش همه' : 'Reset filters'}
              </button>
            )}
            {alarms.length === 0 && (
              <button
                type="button"
                onClick={onGoCreate}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 bg-indigo-500 hover:bg-indigo-400 text-white text-xs font-semibold rounded-full shadow-[0_0_20px_rgba(99,102,241,0.32)] transition-colors cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{t.allAlarms.createFirstBtn}</span>
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {/* Section 1: Active / Set Alarms */}
          {activeAlarms.length > 0 && (
            <section className="bg-white/95 dark:bg-[#141418] border border-slate-200/90 dark:border-white/[0.08] rounded-2xl overflow-hidden">
              <div className="px-3.5 py-2.5 bg-slate-50/90 dark:bg-[#17171B] border-b border-slate-200/80 dark:border-white/[0.08] flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-[#F4F4F5]">
                  <BellRing className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                  <span>{isFa ? 'آلارم‌های ست‌شده' : 'Set Alarms'}</span>
                  <span className="font-mono-num text-[11px] font-medium text-slate-500 dark:text-[#8E8E93]">
                    · {activeAlarms.length}
                  </span>
                </div>
              </div>

              {viewMode === 'card' ? (
                <div className="p-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {visibleActiveAlarms.map(renderAlarmCard)}
                </div>
              ) : (
                <div className="divide-y divide-slate-200/70 dark:divide-white/[0.06]">
                  {visibleActiveAlarms.map(renderAlarmRow)}
                </div>
              )}
              {activeAlarms.length > activeVisibleCount && (
                <div className="p-2.5 border-t border-slate-200/70 dark:border-white/[0.06] text-center">
                  <button
                    type="button"
                    onClick={() => setActiveVisibleCount((prev) => prev + 60)}
                    className="px-4 py-1.5 rounded-full border border-slate-200/90 dark:border-white/[0.08] bg-slate-100/90 dark:bg-[#17171B] hover:bg-slate-200/80 dark:hover:bg-[#222227] text-xs font-medium text-slate-700 dark:text-[#F4F4F5] transition-colors cursor-pointer"
                  >
                    {isFa
                      ? `نمایش بیشتر (${activeAlarms.length - activeVisibleCount} آلارم باقی‌مانده)`
                      : `Show more (${activeAlarms.length - activeVisibleCount} remaining)`}
                  </button>
                </div>
              )}
            </section>
          )}

          {/* Section 2: Active Candle Close Alarms (1m up to any timeframe) */}
          {showCandleCloseSection && (
            <section className="bg-white/95 dark:bg-[#141418] border border-slate-200/90 dark:border-white/[0.08] rounded-2xl overflow-hidden">
              <div className="px-3.5 py-2.5 bg-amber-500/[0.05] dark:bg-[#17171B] border-b border-slate-200/80 dark:border-white/[0.08] flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-amber-700 dark:text-[#FBBF24]">
                  <CandlestickChart className="w-3.5 h-3.5 shrink-0" />
                  <span>{isFa ? 'کلوز کندل' : 'Candle Close'}</span>
                  <span className="font-mono-num text-[11px] font-medium text-amber-600/75 dark:text-[#FBBF24]/75">
                    · {candleCloseAlarms.length}
                  </span>
                </div>
              </div>

              {candleCloseAlarms.length === 0 ? (
                <div className="px-3.5 py-4 text-center text-xs text-slate-500 dark:text-[#8E8E93]">
                  {isFa
                    ? 'هنوز آلارم کلوز کندل (۱ دقیقه تا ماهانه) ست نشده است.'
                    : 'No candle close alarms set yet.'}
                </div>
              ) : (
                <>
                  {viewMode === 'card' ? (
                    <div className="p-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                      {visibleCandleCloseAlarms.map(renderAlarmCard)}
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-200/70 dark:divide-white/[0.06]">
                      {visibleCandleCloseAlarms.map(renderAlarmRow)}
                    </div>
                  )}
                  {candleCloseAlarms.length > candleCloseVisibleCount && (
                    <div className="p-2.5 border-t border-slate-200/70 dark:border-white/[0.06] text-center">
                      <button
                        type="button"
                        onClick={() =>
                          setCandleCloseVisibleCount((prev) => prev + 60)
                        }
                        className="px-4 py-1.5 rounded-full border border-slate-200/90 dark:border-white/[0.08] bg-slate-100/90 dark:bg-[#17171B] hover:bg-slate-200/80 dark:hover:bg-[#222227] text-xs font-medium text-slate-700 dark:text-[#F4F4F5] transition-colors cursor-pointer"
                      >
                        {isFa
                          ? `نمایش بیشتر (${candleCloseAlarms.length - candleCloseVisibleCount} آلارم باقی‌مانده)`
                          : `Show more (${candleCloseAlarms.length - candleCloseVisibleCount} remaining)`}
                      </button>
                    </div>
                  )}
                </>
              )}
            </section>
          )}

          {/* Section 3: Triggered Alarms */}
          {triggeredAlarms.length > 0 && (
            <section className="bg-white/95 dark:bg-[#141418] border border-slate-200/90 dark:border-white/[0.08] rounded-2xl overflow-hidden">
              <div className="px-3.5 py-2.5 bg-amber-500/[0.05] dark:bg-[#17171B] border-b border-slate-200/80 dark:border-white/[0.08] flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-amber-700 dark:text-[#E6C884]">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {isFa ? 'آلارم‌های به صدا درآمده' : 'Triggered Alarms'}
                  </span>
                  <span className="font-mono-num text-[11px] font-medium text-amber-600/70 dark:text-[#E6C884]/70">
                    · {triggeredAlarms.length}
                  </span>
                </div>

                <div className="flex items-center gap-2.5">
                  {triggeredTotalCount > 0 && (
                    <button
                      type="button"
                      disabled={clearingTriggered}
                      onClick={async () => {
                        setClearingTriggered(true);
                        try {
                          await onClearTriggered();
                        } finally {
                          setClearingTriggered(false);
                        }
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border border-rose-200 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-500/10 text-[11px] font-medium text-rose-600 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-500/20 cursor-pointer disabled:opacity-50 whitespace-nowrap transition-colors"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>{isFa ? 'پاک‌سازی' : 'Clear'}</span>
                    </button>
                  )}
                </div>
              </div>

              {viewMode === 'card' ? (
                <div className="p-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {visibleTriggeredAlarms.map(renderAlarmCard)}
                </div>
              ) : (
                <div className="divide-y divide-slate-200/70 dark:divide-white/[0.06]">
                  {visibleTriggeredAlarms.map(renderAlarmRow)}
                </div>
              )}
              {triggeredAlarms.length > triggeredVisibleCount && (
                <div className="p-2.5 border-t border-slate-200/70 dark:border-white/[0.06] text-center">
                  <button
                    type="button"
                    onClick={() => setTriggeredVisibleCount((prev) => prev + 60)}
                    className="px-4 py-1.5 rounded-full border border-slate-200/90 dark:border-white/[0.08] bg-slate-100/90 dark:bg-[#17171B] hover:bg-slate-200/80 dark:hover:bg-[#222227] text-xs font-medium text-slate-700 dark:text-[#F4F4F5] transition-colors cursor-pointer"
                  >
                    {isFa
                      ? `نمایش بیشتر (${triggeredAlarms.length - triggeredVisibleCount} آلارم باقی‌مانده)`
                      : `Show more (${triggeredAlarms.length - triggeredVisibleCount} remaining)`}
                  </button>
                </div>
              )}
            </section>
          )}

          {/* Any Other Status Alarms */}
          {otherAlarms.length > 0 && (
            <section className="bg-white/95 dark:bg-[#141418] border border-slate-200/90 dark:border-white/[0.08] rounded-2xl overflow-hidden">
              {viewMode === 'card' ? (
                <div className="p-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {otherAlarms.map(renderAlarmCard)}
                </div>
              ) : (
                <div className="divide-y divide-slate-200/70 dark:divide-white/[0.06]">
                  {otherAlarms.map(renderAlarmRow)}
                </div>
              )}
            </section>
          )}
        </div>
      )}
    </div>
  );
}

export default memo(AllAlarmsView);
