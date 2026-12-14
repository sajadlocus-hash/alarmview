import { ArrowDown, ArrowUp, Filter, RotateCcw, Sparkles, X } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { AppLanguage } from '../../../shared/types';
import type {
  BtcVolumeFilterConfig,
  ListingAgeFilter,
  QuoteCurrency,
  TrendDirection,
  TrendFilterConfig,
  TrendTimeframe,
} from '../shared/types.ts';
import { TREND_TIMEFRAME_OPTIONS } from './TrendDirectionFilter.tsx';

interface QuickVolumeFilterProps {
  lang?: AppLanguage;
  btcVolumeFilter: BtcVolumeFilterConfig;
  listingAgeFilter: ListingAgeFilter;
  trendFilter: TrendFilterConfig;
  quoteCurrency: QuoteCurrency;
  matchCount: number;
  newCoinsCount: number;
  onChangeBtcVolume: (next: BtcVolumeFilterConfig) => void;
  onChangeListingAge: (next: ListingAgeFilter) => void;
  onChangeTrendFilter: (next: TrendFilterConfig) => void;
  onResetQuickFilters: () => void;
}

const BTC_PRESETS: Array<{ label: string; value: string }> = [
  { label: 'Any', value: '' },
  { label: '100 ₿', value: '100' },
  { label: '500 ₿', value: '500' },
  { label: '1K ₿', value: '1000' },
  { label: '5K ₿', value: '5000' },
];

function formatCompactBtc(val: string): string {
  const num = Number(val);
  if (!Number.isFinite(num) || num <= 0) return val;
  if (num >= 1000 && num % 1000 === 0) return `${num / 1000}K`;
  return String(num);
}

export function QuickVolumeFilter({
  lang = 'en',
  btcVolumeFilter,
  listingAgeFilter,
  trendFilter,
  quoteCurrency,
  matchCount,
  newCoinsCount,
  onChangeBtcVolume,
  onChangeListingAge,
  onChangeTrendFilter,
  onResetQuickFilters,
}: QuickVolumeFilterProps) {
  const isFa = lang === 'fa';
  const [open, setOpen] = useState(false);
  const [draftMin, setDraftMin] = useState(
    btcVolumeFilter.enabled ? btcVolumeFilter.min : '',
  );
  const [popoverStyle, setPopoverStyle] = useState<{
    top: number;
    left: number;
    width: number;
  } | null>(null);

  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setDraftMin(btcVolumeFilter.enabled ? btcVolumeFilter.min : '');
  }, [btcVolumeFilter.enabled, btcVolumeFilter.min]);

  const hasBtcFilter =
    btcVolumeFilter.enabled &&
    btcVolumeFilter.timeframe === '24h' &&
    btcVolumeFilter.min.trim() !== '';
  const hasAgeFilter = listingAgeFilter !== 'all';
  const isActive = hasBtcFilter || hasAgeFilter;

  const updatePopoverPosition = () => {
    const btn = triggerRef.current;
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const panelWidth = Math.min(328, vw - 24);
    const preferredLeft = rect.left;
    const clampedLeft = Math.max(
      12,
      Math.min(vw - panelWidth - 12, preferredLeft),
    );
    const estimatedHeight = 360;
    const spaceBelow = vh - rect.bottom - 12;
    const top =
      spaceBelow >= estimatedHeight || rect.top < estimatedHeight
        ? Math.min(vh - estimatedHeight - 12, rect.bottom + 8)
        : Math.max(12, rect.top - estimatedHeight - 8);
    setPopoverStyle({
      top: Math.max(12, Math.round(top)),
      left: Math.round(clampedLeft),
      width: Math.round(panelWidth),
    });
  };

  useLayoutEffect(() => {
    if (!open) return;
    updatePopoverPosition();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (
        triggerRef.current?.contains(target) ||
        panelRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    const onViewportChange = () => updatePopoverPosition();
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', onViewportChange);
    window.addEventListener('scroll', onViewportChange, true);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', onViewportChange);
      window.removeEventListener('scroll', onViewportChange, true);
    };
  }, [open]);

  const applyBtcMin = (raw: string) => {
    const clean = raw.replace(/[^0-9.]/g, '');
    setDraftMin(clean);
    const trimmed = clean.trim();
    const num = Number(trimmed);
    if (trimmed !== '' && Number.isFinite(num) && num > 0) {
      onChangeBtcVolume({
        enabled: true,
        timeframe: '24h',
        min: trimmed,
        max: btcVolumeFilter.max,
      });
    } else {
      onChangeBtcVolume({
        enabled: btcVolumeFilter.max.trim() !== '',
        timeframe: '24h',
        min: '',
        max: btcVolumeFilter.max,
      });
    }
  };

  const activeSummary = (() => {
    const parts: string[] = [];
    if (hasBtcFilter) {
      parts.push(`≥${formatCompactBtc(btcVolumeFilter.min.trim())} ₿`);
    }
    if (listingAgeFilter === 'new30') {
      parts.push(isFa ? '≤۳۰روز' : '≤30d');
    } else if (listingAgeFilter === 'new90') {
      parts.push(isFa ? 'تازه‌ها' : 'New');
    }
    return parts.join(' · ');
  })();

  return (
    <div className="relative">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-haspopup="dialog"
        className={`rounded-full px-3 py-1.5 text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer border ${
          isActive || open
            ? 'border-indigo-500/80 bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 font-semibold'
            : 'border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#17171B] text-slate-600 dark:text-[#F4F4F5] hover:bg-slate-100 dark:hover:bg-[#222227]'
        }`}
      >
        <Filter className="w-3.5 h-3.5 shrink-0" />
        <span className="font-mono-tabular">
          {isActive
            ? activeSummary
            : isFa
              ? 'حجم ₿ · تازه‌ها'
              : 'Vol ₿ · New'}
        </span>
      </button>

      {open && popoverStyle && (
        <div
          ref={panelRef}
          role="dialog"
          aria-label={
            isFa
              ? 'فیلتر سریع حجم BTC، روند تایم‌فریم و ارزهای جدید'
              : 'Quick BTC volume, timeframe trend and new coins filter'
          }
          dir={isFa ? 'rtl' : 'ltr'}
          style={{
            position: 'fixed',
            top: `${popoverStyle.top}px`,
            left: `${popoverStyle.left}px`,
            width: `${popoverStyle.width}px`,
          }}
          className="z-50 rounded-2xl border border-slate-200/90 dark:border-white/[0.1] bg-white/98 dark:bg-[#141418]/98 backdrop-blur-xl shadow-xl dark:shadow-[0_20px_50px_rgba(0,0,0,0.75)] p-3.5 space-y-3 text-slate-900 dark:text-[#F4F4F5] max-h-[82vh] overflow-y-auto"
        >
          {/* Popover Header */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <Sparkles className="w-3.5 h-3.5 text-indigo-500 dark:text-indigo-400 shrink-0" />
              <span className="text-xs font-semibold text-slate-950 dark:text-[#F4F4F5] truncate">
                {isFa ? 'فیلتر سریع بازار' : 'Quick Screener'}
              </span>
              <span className="text-[11px] text-slate-500 dark:text-[#8E8E93] font-mono-tabular shrink-0">
                · {matchCount}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label={isFa ? 'بستن فیلتر سریع' : 'Close quick filter'}
              className="w-6 h-6 rounded-full flex items-center justify-center text-slate-500 dark:text-[#8E8E93] hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#222227] transition-colors"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* 24h BTC Volume Threshold */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-slate-500 dark:text-[#8E8E93] font-medium">
                {isFa ? 'حداقل حجم ۲۴ ساعته (BTC)' : 'Min 24h Volume (BTC)'}
              </span>
              <span className="text-[10px] text-indigo-600 dark:text-indigo-400 font-mono-tabular font-semibold">
                {hasBtcFilter ? `≥ ${btcVolumeFilter.min} BTC` : '24H'}
              </span>
            </div>

            <div className="relative flex items-center" dir="ltr">
              <span className="absolute left-3 text-xs font-mono-tabular text-indigo-500 dark:text-indigo-400 pointer-events-none">
                ≥
              </span>
              <input
                type="text"
                inputMode="decimal"
                value={draftMin}
                onChange={(e) => applyBtcMin(e.target.value)}
                placeholder="500"
                aria-label={isFa ? 'حداقل حجم ۲۴ ساعته BTC' : 'Minimum 24h BTC volume'}
                className="w-full rounded-full bg-slate-100/90 dark:bg-[#0D0D10] border border-slate-200/90 dark:border-white/[0.08] pl-7 pr-12 py-1.5 text-xs font-mono-tabular text-slate-900 dark:text-[#F4F4F5] placeholder:text-slate-400 dark:placeholder:text-[#8E8E93] focus:outline-none focus:border-indigo-500/80"
              />
              <span className="absolute right-3 text-[11px] font-mono-tabular text-slate-500 dark:text-[#8E8E93] pointer-events-none">
                BTC
              </span>
            </div>

            <div className="grid grid-cols-5 gap-1" dir="ltr">
              {BTC_PRESETS.map((preset) => {
                const selected =
                  preset.value === ''
                    ? !hasBtcFilter
                    : hasBtcFilter && btcVolumeFilter.min.trim() === preset.value;
                return (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => applyBtcMin(preset.value)}
                    className={`py-1 rounded-full text-[11px] font-mono-tabular transition-colors whitespace-nowrap border ${
                      selected
                        ? 'border-indigo-500/80 bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 font-semibold'
                        : 'border-slate-200/90 dark:border-white/[0.08] bg-slate-100/70 dark:bg-[#17171B] text-slate-600 dark:text-[#8E8E93] hover:text-slate-900 dark:hover:text-[#F4F4F5] font-medium'
                    }`}
                  >
                    {preset.value === '' && isFa ? 'همه' : preset.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Multi-Timeframe Trend & Direction */}
          <div className="space-y-2 pt-1 border-t border-slate-200/80 dark:border-white/[0.08]">
            <div className="flex items-center justify-between text-[11px] pt-1">
              <span className="text-slate-500 dark:text-[#8E8E93] font-medium">
                {isFa ? 'روند و تایم‌فریم' : 'Trend & Timeframe'}
              </span>
              <span className="text-[10px] font-mono-tabular text-slate-500 dark:text-[#E6C884]">
                {quoteCurrency === 'BTC' || trendFilter.pairScope === 'btc'
                  ? isFa
                    ? 'جفت‌ارز BTC'
                    : 'BTC Pairs'
                  : isFa
                    ? 'جفت‌ارز USD'
                    : 'USD Pairs'}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-0.5 p-0.5 rounded-full bg-slate-100/90 dark:bg-[#0D0D10] border border-slate-200/90 dark:border-white/[0.08]">
              {(
                [
                  { key: 'all' as TrendDirection, label: isFa ? 'همه' : 'All' },
                  { key: 'bullish' as TrendDirection, label: isFa ? 'صعودی' : 'Bullish' },
                  { key: 'bearish' as TrendDirection, label: isFa ? 'نزولی' : 'Bearish' },
                ]
              ).map((opt) => {
                const active = trendFilter.direction === opt.key;
                return (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() =>
                      onChangeTrendFilter({ ...trendFilter, direction: opt.key })
                    }
                    className={`py-1 px-1.5 rounded-full text-[11px] font-medium inline-flex items-center justify-center gap-1 transition-colors whitespace-nowrap ${
                      active
                        ? opt.key === 'bullish'
                          ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 font-semibold'
                          : opt.key === 'bearish'
                            ? 'bg-rose-500/20 text-rose-700 dark:text-rose-300 font-semibold'
                            : 'bg-slate-900 dark:bg-[#23232B] text-white font-semibold'
                        : 'text-slate-600 dark:text-[#8E8E93] hover:text-slate-950 dark:hover:text-[#F4F4F5]'
                    }`}
                  >
                    {opt.key === 'bullish' && <ArrowUp className="w-3 h-3" />}
                    {opt.key === 'bearish' && <ArrowDown className="w-3 h-3" />}
                    <span>{opt.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-6 gap-1" dir="ltr">
              {TREND_TIMEFRAME_OPTIONS.map((tf) => {
                const selected = trendFilter.timeframe === tf.value;
                return (
                  <button
                    key={tf.value}
                    type="button"
                    onClick={() =>
                      onChangeTrendFilter({
                        ...trendFilter,
                        timeframe: tf.value as TrendTimeframe,
                      })
                    }
                    className={`py-1 rounded-full text-[11px] font-mono-tabular transition-colors border ${
                      selected
                        ? 'border-indigo-500/80 bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 font-semibold'
                        : 'border-slate-200/90 dark:border-white/[0.08] bg-slate-100/70 dark:bg-[#17171B] text-slate-600 dark:text-[#8E8E93] hover:text-slate-900 dark:hover:text-[#F4F4F5]'
                    }`}
                  >
                    {tf.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Listing Age / New Coins */}
          <div className="space-y-1.5 pt-1 border-t border-slate-200/80 dark:border-white/[0.08]">
            <div className="flex items-center justify-between text-[11px] pt-1">
              <span className="text-slate-500 dark:text-[#8E8E93] font-medium">
                {isFa ? 'ارزهای تازه‌لیست‌شده' : 'New Listings'}
              </span>
              <span className="text-[10px] text-slate-500 dark:text-[#8E8E93] font-mono-tabular">
                {newCoinsCount} {isFa ? 'تازه' : 'new'}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-0.5 p-0.5 rounded-full bg-slate-100/90 dark:bg-[#0D0D10] border border-slate-200/90 dark:border-white/[0.08]">
              {(
                [
                  {
                    key: 'all' as ListingAgeFilter,
                    label: isFa ? 'همه + تازه‌ها' : 'All + New',
                  },
                  {
                    key: 'new90' as ListingAgeFilter,
                    label: isFa ? 'تازه ≤۹۰روز' : 'New ≤90d',
                  },
                  {
                    key: 'new30' as ListingAgeFilter,
                    label: isFa ? 'جدید ≤۳۰روز' : 'Fresh ≤30d',
                  },
                ]
              ).map((opt) => {
                const active = listingAgeFilter === opt.key;
                return (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => onChangeListingAge(opt.key)}
                    className={`py-1 px-1 rounded-full text-[11px] font-medium transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-slate-900 dark:bg-[#23232B] text-[#EBD090] dark:text-[#E6C884] font-semibold'
                        : 'text-slate-600 dark:text-[#8E8E93] hover:text-slate-950 dark:hover:text-[#F4F4F5]'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Compact Footer: Reset & Done */}
          <div className="flex items-center justify-end gap-1.5 pt-2 border-t border-slate-200/80 dark:border-white/[0.08]">
            {(isActive || trendFilter.direction !== 'all') && (
              <button
                type="button"
                onClick={onResetQuickFilters}
                className="px-2.5 py-1 rounded-full text-[11px] text-slate-600 dark:text-[#8E8E93] hover:text-slate-950 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#222227] inline-flex items-center gap-1 transition-colors"
              >
                <RotateCcw className="w-3 h-3" />
                <span>{isFa ? 'پاک' : 'Reset'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="px-3 py-1 rounded-full bg-indigo-500 hover:bg-indigo-400 text-[11px] font-semibold text-white transition-colors"
            >
              {isFa ? 'تایید' : 'Done'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
