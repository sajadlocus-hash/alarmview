import {
  Bookmark,
  Check,
  ChevronDown,
  ChevronUp,
  FolderPlus,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { memo, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import type {
  AppLanguage,
  MarketTicker,
  PriceAlarm,
  WatchlistCollection,
  WatchlistFlagColor,
} from '../../shared/types';
import { formatPrice } from '../lib/format';
import { getTranslations } from '../lib/i18n';
import CoinBadge from './CoinBadge';

const FLAG_COLORS: Array<{
  id: WatchlistFlagColor;
  labelFa: string;
  labelEn: string;
  hex: string;
  dotClass: string;
  pillActiveClass: string;
  iconClass: string;
}> = [
  {
    id: 'red',
    labelFa: 'قرمز',
    labelEn: 'Red',
    hex: '#F23645',
    dotClass: 'bg-[#F23645]',
    pillActiveClass:
      'bg-[#F23645]/15 border-[#F23645] text-[#F23645]',
    iconClass: 'text-[#F23645] fill-[#F23645]',
  },
  {
    id: 'green',
    labelFa: 'سبز',
    labelEn: 'Green',
    hex: '#089981',
    dotClass: 'bg-[#089981]',
    pillActiveClass:
      'bg-[#089981]/15 border-[#089981] text-[#089981] dark:text-[#34D399]',
    iconClass: 'text-[#089981] fill-[#089981] dark:text-[#10B981] dark:fill-[#10B981]',
  },
  {
    id: 'blue',
    labelFa: 'آبی',
    labelEn: 'Blue',
    hex: '#2962FF',
    dotClass: 'bg-[#2962FF]',
    pillActiveClass:
      'bg-[#2962FF]/15 border-[#2962FF] text-[#2962FF] dark:text-[#60A5FA]',
    iconClass: 'text-[#2962FF] fill-[#2962FF] dark:text-[#3B82F6] dark:fill-[#3B82F6]',
  },
  {
    id: 'orange',
    labelFa: 'نارنجی',
    labelEn: 'Orange',
    hex: '#F59E0B',
    dotClass: 'bg-[#F59E0B]',
    pillActiveClass:
      'bg-[#F59E0B]/15 border-[#F59E0B] text-[#D97706] dark:text-[#FBBF24]',
    iconClass: 'text-[#F59E0B] fill-[#F59E0B]',
  },
  {
    id: 'purple',
    labelFa: 'بنفش',
    labelEn: 'Purple',
    hex: '#A855F7',
    dotClass: 'bg-[#A855F7]',
    pillActiveClass:
      'bg-[#A855F7]/15 border-[#A855F7] text-[#9333EA] dark:text-[#C084FC]',
    iconClass: 'text-[#A855F7] fill-[#A855F7]',
  },
  {
    id: 'cyan',
    labelFa: 'فیروزه‌ای',
    labelEn: 'Cyan',
    hex: '#06B6D4',
    dotClass: 'bg-[#06B6D4]',
    pillActiveClass:
      'bg-[#06B6D4]/15 border-[#06B6D4] text-[#0891B2] dark:text-[#22D3EE]',
    iconClass: 'text-[#06B6D4] fill-[#06B6D4]',
  },
];

const FLAG_META_MAP = new Map(FLAG_COLORS.map((f) => [f.id, f]));

interface WatchlistPanelProps {
  watchlists: WatchlistCollection[];
  activeWatchlistId: string;
  tickers: MarketTicker[];
  alarms: PriceAlarm[];
  selectedSymbol: string;
  lang: AppLanguage;
  onSelectSymbol: (symbol: string) => void;
  onAddSymbol: (symbol: string) => Promise<{ ok: boolean; error?: string }>;
  onRemoveSymbol: (symbol: string) => void;
  onSwitchWatchlist: (id: string) => Promise<void>;
  onCreateWatchlist: (name: string, copyFromCurrent: boolean) => Promise<boolean>;
  onRenameWatchlist: (id: string, name: string) => Promise<boolean>;
  onDeleteWatchlist: (id: string) => Promise<void>;
  onSetFlag: (symbol: string, color: WatchlistFlagColor | null) => Promise<void>;
}

function WatchlistPanel({
  watchlists,
  activeWatchlistId,
  tickers,
  alarms,
  selectedSymbol,
  lang,
  onSelectSymbol,
  onAddSymbol,
  onRemoveSymbol,
  onSwitchWatchlist,
  onCreateWatchlist,
  onRenameWatchlist,
  onDeleteWatchlist,
  onSetFlag,
}: WatchlistPanelProps) {
  const t = getTranslations(lang);
  const [query, setQuery] = useState('');
  const [adding, setAdding] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);
  const [mobileExpanded, setMobileExpanded] = useState(false);

  const [menuOpen, setMenuOpen] = useState(false);
  const [creatingList, setCreatingList] = useState(false);
  const [newListName, setNewListName] = useState('');
  const [copyCurrentOnCreate, setCopyCurrentOnCreate] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [renameDraft, setRenameDraft] = useState('');
  const [flagFilter, setFlagFilter] = useState<WatchlistFlagColor | 'all'>('all');
  const [openFlagRowSymbol, setOpenFlagRowSymbol] = useState<string | null>(null);
  const [visibleCount, setVisibleCount] = useState(80);

  const dropdownRef = useRef<HTMLDivElement | null>(null);
  const listAreaRef = useRef<HTMLDivElement | null>(null);
  const queryInputRef = useRef<HTMLInputElement | null>(null);
  const focusTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (focusTimerRef.current !== null) {
        window.clearTimeout(focusTimerRef.current);
      }
    };
  }, []);

  const activeList = useMemo(
    () =>
      watchlists.find((w) => w.id === activeWatchlistId) ??
      watchlists[0] ?? {
        id: 'default',
        name: lang === 'en' ? 'Main Watchlist' : 'واچ‌لیست اصلی',
        assets: [],
        flags: {},
        createdAt: '',
      },
    [watchlists, activeWatchlistId, lang],
  );

  const watchlist = activeList.assets;
  const flags = activeList.flags ?? {};

  useEffect(() => {
    const handleDocClick = (e: MouseEvent) => {
      const target = e.target as Node;
      if (dropdownRef.current && !dropdownRef.current.contains(target)) {
        setMenuOpen(false);
      }
      if (listAreaRef.current && !listAreaRef.current.contains(target)) {
        setOpenFlagRowSymbol(null);
      }
    };
    document.addEventListener('mousedown', handleDocClick);
    return () => document.removeEventListener('mousedown', handleDocClick);
  }, []);

  // Reset flag filter and transient popovers when switching watchlist
  useEffect(() => {
    setFlagFilter('all');
    setOpenFlagRowSymbol(null);
    setRenaming(false);
  }, [activeWatchlistId]);

  const getDisplayWatchlistName = (wl: WatchlistCollection): string => {
    if (wl.id === 'default') {
      if (wl.name === 'واچ‌لیست اصلی' && lang === 'en') return 'Main Watchlist';
      if (wl.name === 'Main Watchlist' && lang === 'fa') return 'واچ‌لیست اصلی';
    }
    return wl.name;
  };

  const tickerMap = useMemo(
    () => new Map(tickers.map((tk) => [tk.symbol, tk])),
    [tickers],
  );

  const activeAlarmCountMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const a of alarms) {
      if (a.status === 'active') {
        map.set(a.symbol, (map.get(a.symbol) ?? 0) + 1);
      }
    }
    return map;
  }, [alarms]);

  const flagCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const asset of watchlist) {
      const f = flags[asset.symbol];
      if (f) counts[f] = (counts[f] ?? 0) + 1;
    }
    return counts;
  }, [watchlist, flags]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return watchlist.filter((item) => {
      if (flagFilter !== 'all' && flags[item.symbol] !== flagFilter) {
        return false;
      }
      if (!q) return true;
      return (
        item.baseAsset.toLowerCase().includes(q) ||
        item.nameEn.toLowerCase().includes(q) ||
        item.nameFa.includes(q)
      );
    });
  }, [watchlist, query, flagFilter, flags]);

  useEffect(() => {
    setVisibleCount(80);
  }, [activeWatchlistId, query, flagFilter]);

  const visibleFiltered = useMemo(
    () => filtered.slice(0, visibleCount),
    [filtered, visibleCount],
  );

  const handleAddSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const cleaned = query.trim();
    if (!cleaned) return;
    setAdding(true);
    setAddError(null);
    const res = await onAddSymbol(cleaned);
    setAdding(false);
    if (res.ok) {
      setQuery('');
    } else {
      setAddError(res.error ?? t.watchlist.notFound);
    }
  };

  const handleCreateListSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const cleaned = newListName.trim();
    if (!cleaned) return;
    const ok = await onCreateWatchlist(cleaned, copyCurrentOnCreate);
    if (ok) {
      setNewListName('');
      setCopyCurrentOnCreate(false);
      setCreatingList(false);
      setMenuOpen(false);
      setFlagFilter('all');
    }
  };

  const handleRenameSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const cleaned = renameDraft.trim();
    if (!cleaned) {
      setRenaming(false);
      return;
    }
    const ok = await onRenameWatchlist(activeList.id, cleaned);
    if (ok) {
      setRenaming(false);
    }
  };

  const unifiedPlaceholder =
    lang === 'en'
      ? 'Search or add symbol (e.g. WIF)...'
      : 'جستجو یا افزودن نماد (مثلاً WIF)...';

  return (
    <aside className="flex flex-col w-full lg:w-[276px] shrink-0 bg-white dark:bg-[#000000] border-b lg:border-b-0 lg:border-e border-slate-200/90 dark:border-white/[0.08]">
      {/* Compact Watchlist Header */}
      <div className="px-2.5 py-2 border-b border-slate-200/90 dark:border-white/[0.08] space-y-2">
        {/* Row 1: Named Watchlist Switcher + Compact Actions */}
        <div ref={dropdownRef} className="relative">
          {renaming ? (
            <form onSubmit={handleRenameSubmit} className="flex items-center gap-1">
              <input
                type="text"
                autoFocus
                maxLength={40}
                value={renameDraft}
                onChange={(e) => setRenameDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') setRenaming(false);
                }}
                placeholder={t.watchlist.watchlistNamePlaceholder}
                className="flex-1 min-w-0 h-7 px-3 bg-slate-50 dark:bg-[#141418] border border-indigo-500 rounded-full text-xs font-semibold text-slate-900 dark:text-white focus:outline-none"
              />
              <button
                type="submit"
                title={t.watchlist.saveNameTooltip}
                className="h-7 w-7 inline-flex items-center justify-center rounded-full bg-indigo-500 text-white hover:bg-indigo-400 cursor-pointer shrink-0"
              >
                <Check className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setRenaming(false)}
                className="h-7 w-7 inline-flex items-center justify-center rounded-full border border-slate-200/90 dark:border-white/[0.08] bg-slate-100/90 dark:bg-[#17171B] text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </form>
          ) : (
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  setMenuOpen((prev) => !prev);
                  setCreatingList(false);
                }}
                className="flex-1 min-w-0 h-7 px-2.5 flex items-center justify-between gap-1.5 rounded-full bg-slate-100/90 hover:bg-slate-200/80 dark:bg-[#141418] dark:hover:bg-[#1E1E26] border border-slate-200/90 dark:border-white/[0.08] transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-1.5 min-w-0">
                  <span className="text-xs font-semibold text-slate-900 dark:text-[#F4F4F5] truncate">
                    {getDisplayWatchlistName(activeList)}
                  </span>
                  <span className="text-[11px] font-mono-num text-slate-400 dark:text-[#8E8E93] shrink-0">
                    · {watchlist.length}
                  </span>
                </span>
                <ChevronDown
                  className={`w-3.5 h-3.5 text-slate-400 dark:text-[#8E8E93] shrink-0 transition-transform duration-150 ${
                    menuOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              <button
                type="button"
                title={t.watchlist.renameWatchlistTooltip}
                onClick={() => {
                  setRenameDraft(getDisplayWatchlistName(activeList));
                  setRenaming(true);
                  setMenuOpen(false);
                  setCreatingList(false);
                }}
                className="h-7 w-7 inline-flex items-center justify-center rounded-full border border-slate-200/90 dark:border-white/[0.08] bg-slate-100/90 dark:bg-[#17171B] text-slate-500 dark:text-[#8E8E93] hover:text-slate-950 dark:hover:text-white hover:bg-slate-200/80 dark:hover:bg-[#222227] transition-colors cursor-pointer shrink-0"
              >
                <Pencil className="w-3 h-3" />
              </button>

              <button
                type="button"
                title={t.watchlist.newWatchlistTooltip}
                onClick={() => {
                  setCreatingList((prev) => !prev);
                  setMenuOpen(false);
                  setMobileExpanded(true);
                }}
                className={`h-7 w-7 inline-flex items-center justify-center rounded-full border transition-all cursor-pointer shrink-0 ${
                  creatingList
                    ? 'bg-indigo-500 border-indigo-500 text-white shadow-[0_0_12px_rgba(99,102,241,0.3)]'
                    : 'border-slate-200/90 dark:border-white/[0.08] bg-slate-100/90 dark:bg-[#17171B] text-indigo-600 dark:text-[#E6C884] hover:bg-slate-200/80 dark:hover:bg-[#222227]'
                }`}
              >
                <FolderPlus className="w-3.5 h-3.5" />
              </button>

              {/* Quick Search/Expand Toggle on Mobile & Tablet */}
              <button
                type="button"
                onClick={() => {
                  setMobileExpanded((prev) => {
                    const next = !prev;
                    if (next) {
                      if (focusTimerRef.current !== null) {
                        window.clearTimeout(focusTimerRef.current);
                      }
                      focusTimerRef.current = window.setTimeout(
                        () => queryInputRef.current?.focus(),
                        60,
                      );
                    }
                    return next;
                  });
                }}
                aria-expanded={mobileExpanded}
                title={
                  mobileExpanded
                    ? lang === 'en'
                      ? 'Collapse watchlist'
                      : 'بستن لیست کامل'
                    : lang === 'en'
                      ? 'Search, add & manage coins'
                      : 'جستجو، افزودن و لیست کامل'
                }
                className={`lg:hidden h-7 px-2.5 inline-flex items-center gap-1 rounded-full border text-[11px] font-medium transition-all cursor-pointer shrink-0 whitespace-nowrap ${
                  mobileExpanded
                    ? 'bg-indigo-500 border-indigo-500 text-white'
                    : 'border-slate-200/90 dark:border-white/[0.08] bg-slate-100/90 dark:bg-[#17171B] text-slate-600 dark:text-zinc-300'
                }`}
              >
                <Search className="w-3 h-3" />
                {mobileExpanded ? (
                  <ChevronUp className="w-3 h-3" />
                ) : (
                  <ChevronDown className="w-3 h-3" />
                )}
              </button>
            </div>
          )}

          {/* Watchlist Switcher Dropdown Menu */}
          {menuOpen && (
            <div className="animate-view-enter absolute inset-x-0 top-full mt-1.5 z-40 rounded-2xl border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#141418] shadow-2xl p-1.5 space-y-1">
              <div className="max-h-52 overflow-y-auto space-y-0.5">
                {watchlists.map((wl) => {
                  const isCurrent = wl.id === activeList.id;
                  return (
                    <div
                      key={wl.id}
                      className={`group flex items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-xl text-xs transition-colors ${
                        isCurrent
                          ? 'bg-indigo-500/12 text-indigo-700 dark:text-indigo-300 font-semibold'
                          : 'text-slate-700 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-[#1E1E26]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setMenuOpen(false);
                          setFlagFilter('all');
                          void onSwitchWatchlist(wl.id);
                        }}
                        className="flex-1 min-w-0 flex items-center justify-between gap-2 text-start cursor-pointer"
                      >
                        <span className="truncate">{getDisplayWatchlistName(wl)}</span>
                        <span className="text-[10px] font-mono-num text-slate-400 dark:text-[#8E8E93] shrink-0">
                          {wl.assets.length}
                        </span>
                      </button>

                      <div className="flex items-center gap-0.5 shrink-0">
                        {isCurrent && (
                          <Check className="w-3.5 h-3.5 text-indigo-500 dark:text-indigo-400" />
                        )}
                        {watchlists.length > 1 && (
                          <button
                            type="button"
                            title={t.watchlist.deleteWatchlistTooltip}
                            onClick={(e) => {
                              e.stopPropagation();
                              void onDeleteWatchlist(wl.id);
                            }}
                            className="p-1 rounded-full text-slate-400 hover:text-rose-500 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="pt-1 border-t border-slate-100 dark:border-white/[0.06]">
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    setCreatingList(true);
                    setMobileExpanded(true);
                  }}
                  className="w-full flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-full text-xs font-medium text-indigo-600 dark:text-indigo-300 hover:bg-indigo-500/12 transition-colors cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{t.watchlist.createModalTitle}</span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Inline Create New Watchlist Form */}
        {creatingList && (
          <form
            onSubmit={handleCreateListSubmit}
            className="animate-view-enter p-2.5 rounded-2xl bg-slate-50 dark:bg-[#141418] border border-indigo-500/35 space-y-2"
          >
            <input
              type="text"
              autoFocus
              maxLength={40}
              value={newListName}
              onChange={(e) => setNewListName(e.target.value)}
              placeholder={t.watchlist.watchlistNamePlaceholder}
              className="w-full h-7 px-3 bg-white dark:bg-[#000000] border border-slate-200/90 dark:border-white/[0.08] rounded-full text-xs text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-zinc-500 focus:outline-none focus:border-indigo-500"
            />
            <label className="flex items-center gap-2 text-[11px] text-slate-600 dark:text-[#8E8E93] cursor-pointer select-none px-1">
              <input
                type="checkbox"
                checked={copyCurrentOnCreate}
                onChange={(e) => setCopyCurrentOnCreate(e.target.checked)}
                className="rounded border-slate-300 dark:border-zinc-700 accent-indigo-500"
              />
              <span>{t.watchlist.copyCurrentLabel}</span>
            </label>
            <div className="flex items-center gap-1.5">
              <button
                type="submit"
                disabled={!newListName.trim()}
                className="flex-1 h-7 rounded-full bg-indigo-500 hover:bg-indigo-400 disabled:opacity-50 text-white text-xs font-semibold transition-colors cursor-pointer"
              >
                {t.watchlist.createBtn}
              </button>
              <button
                type="button"
                onClick={() => {
                  setCreatingList(false);
                  setNewListName('');
                }}
                className="h-7 px-3 rounded-full border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#17171B] text-xs text-slate-500 dark:text-zinc-300 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
              >
                {t.watchlist.cancelBtn}
              </button>
            </div>
          </form>
        )}

        {/* Unified Search + Add Symbol Bar & Flag Filter (Always shown on Desktop; expandable on Mobile/Tablet) */}
        <div className={`${mobileExpanded ? 'block' : 'hidden'} lg:block space-y-1.5`}>
          <form onSubmit={handleAddSubmit} className="flex items-center gap-1">
            <div className="relative flex-1 min-w-0">
              <Search className="w-3.5 h-3.5 text-slate-400 dark:text-[#8E8E93] absolute start-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={queryInputRef}
                type="text"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  if (addError) setAddError(null);
                }}
                placeholder={unifiedPlaceholder}
                className="w-full h-7.5 ps-8 pe-6 bg-slate-50 dark:bg-[#141418] border border-slate-200/90 dark:border-white/[0.08] rounded-full text-xs text-slate-900 dark:text-[#F4F4F5] placeholder-slate-400 dark:placeholder-zinc-500 focus:outline-none focus:border-indigo-500 transition-colors duration-150"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => {
                    setQuery('');
                    setAddError(null);
                  }}
                  className="absolute end-2 top-1/2 -translate-y-1/2 p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
            <button
              type="submit"
              disabled={adding || !query.trim()}
              title={t.watchlist.addTooltip}
              className="h-7.5 px-2.5 inline-flex items-center gap-1 bg-indigo-500 hover:bg-indigo-400 text-white disabled:opacity-40 text-xs font-semibold rounded-full shadow-[0_0_14px_rgba(99,102,241,0.28)] transition-all duration-150 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{adding ? '...' : t.watchlist.addBtn}</span>
            </button>
          </form>
          {addError && <p className="text-[11px] text-rose-500">{addError}</p>}

          {/* Compact Flag Color Filter Strip */}
          <div className="flex items-center gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            <button
              type="button"
              onClick={() => setFlagFilter('all')}
              className={`px-2 py-0.5 rounded-full text-[10px] font-medium border transition-all shrink-0 cursor-pointer ${
                flagFilter === 'all'
                  ? 'border-indigo-500/80 bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 font-semibold'
                  : 'border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#141418] text-slate-500 dark:text-[#8E8E93] hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {t.watchlist.flagAll}
            </button>
            {FLAG_COLORS.map((fc) => {
              const count = flagCounts[fc.id] ?? 0;
              const isActive = flagFilter === fc.id;
              return (
                <button
                  key={fc.id}
                  type="button"
                  title={lang === 'en' ? fc.labelEn : fc.labelFa}
                  onClick={() =>
                    setFlagFilter((prev) => (prev === fc.id ? 'all' : fc.id))
                  }
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-mono-num transition-all shrink-0 cursor-pointer ${
                    isActive
                      ? fc.pillActiveClass
                      : 'border-slate-200/80 dark:border-white/[0.07] bg-white dark:bg-[#141418] hover:bg-slate-100 dark:hover:bg-[#1E1E26] text-slate-500 dark:text-[#8E8E93]'
                  }`}
                >
                  <span className={`w-2 h-2 rounded-full ${fc.dotClass}`} />
                  {count > 0 && <span>{count}</span>}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Compact Single-Row Horizontal Coin Ticker Strip on Mobile/Tablet when collapsed */}
      {!mobileExpanded && (
        <div
          className="lg:hidden flex items-center gap-1.5 px-2.5 py-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden bg-slate-50/70 dark:bg-[#000000]"
          dir="ltr"
        >
          {filtered.map((item) => {
            const ticker = tickerMap.get(item.symbol);
            const isSelected = item.symbol === selectedSymbol;
            const activeCount = activeAlarmCountMap.get(item.symbol) ?? 0;
            const currentFlag = flags[item.symbol];
            const flagMeta = currentFlag ? FLAG_META_MAP.get(currentFlag) : undefined;
            const changePct = ticker?.change24h ?? 0;
            const isUp = changePct >= 0;

            return (
              <button
                key={item.symbol}
                type="button"
                onClick={() => onSelectSymbol(item.symbol)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-xs transition-all shrink-0 cursor-pointer ${
                  isSelected
                    ? 'bg-indigo-500/15 border-indigo-500/80 text-indigo-700 dark:text-white font-semibold'
                    : 'bg-white border-slate-200/90 text-slate-800 dark:bg-[#141418] dark:border-white/[0.08] dark:text-zinc-200'
                }`}
              >
                {flagMeta && (
                  <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${flagMeta.dotClass}`} />
                )}
                <CoinBadge baseAsset={item.baseAsset} size="xs" />
                <span className="font-display font-semibold text-[11px]">
                  {item.baseAsset}
                </span>
                <span className="font-mono-num text-[11px] text-slate-600 dark:text-zinc-300">
                  {ticker ? `$${formatPrice(ticker.price)}` : '—'}
                </span>
                {ticker && (
                  <span
                    className={`font-mono-num text-[10px] font-medium ${
                      isUp
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    {isUp ? '+' : ''}
                    {changePct.toFixed(1)}%
                  </span>
                )}
                {activeCount > 0 && (
                  <span className="font-mono-num text-[10px] font-bold text-indigo-600 dark:text-indigo-300">
                    ·{activeCount}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}

      {/* Full Vertical Coin Rows (Always visible on Desktop; visible on Mobile/Tablet when expanded) */}
      <div
        ref={listAreaRef}
        className={`${
          mobileExpanded ? 'block' : 'hidden'
        } lg:block flex-1 overflow-y-auto max-h-[240px] lg:max-h-none divide-y divide-slate-100 dark:divide-white/[0.05]`}
      >
        {filtered.length === 0 ? (
          <div className="p-5 text-center text-xs text-slate-500 dark:text-[#8E8E93] leading-relaxed">
            {watchlist.length === 0
              ? t.watchlist.emptyWatchlist
              : flagFilter !== 'all'
                ? t.watchlist.emptyFlagFilter
                : t.watchlist.emptySearch}
          </div>
        ) : (
          <>
          {visibleFiltered.map((item, idx) => {
            const ticker = tickerMap.get(item.symbol);
            const flipPopoverUp =
              idx >= visibleFiltered.length - 2 && visibleFiltered.length >= 3;
            const isSelected = item.symbol === selectedSymbol;
            const activeCount = activeAlarmCountMap.get(item.symbol) ?? 0;
            const currentFlag = flags[item.symbol];
            const flagMeta = currentFlag ? FLAG_META_MAP.get(currentFlag) : undefined;
            const isFlagPickerOpen = openFlagRowSymbol === item.symbol;
            const changePct = ticker?.change24h ?? 0;
            const isUp = changePct >= 0;

            return (
              <div
                key={item.symbol}
                className={`relative group flex items-center justify-between px-2.5 py-1.5 transition-colors duration-150 ${
                  isSelected
                    ? 'bg-indigo-50/90 dark:bg-[#141418] text-slate-950 dark:text-white'
                    : 'hover:bg-slate-50 dark:hover:bg-[#141418]/65 text-slate-900 dark:text-[#F4F4F5]'
                }`}
              >
                <div className="flex items-center gap-1.5 min-w-0 flex-1">
                  {/* TradingView Colored Flag Bookmark Button */}
                  <button
                    type="button"
                    title={t.watchlist.flagSetTooltip}
                    onClick={(e) => {
                      e.stopPropagation();
                      setOpenFlagRowSymbol((prev) =>
                        prev === item.symbol ? null : item.symbol,
                      );
                    }}
                    className={`p-1 rounded-full transition-all cursor-pointer shrink-0 ${
                      flagMeta
                        ? 'opacity-100'
                        : 'opacity-30 group-hover:opacity-90 focus:opacity-100 hover:bg-slate-200/70 dark:hover:bg-[#23232B]'
                    }`}
                  >
                    <Bookmark
                      className={`w-3 h-3 transition-colors ${
                        flagMeta
                          ? flagMeta.iconClass
                          : 'text-slate-400 dark:text-[#8E8E93]'
                      }`}
                    />
                  </button>

                  {/* Selectable Coin Area */}
                  <button
                    type="button"
                    onClick={() => {
                      setOpenFlagRowSymbol(null);
                      onSelectSymbol(item.symbol);
                      setMobileExpanded(false);
                    }}
                    className="flex items-center gap-2 min-w-0 flex-1 text-start cursor-pointer"
                  >
                    <CoinBadge baseAsset={item.baseAsset} size="sm" />
                    <div className="min-w-0 flex flex-col">
                      <div className="flex items-center gap-1">
                        <span className="font-display text-xs font-semibold tracking-tight text-slate-950 dark:text-[#F4F4F5]">
                          {item.baseAsset}
                        </span>
                        <span className="text-[10px] text-slate-400 dark:text-[#8E8E93]">
                          /USDT
                        </span>
                        {activeCount > 0 && (
                          <span className="text-[10px] font-semibold text-indigo-600 dark:text-indigo-400">
                            · {activeCount}
                          </span>
                        )}
                      </div>
                      <span className="text-[10px] text-slate-500 dark:text-[#8E8E93] truncate leading-tight">
                        {lang === 'en' ? item.nameEn : item.nameFa}
                      </span>
                    </div>
                  </button>
                </div>

                {/* Price + 24h Change + Remove */}
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setOpenFlagRowSymbol(null);
                      onSelectSymbol(item.symbol);
                      setMobileExpanded(false);
                    }}
                    className="text-end cursor-pointer"
                    dir="ltr"
                  >
                    <div className="font-mono-num text-xs font-semibold text-slate-900 dark:text-[#F4F4F5] leading-tight">
                      {ticker ? `$${formatPrice(ticker.price)}` : '—'}
                    </div>
                    {ticker && (
                      <div
                        className={`font-mono-num text-[10px] font-medium leading-tight ${
                          isUp
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {isUp ? '+' : ''}
                        {changePct.toFixed(2)}%
                      </div>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onRemoveSymbol(item.symbol);
                    }}
                    title={t.watchlist.removeTooltip}
                    className="opacity-60 lg:opacity-0 lg:group-hover:opacity-100 focus:opacity-100 p-1 rounded-full text-slate-400 dark:text-[#8E8E93] hover:text-rose-500 transition-opacity duration-150 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                {/* Inline TradingView Flag Color Picker Popover */}
                {isFlagPickerOpen && (
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className={`animate-view-enter absolute start-2 z-40 flex items-center gap-1.5 px-2.5 py-1.5 rounded-full bg-white dark:bg-[#141418] border border-slate-200/90 dark:border-white/[0.08] shadow-2xl ${
                      flipPopoverUp ? 'bottom-full mb-1' : 'top-full -mt-1'
                    }`}
                  >
                    {FLAG_COLORS.map((fc) => {
                      const picked = currentFlag === fc.id;
                      return (
                        <button
                          key={fc.id}
                          type="button"
                          title={lang === 'en' ? fc.labelEn : fc.labelFa}
                          onClick={() => {
                            setOpenFlagRowSymbol(null);
                            void onSetFlag(item.symbol, picked ? null : fc.id);
                          }}
                          className={`w-5 h-5 rounded-full flex items-center justify-center transition-transform hover:scale-110 cursor-pointer ${fc.dotClass} ${
                            picked ? 'ring-2 ring-offset-1 ring-slate-900 dark:ring-white dark:ring-offset-[#141418]' : ''
                          }`}
                        >
                          {picked && <Check className="w-3 h-3 text-white stroke-[3]" />}
                        </button>
                      );
                    })}
                    {currentFlag && (
                      <button
                        type="button"
                        title={t.watchlist.flagClearTooltip}
                        onClick={() => {
                          setOpenFlagRowSymbol(null);
                          void onSetFlag(item.symbol, null);
                        }}
                        className="w-5 h-5 rounded-full border border-slate-300 dark:border-white/[0.14] flex items-center justify-center text-slate-500 hover:text-rose-500 cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
          {filtered.length > visibleCount && (
            <div className="p-2 text-center">
              <button
                type="button"
                onClick={() => setVisibleCount((prev) => prev + 80)}
                className="w-full py-1.5 rounded-full border border-slate-200/90 dark:border-white/[0.08] bg-slate-50 dark:bg-[#141418] hover:bg-slate-100 dark:hover:bg-[#1E1E26] text-[11px] font-medium text-slate-600 dark:text-zinc-300 transition-colors cursor-pointer"
              >
                {lang === 'fa'
                  ? `نمایش بیشتر (${filtered.length - visibleCount} نماد)`
                  : `Show more (${filtered.length - visibleCount} coins)`}
              </button>
            </div>
          )}
          </>
        )}
      </div>
    </aside>
  );
}

export default memo(WatchlistPanel);
