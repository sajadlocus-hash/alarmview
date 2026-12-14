import {
  ArrowDown,
  ArrowUp,
  Bell,
  Bookmark,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  FolderPlus,
  MoreHorizontal,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import type {
  AppLanguage,
  AppTheme,
  ChartInterval,
  MarketTicker,
  PriceAlarm,
  WatchlistAsset,
  WatchlistCollection,
  WatchlistFlagColor,
} from '../../shared/types';
import { formatPrice, getPricePrecision } from '../lib/format';
import { getTranslations } from '../lib/i18n';
import { buildScopedStorageKey } from '../lib/scopedStorage';
import CoinBadge from './CoinBadge';
import WatchlistAnalysisChart from './WatchlistAnalysisChart';

const FLAG_COLORS: Array<{
  id: WatchlistFlagColor;
  labelFa: string;
  labelEn: string;
  hex: string;
  dotClass: string;
}> = [
  {
    id: 'red',
    labelFa: 'قرمز',
    labelEn: 'Red',
    hex: '#F23645',
    dotClass: 'bg-[#F23645]',
  },
  {
    id: 'green',
    labelFa: 'سبز',
    labelEn: 'Green',
    hex: '#089981',
    dotClass: 'bg-[#089981]',
  },
  {
    id: 'blue',
    labelFa: 'آبی',
    labelEn: 'Blue',
    hex: '#2962FF',
    dotClass: 'bg-[#2962FF]',
  },
  {
    id: 'orange',
    labelFa: 'نارنجی',
    labelEn: 'Orange',
    hex: '#F59E0B',
    dotClass: 'bg-[#F59E0B]',
  },
  {
    id: 'purple',
    labelFa: 'بنفش',
    labelEn: 'Purple',
    hex: '#A855F7',
    dotClass: 'bg-[#A855F7]',
  },
  {
    id: 'cyan',
    labelFa: 'فیروزه‌ای',
    labelEn: 'Cyan',
    hex: '#06B6D4',
    dotClass: 'bg-[#06B6D4]',
  },
];

const PANEL_WIDTH_KEY = 'alarmview_watchlist_panel_width';
const PANEL_COLLAPSED_KEY = 'alarmview_watchlist_panel_collapsed';
const DEFAULT_PANEL_WIDTH = 340;
const MIN_PANEL_WIDTH = 260;
const MAX_PANEL_WIDTH = 580;

type SortField = 'symbol' | 'last' | 'chg' | 'chgPct' | null;
type SortDirection = 'asc' | 'desc';

interface WatchlistAnalysisViewProps {
  watchlists: WatchlistCollection[];
  activeWatchlistId: string;
  tickers: MarketTicker[];
  alarms: PriceAlarm[];
  selectedSymbol: string;
  lang: AppLanguage;
  theme: AppTheme;
  userScopeKey?: string;
  authHeaders: (extra?: Record<string, string>) => Record<string, string>;
  onSelectSymbol: (symbol: string) => void;
  onAddSymbol: (symbol: string) => Promise<{ ok: boolean; error?: string }>;
  onRemoveSymbol: (symbol: string) => Promise<void>;
  onSwitchWatchlist: (id: string) => Promise<void>;
  onCreateWatchlist: (
    name: string,
    copyFromCurrent: boolean,
  ) => Promise<boolean>;
  onRenameWatchlist: (id: string, name: string) => Promise<boolean>;
  onDeleteWatchlist: (id: string) => Promise<void>;
  onSetFlag: (
    symbol: string,
    color: WatchlistFlagColor | null,
  ) => Promise<void>;
}

function formatAbsoluteChange(price: number, changePct: number): {
  absChg: number;
  formatted: string;
} {
  const factor = 1 + changePct / 100;
  const prev = factor > 0 ? price / factor : price;
  const absChg = price - prev;
  const { precision } = getPricePrecision(price);
  const sign = absChg >= 0 ? '+' : '-';
  const mag = Math.abs(absChg).toLocaleString('en-US', {
    minimumFractionDigits: precision,
    maximumFractionDigits: precision,
  });
  return { absChg, formatted: `${sign}${mag}` };
}

function WatchlistAnalysisView({
  watchlists,
  activeWatchlistId,
  tickers,
  alarms,
  selectedSymbol,
  lang,
  theme,
  userScopeKey,
  authHeaders,
  onSelectSymbol,
  onAddSymbol,
  onRemoveSymbol,
  onSwitchWatchlist,
  onCreateWatchlist,
  onRenameWatchlist,
  onDeleteWatchlist,
  onSetFlag,
}: WatchlistAnalysisViewProps) {
  const t = getTranslations(lang);
  const wa = t.watchlistAnalysis;

  const activeCollection = useMemo(
    () => watchlists.find((w) => w.id === activeWatchlistId) ?? watchlists[0],
    [watchlists, activeWatchlistId],
  );
  const assets = useMemo(
    () => activeCollection?.assets ?? [],
    [activeCollection],
  );
  const flags = useMemo(
    () => activeCollection?.flags ?? {},
    [activeCollection],
  );
  const watchlistSymbols = useMemo(
    () => new Set(assets.map((a) => a.symbol)),
    [assets],
  );

  // Selected coin in Watchlist view (supports temporary ad-hoc coin opened from Symbol Search or Alerts)
  const [focusedSymbol, setFocusedSymbol] = useState<string>(() => {
    if (assets.some((a) => a.symbol === selectedSymbol)) return selectedSymbol;
    return assets[0]?.symbol ?? selectedSymbol;
  });
  const [adHocAsset, setAdHocAsset] = useState<WatchlistAsset | null>(null);

  useEffect(() => {
    if (adHocAsset && adHocAsset.symbol === focusedSymbol) {
      if (assets.some((a) => a.symbol === adHocAsset.symbol)) {
        setAdHocAsset(null);
      }
      return;
    }
    if (assets.length === 0) return;
    if (!assets.some((a) => a.symbol === focusedSymbol)) {
      const next = assets.some((a) => a.symbol === selectedSymbol)
        ? selectedSymbol
        : assets[0].symbol;
      setFocusedSymbol(next);
    }
  }, [adHocAsset, assets, focusedSymbol, selectedSymbol]);

  // Independent chart timeframe for Watchlist section
  const [chartInterval, setChartInterval] = useState<ChartInterval>('4h');

  // Resizable & Collapsible right Watchlist Panel state (TradingView split divider)
  const panelWidthStorageKey = buildScopedStorageKey(
    PANEL_WIDTH_KEY,
    userScopeKey,
  );
  const panelCollapsedStorageKey = buildScopedStorageKey(
    PANEL_COLLAPSED_KEY,
    userScopeKey,
  );

  const [watchlistWidth, setWatchlistWidth] = useState<number>(() => {
    try {
      const stored = Number(window.localStorage.getItem(panelWidthStorageKey));
      if (
        Number.isFinite(stored) &&
        stored >= MIN_PANEL_WIDTH &&
        stored <= MAX_PANEL_WIDTH
      ) {
        return Math.round(stored);
      }
    } catch {
      // Ignore
    }
    return DEFAULT_PANEL_WIDTH;
  });
  const [watchlistCollapsed, setWatchlistCollapsed] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(panelCollapsedStorageKey) === '1';
    } catch {
      return false;
    }
  });
  const [isDesktop, setIsDesktop] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true,
  );
  const [isResizing, setIsResizing] = useState<boolean>(false);
  const resizeStartXRef = useRef<number>(0);
  const resizeStartWidthRef = useRef<number>(watchlistWidth);
  const latestWidthRef = useRef<number>(watchlistWidth);
  latestWidthRef.current = watchlistWidth;

  useEffect(() => {
    const onResize = () => setIsDesktop(window.innerWidth >= 1024);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        panelCollapsedStorageKey,
        watchlistCollapsed ? '1' : '0',
      );
    } catch {
      // Ignore
    }
  }, [panelCollapsedStorageKey, watchlistCollapsed]);

  const handleStartResize = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      e.preventDefault();
      resizeStartXRef.current = e.clientX;
      resizeStartWidthRef.current = latestWidthRef.current;
      setIsResizing(true);
    },
    [],
  );

  useEffect(() => {
    if (!isResizing) return;
    const prevCursor = document.body.style.cursor;
    const prevUserSelect = document.body.style.userSelect;
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';

    const onPointerMove = (e: PointerEvent) => {
      const dx = resizeStartXRef.current - e.clientX;
      const next = Math.max(
        MIN_PANEL_WIDTH,
        Math.min(MAX_PANEL_WIDTH, Math.round(resizeStartWidthRef.current + dx)),
      );
      setWatchlistWidth(next);
    };
    const onPointerUp = () => {
      setIsResizing(false);
      try {
        window.localStorage.setItem(
          panelWidthStorageKey,
          String(latestWidthRef.current),
        );
      } catch {
        // Ignore
      }
    };
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    return () => {
      document.body.style.cursor = prevCursor;
      document.body.style.userSelect = prevUserSelect;
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
    };
  }, [isResizing, panelWidthStorageKey]);

  // Watchlist panel controls
  const [addingOpen, setAddingOpen] = useState(false);
  const [addTickerInput, setAddTickerInput] = useState('');
  const [addingCoin, setAddingCoin] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);

  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [flagFilter, setFlagFilter] = useState<WatchlistFlagColor | 'all'>(
    'all',
  );

  const [sortField, setSortField] = useState<SortField>(null);
  const [sortDir, setSortDir] = useState<SortDirection>('desc');

  const [listMenuOpen, setListMenuOpen] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [creatingList, setCreatingList] = useState(false);
  const [newListName, setNewListName] = useState('');
  const [copyCurrentOnCreate, setCopyCurrentOnCreate] = useState(false);
  const [renamingList, setRenamingList] = useState(false);
  const [renameValue, setRenameValue] = useState('');
  const [flagPickerSymbol, setFlagPickerSymbol] = useState<string | null>(null);

  const listMenuRef = useRef<HTMLDivElement | null>(null);
  const moreMenuRef = useRef<HTMLDivElement | null>(null);
  const flagPickerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onPointerDown = (e: PointerEvent) => {
      if (
        listMenuRef.current &&
        !listMenuRef.current.contains(e.target as Node)
      ) {
        setListMenuOpen(false);
      }
      if (
        moreMenuRef.current &&
        !moreMenuRef.current.contains(e.target as Node)
      ) {
        setMoreMenuOpen(false);
      }
      if (
        flagPickerRef.current &&
        !flagPickerRef.current.contains(e.target as Node)
      ) {
        setFlagPickerSymbol(null);
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    return () => window.removeEventListener('pointerdown', onPointerDown);
  }, []);

  const tickerMap = useMemo(() => {
    const map = new Map<string, MarketTicker>();
    for (const tk of tickers) map.set(tk.symbol, tk);
    return map;
  }, [tickers]);

  const activeAlarmCountBySymbol = useMemo(() => {
    const counts = new Map<string, number>();
    for (const al of alarms) {
      if (al.status === 'active') {
        counts.set(al.symbol, (counts.get(al.symbol) ?? 0) + 1);
      }
    }
    return counts;
  }, [alarms]);

  const filteredAssets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = assets.filter((asset) => {
      const flag = flags[asset.symbol];
      if (flagFilter !== 'all' && flag !== flagFilter) return false;
      if (!q) return true;
      return (
        asset.symbol.toLowerCase().includes(q) ||
        asset.baseAsset.toLowerCase().includes(q) ||
        asset.nameEn.toLowerCase().includes(q) ||
        asset.nameFa.includes(q)
      );
    });

    if (!sortField) return filtered;

    return [...filtered].sort((a, b) => {
      const tkA = tickerMap.get(a.symbol);
      const tkB = tickerMap.get(b.symbol);
      let cmp = 0;
      if (sortField === 'symbol') {
        cmp = a.symbol.localeCompare(b.symbol);
      } else if (sortField === 'last') {
        cmp = (tkA?.price ?? -Infinity) - (tkB?.price ?? -Infinity);
      } else if (sortField === 'chgPct') {
        cmp = (tkA?.change24h ?? -Infinity) - (tkB?.change24h ?? -Infinity);
      } else if (sortField === 'chg') {
        const chgA = tkA
          ? formatAbsoluteChange(tkA.price, tkA.change24h).absChg
          : -Infinity;
        const chgB = tkB
          ? formatAbsoluteChange(tkB.price, tkB.change24h).absChg
          : -Infinity;
        cmp = chgA - chgB;
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });
  }, [assets, flagFilter, flags, searchQuery, sortDir, sortField, tickerMap]);

  const focusedAsset = useMemo(() => {
    const saved = assets.find((a) => a.symbol === focusedSymbol);
    if (saved) return saved;
    if (adHocAsset && adHocAsset.symbol === focusedSymbol) return adHocAsset;
    if (assets.length > 0) return assets[0];
    return adHocAsset ?? null;
  }, [adHocAsset, assets, focusedSymbol]);

  const focusedTicker = focusedAsset
    ? tickerMap.get(focusedAsset.symbol)
    : undefined;

  const handleSelectCoin = useCallback(
    (symbol: string) => {
      setAdHocAsset(null);
      setFocusedSymbol(symbol);
      onSelectSymbol(symbol);
    },
    [onSelectSymbol],
  );

  const handleSelectCoinFromChart = useCallback(
    (nextAsset: WatchlistAsset) => {
      const existing = assets.find((a) => a.symbol === nextAsset.symbol);
      if (existing) {
        setAdHocAsset(null);
        setFocusedSymbol(existing.symbol);
        onSelectSymbol(existing.symbol);
      } else {
        setAdHocAsset(nextAsset);
        setFocusedSymbol(nextAsset.symbol);
      }
    },
    [assets, onSelectSymbol],
  );

  const handleToggleSort = (field: Exclude<SortField, null>) => {
    if (sortField !== field) {
      setSortField(field);
      setSortDir(field === 'symbol' ? 'asc' : 'desc');
    } else if (sortDir === (field === 'symbol' ? 'asc' : 'desc')) {
      setSortDir(field === 'symbol' ? 'desc' : 'asc');
    } else {
      setSortField(null);
    }
  };

  const handleAddCoinSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const raw = addTickerInput.trim();
    if (!raw) return;
    setAddingCoin(true);
    setAddError(null);
    const result = await onAddSymbol(raw);
    setAddingCoin(false);
    if (!result.ok) {
      setAddError(result.error ?? t.watchlist.notFound);
      return;
    }
    const cleanSym = raw
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .replace(/(USDT|USD|PERP|USDC)$/, '');
    const fullSym = `${cleanSym}USDT`;
    setAddTickerInput('');
    handleSelectCoin(fullSym);
  };

  const handleCreateListSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const name = newListName.trim();
    if (!name) return;
    const ok = await onCreateWatchlist(name, copyCurrentOnCreate);
    if (ok) {
      setNewListName('');
      setCopyCurrentOnCreate(false);
      setCreatingList(false);
      setFlagFilter('all');
    }
  };

  const handleRenameSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeCollection || !renameValue.trim()) return;
    const ok = await onRenameWatchlist(activeCollection.id, renameValue.trim());
    if (ok) {
      setRenamingList(false);
    }
  };

  const formatListDisplayName = (col: WatchlistCollection) => {
    if (col.id === 'default' && col.name === 'واچ‌لیست اصلی' && lang === 'en') {
      return 'Main Watchlist';
    }
    if (col.id === 'default' && col.name === 'Main Watchlist' && lang === 'fa') {
      return 'واچ‌لیست اصلی';
    }
    return col.name;
  };

  const renderSortIcon = (field: Exclude<SortField, null>) => {
    if (sortField !== field) return null;
    return sortDir === 'asc' ? (
      <ArrowUp className="w-2.5 h-2.5 text-[#2962FF]" />
    ) : (
      <ArrowDown className="w-2.5 h-2.5 text-[#2962FF]" />
    );
  };

  return (
    <div
      dir="ltr"
      className="flex-1 w-full max-w-full flex flex-col lg:flex-row min-h-[calc(100dvh-2.75rem)] relative"
    >
      {/* 1. Left Dedicated Live Chart + Top Bar + Pinnable Drawing Tools */}
      <div className="flex-1 min-w-0 flex flex-col relative">
        <WatchlistAnalysisChart
          asset={focusedAsset}
          ticker={focusedTicker}
          tickers={tickers}
          alarms={alarms}
          watchlistSymbols={watchlistSymbols}
          interval={chartInterval}
          lang={lang}
          theme={theme}
          userScopeKey={userScopeKey}
          authHeaders={authHeaders}
          onSelectInterval={setChartInterval}
          onSelectCoinFromChart={handleSelectCoinFromChart}
          onAddSymbol={onAddSymbol}
        />

        {/* Floating Expand Watchlist Button when collapsed on desktop */}
        {watchlistCollapsed && (
          <button
            type="button"
            onClick={() => setWatchlistCollapsed(false)}
            title={wa.expandWatchlistTooltip}
            className="hidden lg:flex items-center justify-center absolute top-1/2 -translate-y-1/2 right-0 z-30 w-5 h-11 rounded-l-full bg-white dark:bg-[#141418] border border-r-0 border-slate-200/90 dark:border-white/[0.1] text-slate-600 dark:text-zinc-300 hover:text-indigo-500 hover:w-6 shadow-xl transition-all cursor-pointer"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* Resizable Split Divider & Collapse Toggle (Desktop lg+, visible when Watchlist expanded) */}
      {!watchlistCollapsed && (
        <div
          onPointerDown={handleStartResize}
          onDoubleClick={() => {
            setWatchlistWidth(DEFAULT_PANEL_WIDTH);
            try {
              window.localStorage.setItem(
                panelWidthStorageKey,
                String(DEFAULT_PANEL_WIDTH),
              );
            } catch {
              // Ignore
            }
          }}
          title={wa.resizeDividerTooltip}
          className={`hidden lg:flex relative w-[4px] shrink-0 cursor-col-resize items-center justify-center select-none transition-colors z-20 ${
            isResizing
              ? 'bg-indigo-500'
              : 'bg-slate-200/90 dark:bg-white/[0.08] hover:bg-indigo-500/70'
          }`}
        >
          {/* TradingView-style Collapse Pill Toggle Button on Divider Edge */}
          <button
            type="button"
            onPointerDown={(ev) => ev.stopPropagation()}
            onClick={(ev) => {
              ev.stopPropagation();
              setWatchlistCollapsed(true);
            }}
            title={wa.collapseWatchlistTooltip}
            className="absolute left-0 -translate-x-full top-1/2 -translate-y-1/2 w-[18px] h-9 rounded-l-full bg-white dark:bg-[#17171B] border border-r-0 border-slate-200/90 dark:border-white/[0.1] text-slate-500 dark:text-[#8E8E93] hover:text-slate-900 dark:hover:text-white hover:bg-slate-50 dark:hover:bg-[#222227] flex items-center justify-center shadow-lg cursor-pointer"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* 2. Right TradingView-Style Saved Coins Watchlist Table */}
      {(!watchlistCollapsed || !isDesktop) && (
        <aside
          dir={lang === 'fa' ? 'rtl' : 'ltr'}
          style={isDesktop ? { width: `${watchlistWidth}px` } : undefined}
          className="w-full lg:shrink-0 flex flex-col bg-white dark:bg-[#000000] border-t lg:border-t-0 border-slate-200/90 dark:border-white/[0.08] lg:max-h-[calc(100dvh-2.75rem)]"
        >
          {/* Compact Obsidian Watchlist Header */}
          <div className="h-10 px-2.5 border-b border-slate-200/90 dark:border-white/[0.08] flex items-center justify-between gap-1.5 shrink-0">
            {renamingList && activeCollection ? (
              <form
                onSubmit={handleRenameSubmit}
                className="flex-1 flex items-center gap-1"
              >
                <input
                  type="text"
                  value={renameValue}
                  onChange={(e) => setRenameValue(e.target.value)}
                  maxLength={40}
                  autoFocus
                  className="flex-1 min-w-0 h-7 px-3 text-xs rounded-full bg-slate-50 dark:bg-[#141418] border border-indigo-500 text-slate-900 dark:text-white focus:outline-none"
                />
                <button
                  type="submit"
                  title={t.watchlist.saveNameTooltip}
                  className="h-7 w-7 shrink-0 inline-flex items-center justify-center rounded-full bg-indigo-500 text-white cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setRenamingList(false)}
                  className="h-7 w-7 shrink-0 inline-flex items-center justify-center rounded-full border border-slate-200/90 dark:border-white/[0.08] bg-slate-100/90 dark:bg-[#17171B] text-slate-500 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </form>
            ) : (
              <>
                {/* Watchlist Selector Dropdown */}
                <div className="relative min-w-0" ref={listMenuRef}>
                  <button
                    type="button"
                    onClick={() => setListMenuOpen((prev) => !prev)}
                    className="h-7 px-2.5 inline-flex items-center gap-1.5 rounded-full text-xs font-semibold text-slate-900 dark:text-[#F4F4F5] bg-slate-100/90 hover:bg-slate-200/80 dark:bg-[#141418] dark:hover:bg-[#1E1E26] border border-slate-200/90 dark:border-white/[0.08] transition-colors cursor-pointer"
                  >
                    <span className="truncate max-w-[140px]">
                      {activeCollection
                        ? formatListDisplayName(activeCollection)
                        : t.watchlist.title}
                    </span>
                    <ChevronDown className="w-3.5 h-3.5 text-slate-400 dark:text-[#8E8E93] shrink-0" />
                  </button>

                  {listMenuOpen && (
                    <div className="absolute top-full mt-1.5 start-0 w-56 z-40 rounded-2xl bg-white dark:bg-[#141418] border border-slate-200/90 dark:border-white/[0.08] shadow-2xl p-1.5 flex flex-col gap-0.5">
                      {watchlists.map((wl) => {
                        const isActive = wl.id === activeCollection?.id;
                        return (
                          <div
                            key={wl.id}
                            className={`flex items-center justify-between gap-1 rounded-xl px-2.5 py-1.5 text-xs ${
                              isActive
                                ? 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 font-semibold'
                                : 'text-slate-700 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-[#1E1E26]'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => {
                                setListMenuOpen(false);
                                setFlagFilter('all');
                                void onSwitchWatchlist(wl.id);
                              }}
                              className="flex-1 text-start truncate cursor-pointer"
                            >
                              {formatListDisplayName(wl)}
                            </button>
                            <span className="font-mono-num text-[10px] text-slate-400 dark:text-[#8E8E93]">
                              {wl.assets.length}
                            </span>
                            {watchlists.length > 1 && (
                              <button
                                type="button"
                                onClick={(ev) => {
                                  ev.stopPropagation();
                                  setListMenuOpen(false);
                                  void onDeleteWatchlist(wl.id);
                                }}
                                title={t.watchlist.deleteWatchlistTooltip}
                                className="p-1 rounded-full text-slate-400 hover:text-rose-500 cursor-pointer"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Compact Right Circular Icon Actions: +, Search/Filter, More (...) */}
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setAddingOpen((prev) => !prev);
                      setAddError(null);
                    }}
                    title={t.watchlist.addBtn}
                    className={`h-7 w-7 inline-flex items-center justify-center rounded-full border transition-all cursor-pointer ${
                      addingOpen
                        ? 'bg-indigo-500 border-indigo-500 text-white shadow-[0_0_12px_rgba(99,102,241,0.3)]'
                        : 'border-slate-200/90 dark:border-white/[0.08] bg-slate-100/90 dark:bg-[#17171B] text-slate-600 dark:text-zinc-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/80 dark:hover:bg-[#222227]'
                    }`}
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>

                  <button
                    type="button"
                    onClick={() => setSearchOpen((prev) => !prev)}
                    title={t.watchlist.searchPlaceholder}
                    className={`h-7 w-7 inline-flex items-center justify-center rounded-full border transition-all cursor-pointer ${
                      searchOpen || searchQuery || flagFilter !== 'all'
                        ? 'border-indigo-500/80 bg-indigo-500/15 text-indigo-600 dark:text-indigo-300'
                        : 'border-slate-200/90 dark:border-white/[0.08] bg-slate-100/90 dark:bg-[#17171B] text-slate-600 dark:text-zinc-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/80 dark:hover:bg-[#222227]'
                    }`}
                  >
                    <Search className="w-3.5 h-3.5" />
                  </button>

                  <div className="relative" ref={moreMenuRef}>
                    <button
                      type="button"
                      onClick={() => setMoreMenuOpen((prev) => !prev)}
                      className="h-7 w-7 inline-flex items-center justify-center rounded-full border border-slate-200/90 dark:border-white/[0.08] bg-slate-100/90 dark:bg-[#17171B] text-slate-600 dark:text-zinc-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/80 dark:hover:bg-[#222227] transition-all cursor-pointer"
                    >
                      <MoreHorizontal className="w-3.5 h-3.5" />
                    </button>

                    {moreMenuOpen && (
                      <div className="absolute top-full mt-1.5 end-0 w-44 z-40 rounded-2xl bg-white dark:bg-[#141418] border border-slate-200/90 dark:border-white/[0.08] shadow-2xl p-1 flex flex-col gap-0.5 text-xs">
                        <button
                          type="button"
                          onClick={() => {
                            setMoreMenuOpen(false);
                            setCreatingList((prev) => !prev);
                          }}
                          className="px-2.5 py-1.5 rounded-xl flex items-center gap-2 text-slate-700 dark:text-zinc-200 hover:bg-slate-100 dark:hover:bg-[#1E1E26] cursor-pointer"
                        >
                          <FolderPlus className="w-3.5 h-3.5 text-indigo-500 dark:text-[#E6C884]" />
                          <span>{t.watchlist.newWatchlistTooltip}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setMoreMenuOpen(false);
                            if (!activeCollection) return;
                            setRenameValue(
                              formatListDisplayName(activeCollection),
                            );
                            setRenamingList(true);
                          }}
                          className="px-2.5 py-1.5 rounded-xl flex items-center gap-2 text-slate-700 dark:text-zinc-200 hover:bg-slate-100 dark:hover:bg-[#1E1E26] cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5 text-slate-400 dark:text-[#8E8E93]" />
                          <span>{t.watchlist.renameWatchlistTooltip}</span>
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Collapsible Create Watchlist Form */}
          {creatingList && (
            <form
              onSubmit={handleCreateListSubmit}
              className="p-2.5 border-b border-slate-200/90 dark:border-white/[0.08] bg-slate-50/90 dark:bg-[#141418] flex flex-col gap-2"
            >
              <input
                type="text"
                value={newListName}
                onChange={(e) => setNewListName(e.target.value)}
                maxLength={40}
                autoFocus
                placeholder={t.watchlist.watchlistNamePlaceholder}
                className="h-8 px-3 text-xs rounded-full bg-white dark:bg-[#000000] border border-slate-200/90 dark:border-white/[0.08] text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500"
              />
              <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-600 dark:text-[#8E8E93] cursor-pointer px-1">
                <input
                  type="checkbox"
                  checked={copyCurrentOnCreate}
                  onChange={(e) => setCopyCurrentOnCreate(e.target.checked)}
                  className="accent-indigo-500"
                />
                <span>{t.watchlist.copyCurrentLabel}</span>
              </label>
              <div className="flex items-center gap-1.5">
                <button
                  type="submit"
                  disabled={!newListName.trim()}
                  className="flex-1 h-7 rounded-full bg-indigo-500 hover:bg-indigo-400 text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
                >
                  {t.watchlist.createBtn}
                </button>
                <button
                  type="button"
                  onClick={() => setCreatingList(false)}
                  className="h-7 px-3 rounded-full border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#17171B] text-xs text-slate-500 dark:text-zinc-300 cursor-pointer"
                >
                  {t.watchlist.cancelBtn}
                </button>
              </div>
            </form>
          )}

          {/* Collapsible Quick Add Coin Bar */}
          {addingOpen && (
            <div className="p-2 border-b border-slate-200/90 dark:border-white/[0.08] bg-slate-50/80 dark:bg-[#141418] flex flex-col gap-1.5">
              <form
                onSubmit={handleAddCoinSubmit}
                className="flex items-center gap-1.5"
              >
                <input
                  type="text"
                  autoFocus
                  value={addTickerInput}
                  onChange={(e) => {
                    setAddTickerInput(e.target.value);
                    if (addError) setAddError(null);
                  }}
                  placeholder={wa.addCoinPlaceholder}
                  className="flex-1 min-w-0 h-7.5 px-3 rounded-full text-xs bg-white dark:bg-[#000000] border border-slate-200/90 dark:border-white/[0.08] text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500"
                />
                <button
                  type="submit"
                  disabled={addingCoin || !addTickerInput.trim()}
                  className="h-7.5 px-3 shrink-0 inline-flex items-center gap-1 rounded-full bg-indigo-500 hover:bg-indigo-400 disabled:opacity-50 text-white text-xs font-semibold shadow-[0_0_12px_rgba(99,102,241,0.28)] cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                  <span>{t.watchlist.addBtn}</span>
                </button>
              </form>
              {addError && (
                <div className="text-[11px] text-rose-500 flex items-center justify-between gap-1 px-1">
                  <span className="truncate">{addError}</span>
                  <button
                    type="button"
                    onClick={() => setAddError(null)}
                    className="cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Collapsible Search & Flag Filter Strip */}
          {searchOpen && (
            <div className="p-2 border-b border-slate-200/90 dark:border-white/[0.08] bg-slate-50/80 dark:bg-[#141418] flex flex-col gap-1.5">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 dark:text-[#8E8E93] absolute top-1/2 -translate-y-1/2 start-2.5 pointer-events-none" />
                <input
                  type="text"
                  autoFocus
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={t.watchlist.searchPlaceholder}
                  className="w-full h-7.5 ps-8 pe-6 rounded-full text-xs bg-white dark:bg-[#000000] border border-slate-200/90 dark:border-white/[0.08] text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="absolute top-1/2 -translate-y-1/2 end-2 text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>

              <div className="flex items-center justify-between gap-1">
                <div className="inline-flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setFlagFilter('all')}
                    className={`h-5 px-2 text-[10px] rounded-full border cursor-pointer transition-all ${
                      flagFilter === 'all'
                        ? 'border-indigo-500/80 bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 font-semibold'
                        : 'border-slate-200/90 dark:border-white/[0.08] text-slate-500 dark:text-[#8E8E93]'
                    }`}
                  >
                    {t.watchlist.flagAll}
                  </button>
                  {FLAG_COLORS.map((fc) => (
                    <button
                      key={fc.id}
                      type="button"
                      title={lang === 'en' ? fc.labelEn : fc.labelFa}
                      onClick={() =>
                        setFlagFilter((prev) =>
                          prev === fc.id ? 'all' : fc.id,
                        )
                      }
                      className={`w-4 h-4 rounded-full inline-flex items-center justify-center cursor-pointer ${
                        flagFilter === fc.id
                          ? 'ring-2 ring-offset-1 ring-indigo-500 dark:ring-offset-[#141418] scale-110'
                          : 'opacity-75 hover:opacity-100'
                      }`}
                    >
                      <span className={`w-2 h-2 rounded-full ${fc.dotClass}`} />
                    </button>
                  ))}
                </div>
                <span className="font-mono-num text-[10px] text-slate-400 dark:text-[#8E8E93]">
                  {filteredAssets.length}
                </span>
              </div>
            </div>
          )}

          {/* TradingView 4-Column Sortable Table Header (Symbol | Last | Chg | Chg%) */}
          <div
            dir="ltr"
            className="grid grid-cols-[minmax(0,1.42fr)_minmax(0,0.86fr)_minmax(0,0.82fr)_minmax(0,0.68fr)] items-center px-2.5 py-1.5 border-b border-slate-200/90 dark:border-white/[0.08] text-[11px] font-medium text-slate-500 dark:text-[#8E8E93] select-none shrink-0"
          >
            <button
              type="button"
              onClick={() => handleToggleSort('symbol')}
              className="flex items-center gap-1 text-left hover:text-slate-900 dark:hover:text-white cursor-pointer pl-3"
            >
              <span>{wa.colSymbol}</span>
              {renderSortIcon('symbol')}
            </button>
            <button
              type="button"
              onClick={() => handleToggleSort('last')}
              className="flex items-center justify-end gap-1 hover:text-slate-900 dark:hover:text-white cursor-pointer"
            >
              {renderSortIcon('last')}
              <span>{wa.colLast}</span>
            </button>
            <button
              type="button"
              onClick={() => handleToggleSort('chg')}
              className="flex items-center justify-end gap-1 hover:text-slate-900 dark:hover:text-white cursor-pointer"
            >
              {renderSortIcon('chg')}
              <span>{wa.colChg}</span>
            </button>
            <button
              type="button"
              onClick={() => handleToggleSort('chgPct')}
              className="flex items-center justify-end gap-1 hover:text-slate-900 dark:hover:text-white cursor-pointer"
            >
              {renderSortIcon('chgPct')}
              <span>{wa.colChgPct}</span>
            </button>
          </div>

          {/* Scrollable Dense TradingView Watchlist Rows */}
          <div
            dir="ltr"
            className="flex-1 overflow-y-auto max-h-[340px] lg:max-h-none p-1 flex flex-col gap-[1px]"
          >
            {assets.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500 dark:text-[#8E8E93]">
                {wa.emptyCoinsHint}
              </div>
            ) : filteredAssets.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500 dark:text-[#8E8E93]">
                {wa.emptyFilterTitle}
              </div>
            ) : (
              filteredAssets.map((asset, idx) => {
                const tk = tickerMap.get(asset.symbol);
                const flag = flags[asset.symbol];
                const flagObj = flag
                  ? FLAG_COLORS.find((f) => f.id === flag)
                  : undefined;
                const isSelected = focusedAsset?.symbol === asset.symbol;
                const alarmCount =
                  activeAlarmCountBySymbol.get(asset.symbol) ?? 0;
                const flipPopoverUp =
                  idx >= filteredAssets.length - 3 &&
                  filteredAssets.length >= 4;

                const isUp = tk ? tk.change24h >= 0 : true;
                const chgData = tk
                  ? formatAbsoluteChange(tk.price, tk.change24h)
                  : null;

                return (
                  <div
                    key={asset.symbol}
                    onClick={() => handleSelectCoin(asset.symbol)}
                    className={`group relative grid grid-cols-[minmax(0,1.42fr)_minmax(0,0.86fr)_minmax(0,0.82fr)_minmax(0,0.68fr)] items-center h-[34px] px-1.5 rounded-xl transition-colors cursor-pointer ${
                      isSelected
                        ? 'ring-1 ring-inset ring-indigo-500/45 bg-indigo-50/80 dark:bg-[#141418]'
                        : 'hover:bg-slate-50 dark:hover:bg-[#141418]/70'
                    }`}
                  >
                    {/* Left Bookmark Ribbon + Flag Picker */}
                    <div
                      className="flex items-center gap-1.5 min-w-0 pr-1"
                    >
                      <div
                        className="relative shrink-0 w-3.5 h-5 flex items-center justify-center"
                        onClick={(ev) => ev.stopPropagation()}
                        ref={
                          flagPickerSymbol === asset.symbol
                            ? flagPickerRef
                            : undefined
                        }
                      >
                        <button
                          type="button"
                          title={t.watchlist.flagSetTooltip}
                          onClick={() =>
                            setFlagPickerSymbol((prev) =>
                              prev === asset.symbol ? null : asset.symbol,
                            )
                          }
                          className={`w-3.5 h-4 flex items-center justify-center cursor-pointer transition-opacity ${
                            flagObj
                              ? 'opacity-100'
                              : 'opacity-0 group-hover:opacity-60 hover:!opacity-100'
                          }`}
                        >
                          {flagObj ? (
                            <svg
                              viewBox="0 0 12 10"
                              className="w-3 h-2.5"
                              fill={flagObj.hex}
                            >
                              <path d="M0 0h10l-2.5 5L10 10H0V0z" />
                            </svg>
                          ) : (
                            <Bookmark className="w-3 h-3 text-slate-400" />
                          )}
                        </button>

                        {flagPickerSymbol === asset.symbol && (
                          <div
                            className={`absolute left-0 z-50 p-1.5 rounded-full bg-white dark:bg-[#141418] border border-slate-200/90 dark:border-white/[0.08] shadow-2xl flex items-center gap-1.5 ${
                              flipPopoverUp
                                ? 'bottom-full mb-1'
                                : 'top-full mt-1'
                            }`}
                          >
                            {FLAG_COLORS.map((fc) => (
                              <button
                                key={fc.id}
                                type="button"
                                title={lang === 'en' ? fc.labelEn : fc.labelFa}
                                onClick={() => {
                                  setFlagPickerSymbol(null);
                                  void onSetFlag(asset.symbol, fc.id);
                                }}
                                className={`w-4 h-4 rounded-full ${fc.dotClass} hover:scale-110 transition-transform cursor-pointer`}
                              />
                            ))}
                            {flag && (
                              <button
                                type="button"
                                title={t.watchlist.flagClearTooltip}
                                onClick={() => {
                                  setFlagPickerSymbol(null);
                                  void onSetFlag(asset.symbol, null);
                                }}
                                className="p-0.5 text-slate-400 hover:text-rose-500 cursor-pointer"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        )}
                      </div>

                      <CoinBadge baseAsset={asset.baseAsset} size="xs" />

                      <span className="font-display text-[12px] font-semibold text-slate-900 dark:text-[#F4F4F5] truncate">
                        {asset.symbol}
                      </span>

                      {alarmCount > 0 && (
                        <span
                          className="shrink-0 inline-flex items-center gap-0.5 px-1 rounded-full bg-rose-500/15 text-rose-500 dark:text-rose-400 text-[9px] font-mono-num font-bold leading-tight"
                          title={`${alarmCount} active`}
                        >
                          <Bell className="w-2.5 h-2.5" />
                          <span>{alarmCount}</span>
                        </span>
                      )}
                    </div>

                    {/* Last Price */}
                    <div className="text-right font-mono-num text-[12px] font-medium text-slate-900 dark:text-[#F4F4F5] truncate pl-1">
                      {tk ? formatPrice(tk.price) : '—'}
                    </div>

                    {/* 24h Absolute Change (Chg) */}
                    <div
                      className={`text-right font-mono-num text-[11.5px] font-medium truncate pl-1 ${
                        !tk
                          ? 'text-slate-400'
                          : isUp
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {chgData ? chgData.formatted : '—'}
                    </div>

                    {/* 24h % Change + Hover Remove */}
                    <div className="relative flex items-center justify-end pl-1">
                      <span
                        className={`font-mono-num text-[11.5px] font-medium truncate transition-opacity group-hover:opacity-0 ${
                          !tk
                            ? 'text-slate-400'
                            : isUp
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {tk
                          ? `${tk.change24h >= 0 ? '+' : ''}${tk.change24h.toFixed(2)}%`
                          : '—'}
                      </span>

                      <button
                        type="button"
                        onClick={(ev) => {
                          ev.stopPropagation();
                          void onRemoveSymbol(asset.symbol);
                        }}
                        title={wa.removeCoinTooltip}
                        className="absolute right-0 p-1 rounded-full text-slate-400 opacity-0 group-hover:opacity-100 hover:text-rose-500 hover:bg-rose-500/15 transition-all cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </aside>
      )}
    </div>
  );
}

export default memo(WatchlistAnalysisView);
