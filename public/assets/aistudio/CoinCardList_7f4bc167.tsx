import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Star } from 'lucide-react';
import { useMemo } from 'react';
import { formatCardMetric, formatQuotePrice, formatSignedDelta } from '../lib/formatters.ts';
import type { CoinItem, QuoteCurrency, SortKey, SortOrder } from '../shared/types.ts';
import { CoinAvatar } from './CoinAvatar.tsx';
import { MiniSparkline } from './MiniSparkline.tsx';

interface CoinCardListProps {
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
    <ChevronDown className="w-3.5 h-3.5 text-slate-200 inline-block ml-0.5" />
  ) : (
    <ChevronUp className="w-3.5 h-3.5 text-slate-200 inline-block ml-0.5" />
  );
}

export function CoinCardList({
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
  page,
  pageSize,
  onPageChange,
  onRetry,
  onOpenSettings,
  isKeyMissing,
}: CoinCardListProps) {
  const favSet = useMemo(() => new Set(favorites.map((c) => c.toUpperCase())), [favorites]);
  const totalPages = Math.max(1, Math.ceil(coins.length / pageSize));
  const safePage = Math.min(Math.max(page, 1), totalPages);
  const pageCoins = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return coins.slice(start, start + pageSize);
  }, [coins, safePage, pageSize]);

  if (loading && coins.length === 0) {
    return (
      <div className="space-y-2.5">
        {Array.from({ length: 6 }).map((_, idx) => (
          <div
            key={idx}
            className="rounded-2xl border border-white/[0.08] bg-[#151519] p-4 space-y-4 animate-pulse"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-full bg-slate-700/50" />
                <div className="space-y-1.5">
                  <div className="h-3.5 w-14 rounded bg-slate-700/50" />
                  <div className="h-2.5 w-20 rounded bg-slate-700/35" />
                </div>
              </div>
              <div className="h-7 w-28 rounded bg-slate-700/40" />
            </div>
            <div className="grid grid-cols-5 gap-2">
              <div className="h-4 rounded bg-slate-700/45" />
              <div className="h-4 rounded bg-slate-700/35" />
              <div className="h-4 rounded bg-slate-700/35" />
              <div className="h-4 rounded bg-slate-700/35" />
              <div className="h-4 rounded bg-slate-700/35" />
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (error && coins.length === 0) {
    return (
      <div className="glass-panel rounded-2xl p-8 text-center space-y-4">
        <h2 className="text-lg font-semibold text-slate-100">
          {isKeyMissing ? 'LiveCoinWatch API Key Required' : 'Unable to Load LiveCoinWatch Market Data'}
        </h2>
        <p className="text-sm text-slate-400 max-w-xl mx-auto leading-relaxed">{error}</p>
        <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
          <button
            type="button"
            onClick={onRetry}
            className="px-4 py-2 rounded-lg bg-[#3fd2b6] text-slate-950 font-semibold text-sm hover:bg-[#35bda3]"
          >
            Retry Connection
          </button>
          <button
            type="button"
            onClick={onOpenSettings}
            className="px-4 py-2 rounded-lg glass-control text-slate-200 font-medium text-sm"
          >
            Setup Guide
          </button>
        </div>
      </div>
    );
  }

  if (coins.length === 0) {
    return (
      <div className="glass-panel rounded-2xl p-10 text-center space-y-2">
        <h3 className="text-base font-semibold text-slate-100">No Cryptocurrencies Match Your Criteria</h3>
        <p className="text-sm text-slate-400">
          Adjust your filter rules, category, or search term.
        </p>
      </div>
    );
  }

  const headerBtn =
    'text-[11px] font-medium tracking-wider uppercase transition-colors flex items-center select-none whitespace-nowrap';

  return (
    <div className="space-y-3">
      {/* 5-Column Sort Header Strip (Matches Reference Screenshot) */}
      <div className="grid grid-cols-[1.35fr_0.85fr_0.7fr_0.75fr_0.75fr] items-center px-4 py-1.5 text-slate-400">
        <button
          type="button"
          onClick={() => onSortChange('rate')}
          className={`${headerBtn} justify-start ${sortKey === 'rate' ? 'text-white' : 'hover:text-slate-200'}`}
        >
          <span>{quoteCurrency === 'BTC' ? 'PRICE ₿' : 'PRICE $'}</span>
          <SortIcon active={sortKey === 'rate'} order={sortOrder} />
        </button>

        <button
          type="button"
          onClick={() => onSortChange('volume')}
          className={`${headerBtn} justify-end ${sortKey === 'volume' ? 'text-white' : 'hover:text-slate-200'}`}
        >
          <span>VOL</span>
          <SortIcon active={sortKey === 'volume'} order={sortOrder} />
        </button>

        <button
          type="button"
          onClick={() => onSortChange('liquidity')}
          className={`${headerBtn} justify-end ${sortKey === 'liquidity' ? 'text-white' : 'hover:text-slate-200'}`}
        >
          <span>LIQ</span>
          <SortIcon active={sortKey === 'liquidity'} order={sortOrder} />
        </button>

        <button
          type="button"
          onClick={() => onSortChange('delta1h')}
          className={`${headerBtn} justify-end ${sortKey === 'delta1h' ? 'text-white' : 'hover:text-slate-200'}`}
        >
          <span>1H</span>
          <SortIcon active={sortKey === 'delta1h'} order={sortOrder} />
        </button>

        <button
          type="button"
          onClick={() => onSortChange('delta24h')}
          className={`${headerBtn} justify-end ${sortKey === 'delta24h' ? 'text-white' : 'hover:text-slate-200'}`}
        >
          <span>24H</span>
          <SortIcon active={sortKey === 'delta24h'} order={sortOrder} />
        </button>
      </div>

      {/* Stacked Glass Coin Cards */}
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
          const d1h = formatSignedDelta(coin.delta.hour);
          const d24h = formatSignedDelta(coin.delta.day);

          const sparkColor =
            coin.delta.day !== null && coin.delta.day < 0 ? '#ef4444' : '#22c55e';

          return (
            <div
              key={coin.code}
              onClick={() => onSelectCoin(coin)}
              className="rounded-2xl border border-white/[0.08] bg-[#151519] hover:bg-[#1b1b21] hover:border-white/[0.14] px-4 py-3.5 transition-colors cursor-pointer space-y-3.5"
            >
              {/* Card Top Row: Coin Identity + Sparkline + Star */}
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <CoinAvatar
                    code={coin.code}
                    name={coin.name}
                    src={coin.png64 ?? coin.png32}
                    color={coin.color}
                    size="md"
                  />
                  <div className="min-w-0">
                    <div className="text-[15px] font-bold text-white tracking-tight leading-tight truncate">
                      {coin.code}
                    </div>
                    <div className="text-xs text-slate-400 truncate max-w-[135px] mt-0.5">
                      {coin.name}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  <MiniSparkline
                    points={sparklines[coin.code] ?? sparklines[upperCode]}
                    width={120}
                    height={32}
                    strokeColor={sparkColor}
                    showArea={false}
                  />
                  <button
                    type="button"
                    aria-label={isFav ? `Remove ${coin.name} from watchlist` : `Add ${coin.name} to watchlist`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleFavorite(coin.code);
                    }}
                    className="min-w-[36px] min-h-[36px] -mr-1.5 flex items-center justify-center rounded-lg text-slate-400 hover:text-amber-300 transition-colors"
                  >
                    <Star
                      className={`w-[18px] h-[18px] ${
                        isFav ? 'fill-[#3fd2b6] text-[#3fd2b6]' : 'text-slate-500'
                      }`}
                    />
                  </button>
                </div>
              </div>

              {/* Card Bottom Row: 5 Aligned Numeric Metrics */}
              <div className="grid grid-cols-[1.35fr_0.85fr_0.7fr_0.75fr_0.75fr] items-center gap-1 text-[13px] font-mono-tabular">
                <div className="font-semibold text-white truncate">
                  {formatQuotePrice(coin.rate, quoteCurrency)}
                </div>

                <div className="text-right text-slate-300 truncate">
                  {formatCardMetric(coin.volume, quoteCurrency)}
                </div>

                <div className="text-right text-slate-300 truncate">
                  {formatCardMetric(liqValue, quoteCurrency)}
                </div>

                <div
                  className={`text-right font-medium truncate ${
                    d1h.direction === 'up'
                      ? 'text-emerald-400'
                      : d1h.direction === 'down'
                        ? 'text-rose-400'
                        : 'text-slate-300'
                  }`}
                >
                  {d1h.text}
                </div>

                <div
                  className={`text-right font-medium truncate ${
                    d24h.direction === 'up'
                      ? 'text-emerald-400'
                      : d24h.direction === 'down'
                        ? 'text-rose-400'
                        : 'text-slate-300'
                  }`}
                >
                  {d24h.text}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Pagination Footer */}
      {totalPages > 1 && (
        <div className="glass-surface rounded-xl px-4 py-2.5 flex items-center justify-between text-xs text-slate-400">
          <span>
            Page <strong className="text-slate-200 font-mono-tabular">{safePage}</strong> / {totalPages}
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => onPageChange(safePage - 1)}
              className="min-h-[34px] px-2.5 rounded-md glass-control text-slate-200 disabled:opacity-40 flex items-center gap-1"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              <span>Prev</span>
            </button>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => onPageChange(safePage + 1)}
              className="min-h-[34px] px-2.5 rounded-md glass-control text-slate-200 disabled:opacity-40 flex items-center gap-1"
            >
              <span>Next</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
