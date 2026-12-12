import {
  ArrowDownRight,
  ArrowUpRight,
  BellPlus,
  CandlestickChart,
  Check,
  Image as ImageIcon,
  LogOut,
  MessageSquareText,
  Zap,
} from 'lucide-react';
import { memo, useEffect, useRef, useState, type FormEvent } from 'react';
import type {
  AlarmCondition,
  AlarmFrequency,
  AlarmTriggerMode,
  AppLanguage,
  ChartInterval,
  MarketTicker,
  TelegramStatus,
  TelegramUser,
  WatchlistAsset,
} from '../../shared/types';
import { formatPrice, formatTimeframeDisplay } from '../lib/format';
import { getTranslations } from '../lib/i18n';
import CoinBadge from './CoinBadge';

const ALERT_TIMEFRAME_OPTIONS: ChartInterval[] = [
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

const PERSIAN_DIGITS = '۰۱۲۳۴۵۶۷۸۹';
const ARABIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';

function normalizeDecimalInput(raw: string): string {
  let out = '';
  let hasDot = false;
  for (const ch of raw) {
    const faIdx = PERSIAN_DIGITS.indexOf(ch);
    if (faIdx !== -1) {
      out += String(faIdx);
      continue;
    }
    const arIdx = ARABIC_DIGITS.indexOf(ch);
    if (arIdx !== -1) {
      out += String(arIdx);
      continue;
    }
    if (ch >= '0' && ch <= '9') {
      out += ch;
      continue;
    }
    if ((ch === '.' || ch === ',' || ch === '،' || ch === '٫') && !hasDot) {
      out += '.';
      hasDot = true;
    }
  }
  return out;
}

interface AlarmPanelProps {
  asset: WatchlistAsset;
  ticker: MarketTicker | undefined;
  telegramStatus: TelegramStatus | null;
  authUser: TelegramUser | null;
  lang: AppLanguage;
  activeChartInterval: ChartInterval;
  onSelectChartInterval: (tf: ChartInterval) => void;
  draftPrice: string;
  selectedTimeframes: ChartInterval[];
  onSelectedTimeframesChange: (tfs: ChartInterval[]) => void;
  onDraftPriceChange: (val: string) => void;
  onCreateAlarm: (input: {
    symbol: string;
    targetPrice: number;
    condition: AlarmCondition;
    triggerMode?: AlarmTriggerMode;
    confirmTimeframe?: ChartInterval;
    frequency: AlarmFrequency;
    timeframes: ChartInterval[];
    textOnly?: boolean;
    showSma7?: boolean;
    showRsi?: boolean;
    note: string;
    currentPrice?: number;
  }) => Promise<{ ok: boolean; error?: string }>;
  onOpenTelegramSettings?: () => void;
  onLogout: () => void;
}

function AlarmPanel({
  asset,
  ticker,
  telegramStatus,
  authUser,
  lang,
  activeChartInterval,
  onSelectChartInterval,
  draftPrice,
  selectedTimeframes,
  onSelectedTimeframesChange,
  onDraftPriceChange,
  onCreateAlarm,
  onOpenTelegramSettings,
  onLogout,
}: AlarmPanelProps) {
  const t = getTranslations(lang);
  const isFa = lang === 'fa';
  const [condition, setCondition] = useState<'above' | 'below'>('above');
  const [triggerMode, setTriggerMode] = useState<AlarmTriggerMode>('instant');
  const [confirmTimeframe, setConfirmTimeframe] =
    useState<ChartInterval>(activeChartInterval);
  const [textOnly, setTextOnly] = useState<boolean>(false);
  const [showSma7, setShowSma7] = useState<boolean>(false);
  const [showRsi, setShowRsi] = useState<boolean>(false);
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const conditionManualRef = useRef(false);
  const prevSymbolRef = useRef(asset.symbol);
  const tickerRef = useRef(ticker);
  tickerRef.current = ticker;

  useEffect(() => {
    setConfirmTimeframe(activeChartInterval);
  }, [activeChartInterval]);

  // Only reset manual lock on coin switch; NEVER react to live ticker ticks so Above/Below never jumps
  useEffect(() => {
    if (prevSymbolRef.current !== asset.symbol) {
      prevSymbolRef.current = asset.symbol;
      conditionManualRef.current = false;
      setFeedback(null);
    }
    if (conditionManualRef.current) return;
    const num = Number(normalizeDecimalInput(draftPrice));
    const livePrice = tickerRef.current?.price;
    if (
      typeof livePrice === 'number' &&
      Number.isFinite(livePrice) &&
      Number.isFinite(num) &&
      num > 0
    ) {
      if (num > livePrice) setCondition('above');
      else if (num < livePrice) setCondition('below');
    }
  }, [asset.symbol, draftPrice]);

  const getTimeframeLabel = (tf: ChartInterval): string => {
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
      default:
        return String(tf);
    }
  };

  const toggleTimeframe = (tf: ChartInterval) => {
    const exists = selectedTimeframes.includes(tf);
    if (exists) {
      if (selectedTimeframes.length <= 1) return;
      onSelectedTimeframesChange(selectedTimeframes.filter((x) => x !== tf));
    } else {
      const next = ALERT_TIMEFRAME_OPTIONS.filter(
        (item) => item === tf || selectedTimeframes.includes(item),
      );
      onSelectedTimeframesChange(next);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const isCandleClose = triggerMode === 'candle_close';
    const numericPrice = isCandleClose
      ? 0
      : Number(normalizeDecimalInput(draftPrice));
    if (!isCandleClose && (!Number.isFinite(numericPrice) || numericPrice <= 0)) {
      setFeedback({ type: 'error', text: t.alarmPanel.invalidTargetPrice });
      return;
    }

    const baseTimeframes =
      selectedTimeframes.length > 0
        ? selectedTimeframes
        : ([activeChartInterval] as ChartInterval[]);
    const activeTimeframes: ChartInterval[] = isCandleClose
      ? [confirmTimeframe]
      : baseTimeframes;

    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await onCreateAlarm({
        symbol: asset.symbol,
        targetPrice: numericPrice,
        condition: isCandleClose ? 'cross' : condition,
        triggerMode,
        confirmTimeframe: isCandleClose ? confirmTimeframe : undefined,
        frequency: 'once',
        timeframes: activeTimeframes,
        textOnly,
        showSma7: !textOnly && showSma7,
        showRsi: !textOnly && showRsi,
        note: note.trim(),
        currentPrice: ticker?.price,
      });

      if (res.ok) {
        setNote('');
        setFeedback(null);
      } else {
        setFeedback({
          type: 'error',
          text: res.error ?? t.toasts.serverError,
        });
      }
    } catch {
      setFeedback({
        type: 'error',
        text: t.toasts.serverError,
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <aside className="flex flex-col w-full lg:w-[356px] shrink-0 bg-white dark:bg-[#000000] border-t lg:border-t-0 lg:border-s border-slate-200/90 dark:border-white/[0.08]">
      {/* Account / Telegram Link Strip */}
      {authUser ? (
        <div className="px-4 py-2 border-b border-slate-200/90 dark:border-white/[0.08] bg-slate-50/90 dark:bg-[#141418] flex items-center justify-between gap-2 text-xs">
          <div className="min-w-0 truncate text-slate-600 dark:text-[#8E8E93]">
            <span>{t.alarmPanel.accountLabel} </span>
            <span className="font-semibold text-slate-950 dark:text-[#F4F4F5]">
              {authUser.firstName}
            </span>
            {authUser.username && (
              <span
                className="text-indigo-600 dark:text-indigo-300 font-mono-num"
                dir="ltr"
              >
                {' '}
                (@{authUser.username})
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onLogout}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-slate-500 dark:text-[#8E8E93] hover:text-rose-500 hover:bg-rose-500/10 transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>{t.alarmPanel.logout}</span>
          </button>
        </div>
      ) : null}

      {/* Alarm Creation Form */}
      <form
        onSubmit={handleSubmit}
        className="p-3.5 sm:p-4 space-y-3"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <CoinBadge baseAsset={asset.baseAsset} size="sm" />
            <h2 className="text-sm font-semibold text-slate-950 dark:text-[#F4F4F5] truncate">
              {t.alarmPanel.createTitlePrefix} {asset.baseAsset}
            </h2>
          </div>
          {ticker && (
            <span
              className="font-mono-num text-xs font-medium text-emerald-600 dark:text-emerald-400 shrink-0"
              dir="ltr"
            >
              ${formatPrice(ticker.price)}
            </span>
          )}
        </div>

        {telegramStatus && !telegramStatus.configured && (
          <div className="flex items-center justify-between gap-2 p-2.5 rounded-2xl bg-amber-50 dark:bg-[#141418] border border-amber-300 dark:border-[#E6C884]/30 text-xs text-amber-800 dark:text-[#E6C884]">
            <span>{t.alarmPanel.botNotConnected}</span>
            {onOpenTelegramSettings && (
              <button
                type="button"
                onClick={onOpenTelegramSettings}
                className="font-semibold underline underline-offset-4 hover:text-slate-950 dark:hover:text-white whitespace-nowrap shrink-0 cursor-pointer"
              >
                {t.alarmPanel.configureBot}
              </button>
            )}
          </div>
        )}

        {/* Trigger Mode: Instant Touch vs Unconditional Candle Close */}
        <div className="space-y-1.5">
          <label className="block text-[11px] font-medium text-slate-600 dark:text-[#8E8E93]">
            {isFa ? 'نوع آلارم' : 'Alarm Type'}
          </label>
          <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100/90 dark:bg-[#141418] border border-slate-200/90 dark:border-white/[0.08] rounded-full">
            <button
              type="button"
              onClick={() => {
                setTriggerMode('instant');
                setFeedback(null);
              }}
              className={`flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-full text-xs font-medium transition-all duration-150 whitespace-nowrap cursor-pointer ${
                triggerMode === 'instant'
                  ? 'bg-slate-900 dark:bg-[#23232B] text-white font-semibold'
                  : 'text-slate-600 dark:text-[#8E8E93] hover:text-slate-950 dark:hover:text-zinc-200'
              }`}
            >
              <Zap className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">
                {isFa ? 'تاچ قیمت' : 'Price Target'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => {
                setTriggerMode('candle_close');
                setConfirmTimeframe(activeChartInterval);
                onSelectedTimeframesChange([activeChartInterval]);
                setFeedback(null);
              }}
              className={`flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-full text-xs font-medium transition-all duration-150 whitespace-nowrap cursor-pointer ${
                triggerMode === 'candle_close'
                  ? 'bg-slate-900 dark:bg-[#23232B] text-[#EBD090] dark:text-[#E6C884] font-semibold'
                  : 'text-slate-600 dark:text-[#8E8E93] hover:text-slate-950 dark:hover:text-[#E6C884]'
              }`}
            >
              <CandlestickChart className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">
                {isFa ? 'بسته شدن کندل' : 'Candle Close'}
              </span>
            </button>
          </div>
        </div>

        {triggerMode === 'candle_close' ? (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] text-amber-700 dark:text-[#E6C884]">
              <span>
                {isFa
                  ? 'تایم‌فریم کندل برای ارسال آلارم:'
                  : 'Candle timeframe to notify on close:'}
              </span>
              <span className="font-mono-num font-bold" dir="ltr">
                {formatTimeframeDisplay(confirmTimeframe)}
              </span>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {ALERT_TIMEFRAME_OPTIONS.map((tf) => {
                const active = confirmTimeframe === tf;
                return (
                  <button
                    key={tf}
                    type="button"
                    onClick={() => {
                      setConfirmTimeframe(tf);
                      onSelectedTimeframesChange([tf]);
                      onSelectChartInterval(tf);
                    }}
                    className={`py-1.5 px-2 rounded-full border text-[11px] font-medium transition-all whitespace-nowrap cursor-pointer ${
                      active
                        ? 'bg-amber-500/15 border-[#E6C884]/70 text-amber-800 dark:text-[#E6C884] font-semibold'
                        : 'bg-white border-slate-200/90 text-slate-600 hover:text-slate-900 dark:bg-[#141418] dark:border-white/[0.08] dark:text-[#8E8E93] dark:hover:text-zinc-200'
                    }`}
                  >
                    {getTimeframeLabel(tf)}
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          <>
            {/* Condition Selector (Above / Below) */}
            <div className="space-y-1.5">
              <label className="block text-[11px] font-medium text-slate-600 dark:text-[#8E8E93]">
                {t.alarmPanel.conditionLabel}
              </label>
              <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100/90 dark:bg-[#141418] border border-slate-200/90 dark:border-white/[0.08] rounded-full">
                <button
                  type="button"
                  aria-label={t.alarmPanel.above}
                  title={t.alarmPanel.above}
                  onClick={() => {
                    conditionManualRef.current = true;
                    setCondition('above');
                  }}
                  className={`flex items-center justify-center py-1.5 px-2 rounded-full transition-all duration-150 cursor-pointer ${
                    condition === 'above'
                      ? 'bg-emerald-600 text-white dark:bg-emerald-500/20 dark:text-emerald-300 dark:ring-1 dark:ring-inset dark:ring-emerald-500/50'
                      : 'text-slate-600 dark:text-[#8E8E93] hover:text-emerald-700 dark:hover:text-emerald-400'
                  }`}
                >
                  <ArrowUpRight className="w-4 h-4 stroke-[2.4] shrink-0" />
                </button>
                <button
                  type="button"
                  aria-label={t.alarmPanel.below}
                  title={t.alarmPanel.below}
                  onClick={() => {
                    conditionManualRef.current = true;
                    setCondition('below');
                  }}
                  className={`flex items-center justify-center py-1.5 px-2 rounded-full transition-all duration-150 cursor-pointer ${
                    condition === 'below'
                      ? 'bg-rose-600 text-white dark:bg-rose-500/20 dark:text-rose-300 dark:ring-1 dark:ring-inset dark:ring-rose-500/50'
                      : 'text-slate-600 dark:text-[#8E8E93] hover:text-rose-700 dark:hover:text-rose-400'
                  }`}
                >
                  <ArrowDownRight className="w-4 h-4 stroke-[2.4] shrink-0" />
                </button>
              </div>
            </div>

            {/* Target Price Input */}
            <div className="space-y-1.5">
              <label
                htmlFor="target-price-input"
                className="block text-[11px] font-medium text-slate-600 dark:text-[#8E8E93]"
              >
                {t.alarmPanel.targetPriceLabel}
              </label>
              <div className="relative" dir="ltr">
                <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-xs font-mono-num font-semibold text-indigo-600 dark:text-indigo-400">
                  $
                </span>
                <input
                  id="target-price-input"
                  type="text"
                  inputMode="decimal"
                  lang="en"
                  dir="ltr"
                  autoComplete="off"
                  spellCheck={false}
                  value={normalizeDecimalInput(draftPrice)}
                  onChange={(e) =>
                    onDraftPriceChange(normalizeDecimalInput(e.target.value))
                  }
                  placeholder={ticker ? formatPrice(ticker.price) : '0.00'}
                  className="w-full h-9.5 pl-7.5 pr-3.5 bg-slate-50 dark:bg-[#141418] border border-slate-200/90 dark:border-white/[0.08] rounded-full text-sm font-mono-num font-medium text-slate-950 dark:text-white placeholder-slate-400 dark:placeholder-zinc-500 focus:outline-none focus:border-indigo-500 transition-colors duration-150"
                  required
                />
              </div>
            </div>
          </>
        )}

        {/* Note Input (Full Width) */}
        <div className="space-y-1.5">
          <label
            htmlFor="alarm-note-input"
            className="block text-[11px] font-medium text-slate-600 dark:text-[#8E8E93]"
          >
            {t.alarmPanel.noteLabel}
          </label>
          <input
            id="alarm-note-input"
            type="text"
            maxLength={120}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={t.alarmPanel.notePlaceholder}
            className="w-full h-9 px-3.5 bg-slate-50 dark:bg-[#141418] border border-slate-200/90 dark:border-white/[0.08] rounded-full text-xs text-slate-900 dark:text-[#F4F4F5] placeholder-slate-400 dark:placeholder-zinc-500 focus:outline-none focus:border-indigo-500 transition-colors duration-150"
          />
        </div>

        {/* Alert Format & Multi-Timeframe Telegram Snapshot Selector */}
        <div className="space-y-2">
          <label className="block text-[11px] font-medium text-slate-600 dark:text-[#8E8E93]">
            {t.alarmPanel.deliveryModeLabel}
          </label>
          <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100/90 dark:bg-[#141418] border border-slate-200/90 dark:border-white/[0.08] rounded-full">
            <button
              type="button"
              onClick={() => setTextOnly(false)}
              className={`flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-full text-xs font-medium transition-all duration-150 whitespace-nowrap cursor-pointer ${
                !textOnly
                  ? 'bg-slate-900 dark:bg-[#23232B] text-white font-semibold'
                  : 'text-slate-600 dark:text-[#8E8E93] hover:text-slate-950 dark:hover:text-zinc-200'
              }`}
            >
              <ImageIcon className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{t.alarmPanel.modeChartBtn}</span>
            </button>
            <button
              type="button"
              onClick={() => setTextOnly(true)}
              className={`flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-full text-xs font-medium transition-all duration-150 whitespace-nowrap cursor-pointer ${
                textOnly
                  ? 'bg-slate-900 dark:bg-[#23232B] text-white font-semibold'
                  : 'text-slate-600 dark:text-[#8E8E93] hover:text-slate-950 dark:hover:text-zinc-200'
              }`}
            >
              <MessageSquareText className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{t.alarmPanel.modeTextOnlyBtn}</span>
            </button>
          </div>

          {!textOnly && (
            <div className="space-y-2.5 pt-0.5">
              {triggerMode !== 'candle_close' && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="block text-[11px] font-medium text-slate-600 dark:text-[#8E8E93]">
                      {t.alarmPanel.timeframesLabel}
                    </label>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {ALERT_TIMEFRAME_OPTIONS.map((tf) => {
                      const checked = selectedTimeframes.includes(tf);
                      return (
                        <button
                          key={tf}
                          type="button"
                          role="checkbox"
                          aria-checked={checked}
                          onClick={() => toggleTimeframe(tf)}
                          className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-full border text-xs font-medium transition-all duration-150 whitespace-nowrap cursor-pointer ${
                            checked
                              ? 'border-indigo-500/80 bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 font-semibold'
                              : 'bg-white border-slate-200/90 text-slate-500 hover:text-slate-800 dark:bg-[#141418] dark:border-white/[0.08] dark:text-[#8E8E93] dark:hover:text-zinc-200'
                          }`}
                        >
                          <span
                            className={`w-3.5 h-3.5 rounded-full flex items-center justify-center shrink-0 border transition-colors ${
                              checked
                                ? 'bg-indigo-500 border-indigo-500 text-white'
                                : 'border-slate-300 dark:border-zinc-600 bg-transparent'
                            }`}
                          >
                            {checked && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                          </span>
                          <span className="truncate">{getTimeframeLabel(tf)}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Separate Indicator Toggles (Shown for BOTH Price Target AND Candle Close) */}
              <div className="space-y-1.5 pt-2 border-t border-slate-200/90 dark:border-white/[0.08]">
                <label className="block text-[11px] font-medium text-slate-600 dark:text-[#8E8E93]">
                  {t.alarmPanel.indicatorsLabel}
                </label>
                <div className="grid grid-cols-2 gap-1.5" dir="ltr">
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={showSma7}
                    onClick={() => setShowSma7((prev) => !prev)}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-xs font-mono-num font-semibold transition-all duration-150 whitespace-nowrap cursor-pointer ${
                      showSma7
                        ? 'bg-amber-50 border-amber-500 text-amber-800 dark:bg-[#E6C884]/15 dark:border-[#E6C884]/70 dark:text-[#E6C884]'
                        : 'bg-white border-slate-200/90 text-slate-500 hover:text-slate-800 dark:bg-[#141418] dark:border-white/[0.08] dark:text-[#8E8E93] dark:hover:text-zinc-200'
                    }`}
                  >
                    <span
                      className={`w-3.5 h-3.5 rounded-full flex items-center justify-center shrink-0 border transition-colors ${
                        showSma7
                          ? 'bg-[#E6C884] border-[#E6C884] text-black'
                          : 'border-slate-300 dark:border-zinc-600 bg-transparent'
                      }`}
                    >
                      {showSma7 && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                    </span>
                    <span>{t.alarmPanel.sma7Btn}</span>
                  </button>

                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={showRsi}
                    onClick={() => setShowRsi((prev) => !prev)}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-xs font-mono-num font-semibold transition-all duration-150 whitespace-nowrap cursor-pointer ${
                      showRsi
                        ? 'bg-indigo-50 border-indigo-500 text-indigo-800 dark:bg-indigo-500/15 dark:border-indigo-500/80 dark:text-indigo-300'
                        : 'bg-white border-slate-200/90 text-slate-500 hover:text-slate-800 dark:bg-[#141418] dark:border-white/[0.08] dark:text-[#8E8E93] dark:hover:text-zinc-200'
                    }`}
                  >
                    <span
                      className={`w-3.5 h-3.5 rounded-full flex items-center justify-center shrink-0 border transition-colors ${
                        showRsi
                          ? 'bg-indigo-500 border-indigo-500 text-white'
                          : 'border-slate-300 dark:border-zinc-600 bg-transparent'
                      }`}
                    >
                      {showRsi && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                    </span>
                    <span>{t.alarmPanel.rsiBtn}</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        {feedback?.type === 'error' && (
          <div className="text-xs px-3 py-2 rounded-2xl border bg-rose-50 dark:bg-rose-500/10 border-rose-200 dark:border-rose-500/35 text-rose-700 dark:text-rose-300">
            {feedback.text}
          </div>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="w-full h-9.5 inline-flex items-center justify-center gap-2 bg-indigo-500 hover:bg-indigo-400 active:scale-[0.98] disabled:opacity-60 text-white text-xs sm:text-sm font-semibold rounded-full shadow-[0_0_20px_rgba(99,102,241,0.32)] transition-all duration-150 cursor-pointer"
        >
          <BellPlus className="w-4 h-4" />
          <span>
            {submitting ? t.alarmPanel.submitting : t.alarmPanel.submitBtn}
          </span>
        </button>
      </form>
    </aside>
  );
}

export default memo(AlarmPanel);
