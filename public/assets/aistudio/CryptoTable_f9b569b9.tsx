import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Heart } from 'lucide-react';
import { Fragment, useMemo, useRef, useState } from 'react';
import { formatCompactUsd, formatPercent, formatPrice, formatQuotePrice, formatSupply } from '../lib/formatters.ts';
import {
  DEFAULT_VISIBLE_COLUMNS,
  type CoinItem,
  type QuoteCurrency,
  type SortKey,
  type SortOrder,
  type TableColumnKey,
} from '../shared/types.ts';
import { CoinAvatar } from './CoinAvatar.tsx';
import { MiniSparkline } from './MiniSparkline.tsx';

interface CryptoTableProps {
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
  visibleColumns?: TableColumnKey[];
  page: number;
  pageSize: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: number) => void;
  compactRows: boolean;
  onRetry: () => void;
  onOpenSettings: () => void;
  isKeyMissing: boolean;
}

function DeltaCell({ value }: { value: number | null }) {
  const { text, direction } = formatPercent(value);
  if (direction === 'neutral' && text === 'N/A') {
    return <span className="text-slate-500 font-mono-tabular text-[13px]">N/A</span>;
  }
  if (direction === 'up') {
    return (
      <span className="inline-flex items-center justify-end gap-1 text-emerald-400 font-mono-tabular text-[13px] font-medium">
        <span>{text}</span>
        <span className="text-[9px] leading-none" aria-hidden="true">
          ▲
        </span>
      </span>
    );
  }
  if (direction === 'down') {
    return (
      <span className="inline-flex items-center justify-end gap-1 text-rose-400 font-mono-tabular text-[13px] font-medium">
        <span>{text}</span>
        <span className="text-[9px] leading-none" aria-hidden="true">
          ▼
        </span>
      </span>
    );
  }
  return <span className="text-slate-300 font-mono-tabular text-[13px]">{text}</span>;
}

function SortTriangle({ active, order }: { active: boolean; order: SortOrder }) {
  if (!active) return null;
  return (
    <span className="text-[#3fd2b6] text-[10px] ml-1 inline-block leading-none" aria-hidden="true">
      {order === 'asc' ? '▲' : '▼'}
    </span>
  );
}

const VIRTUAL_THRESHOLD = 80;
const ROW_HEIGHT = 60;
const VIEWPORT_HEIGHT = 620;
const OVERSCAN = 6;

export function CryptoTable({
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
  visibleColumns = DEFAULT_VISIBLE_COLUMNS,
  page,
  pageSize,
  onPageChange,
  onPageSizeChange,
  compactRows,
  onRetry,
  onOpenSettings,
  isKeyMissing,
}: CryptoTableProps) {
  const [expandedCode, setExpandedCode] = useState<string | null>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);

  const favSet = useMemo(() => new Set(favorites.map((c) => c.toUpperCase())), [favorites]);
  const colSet = useMemo(
    () => new Set<TableColumnKey>(visibleColumns.length > 0 ? visibleColumns : ['name', 'price']),
    [visibleColumns]
  );
  const activeColSpan = Math.max(1, colSet.size);

  const totalPages = Math.max(1, Math.ceil(coins.length / pageSize));
  const safePage = Math.min(Math.max(page, 1), totalPages);
  const pageCoins = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return coins.slice(start, start + pageSize);
  }, [coins, safePage, pageSize]);

  const useVirtual = pageCoins.length >= VIRTUAL_THRESHOLD;
  const effectiveRowHeight = compactRows ? 48 : ROW_HEIGHT;

  const virtualRange = useMemo(() => {
    if (!useVirtual) {
      return { startIdx: 0, endIdx: pageCoins.length, topPad: 0, bottomPad: 0 };
    }
    const startIdx = Math.max(0, Math.floor(scrollTop / effectiveRowHeight) - OVERSCAN);
    const visibleCount = Math.ceil(VIEWPORT_HEIGHT / effectiveRowHeight) + OVERSCAN * 2;
    const endIdx = Math.min(pageCoins.length, startIdx + visibleCount);
    const topPad = startIdx * effectiveRowHeight;
    const bottomPad = Math.max(0, (pageCoins.length - endIdx) * effectiveRowHeight);
    return { startIdx, endIdx, topPad, bottomPad };
  }, [useVirtual, scrollTop, effectiveRowHeight, pageCoins.length]);

  const visibleCoins = useMemo(
    () => pageCoins.slice(virtualRange.startIdx, virtualRange.endIdx),
    [pageCoins, virtualRange]
  );

  if (loading && coins.length === 0) {
    return (
      <div className="glass-panel rounded-2xl overflow-hidden">
        <div className="p-4 border-b border-white/[0.06] flex items-center justify-between">
          <div className="h-4 w-48 rounded bg-slate-700/40 animate-pulse" />
          <div className="h-4 w-28 rounded bg-slate-700/40 animate-pulse" />
        </div>
        <div className="divide-y divide-white/[0.06]">
          {Array.from({ length: 10 }).map((_, idx) => (
            <div key={idx} className="px-4 py-3.5 flex items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="w-6 h-6 rounded bg-slate-700/35 animate-pulse" />
                <div className="w-8 h-8 rounded-full bg-slate-700/40 animate-pulse" />
                <div className="space-y-1.5">
                  <div className="h-3.5 w-16 rounded bg-slate-700/45 animate-pulse" />
                  <div className="h-3 w-24 rounded bg-slate-700/30 animate-pulse" />
                </div>
              </div>
              <div className="hidden md:flex items-center gap-8">
                <div className="h-4 w-20 rounded bg-slate-700/35 animate-pulse" />
                <div className="h-4 w-20 rounded bg-slate-700/35 animate-pulse" />
                <div className="h-4 w-20 rounded bg-slate-700/35 animate-pulse" />
                <div className="h-7 w-24 rounded bg-slate-700/35 animate-pulse" />
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (error && coins.length === 0) {
    return (
      <div className="glass-panel rounded-2xl p-8 text-center space-y-4">
        <h2 className="text-lg font-semibold text-slate-100">
          {isKeyMissing ? 'LiveCoinWatch API Key Required' : 'Unable to Load LiveCoinWatch Market Data'}
        </h2>
        <p className="text-sm text-slate-400 max-w-xl mx-auto leading-relaxed">
          {error}
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
          <button
            type="button"
            onClick={onRetry}
            className="px-4 py-2 rounded-lg bg-[#3fd2b6] text-slate-950 font-semibold text-sm hover:bg-[#35bda3] transition-colors whitespace-nowrap"
          >
            Retry Connection
          </button>
          <button
            type="button"
            onClick={onOpenSettings}
            className="px-4 py-2 rounded-lg glass-control text-slate-200 font-medium text-sm whitespace-nowrap"
          >
            Setup Guide
          </button>
        </div>
      </div>
    );
  }

  if (coins.length === 0) {
    return (
      <div className="glass-panel rounded-2xl p-10 text-center space-y-3">
        <h3 className="text-base font-semibold text-slate-100">No Cryptocurrencies Match Your Criteria</h3>
        <p className="text-sm text-slate-400 max-w-md mx-auto">
          Try widening your filter thresholds, disabling stablecoin exclusion, or switching back to All Coins.
        </p>
      </div>
    );
  }

  const thBase =
    'py-3.5 px-3 text-[12px] font-semibold text-slate-300 tracking-wide select-none whitespace-nowrap cursor-pointer hover:text-white transition-colors';

  return (
    <div className="glass-panel rounded-2xl overflow-hidden">
      {/* Configurable Data Table */}
      <div
        ref={scrollContainerRef}
        onScroll={(e) => {
          if (useVirtual) {
            setScrollTop(e.currentTarget.scrollTop);
          }
        }}
        style={useVirtual ? { maxHeight: `${VIEWPORT_HEIGHT}px` } : undefined}
        className="overflow-x-auto overflow-y-auto"
      >
        <table className="w-full border-collapse text-left">
          <thead className="sticky top-0 z-10 bg-[#16161b]/95 backdrop-blur-md border-b border-white/[0.08]">
            <tr>
              {colSet.has('favorite') && (
                <th className="py-3.5 pl-4 pr-2 text-[12px] font-semibold text-slate-400 whitespace-nowrap w-10">
                  Fav
                </th>
              )}
              {colSet.has('rank') && (
                <th onClick={() => onSortChange('rank')} className={`${thBase} w-14`}>
                  #
                  <SortTriangle active={sortKey === 'rank'} order={sortOrder} />
                </th>
              )}
              {colSet.has('logo') && (
                <th className="py-3.5 px-2 text-[12px] font-semibold text-slate-400 whitespace-nowrap w-11">
                  Logo
                </th>
              )}
              {colSet.has('name') && (
                <th onClick={() => onSortChange('name')} className={`${thBase} min-w-[120px]`}>
                  Coin Name
                  <SortTriangle active={sortKey === 'name'} order={sortOrder} />
                </th>
              )}
              {colSet.has('symbol') && (
                <th onClick={() => onSortChange('name')} className={`${thBase} w-20`}>
                  Symbol
                </th>
              )}
              {colSet.has('price') && (
                <th onClick={() => onSortChange('rate')} className={`${thBase} text-right`}>
                  Price
                  <SortTriangle active={sortKey === 'rate'} order={sortOrder} />
                </th>
              )}
              {colSet.has('cap') && (
                <th onClick={() => onSortChange('cap')} className={`${thBase} text-right`}>
                  Market Cap
                  <SortTriangle active={sortKey === 'cap'} order={sortOrder} />
                </th>
              )}
              {colSet.has('volume') && (
                <th onClick={() => onSortChange('volume')} className={`${thBase} text-right`}>
                  Volume 24h
                  <SortTriangle active={sortKey === 'volume'} order={sortOrder} />
                </th>
              )}
              {colSet.has('liquidity') && (
                <th onClick={() => onSortChange('liquidity')} className={`${thBase} text-right`}>
                  Liquidity ±2%
                  <SortTriangle active={sortKey === 'liquidity'} order={sortOrder} />
                </th>
              )}
              {colSet.has('ath') && (
                <th onClick={() => onSortChange('allTimeHighUSD')} className={`${thBase} text-right`}>
                  All-time High
                  <SortTriangle active={sortKey === 'allTimeHighUSD'} order={sortOrder} />
                </th>
              )}
              {colSet.has('delta1h') && (
                <th onClick={() => onSortChange('delta1h')} className={`${thBase} text-right`}>
                  1h
                  <SortTriangle active={sortKey === 'delta1h'} order={sortOrder} />
                </th>
              )}
              {colSet.has('delta24h') && (
                <th onClick={() => onSortChange('delta24h')} className={`${thBase} text-right`}>
                  24h
                  <SortTriangle active={sortKey === 'delta24h'} order={sortOrder} />
                </th>
              )}
              {colSet.has('delta7d') && (
                <th onClick={() => onSortChange('delta7d')} className={`${thBase} text-right`}>
                  Weekly
                  <SortTriangle active={sortKey === 'delta7d'} order={sortOrder} />
                </th>
              )}
              {colSet.has('sparkline') && (
                <th className="py-3.5 pl-3 pr-4 text-[12px] font-semibold text-slate-300 text-right whitespace-nowrap w-[132px]">
                  7D Chart
                </th>
              )}
            </tr>
          </thead>

          <tbody className="divide-y divide-white/[0.06]">
            {useVirtual && virtualRange.topPad > 0 && (
              <tr aria-hidden="true">
                <td colSpan={activeColSpan} style={{ height: `${virtualRange.topPad}px`, padding: 0 }} />
              </tr>
            )}

            {visibleCoins.map((coin) => {
              const isFav = favSet.has(coin.code.toUpperCase());
              const isExpanded = expandedCode === coin.code;
              const rowPy = compactRows ? 'py-2' : 'py-3';

              return (
                <Fragment key={coin.code}>
                  <tr
                    onClick={() => onSelectCoin(coin)}
                    className="group hover:bg-white/[0.035] transition-colors cursor-pointer"
                  >
                    {colSet.has('favorite') && (
                      <td className={`${rowPy} pl-4 pr-2`}>
                        <button
                          type="button"
                          aria-label={isFav ? `Remove ${coin.name} from favorites` : `Add ${coin.name} to favorites`}
                          onClick={(e) => {
                            e.stopPropagation();
                            onToggleFavorite(coin.code);
                          }}
                          className="p-1.5 rounded-md hover:bg-white/[0.06] text-slate-500 hover:text-[#3fd2b6] transition-colors"
                        >
                          <Heart
                            className={`w-4 h-4 ${isFav ? 'fill-[#3fd2b6] text-[#3fd2b6]' : 'text-slate-500'}`}
                          />
                        </button>
                      </td>
                    )}

                    {colSet.has('rank') && (
                      <td className={`${rowPy} px-3 text-[13px] text-slate-400 font-mono-tabular`}>
                        {coin.rank}
                      </td>
                    )}

                    {colSet.has('logo') && (
                      <td className={`${rowPy} px-2`}>
                        <CoinAvatar
                          code={coin.code}
                          name={coin.name}
                          src={coin.png64 ?? coin.png32}
                          color={coin.color}
                          size={compactRows ? 'sm' : 'md'}
                        />
                      </td>
                    )}

                    {colSet.has('name') && (
                      <td className={`${rowPy} px-3`}>
                        <div className="flex items-center gap-2">
                          <span className="text-[13px] font-medium text-slate-100 group-hover:text-white truncate max-w-[150px]">
                            {coin.name}
                          </span>
                          <button
                            type="button"
                            aria-label={`Quick expand ${coin.name}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              setExpandedCode(isExpanded ? null : coin.code);
                            }}
                            className="opacity-0 group-hover:opacity-100 p-0.5 rounded text-slate-400 hover:text-white transition-opacity"
                          >
                            {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                          </button>
                        </div>
                      </td>
                    )}

                    {colSet.has('symbol') && (
                      <td className={`${rowPy} px-3 text-[13px] font-semibold text-slate-300 font-mono-tabular`}>
                        {coin.code}
                      </td>
                    )}

                    {colSet.has('price') && (
                      <td className={`${rowPy} px-3 text-right text-[13px] font-medium text-slate-100 font-mono-tabular whitespace-nowrap`}>
                        {formatQuotePrice(coin.rate, quoteCurrency)}
                      </td>
                    )}

                    {colSet.has('cap') && (
                      <td className={`${rowPy} px-3 text-right text-[13px] text-slate-200 font-mono-tabular whitespace-nowrap`}>
                        {formatCompactUsd(coin.cap, quoteCurrency)}
                      </td>
                    )}

                    {colSet.has('volume') && (
                      <td className={`${rowPy} px-3 text-right text-[13px] text-slate-200 font-mono-tabular whitespace-nowrap`}>
                        {formatCompactUsd(coin.volume, quoteCurrency)}
                      </td>
                    )}

                    {colSet.has('liquidity') && (
                      <td className={`${rowPy} px-3 text-right text-[13px] text-slate-200 font-mono-tabular whitespace-nowrap`}>
                        {formatCompactUsd(
                          liquidityMap[coin.code] !== undefined
                            ? liquidityMap[coin.code]
                            : liquidityMap[coin.code.toUpperCase()] !== undefined
                              ? liquidityMap[coin.code.toUpperCase()]
                              : coin.liquidity,
                          quoteCurrency
                        )}
                      </td>
                    )}

                    {colSet.has('ath') && (
                      <td className={`${rowPy} px-3 text-right text-[13px] text-slate-200 font-mono-tabular whitespace-nowrap`}>
                        {formatPrice(coin.allTimeHighUSD)}
                      </td>
                    )}

                    {colSet.has('delta1h') && (
                      <td className={`${rowPy} px-3 text-right whitespace-nowrap`}>
                        <DeltaCell value={coin.delta.hour} />
                      </td>
                    )}

                    {colSet.has('delta24h') && (
                      <td className={`${rowPy} px-3 text-right whitespace-nowrap`}>
                        <DeltaCell value={coin.delta.day} />
                      </td>
                    )}

                    {colSet.has('delta7d') && (
                      <td className={`${rowPy} px-3 text-right whitespace-nowrap`}>
                        <DeltaCell value={coin.delta.week} />
                      </td>
                    )}

                    {colSet.has('sparkline') && (
                      <td className={`${rowPy} pl-3 pr-4 text-right`}>
                        <MiniSparkline points={sparklines[coin.code] ?? sparklines[coin.code.toUpperCase()]} />
                      </td>
                    )}
                  </tr>

                  {isExpanded && (
                    <tr key={`${coin.code}-expanded`} className="bg-[#16161b]/80">
                      <td colSpan={activeColSpan} className="px-6 py-3">
                        <div className="flex flex-wrap items-center justify-between gap-4 text-xs">
                          <div className="flex flex-wrap items-center gap-6 text-slate-300">
                            <span>
                              Category: <strong className="text-slate-100">{coin.mappedCategory}</strong>
                            </span>
                            <span>
                              Circulating:{' '}
                              <strong className="font-mono-tabular text-slate-100">
                                {formatSupply(coin.circulatingSupply, coin.code)}
                              </strong>
                            </span>
                            <span>
                              Max Supply:{' '}
                              <strong className="font-mono-tabular text-slate-100">
                                {formatSupply(coin.maxSupply, coin.code)}
                              </strong>
                            </span>
                            <span>
                              Exchanges / Markets:{' '}
                              <strong className="font-mono-tabular text-slate-100">
                                {coin.exchanges ?? 'N/A'} / {coin.markets ?? 'N/A'}
                              </strong>
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => onSelectCoin(coin)}
                            className="px-3 py-1.5 rounded-md bg-[#3fd2b6]/15 text-[#3fd2b6] hover:bg-[#3fd2b6]/25 font-medium transition-colors"
                          >
                            Open Full Details &amp; Chart
                          </button>
                        </div>
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}

            {useVirtual && virtualRange.bottomPad > 0 && (
              <tr aria-hidden="true">
                <td colSpan={activeColSpan} style={{ height: `${virtualRange.bottomPad}px`, padding: 0 }} />
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination & Virtual Scroll Footer */}
      <div className="px-4 py-3 border-t border-white/[0.06] flex flex-wrap items-center justify-between gap-3 text-xs text-slate-400">
        <div className="flex items-center gap-3">
          <span>
            Showing <strong className="text-slate-200 font-mono-tabular">{(safePage - 1) * pageSize + 1}</strong>–
            <strong className="text-slate-200 font-mono-tabular">
              {Math.min(safePage * pageSize, coins.length)}
            </strong>{' '}
            of <strong className="text-slate-200 font-mono-tabular">{coins.length}</strong>
          </span>
          <label className="flex items-center gap-1.5">
            <span>Rows</span>
            <select
              aria-label="Rows per page"
              value={pageSize}
              onChange={(e) => onPageSizeChange(Number(e.target.value))}
              className="glass-control rounded-md px-2 py-1 text-slate-200 text-xs font-mono-tabular focus:outline-none focus:ring-1 focus:ring-[#3fd2b6]"
            >
              <option value={25} className="bg-[#16161b]">25</option>
              <option value={50} className="bg-[#16161b]">50</option>
              <option value={100} className="bg-[#16161b]">100 (Virtual)</option>
              <option value={250} className="bg-[#16161b]">250 (Virtual)</option>
            </select>
          </label>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={safePage <= 1}
            onClick={() => onPageChange(safePage - 1)}
            className="min-h-[34px] px-2.5 rounded-md glass-control text-slate-200 disabled:opacity-40 disabled:pointer-events-none flex items-center gap-1"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
            <span>Prev</span>
          </button>
          <span className="px-2.5 font-mono-tabular text-slate-300">
            {safePage} / {totalPages}
          </span>
          <button
            type="button"
            disabled={safePage >= totalPages}
            onClick={() => onPageChange(safePage + 1)}
            className="min-h-[34px] px-2.5 rounded-md glass-control text-slate-200 disabled:opacity-40 disabled:pointer-events-none flex items-center gap-1"
          >
            <span>Next</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
