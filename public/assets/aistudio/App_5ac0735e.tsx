import { FolderPlus, Heart, LayoutGrid, RefreshCw, Search, Settings, SlidersHorizontal, Table as TableIcon, User, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CoinCardList } from './components/CoinCardList.tsx';
import { CoinDetailsDrawer } from './components/CoinDetailsDrawer.tsx';
import { CryptoTable } from './components/CryptoTable.tsx';
import { CustomGroupsModal } from './components/CustomGroupsModal.tsx';
import { ManageFiltersModal } from './components/ManageFiltersModal.tsx';
import { MarketOverviewStrip } from './components/MarketOverviewStrip.tsx';
import { SettingsModal } from './components/SettingsModal.tsx';
import {
  deleteCustomGroup,
  deleteWorkspaceLayout,
  fetchApiStatus,
  fetchCoinsList,
  fetchLiquidityBatch,
  fetchMarketOverview,
  fetchSparklines,
  fetchWorkspace,
  resetWorkspaceApi,
  restoreWorkspaceLayout,
  saveCustomGroup,
  saveWorkspaceLayout,
  updateWorkspace,
  type TelegramUserSummary,
} from './lib/api.ts';
import { filterCoins, sortCoins } from './lib/filtering.ts';
import { getTelegramWebApp, initializeTelegramMiniApp } from './lib/telegram.ts';
import {
  APP_CATEGORIES,
  DEFAULT_PREFERENCES,
  type ApiStatusInfo,
  type AppCategory,
  type BtcVolumeFilterConfig,
  type ChartTimeframe,
  type CoinItem,
  type CustomCoinGroup,
  type FilterRule,
  type MarketOverview,
  type PriceAlert,
  type QuoteCurrency,
  type SavedFilterPreset,
  type SortKey,
  type UserPreferences,
  type ViewLayout,
} from './shared/types.ts';

export default function App() {
  const [isTelegramMiniApp, setIsTelegramMiniApp] = useState(false);
  const [telegramUser, setTelegramUser] = useState<TelegramUserSummary | null>(null);
  const [status, setStatus] = useState<ApiStatusInfo | null>(null);
  const [overview, setOverview] = useState<MarketOverview | null>(null);
  const [coins, setCoins] = useState<CoinItem[]>([]);
  const [sparklines, setSparklines] = useState<Record<string, number[]>>({});
  const [liquidityMap, setLiquidityMap] = useState<Record<string, number | null>>({});
  const [preferences, setPreferences] = useState<UserPreferences>(DEFAULT_PREFERENCES);

  const [loadingMarket, setLoadingMarket] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [marketError, setMarketError] = useState<string | null>(null);

  const [viewMode, setViewMode] = useState<'all' | 'watchlist'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [page, setPage] = useState(1);

  const [filtersOpen, setFiltersOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [groupsOpen, setGroupsOpen] = useState(false);
  const [selectedCoin, setSelectedCoin] = useState<CoinItem | null>(null);

  const [marketEpoch, setMarketEpoch] = useState(0);

  const quoteCurrencyRef = useRef<QuoteCurrency>(preferences.quoteCurrency);
  quoteCurrencyRef.current = preferences.quoteCurrency;
  const sparklineFetchedAtRef = useRef<Map<string, number>>(new Map());
  const liquidityFetchedAtRef = useRef<Map<string, number>>(new Map());
  const pageEnrichCodesRef = useRef<string[]>([]);
  const enrichmentBusyRef = useRef(false);
  const enrichmentPendingRef = useRef(false);
  const btcVolumeFetchedRef = useRef(false);

  const persistPatch = useCallback((patch: Partial<UserPreferences>) => {
    setPreferences((prev) => ({ ...prev, ...patch }));
    void updateWorkspace(patch)
      .then((serverWorkspace) => {
        setPreferences(serverWorkspace);
      })
      .catch((err) => {
        console.error('Failed to persist workspace update:', err);
      });
  }, []);

  const loadMarketData = useCallback(
    async (opts?: { force?: boolean; includeBtc?: boolean; currency?: QuoteCurrency }) => {
      const force = Boolean(opts?.force);
      const currency = opts?.currency ?? preferences.quoteCurrency;
      const includeBtc = Boolean(opts?.includeBtc ?? preferences.btcVolumeFilter.enabled);

      if (force) {
        setRefreshing(true);
        sparklineFetchedAtRef.current.clear();
        liquidityFetchedAtRef.current.clear();
      } else {
        setLoadingMarket(true);
      }
      setMarketError(null);

      try {
        const [statusRes, overviewRes, coinsRes] = await Promise.allSettled([
          fetchApiStatus(),
          fetchMarketOverview(force),
          fetchCoinsList({ currency, limit: 200, btcVolume: includeBtc, force }),
        ]);

        if (statusRes.status === 'fulfilled') {
          setStatus(statusRes.value);
        }
        if (overviewRes.status === 'fulfilled') {
          setOverview(overviewRes.value);
        }
        if (coinsRes.status === 'fulfilled') {
          setCoins(coinsRes.value.coins);
          setMarketEpoch((n) => n + 1);
        } else {
          const msg =
            coinsRes.reason instanceof Error
              ? coinsRes.reason.message
              : 'Unable to fetch market data from LiveCoinWatch.';
          setMarketError(msg);
        }
      } finally {
        setLoadingMarket(false);
        setRefreshing(false);
      }
    },
    [preferences.btcVolumeFilter.enabled, preferences.quoteCurrency]
  );

  // Initial mount: Telegram SDK + Personal Workspace + LiveCoinWatch Market
  useEffect(() => {
    const tg = initializeTelegramMiniApp((info) => {
      setIsTelegramMiniApp(info.isTelegram);
    });
    setIsTelegramMiniApp(tg.isTelegram);

    let active = true;
    (async () => {
      let btcEnabled = false;
      let quoteCurrency: QuoteCurrency = 'USD';
      try {
        const wsRes = await fetchWorkspace();
        if (active && wsRes.workspace) {
          setPreferences(wsRes.workspace);
          setTelegramUser(wsRes.telegramUser);
          if (wsRes.workspace.dashboardConfig?.defaultViewSection === 'watchlist') {
            setViewMode('watchlist');
          }
          btcEnabled = wsRes.workspace.btcVolumeFilter.enabled;
          quoteCurrency = wsRes.workspace.quoteCurrency ?? 'USD';
        }
      } catch (err) {
        console.error('Failed to load user workspace:', err);
      }
      if (active) {
        if (btcEnabled) {
          btcVolumeFetchedRef.current = true;
        }
        await loadMarketData({ includeBtc: btcEnabled, currency: quoteCurrency });
      }
    })();

    return () => {
      active = false;
    };
  }, []);

  // Re-fetch once when BTC volume filter is enabled in USD mode
  useEffect(() => {
    if (!preferences.btcVolumeFilter.enabled || preferences.quoteCurrency !== 'USD') {
      btcVolumeFetchedRef.current = false;
      return;
    }
    if (
      !btcVolumeFetchedRef.current &&
      coins.length > 0 &&
      coins.every((c) => c.volumeBtc === null)
    ) {
      btcVolumeFetchedRef.current = true;
      void loadMarketData({ includeBtc: true, currency: preferences.quoteCurrency });
    }
  }, [preferences.btcVolumeFilter.enabled, preferences.quoteCurrency, coins, loadMarketData]);

  // Configurable automatic refresh
  useEffect(() => {
    const intervalSec = preferences.autoRefreshSeconds;
    if (!intervalSec || intervalSec <= 0) return;

    const timer = window.setInterval(() => {
      void loadMarketData({
        force: false,
        includeBtc: preferences.btcVolumeFilter.enabled,
        currency: preferences.quoteCurrency,
      });
    }, intervalSec * 1000);

    return () => window.clearInterval(timer);
  }, [
    preferences.autoRefreshSeconds,
    preferences.btcVolumeFilter.enabled,
    preferences.quoteCurrency,
    loadMarketData,
  ]);

  // Telegram WebApp BackButton integration
  useEffect(() => {
    const wa = getTelegramWebApp();
    if (!wa) return;

    const hasOverlay = Boolean(selectedCoin || filtersOpen || settingsOpen || groupsOpen);
    const handleBack = () => {
      if (selectedCoin) {
        setSelectedCoin(null);
      } else if (groupsOpen) {
        setGroupsOpen(false);
      } else if (filtersOpen) {
        setFiltersOpen(false);
      } else if (settingsOpen) {
        setSettingsOpen(false);
      }
    };

    if (wa.BackButton) {
      if (hasOverlay) {
        wa.BackButton.show();
        wa.BackButton.onClick(handleBack);
      } else {
        wa.BackButton.hide();
      }
    }

    return () => {
      wa.BackButton?.offClick(handleBack);
    };
  }, [selectedCoin, filtersOpen, settingsOpen, groupsOpen]);

  const handleToggleFavorite = useCallback(
    (code: string) => {
      const upper = code.toUpperCase();
      getTelegramWebApp()?.HapticFeedback?.selectionChanged();
      const exists = preferences.favorites.includes(upper);
      const nextFavs = exists
        ? preferences.favorites.filter((c) => c !== upper)
        : [...preferences.favorites, upper];
      persistPatch({ favorites: nextFavs });
    },
    [preferences.favorites, persistPatch]
  );

  // Telegram MainButton contextual action
  useEffect(() => {
    const wa = getTelegramWebApp();
    if (!wa?.MainButton) return;

    if (!selectedCoin) {
      wa.MainButton.hide();
      return;
    }

    const isFav = preferences.favorites.includes(selectedCoin.code.toUpperCase());
    wa.MainButton.setText(
      isFav ? `Remove ${selectedCoin.code} from Watchlist` : `Add ${selectedCoin.code} to Watchlist`
    );
    wa.MainButton.show();

    const onMainClick = () => {
      handleToggleFavorite(selectedCoin.code);
    };
    wa.MainButton.onClick(onMainClick);

    return () => {
      wa.MainButton?.offClick(onMainClick);
    };
  }, [selectedCoin, preferences.favorites, handleToggleFavorite]);

  // Merge enriched liquidity into coin objects before filtering/sorting
  const enrichedCoins = useMemo(() => {
    if (Object.keys(liquidityMap).length === 0) return coins;
    return coins.map((c) => {
      const liq =
        liquidityMap[c.code] !== undefined
          ? liquidityMap[c.code]
          : liquidityMap[c.code.toUpperCase()];
      return liq !== undefined ? { ...c, liquidity: liq } : c;
    });
  }, [coins, liquidityMap]);

  const selectedCustomGroup = useMemo(
    () => preferences.customGroups.find((g) => g.id === preferences.selectedGroupId) ?? null,
    [preferences.customGroups, preferences.selectedGroupId]
  );

  // Filter + Sort pipeline
  const filteredAndSortedCoins = useMemo(() => {
    const filtered = filterCoins(enrichedCoins, {
      search: searchQuery,
      category: preferences.preferredCategory,
      groupCoinCodes: selectedCustomGroup ? selectedCustomGroup.coinCodes : null,
      watchlistOnly: viewMode === 'watchlist',
      favorites: preferences.favorites,
      excludeStablecoins: preferences.excludeStablecoins,
      rules: preferences.activeRules,
      btcVolumeFilter: preferences.btcVolumeFilter,
    });
    return sortCoins(filtered, preferences.sortKey, preferences.sortOrder);
  }, [
    enrichedCoins,
    searchQuery,
    preferences.preferredCategory,
    selectedCustomGroup,
    viewMode,
    preferences.favorites,
    preferences.excludeStablecoins,
    preferences.activeRules,
    preferences.btcVolumeFilter,
    preferences.sortKey,
    preferences.sortOrder,
  ]);

  useEffect(() => {
    setPage(1);
  }, [
    searchQuery,
    preferences.preferredCategory,
    preferences.selectedGroupId,
    viewMode,
    preferences.excludeStablecoins,
    preferences.activeRules,
    preferences.btcVolumeFilter,
  ]);

  const pageEnrichCodes = useMemo(() => {
    const start = (page - 1) * preferences.pageSize;
    return filteredAndSortedCoins
      .slice(start, start + Math.min(preferences.pageSize, 50))
      .map((c) => c.code);
  }, [filteredAndSortedCoins, page, preferences.pageSize]);

  pageEnrichCodesRef.current = pageEnrichCodes;
  const pageCodesKey = pageEnrichCodes.join(',');

  const runEnrichmentQueue = useCallback(async () => {
    if (enrichmentBusyRef.current) {
      enrichmentPendingRef.current = true;
      return;
    }
    enrichmentBusyRef.current = true;

    try {
      const FRESH_TTL_MS = 180_000;
      const CHUNK_SIZE = 10;

      do {
        enrichmentPendingRef.current = false;

        while (true) {
          const currency = quoteCurrencyRef.current;
          const codes = pageEnrichCodesRef.current;
          if (codes.length === 0) break;

          const now = Date.now();
          const neededSpark: string[] = [];
          const neededLiq: string[] = [];

          for (const code of codes) {
            const key = `${currency}:${code}`;
            if (neededSpark.length < CHUNK_SIZE) {
              const sAt = sparklineFetchedAtRef.current.get(key) ?? 0;
              if (now - sAt >= FRESH_TTL_MS) {
                neededSpark.push(code);
              }
            }
            if (neededLiq.length < CHUNK_SIZE) {
              const lAt = liquidityFetchedAtRef.current.get(key) ?? 0;
              if (now - lAt >= FRESH_TTL_MS) {
                neededLiq.push(code);
              }
            }
            if (neededSpark.length >= CHUNK_SIZE && neededLiq.length >= CHUNK_SIZE) {
              break;
            }
          }

          if (neededSpark.length === 0 && neededLiq.length === 0) {
            break;
          }

          if (neededSpark.length > 0) {
            try {
              const batch = await fetchSparklines(neededSpark, currency);
              if (quoteCurrencyRef.current === currency) {
                const ts = Date.now();
                if (Object.keys(batch).length > 0) {
                  setSparklines((prev) => ({ ...prev, ...batch }));
                }
                for (const code of neededSpark) {
                  const pts = batch[code] ?? batch[code.toUpperCase()];
                  if (Array.isArray(pts) && pts.length > 1) {
                    sparklineFetchedAtRef.current.set(`${currency}:${code}`, ts);
                  } else {
                    // Retry empty history after 60s rather than tight looping
                    sparklineFetchedAtRef.current.set(`${currency}:${code}`, ts - (FRESH_TTL_MS - 60_000));
                  }
                }
              }
            } catch {
              const ts = Date.now();
              for (const code of neededSpark) {
                sparklineFetchedAtRef.current.set(`${currency}:${code}`, ts - (FRESH_TTL_MS - 15_000));
              }
            }
          }

          if (neededLiq.length > 0 && quoteCurrencyRef.current === currency) {
            try {
              const batch = await fetchLiquidityBatch(neededLiq, currency);
              if (quoteCurrencyRef.current === currency) {
                const ts = Date.now();
                if (Object.keys(batch).length > 0) {
                  setLiquidityMap((prev) => ({ ...prev, ...batch }));
                }
                for (const code of neededLiq) {
                  if (code in batch || code.toUpperCase() in batch) {
                    liquidityFetchedAtRef.current.set(`${currency}:${code}`, ts);
                  } else {
                    liquidityFetchedAtRef.current.set(`${currency}:${code}`, ts - (FRESH_TTL_MS - 30_000));
                  }
                }
              }
            } catch {
              const ts = Date.now();
              for (const code of neededLiq) {
                liquidityFetchedAtRef.current.set(`${currency}:${code}`, ts - (FRESH_TTL_MS - 15_000));
              }
            }
          }

          await new Promise((r) => setTimeout(r, 120));
        }
      } while (enrichmentPendingRef.current);
    } finally {
      enrichmentBusyRef.current = false;
    }
  }, []);

  // Trigger chunked sparkline + liquidity enrichment whenever visible page codes, currency, or market epoch change
  useEffect(() => {
    if (!pageCodesKey) return;
    void runEnrichmentQueue();
  }, [pageCodesKey, preferences.quoteCurrency, marketEpoch, runEnrichmentQueue]);

  const handleQuoteCurrencyChange = (nextCurrency: QuoteCurrency) => {
    if (nextCurrency === preferences.quoteCurrency) return;
    quoteCurrencyRef.current = nextCurrency;
    setSparklines({});
    setLiquidityMap({});
    sparklineFetchedAtRef.current.clear();
    liquidityFetchedAtRef.current.clear();
    persistPatch({ quoteCurrency: nextCurrency });
    void loadMarketData({ currency: nextCurrency });
  };

  const handleSortChange = (key: SortKey) => {
    const nextOrder =
      preferences.sortKey === key ? (preferences.sortOrder === 'asc' ? 'desc' : 'asc') : key === 'rank' ? 'asc' : 'desc';
    persistPatch({ sortKey: key, sortOrder: nextOrder });
  };

  const handleApplyFilters = (payload: {
    rules: FilterRule[];
    excludeStablecoins: boolean;
    btcVolumeFilter: BtcVolumeFilterConfig;
  }) => {
    getTelegramWebApp()?.HapticFeedback?.notificationOccurred('success');
    persistPatch({
      activeRules: payload.rules,
      excludeStablecoins: payload.excludeStablecoins,
      btcVolumeFilter: payload.btcVolumeFilter,
    });
  };

  const handleResetAllFilters = () => {
    void resetWorkspaceApi('filters').then((updated) => setPreferences(updated));
  };

  const handleResetWorkspace = async (mode: 'filters' | 'full') => {
    const updated = await resetWorkspaceApi(mode);
    setPreferences(updated);
    if (mode === 'full') {
      setViewMode('all');
      setSearchQuery('');
    }
  };

  const handleSaveGroup = async (group: Partial<CustomCoinGroup> & { name: string }) => {
    const res = await saveCustomGroup(group);
    setPreferences(res.workspace);
  };

  const handleDeleteGroup = async (groupId: string) => {
    const res = await deleteCustomGroup(groupId);
    setPreferences(res.workspace);
  };

  const handleToggleCoinInGroup = (groupId: string, coinCode: string) => {
    const grp = preferences.customGroups.find((g) => g.id === groupId);
    if (!grp) return;
    const upper = coinCode.toUpperCase();
    const exists = grp.coinCodes.some((c) => c.toUpperCase() === upper);
    const nextCodes = exists
      ? grp.coinCodes.filter((c) => c.toUpperCase() !== upper)
      : [...grp.coinCodes, upper];
    void saveCustomGroup({ id: grp.id, name: grp.name, color: grp.color, coinCodes: nextCodes }).then((res) => {
      setPreferences(res.workspace);
    });
  };

  const handleSaveLayout = async (name: string) => {
    const res = await saveWorkspaceLayout(name, {
      viewLayout: preferences.viewLayout,
      quoteCurrency: preferences.quoteCurrency,
      preferredCategory: preferences.preferredCategory,
      selectedGroupId: preferences.selectedGroupId,
      sortKey: preferences.sortKey,
      sortOrder: preferences.sortOrder,
      chartTimeframe: preferences.chartTimeframe,
      pageSize: preferences.pageSize,
      compactRows: preferences.compactRows,
      excludeStablecoins: preferences.excludeStablecoins,
      activeRules: preferences.activeRules,
      btcVolumeFilter: preferences.btcVolumeFilter,
      visibleColumns: preferences.visibleColumns,
      dashboardConfig: preferences.dashboardConfig,
    });
    setPreferences(res.workspace);
  };

  const handleRestoreLayout = async (layoutId: string) => {
    const restored = await restoreWorkspaceLayout(layoutId);
    setPreferences(restored);
  };

  const handleDeleteLayout = async (layoutId: string) => {
    const updated = await deleteWorkspaceLayout(layoutId);
    setPreferences(updated);
  };

  const handleSavePreset = (preset: SavedFilterPreset) => {
    persistPatch({ savedPresets: [...preferences.savedPresets, preset] });
  };

  const handleDeletePreset = (id: string) => {
    persistPatch({ savedPresets: preferences.savedPresets.filter((p) => p.id !== id) });
  };

  const activeFilterCount =
    preferences.activeRules.filter((r) => r.value.trim() !== '').length +
    (preferences.excludeStablecoins ? 1 : 0) +
    (preferences.btcVolumeFilter.enabled &&
    preferences.btcVolumeFilter.timeframe === '24h' &&
    (preferences.btcVolumeFilter.min.trim() !== '' || preferences.btcVolumeFilter.max.trim() !== '')
      ? 1
      : 0);

  const layoutMode: ViewLayout = preferences.viewLayout ?? 'auto';

  return (
    <div className="min-h-screen bg-[#0f0f12] text-slate-100 pb-20 md:pb-10">
      {/* Three-Zone Top Bar */}
      <header className="sticky top-0 z-30 border-b border-white/[0.07] bg-[#0f0f12]/90 backdrop-blur-xl">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-8">
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              setViewMode('all');
            }}
            className="text-base sm:text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0"
          >
            LiveCoinWatch Glass Pro
          </a>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-400">
            <button
              type="button"
              onClick={() => setViewMode('all')}
              className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                viewMode === 'all'
                  ? 'border-[#3fd2b6] text-white'
                  : 'border-transparent hover:text-slate-200'
              }`}
            >
              Market Screener
            </button>
            <button
              type="button"
              onClick={() => setViewMode('watchlist')}
              className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                viewMode === 'watchlist'
                  ? 'border-[#3fd2b6] text-white'
                  : 'border-transparent hover:text-slate-200'
              }`}
            >
              Watchlist ({preferences.favorites.length})
            </button>
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="py-1 border-b-2 border-transparent hover:text-slate-200 transition-colors whitespace-nowrap shrink-0"
            >
              Settings
            </button>
          </nav>

          <div className="flex items-center gap-2.5 shrink-0">
            {telegramUser && (
              <button
                type="button"
                onClick={() => setSettingsOpen(true)}
                className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white/[0.04] border border-white/[0.08] text-xs text-slate-200 hover:bg-white/[0.08] whitespace-nowrap"
              >
                <User className="w-3.5 h-3.5 text-[#3fd2b6]" />
                <span className="max-w-[110px] truncate">
                  {telegramUser.username ? `@${telegramUser.username}` : telegramUser.first_name ?? 'Trader'}
                </span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setFiltersOpen(true)}
              className="px-3.5 py-1.5 rounded-lg bg-[#3fd2b6] hover:bg-[#35bda3] text-slate-950 font-semibold text-xs sm:text-sm flex items-center gap-2 transition-colors whitespace-nowrap shrink-0"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Manage Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-[1440px] mx-auto px-4 sm:px-6 pt-5 space-y-4">
        {/* Overview KPI Strip */}
        <MarketOverviewStrip
          overview={overview}
          loading={loadingMarket}
          filteredCount={filteredAndSortedCoins.length}
          totalCount={coins.length}
          dashboardConfig={preferences.dashboardConfig}
        />

        {/* Workspace Controls: Search, Quote Currency, View Switch, Categories, Refresh */}
        <section className="glass-surface rounded-2xl p-3.5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[200px] max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                aria-label="Search cryptocurrency by name or symbol"
                placeholder="Search coin name or symbol (e.g. BTC, Solana)..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full rounded-lg bg-[#141418] border border-white/[0.08] pl-9 pr-8 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-[#3fd2b6]"
              />
              {searchQuery && (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              {/* Quote Currency Switch: USD vs BTC */}
              <div
                role="group"
                aria-label="Quote currency"
                className="flex items-center p-1 rounded-lg bg-[#141418] border border-white/[0.08]"
              >
                <button
                  type="button"
                  onClick={() => handleQuoteCurrencyChange('USD')}
                  className={`px-2.5 py-1 rounded-md text-xs font-semibold font-mono-tabular transition-colors whitespace-nowrap ${
                    preferences.quoteCurrency === 'USD'
                      ? 'bg-[#3fd2b6] text-slate-950'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  $ USD
                </button>
                <button
                  type="button"
                  onClick={() => handleQuoteCurrencyChange('BTC')}
                  className={`px-2.5 py-1 rounded-md text-xs font-semibold font-mono-tabular transition-colors whitespace-nowrap ${
                    preferences.quoteCurrency === 'BTC'
                      ? 'bg-[#3fd2b6] text-slate-950'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  ₿ BTC
                </button>
              </div>

              {/* View Mode Switch: Cards vs Table */}
              <div
                role="group"
                aria-label="Market view layout"
                className="flex items-center p-1 rounded-lg bg-[#141418] border border-white/[0.08]"
              >
                <button
                  type="button"
                  aria-label="Cards view"
                  onClick={() => persistPatch({ viewLayout: 'cards' })}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                    layoutMode === 'cards'
                      ? 'bg-white/[0.12] text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <LayoutGrid className="w-3.5 h-3.5" />
                  <span>Cards</span>
                </button>
                <button
                  type="button"
                  aria-label="Table view"
                  onClick={() => persistPatch({ viewLayout: 'table' })}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                    layoutMode === 'table'
                      ? 'bg-white/[0.12] text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <TableIcon className="w-3.5 h-3.5" />
                  <span>Table</span>
                </button>
              </div>

              {activeFilterCount > 0 && (
                <button
                  type="button"
                  onClick={handleResetAllFilters}
                  className="glass-control rounded-lg px-3 py-2 text-xs font-medium text-slate-300 hover:text-white whitespace-nowrap"
                >
                  Clear Filters
                </button>
              )}

              <button
                type="button"
                onClick={() => void loadMarketData({ force: true })}
                disabled={refreshing}
                className="glass-control rounded-lg px-3 py-2 text-xs font-medium text-slate-200 flex items-center gap-1.5 whitespace-nowrap disabled:opacity-60"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin text-[#3fd2b6]' : ''}`} />
                <span>Refresh</span>
              </button>

              <button
                type="button"
                aria-label="Open Terminal Settings"
                onClick={() => setSettingsOpen(true)}
                className="hidden md:flex glass-control rounded-lg p-2 text-slate-300 hover:text-white"
              >
                <Settings className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Category & Personal Custom Groups Navigation Tabs */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {APP_CATEGORIES.map((category: AppCategory) => {
              const active = !selectedCustomGroup && preferences.preferredCategory === category;
              return (
                <button
                  key={category}
                  type="button"
                  onClick={() => persistPatch({ preferredCategory: category, selectedGroupId: null })}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-[#3fd2b6] text-slate-950 font-semibold'
                      : 'bg-white/[0.03] text-slate-300 hover:bg-white/[0.07] hover:text-white'
                  }`}
                >
                  {category}
                </button>
              );
            })}

            {preferences.customGroups.map((group) => {
              const active = selectedCustomGroup?.id === group.id;
              return (
                <button
                  key={group.id}
                  type="button"
                  onClick={() => persistPatch({ selectedGroupId: active ? null : group.id })}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
                    active
                      ? 'bg-[#3fd2b6] text-slate-950 font-semibold'
                      : 'bg-white/[0.05] border border-white/[0.08] text-slate-200 hover:bg-white/[0.09]'
                  }`}
                >
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: active ? '#0f172a' : group.color }}
                    aria-hidden="true"
                  />
                  <span>{group.name}</span>
                  <span className="opacity-70 font-mono-tabular">({group.coinCodes.length})</span>
                </button>
              );
            })}

            <button
              type="button"
              onClick={() => setGroupsOpen(true)}
              className="px-3 py-1.5 rounded-lg text-xs font-medium bg-white/[0.03] border border-dashed border-white/[0.15] text-slate-300 hover:text-white hover:border-[#3fd2b6]/60 transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5"
            >
              <FolderPlus className="w-3.5 h-3.5 text-[#3fd2b6]" />
              <span>Groups</span>
            </button>
          </div>
        </section>

        {/* Market Display: Auto (Cards on Mobile, Table on Desktop) or Explicit Cards / Table */}
        {layoutMode === 'cards' ? (
          <CoinCardList
            coins={filteredAndSortedCoins}
            loading={loadingMarket}
            error={marketError}
            quoteCurrency={preferences.quoteCurrency}
            favorites={preferences.favorites}
            onToggleFavorite={handleToggleFavorite}
            sortKey={preferences.sortKey}
            sortOrder={preferences.sortOrder}
            onSortChange={handleSortChange}
            onSelectCoin={(c) => setSelectedCoin(c)}
            sparklines={sparklines}
            liquidityMap={liquidityMap}
            page={page}
            pageSize={preferences.pageSize}
            onPageChange={setPage}
            onRetry={() => void loadMarketData({ force: true })}
            onOpenSettings={() => setSettingsOpen(true)}
            isKeyMissing={status !== null && !status.liveCoinWatchConfigured}
          />
        ) : layoutMode === 'table' ? (
          <CryptoTable
            coins={filteredAndSortedCoins}
            loading={loadingMarket}
            error={marketError}
            quoteCurrency={preferences.quoteCurrency}
            favorites={preferences.favorites}
            onToggleFavorite={handleToggleFavorite}
            sortKey={preferences.sortKey}
            sortOrder={preferences.sortOrder}
            onSortChange={handleSortChange}
            onSelectCoin={(c) => setSelectedCoin(c)}
            sparklines={sparklines}
            liquidityMap={liquidityMap}
            visibleColumns={preferences.visibleColumns}
            page={page}
            pageSize={preferences.pageSize}
            onPageChange={setPage}
            onPageSizeChange={(size) => {
              setPage(1);
              persistPatch({ pageSize: size });
            }}
            compactRows={preferences.compactRows}
            onRetry={() => void loadMarketData({ force: true })}
            onOpenSettings={() => setSettingsOpen(true)}
            isKeyMissing={status !== null && !status.liveCoinWatchConfigured}
          />
        ) : (
          <>
            <div className="md:hidden">
              <CoinCardList
                coins={filteredAndSortedCoins}
                loading={loadingMarket}
                error={marketError}
                quoteCurrency={preferences.quoteCurrency}
                favorites={preferences.favorites}
                onToggleFavorite={handleToggleFavorite}
                sortKey={preferences.sortKey}
                sortOrder={preferences.sortOrder}
                onSortChange={handleSortChange}
                onSelectCoin={(c) => setSelectedCoin(c)}
                sparklines={sparklines}
                liquidityMap={liquidityMap}
                page={page}
                pageSize={preferences.pageSize}
                onPageChange={setPage}
                onRetry={() => void loadMarketData({ force: true })}
                onOpenSettings={() => setSettingsOpen(true)}
                isKeyMissing={status !== null && !status.liveCoinWatchConfigured}
              />
            </div>
            <div className="hidden md:block">
              <CryptoTable
                coins={filteredAndSortedCoins}
                loading={loadingMarket}
                error={marketError}
                quoteCurrency={preferences.quoteCurrency}
                favorites={preferences.favorites}
                onToggleFavorite={handleToggleFavorite}
                sortKey={preferences.sortKey}
                sortOrder={preferences.sortOrder}
                onSortChange={handleSortChange}
                onSelectCoin={(c) => setSelectedCoin(c)}
                sparklines={sparklines}
                liquidityMap={liquidityMap}
                visibleColumns={preferences.visibleColumns}
                page={page}
                pageSize={preferences.pageSize}
                onPageChange={setPage}
                onPageSizeChange={(size) => {
                  setPage(1);
                  persistPatch({ pageSize: size });
                }}
                compactRows={preferences.compactRows}
                onRetry={() => void loadMarketData({ force: true })}
                onOpenSettings={() => setSettingsOpen(true)}
                isKeyMissing={status !== null && !status.liveCoinWatchConfigured}
              />
            </div>
          </>
        )}
      </main>

      {/* Mobile Thumb-Zone Bottom Bar (<= 15% mobile height) */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-30 bg-[#0f0f12]/95 backdrop-blur-xl border-t border-white/[0.08] grid grid-cols-4 h-14"
      >
        <button
          type="button"
          onClick={() => setViewMode('all')}
          className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
            viewMode === 'all' ? 'text-[#3fd2b6]' : 'text-slate-400'
          }`}
        >
          <span>Screener</span>
        </button>
        <button
          type="button"
          onClick={() => setViewMode('watchlist')}
          className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
            viewMode === 'watchlist' ? 'text-[#3fd2b6]' : 'text-slate-400'
          }`}
        >
          <Heart className="w-3.5 h-3.5" />
          <span>Watch ({preferences.favorites.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setFiltersOpen(true)}
          className="flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium text-slate-300"
        >
          <SlidersHorizontal className="w-3.5 h-3.5" />
          <span>Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}</span>
        </button>
        <button
          type="button"
          onClick={() => setSettingsOpen(true)}
          className="flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium text-slate-400"
        >
          <Settings className="w-3.5 h-3.5" />
          <span>Settings</span>
        </button>
      </nav>

      {/* Manage Filters Modal */}
      <ManageFiltersModal
        open={filtersOpen}
        onClose={() => setFiltersOpen(false)}
        activeRules={preferences.activeRules}
        excludeStablecoins={preferences.excludeStablecoins}
        btcVolumeFilter={preferences.btcVolumeFilter}
        savedPresets={preferences.savedPresets}
        onApply={handleApplyFilters}
        onSavePreset={handleSavePreset}
        onDeletePreset={handleDeletePreset}
        onResetAll={handleResetAllFilters}
      />

      {/* Coin Details & Interactive Chart Drawer */}
      <CoinDetailsDrawer
        coin={selectedCoin}
        quoteCurrency={preferences.quoteCurrency}
        onClose={() => setSelectedCoin(null)}
        isFavorite={
          selectedCoin ? preferences.favorites.includes(selectedCoin.code.toUpperCase()) : false
        }
        onToggleFavorite={handleToggleFavorite}
        preferredTimeframe={preferences.chartTimeframe}
        onTimeframeChange={(tf: ChartTimeframe) => persistPatch({ chartTimeframe: tf })}
        priceAlerts={preferences.priceAlerts ?? []}
        onAddAlert={(alert: PriceAlert) =>
          persistPatch({ priceAlerts: [...(preferences.priceAlerts ?? []), alert] })
        }
        onRemoveAlert={(id: string) =>
          persistPatch({
            priceAlerts: (preferences.priceAlerts ?? []).filter((a) => a.id !== id),
          })
        }
        customGroups={preferences.customGroups}
        onToggleCoinInGroup={handleToggleCoinInGroup}
        onOpenGroupsManager={() => setGroupsOpen(true)}
      />

      {/* Personal Custom Categories & Groups Modal */}
      <CustomGroupsModal
        open={groupsOpen}
        onClose={() => setGroupsOpen(false)}
        groups={preferences.customGroups}
        selectedGroupId={preferences.selectedGroupId}
        coins={coins}
        onSelectGroup={(groupId) => persistPatch({ selectedGroupId: groupId })}
        onSaveGroup={handleSaveGroup}
        onDeleteGroup={handleDeleteGroup}
      />

      {/* Settings & Workspace Layout Modal */}
      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        preferences={preferences}
        status={status}
        isTelegramMiniApp={isTelegramMiniApp}
        telegramUser={telegramUser}
        onUpdatePreferences={persistPatch}
        onSaveLayout={handleSaveLayout}
        onRestoreLayout={handleRestoreLayout}
        onDeleteLayout={handleDeleteLayout}
        onResetWorkspace={handleResetWorkspace}
      />
    </div>
  );
}
