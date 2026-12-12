import { ArrowDown, ArrowUp } from 'lucide-react';
import type { AppLanguage } from '../../../shared/types';
import type {
  QuoteCurrency,
  TrendDirection,
  TrendFilterConfig,
  TrendTimeframe,
} from '../shared/types.ts';

interface TrendDirectionFilterProps {
  lang?: AppLanguage;
  trendFilter: TrendFilterConfig;
  quoteCurrency: QuoteCurrency;
  bullishCount: number;
  bearishCount: number;
  onChange: (next: TrendFilterConfig) => void;
}

export const TREND_TIMEFRAME_OPTIONS: Array<{
  value: TrendTimeframe;
  label: string;
}> = [
  { value: '1h', label: '1H' },
  { value: '24h', label: '24H' },
  { value: '7d', label: '7D' },
  { value: '30d', label: '30D' },
  { value: '90d', label: '90D' },
  { value: '1y', label: '1Y' },
];

export function TrendDirectionFilter({
  lang = 'en',
  trendFilter,
  quoteCurrency,
  bullishCount,
  bearishCount,
  onChange,
}: TrendDirectionFilterProps) {
  const isFa = lang === 'fa';
  const isBtcMode = quoteCurrency === 'BTC' || trendFilter.pairScope === 'btc';

  const toggleDirection = (dir: Exclude<TrendDirection, 'all'>) => {
    const nextDir: TrendDirection = trendFilter.direction === dir ? 'all' : dir;
    onChange({
      ...trendFilter,
      direction: nextDir,
    });
  };

  const handleTimeframeChange = (tf: TrendTimeframe) => {
    onChange({
      ...trendFilter,
      timeframe: tf,
    });
  };

  const toggleBtcPairScope = () => {
    if (quoteCurrency === 'BTC') return;
    onChange({
      ...trendFilter,
      pairScope: trendFilter.pairScope === 'btc' ? 'quote' : 'btc',
    });
  };

  const bullTitle = isFa
    ? `صعودی (${trendFilter.timeframe.toUpperCase()}${isBtcMode ? ' · جفت BTC' : ''})`
    : `Bullish movers (${trendFilter.timeframe.toUpperCase()}${isBtcMode ? ' · BTC pairs' : ''})`;
  const bearTitle = isFa
    ? `نزولی (${trendFilter.timeframe.toUpperCase()}${isBtcMode ? ' · جفت BTC' : ''})`
    : `Bearish movers (${trendFilter.timeframe.toUpperCase()}${isBtcMode ? ' · BTC pairs' : ''})`;

  return (
    <div
      role="group"
      aria-label={isFa ? 'فیلتر روند صعودی و نزولی' : 'Bullish and bearish trend filter'}
      className="inline-flex items-center p-0.5 rounded-full bg-slate-100/90 dark:bg-[#0D0D10] border border-slate-200/90 dark:border-white/[0.08] gap-0.5 shrink-0"
    >
      {/* Bullish Up Arrow */}
      <button
        type="button"
        title={bullTitle}
        aria-label={bullTitle}
        aria-pressed={trendFilter.direction === 'bullish'}
        onClick={() => toggleDirection('bullish')}
        className={`h-7 px-2.5 rounded-full text-xs font-semibold font-mono-tabular inline-flex items-center gap-1 transition-all whitespace-nowrap shrink-0 cursor-pointer border ${
          trendFilter.direction === 'bullish'
            ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-700 dark:text-emerald-300 shadow-[0_0_12px_rgba(16,185,129,0.22)]'
            : 'border-transparent text-emerald-600/90 dark:text-emerald-400/80 hover:bg-emerald-500/10 hover:text-emerald-700 dark:hover:text-emerald-300'
        }`}
      >
        <ArrowUp className="w-3.5 h-3.5 stroke-[2.5] shrink-0" />
        <span>{bullishCount}</span>
      </button>

      {/* Bearish Down Arrow */}
      <button
        type="button"
        title={bearTitle}
        aria-label={bearTitle}
        aria-pressed={trendFilter.direction === 'bearish'}
        onClick={() => toggleDirection('bearish')}
        className={`h-7 px-2.5 rounded-full text-xs font-semibold font-mono-tabular inline-flex items-center gap-1 transition-all whitespace-nowrap shrink-0 cursor-pointer border ${
          trendFilter.direction === 'bearish'
            ? 'bg-rose-500/20 border-rose-500/50 text-rose-700 dark:text-rose-300 shadow-[0_0_12px_rgba(244,63,94,0.22)]'
            : 'border-transparent text-rose-600/90 dark:text-rose-400/80 hover:bg-rose-500/10 hover:text-rose-700 dark:hover:text-rose-300'
        }`}
      >
        <ArrowDown className="w-3.5 h-3.5 stroke-[2.5] shrink-0" />
        <span>{bearishCount}</span>
      </button>

      <span className="h-3.5 w-px bg-slate-200 dark:bg-white/[0.08] mx-0.5 shrink-0" aria-hidden="true" />

      {/* Compact Timeframe Selector (1H / 24H / 7D / 30D / 90D / 1Y) */}
      <select
        aria-label={isFa ? 'تایم‌فریم فیلتر روند' : 'Trend filter timeframe'}
        title={isFa ? 'انتخاب تایم‌فریم روند' : 'Select trend timeframe'}
        value={trendFilter.timeframe}
        onChange={(e) => handleTimeframeChange(e.target.value as TrendTimeframe)}
        className="h-7 pl-2 pr-1.5 rounded-full bg-transparent text-[11px] font-semibold font-mono-tabular text-slate-700 dark:text-[#E6C884] hover:text-slate-950 dark:hover:text-white focus:outline-none cursor-pointer"
      >
        {TREND_TIMEFRAME_OPTIONS.map((opt) => (
          <option
            key={opt.value}
            value={opt.value}
            className="bg-white dark:bg-[#17171B] text-slate-900 dark:text-[#F4F4F5]"
          >
            {opt.label}
          </option>
        ))}
      </select>

      {/* BTC-Pair Trend Scope Toggle (Always active in BTC mode; toggleable in USD mode) */}
      {quoteCurrency === 'USD' && (
        <button
          type="button"
          onClick={toggleBtcPairScope}
          aria-pressed={trendFilter.pairScope === 'btc'}
          title={
            isFa
              ? 'فیلتر بر اساس روند جفت بیت‌کوین (BTC Pair)'
              : 'Filter trend by BTC-pair performance'
          }
          className={`h-7 px-2 rounded-full text-[11px] font-semibold font-mono-tabular transition-colors whitespace-nowrap shrink-0 cursor-pointer border ${
            trendFilter.pairScope === 'btc'
              ? 'bg-slate-900 dark:bg-[#23232B] border-amber-500/40 text-[#EBD090] dark:text-[#E6C884]'
              : 'border-transparent text-slate-500 dark:text-[#8E8E93] hover:text-slate-900 dark:hover:text-[#F4F4F5]'
          }`}
        >
          ₿
        </button>
      )}
    </div>
  );
}
