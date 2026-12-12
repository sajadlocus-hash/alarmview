import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Star } from 'lucide-react';
import { useMemo } from 'react';
import type { AppLanguage } from '../../../shared/types';
import { getCoinDeltaByTimeframe, trendTimeframeToSortKey } from '../lib/filtering.ts';
import {
  cleanCoinSymbol,
  formatCardMetric,
  formatQuotePrice,
  formatSignedDelta,
} from '../lib/formatters.ts';
import type {
  CoinItem,
  QuoteCurrency,
  SortKey,
  SortOrder,
  TrendFilterConfig,
  TrendTimeframe,
} from '../shared/types.ts';
import { CoinAvatar } from './CoinAvatar.tsx';
import { MiniSparkline } from './MiniSparkline.tsx';

interface CoinCardListProps {
  lang?: AppLanguage;
  coins: CoinItem[];
  loading: boolean;
  error: string | null;
  quoteCurrency: QuoteCurrency;
  favorites: string[];
  onToggleFavorite: (code: string) => void;
  sortKey: SortKey;
  sortOrder: SortOrder;
  onSortChange: (key: SortKey) => void;
  onSelectCoin: (coin: CoinItem) => void;
  sparklines: Record<string, number[]>;
  liquidityMap: Record<string, number | null>;
  trendFilter?: TrendFilterConfig;
  page: number;
  pageSize: number;
  onPageChange: (page: number) => void;
  onRetry: () => void;
  onOpenSettings: () => void;
  isKeyMissing: boolean;
}

function SortIcon({ active, order }: { active: boolean; order: SortOrder }) {
  if (!active) return null;
  return order === 'desc' ? (
    <ChevronDown className="w-3.5 h-3.5 text-indigo-500 dark:text-indigo-400 inline-block ml-0.5" />
  ) : (
    <ChevronUp className="w-3.5 h-3.5 text-indigo-500 dark:text-indigo-400 inline-block ml-0.5" />
  );
}

export function CoinCardList({
  lang = 'en',
  coins,
  loading,
  error,
  quoteCurrency,
  favorites,
  onToggleFavorite,
  sortKey,
  sortOrder,
  onSortChange,
  onSelectCoin,
  sparklines,
  liquidityMap,
  trendFilter,
  page,
  pageSize,
  onPageChange,
  onRetry,
  onOpenSettings,
  isKeyMissing,
}: CoinCardListProps) {
  const isFa = lang === 'fa';
  const pairScope = trendFilter?.pairScope ?? 'quote';
  const showBtcPairTag = pairScope === 'btc' && quoteCurrency === 'USD';
  const activeTrendTf: TrendTimeframe = trendFilter?.timeframe ?? '24h';
  const rightTf: TrendTimeframe =
    activeTrendTf === '7d' ||
    activeTrendTf === '30d' ||
    activeTrendTf === '90d' ||
    activeTrendTf === '1y'
      ? activeTrendTf
      : '24h';
  const rightSortKey = trendTimeframeToSortKey(rightTf);
  const rightLabel = rightTf.toUpperCase();

  const favSet = useMemo(() => new Set(favorites.map((c) => c.toUpperCase())), [favorites]);
  const totalPages = Math.max(1, Math.ceil(coins.length / pageSize));
  const safePage = Math.min(Math.max(page, 1), totalPages);
  const pageCoins = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return coins.slice(start, start + pageSize);
  }, [coins, safePage, pageSize]);

  if (loading && coins.length === 0) {
    return (
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5">
        {Array.from({ length: 6 }).map((_, idx) => (
          <div
            key={idx}
            className="rounded-2xl border border-slate-200/90 dark:border-white/[0.08] bg-white/95 dark:bg-[#141418] p-4 space-y-3.5 animate-pulse"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-full bg-slate-200 dark:bg-white/[0.08]" />
                <div className="space-y-1.5">
                  <div className="h-3.5 w-14 rounded bg-slate-200 dark:bg-white/[0.08]" />
                  <div className="h-2.5 w-20 rounded bg-slate-200/70 dark:bg-white/[0.05]" />
                </div>
              </div>
              <div className="h-7 w-28 rounded bg-slate-200/80 dark:bg-white/[0.06]" />
            </div>
            <div className="grid grid-cols-5 gap-2">
              <div className="h-4 rounded bg-slate-200 dark:bg-white/[0.08]" />
              <div className="h-4 rounded bg-slate-200/70 dark:bg-white/[0.06]" />
              <div className="h-4 rounded bg-slate-200/70 dark:bg-white/[0.06]" />
              <div className="h-4 rounded bg-slate-200/70 dark:bg-white/[0.06]" />
              <div className="h-4 rounded bg-slate-200/70 dark:bg-white/[0.06]" />
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (error && coins.length === 0) {
    return (
      <div className="rounded-2xl bg-white/95 dark:bg-[#141418] border border-slate-200/90 dark:border-white/[0.08] p-8 text-center space-y-4">
        <h2 className="text-base font-semibold text-slate-950 dark:text-[#F4F4F5]">
          {isKeyMissing
            ? isFa
              ? 'کلید API سرویس LiveCoinWatch مورد نیاز است'
              : 'LiveCoinWatch API Key Required'
            : isFa
              ? 'خطا در بارگذاری داده‌های بازار LiveCoinWatch'
              : 'Unable to Load LiveCoinWatch Market Data'}
        </h2>
        <p className="text-xs sm:text-sm text-slate-500 dark:text-[#8E8E93] max-w-xl mx-auto leading-relaxed">{error}</p>
        <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
          <button
            type="button"
            onClick={onRetry}
            className="px-4 py-1.5 rounded-full bg-indigo-500 hover:bg-indigo-400 text-white font-semibold text-xs transition-colors shadow-[0_0_20px_rgba(99,102,241,0.3)] whitespace-nowrap"
          >
            {isFa ? 'تلاش مجدد' : 'Retry Connection'}
          </button>
          <button
            type="button"
            onClick={onOpenSettings}
            className="px-4 py-1.5 rounded-full border border-slate-200/90 dark:border-white/[0.08] bg-slate-100/90 dark:bg-[#17171B] hover:bg-slate-200/80 dark:hover:bg-[#222227] text-slate-700 dark:text-[#F4F4F5] font-medium text-xs transition-colors whitespace-nowrap"
          >
            {isFa ? 'راهنمای راه‌اندازی' : 'Setup Guide'}
          </button>
        </div>
      </div>
    );
  }

  if (coins.length === 0) {
    return (
      <div className="rounded-2xl bg-white/95 dark:bg-[#141418] border border-slate-200/90 dark:border-white/[0.08] p-10 text-center space-y-2">
        <h3 className="text-sm font-semibold text-slate-950 dark:text-[#F4F4F5]">
          {isFa ? 'هیچ ارز دیجیتالی با فیلترهای شما مطابقت ندارد' : 'No Cryptocurrencies Match Your Criteria'}
        </h3>
        <p className="text-xs text-slate-500 dark:text-[#8E8E93]">
          {isFa
            ? 'قوانین فیلتر یا دسته‌بندی را تغییر دهید.'
            : 'Adjust your filter rules or category.'}
        </p>
      </div>
    );
  }

  const headerBtn =
    'text-[11px] font-medium tracking-wider uppercase transition-colors flex items-center select-none whitespace-nowrap';

  return (
    <div className="space-y-2.5">
      {/* 5-Column Sort Header Strip */}
      <div dir="ltr" className="grid grid-cols-[1.22fr_0.96fr_0.84fr_0.72fr_0.74fr] items-center px-4 py-1.5 text-slate-500 dark:text-[#8E8E93]">
        <button
          type="button"
          onClick={() => onSortChange('rate')}
          className={`${headerBtn} justify-start ${sortKey === 'rate' ? 'text-slate-950 dark:text-[#F4F4F5] font-semibold' : 'hover:text-slate-900 dark:hover:text-zinc-200'}`}
        >
          <span>{isFa ? (quoteCurrency === 'BTC' ? 'قیمت ₿' : 'قیمت $') : (quoteCurrency === 'BTC' ? 'PRICE ₿' : 'PRICE $')}</span>
          <SortIcon active={sortKey === 'rate'} order={sortOrder} />
        </button>

        <button
          type="button"
          onClick={() => onSortChange('volume')}
          className={`${headerBtn} justify-end ${sortKey === 'volume' ? 'text-slate-950 dark:text-[#F4F4F5] font-semibold' : 'hover:text-slate-900 dark:hover:text-zinc-200'}`}
        >
          <span>{isFa ? (quoteCurrency === 'BTC' ? 'حجم ₿' : 'حجم $') : (quoteCurrency === 'BTC' ? 'VOL ₿' : 'VOL $')}</span>
          <SortIcon active={sortKey === 'volume'} order={sortOrder} />
        </button>

        <button
          type="button"
          onClick={() => onSortChange('liquidity')}
          className={`${headerBtn} justify-end ${sortKey === 'liquidity' ? 'text-slate-950 dark:text-[#F4F4F5] font-semibold' : 'hover:text-slate-900 dark:hover:text-zinc-200'}`}
        >
          <span>{isFa ? (quoteCurrency === 'BTC' ? 'نقد ₿' : 'نقد $') : (quoteCurrency === 'BTC' ? 'LIQ ₿' : 'LIQ $')}</span>
          <SortIcon active={sortKey === 'liquidity'} order={sortOrder} />
        </button>

        <button
          type="button"
          onClick={() => onSortChange('delta1h')}
          className={`${headerBtn} justify-end ${sortKey === 'delta1h' ? 'text-slate-950 dark:text-[#F4F4F5] font-semibold' : 'hover:text-slate-900 dark:hover:text-zinc-200'}`}
        >
          <span>{showBtcPairTag ? '1H ₿' : '1H'}</span>
          <SortIcon active={sortKey === 'delta1h'} order={sortOrder} />
        </button>

        <button
          type="button"
          onClick={() => onSortChange(rightSortKey)}
          className={`${headerBtn} justify-end ${sortKey === rightSortKey ? 'text-slate-950 dark:text-[#F4F4F5] font-semibold' : 'hover:text-slate-900 dark:hover:text-zinc-200'}`}
        >
          <span>{showBtcPairTag ? `${rightLabel} ₿` : rightLabel}</span>
          <SortIcon active={sortKey === rightSortKey} order={sortOrder} />
        </button>
      </div>

      {/* Stacked Obsidian Coin Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5">
        {pageCoins.map((coin) => {
          const upperCode = coin.code.toUpperCase();
          const isFav = favSet.has(upperCode);
          const liqValue =
            liquidityMap[coin.code] !== undefined
              ? liquidityMap[coin.code]
              : liquidityMap[upperCode] !== undefined
                ? liquidityMap[upperCode]
                : coin.liquidity;
          const raw1h = getCoinDeltaByTimeframe(coin, '1h', pairScope, quoteCurrency);
          const rawRight = getCoinDeltaByTimeframe(coin, rightTf, pairScope, quoteCurrency);
          const activeTrendRaw = getCoinDeltaByTimeframe(
            coin,
            activeTrendTf,
            pairScope,
            quoteCurrency,
          );
          const d1h = formatSignedDelta(raw1h);
          const dRight = formatSignedDelta(rawRight);

          const sparkColor =
            activeTrendRaw !== null && activeTrendRaw < 0 ? '#ef4444' : '#22c55e';

          return (
            <div
              key={coin.code}
              onClick={() => onSelectCoin(coin)}
              className="rounded-2xl border border-slate-200/90 dark:border-white/[0.08] bg-white/95 dark:bg-[#141418] hover:bg-slate-50 dark:hover:bg-[#1B1B21] hover:border-slate-300 dark:hover:border-white/[0.14] px-4 py-3 transition-colors cursor-pointer space-y-3"
            >
              {/* Card Top Row: Coin Identity + Sparkline + Star */}
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <CoinAvatar
                    code={cleanCoinSymbol(coin.code)}
                    name={coin.name}
                    src={coin.png64 ?? coin.png32}
                    color={coin.color}
                    size="md"
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="text-sm font-bold text-slate-950 dark:text-[#F4F4F5] tracking-tight leading-tight truncate">
                        {cleanCoinSymbol(coin.code)}
                      </span>
                    </div>
                    <div className="text-xs text-slate-500 dark:text-[#8E8E93] truncate max-w-[135px] mt-0.5">
                      {coin.name}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2.5 shrink-0">
                  <MiniSparkline
                    points={sparklines[coin.code] ?? sparklines[upperCode]}
                    width={116}
                    height={30}
                    strokeColor={sparkColor}
                    showArea={false}
                    lang={lang}
                  />
                  <button
                    type="button"
                    aria-label={
                      isFa
                        ? isFav
                          ? `حذف ${coin.name} از واچ‌لیست`
                          : `افزودن ${coin.name} به واچ‌لیست`
                        : isFav
                          ? `Remove ${coin.name} from watchlist`
                          : `Add ${coin.name} to watchlist`
                    }
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleFavorite(coin.code);
                    }}
                    className="w-8 h-8 -mr-1 flex items-center justify-center rounded-full hover:bg-slate-100 dark:hover:bg-[#222227] transition-colors"
                  >
                    <Star
                      className={`w-4 h-4 ${
                        isFav ? 'fill-[#E6C884] text-[#E6C884]' : 'text-slate-400 dark:text-[#8E8E93]'
                      }`}
                    />
                  </button>
                </div>
              </div>

              {/* Card Bottom Row: 5 Aligned Numeric Metrics */}
              <div className="grid grid-cols-[1.22fr_0.96fr_0.84fr_0.72fr_0.74fr] items-center gap-1 text-[13px] font-mono-tabular">
                <div className="font-semibold text-slate-950 dark:text-[#F4F4F5] truncate">
                  {formatQuotePrice(coin.rate, quoteCurrency)}
                </div>

                <div className="text-right text-slate-600 dark:text-zinc-300 truncate">
                  {formatCardMetric(coin.volume, quoteCurrency)}
                </div>

                <div className="text-right text-slate-600 dark:text-zinc-300 truncate">
                  {formatCardMetric(liqValue, quoteCurrency)}
                </div>

                <div
                  className={`text-right font-medium truncate ${
                    d1h.direction === 'up'
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : d1h.direction === 'down'
                        ? 'text-rose-600 dark:text-rose-400'
                        : 'text-slate-500 dark:text-[#8E8E93]'
                  }`}
                >
                  {d1h.text}
                </div>

                <div
                  className={`text-right font-medium truncate ${
                    dRight.direction === 'up'
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : dRight.direction === 'down'
                        ? 'text-rose-600 dark:text-rose-400'
                        : 'text-slate-500 dark:text-[#8E8E93]'
                  }`}
                >
                  {dRight.text}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Pagination Footer */}
      {totalPages > 1 && (
        <div className="rounded-full bg-white/95 dark:bg-[#141418] border border-slate-200/90 dark:border-white/[0.08] px-4 py-2 flex items-center justify-between text-xs text-slate-500 dark:text-[#8E8E93]">
          <span>
            {isFa ? 'صفحه ' : 'Page '}
            <strong className="text-slate-900 dark:text-[#F4F4F5] font-mono-tabular">{safePage}</strong> / {totalPages}
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => onPageChange(safePage - 1)}
              className="px-3 py-1 rounded-full border border-slate-200/90 dark:border-white/[0.08] bg-slate-100/90 dark:bg-[#17171B] hover:bg-slate-200/80 dark:hover:bg-[#222227] text-slate-700 dark:text-[#F4F4F5] disabled:opacity-40 flex items-center gap-1 transition-colors"
            >
              <ChevronLeft className={`w-3.5 h-3.5 ${isFa ? 'rotate-180' : ''}`} />
              <span>{isFa ? 'قبلی' : 'Prev'}</span>
            </button>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => onPageChange(safePage + 1)}
              className="px-3 py-1 rounded-full border border-slate-200/90 dark:border-white/[0.08] bg-slate-100/90 dark:bg-[#17171B] hover:bg-slate-200/80 dark:hover:bg-[#222227] text-slate-700 dark:text-[#F4F4F5] disabled:opacity-40 flex items-center gap-1 transition-colors"
            >
              <span>{isFa ? 'بعدی' : 'Next'}</span>
              <ChevronRight className={`w-3.5 h-3.5 ${isFa ? 'rotate-180' : ''}`} />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
