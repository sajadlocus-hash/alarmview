import {
  RefreshCw,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  User,
} from 'lucide-react';
import { onAuthStateChanged } from 'firebase/auth';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { firebaseAuth } from '../lib/firebase.ts';
import type { AppLanguage, AppTheme, WatchlistAsset } from '../../shared/types';
import { CoinCardList } from './components/CoinCardList.tsx';
import { CoinDetailsDrawer } from './components/CoinDetailsDrawer.tsx';
import { CustomGroupsModal } from './components/CustomGroupsModal.tsx';
import { ManageFiltersModal } from './components/ManageFiltersModal.tsx';
import { QuickVolumeFilter } from './components/QuickVolumeFilter.tsx';
import { SettingsModal } from './components/SettingsModal.tsx';
import { TrendDirectionFilter } from './components/TrendDirectionFilter.tsx';
import {
  checkAdminAccess,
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
  setLcwAuthHeadersProvider,
  setLcwFirebaseIdToken,
  updateWorkspace,
  type TelegramUserSummary,
} from './lib/api.ts';
import {
  countTrendDirections,
  filterCoins,
  isStablecoinCoin,
  sortCoins,
  trendTimeframeToSortKey,
} from './lib/filtering.ts';
import { cleanCoinSymbol } from './lib/formatters.ts';
import { getTelegramWebApp, initializeTelegramMiniApp } from './lib/telegram.ts';
import {
  DEFAULT_DASHBOARD_CONFIG,
  DEFAULT_PREFERENCES,
  DEFAULT_TREND_FILTER,
  DEFAULT_VISIBLE_COLUMNS,
  type ApiStatusInfo,
  type BtcVolumeFilterConfig,
  type ChartTimeframe,
  type CoinItem,
  type CustomCoinGroup,
  type FilterRule,
  type ListingAgeFilter,
  type MarketOverview,
  type PriceAlert,
  type QuoteCurrency,
  type SavedFilterPreset,
  type SortKey,
  type TrendFilterConfig,
  type UserPreferences,
} from './shared/types.ts';

function normalizePreferences(
  raw: Partial<UserPreferences> | null | undefined,
): UserPreferences {
  if (!raw || typeof raw !== 'object') {
    return {
      ...DEFAULT_PREFERENCES,
      btcVolumeFilter: { ...DEFAULT_PREFERENCES.btcVolumeFilter },
      trendFilter: { ...DEFAULT_TREND_FILTER },
      dashboardConfig: {
        ...DEFAULT_DASHBOARD_CONFIG,
        overviewMetrics: [...DEFAULT_DASHBOARD_CONFIG.overviewMetrics],
      },
      visibleColumns: [...DEFAULT_VISIBLE_COLUMNS],
    };
  }
  return {
    ...DEFAULT_PREFERENCES,
    ...raw,
    favorites: Array.isArray(raw.favorites) ? raw.favorites : [],
    activeRules: Array.isArray(raw.activeRules) ? raw.activeRules : [],
    savedPresets: Array.isArray(raw.savedPresets) ? raw.savedPresets : [],
    priceAlerts: Array.isArray(raw.priceAlerts) ? raw.priceAlerts : [],
    customGroups: Array.isArray(raw.customGroups) ? raw.customGroups : [],
    savedLayouts: Array.isArray(raw.savedLayouts) ? raw.savedLayouts : [],
    visibleColumns:
      Array.isArray(raw.visibleColumns) && raw.visibleColumns.length >= 2
        ? raw.visibleColumns
        : [...DEFAULT_VISIBLE_COLUMNS],
    btcVolumeFilter: {
      ...DEFAULT_PREFERENCES.btcVolumeFilter,
      ...(raw.btcVolumeFilter && typeof raw.btcVolumeFilter === 'object'
        ? raw.btcVolumeFilter
        : {}),
    },
    trendFilter: {
      ...DEFAULT_TREND_FILTER,
      ...(raw.trendFilter && typeof raw.trendFilter === 'object'
        ? raw.trendFilter
        : {}),
    },
    listingAgeFilter: raw.listingAgeFilter ?? 'all',
    dashboardConfig: {
      ...DEFAULT_DASHBOARD_CONFIG,
      ...(raw.dashboardConfig && typeof raw.dashboardConfig === 'object'
        ? raw.dashboardConfig
        : {}),
      overviewMetrics:
        raw.dashboardConfig && Array.isArray(raw.dashboardConfig.overviewMetrics)
          ? raw.dashboardConfig.overviewMetrics
          : [...DEFAULT_DASHBOARD_CONFIG.overviewMetrics],
    },
    quoteCurrency: raw.quoteCurrency === 'BTC' ? 'BTC' : 'USD',
    excludeStablecoins: true,
    preferredCategory: raw.preferredCategory === 'Stablecoins' ? 'All' : (raw.preferredCategory ?? 'All'),
  };
}

interface LiveCoinWatchViewProps {
  lang?: AppLanguage;
  theme?: AppTheme;
  authHeaders?: (extra?: Record<string, string>) => Record<string, string>;
  watchlistAssets?: WatchlistAsset[];
  onAddToWatchlist?: (coinCode: string) => Promise<void>;
  onQuickSetAlert?: (
    coinCode: string,
    targetPrice: number,
    currentPrice: number,
  ) => Promise<boolean>;
  onOpenCoinChart?: (coinCode: string) => void;
}

export default function LiveCoinWatchView({
  lang = 'en',
  theme = 'dark',
  authHeaders,
  watchlistAssets = [],
  onAddToWatchlist,
  onQuickSetAlert,
  onOpenCoinChart,
}: LiveCoinWatchViewProps) {
  const [isTelegramMiniApp, setIsTelegramMiniApp] = useState(false);
  const [telegramUser, setTelegramUser] = useState<TelegramUserSummary | null>(null);
  const [status, setStatus] = useState<ApiStatusInfo | null>(null);
  const [overview, setOverview] = useState<MarketOverview | null>(null);
  const [coins, setCoins] = useState<CoinItem[]>([]);
  const [sparklines, setSparklines] = useState<Record<string, number[]>>({});
  const [liquidityMap, setLiquidityMap] = useState<Record<string, number | null>>({});
  const [preferences, setPreferences] = useState<UserPreferences>(() =>
    normalizePreferences(DEFAULT_PREFERENCES),
  );

  const [loadingMarket, setLoadingMarket] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [marketError, setMarketError] = useState<string | null>(null);

  const [viewMode, setViewMode] = useState<'all' | 'watchlist'>('all');
  const [page, setPage] = useState(1);

  const [filtersOpen, setFiltersOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsInitialSection, setSettingsInitialSection] = useState<'workspace' | 'api-control'>('workspace');
  const [groupsOpen, setGroupsOpen] = useState(false);
  const [selectedCoinCode, setSelectedCoinCode] = useState<string | null>(null);
  const [selectedCoinSnapshot, setSelectedCoinSnapshot] = useState<CoinItem | null>(null);

  const [isAdmin, setIsAdmin] = useState(false);
  const [adminActor, setAdminActor] = useState<string | null>(null);
  const [adminMethod, setAdminMethod] = useState<'telegram' | 'firebase' | null>(null);
  const sseConnectedRef = useRef(false);
  const patchSeqRef = useRef(0);
  const langRef = useRef(lang);
  langRef.current = lang;

  const safePrefs = useMemo(() => normalizePreferences(preferences), [preferences]);

  const openSettings = useCallback((section: 'workspace' | 'api-control' = 'workspace') => {
    setSettingsInitialSection(section);
    setSettingsOpen(true);
  }, []);

  const handleSelectCoin = useCallback((coin: CoinItem | null) => {
    setSelectedCoinCode(coin ? coin.code.toUpperCase() : null);
    setSelectedCoinSnapshot(coin);
  }, []);

  const [marketEpoch, setMarketEpoch] = useState(0);

  const quoteCurrencyRef = useRef<QuoteCurrency>(safePrefs.quoteCurrency);
  quoteCurrencyRef.current = safePrefs.quoteCurrency;
  const btcVolumeEnabledRef = useRef<boolean>(safePrefs.btcVolumeFilter.enabled);
  btcVolumeEnabledRef.current = safePrefs.btcVolumeFilter.enabled;
  const sparklineFetchedAtRef = useRef<Map<string, number>>(new Map());
  const liquidityFetchedAtRef = useRef<Map<string, number>>(new Map());
  const enrichmentRetryTimerRef = useRef<number | null>(null);
  const pageEnrichCodesRef = useRef<string[]>([]);
  const enrichmentBusyRef = useRef(false);
  const enrichmentPendingRef = useRef(false);
  const btcVolumeFetchedRef = useRef(false);

  const persistPatch = useCallback((patch: Partial<UserPreferences>) => {
    const seq = ++patchSeqRef.current;
    setPreferences((prev) => normalizePreferences({ ...normalizePreferences(prev), ...patch }));
    void updateWorkspace(patch)
      .then((serverWorkspace) => {
        if (seq === patchSeqRef.current && serverWorkspace) {
          setPreferences(normalizePreferences(serverWorkspace));
        }
      })
      .catch(() => {
        // Local preferences remain active if background persistence fails transiently
      });
  }, []);

  const loadMarketData = useCallback(
    async (opts?: { force?: boolean; includeBtc?: boolean; currency?: QuoteCurrency }) => {
      const force = Boolean(opts?.force);
      const currency = opts?.currency ?? quoteCurrencyRef.current;
      const includeBtc = Boolean(opts?.includeBtc ?? btcVolumeEnabledRef.current);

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
          fetchCoinsList({ currency, limit: 400, btcVolume: includeBtc, force }),
        ]);

        if (statusRes.status === 'fulfilled') {
          setStatus(statusRes.value);
        }
        if (overviewRes.status === 'fulfilled') {
          setOverview(overviewRes.value);
        }
        if (coinsRes.status === 'fulfilled') {
          const list = Array.isArray(coinsRes.value.coins)
            ? coinsRes.value.coins.filter((c) => !isStablecoinCoin(c))
            : [];
          setCoins(list);
          setMarketEpoch((n) => n + 1);
        } else {
          const msg =
            coinsRes.reason instanceof Error
              ? coinsRes.reason.message
              : langRef.current === 'fa'
                ? 'امکان دریافت اطلاعات بازار از LiveCoinWatch وجود ندارد.'
                : 'Unable to fetch market data from LiveCoinWatch.';
          setMarketError(msg);
        }
      } finally {
        setLoadingMarket(false);
        setRefreshing(false);
      }
    },
    [],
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
        if (active && wsRes?.workspace) {
          const normalized = normalizePreferences(wsRes.workspace);
          setPreferences(normalized);
          setTelegramUser(wsRes.telegramUser ?? null);
          if (normalized.dashboardConfig.defaultViewSection === 'watchlist') {
            setViewMode('watchlist');
          }
          btcEnabled = normalized.btcVolumeFilter.enabled;
          quoteCurrency = normalized.quoteCurrency;
          quoteCurrencyRef.current = quoteCurrency;
          btcVolumeEnabledRef.current = btcEnabled;
        }
      } catch {
        // Keep local cached workspace if initial hydration fails transiently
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
  }, [loadMarketData]);

  // Re-fetch once when BTC volume filter is enabled in USD mode
  useEffect(() => {
    if (!safePrefs.btcVolumeFilter.enabled || safePrefs.quoteCurrency !== 'USD') {
      btcVolumeFetchedRef.current = false;
      return;
    }
    if (
      !btcVolumeFetchedRef.current &&
      coins.length > 0 &&
      coins.every((c) => c.volumeBtc === null)
    ) {
      btcVolumeFetchedRef.current = true;
      void loadMarketData({ includeBtc: true, currency: safePrefs.quoteCurrency });
    }
  }, [safePrefs.btcVolumeFilter.enabled, safePrefs.quoteCurrency, coins, loadMarketData]);

  const refreshAdminAccess = useCallback(async () => {
    try {
      const access = await checkAdminAccess();
      setIsAdmin(Boolean(access?.isAdmin));
      setAdminActor(access?.actor ?? null);
      setAdminMethod(access?.method ?? null);
    } catch {
      setIsAdmin(false);
      setAdminActor(null);
      setAdminMethod(null);
    }
  }, []);

  const didInitAuthRef = useRef(false);

  // Keep shared auth headers provider synchronized without render side-effects
  useEffect(() => {
    if (authHeaders) {
      setLcwAuthHeadersProvider(authHeaders);
    }
    void refreshAdminAccess();
    if (!didInitAuthRef.current) {
      didInitAuthRef.current = true;
      return;
    }
    const seqAtStart = patchSeqRef.current;
    void fetchWorkspace()
      .then((wsRes) => {
        if (wsRes?.workspace && seqAtStart === patchSeqRef.current) {
          setPreferences(normalizePreferences(wsRes.workspace));
          setTelegramUser(wsRes.telegramUser ?? null);
        }
      })
      .catch(() => {
        // Keep current workspace if transient failure
      });
  }, [authHeaders, refreshAdminAccess]);

  // Observe Firebase Auth state (token kept strictly in memory) & verify admin RBAC
  useEffect(() => {
    let hadUser = false;
    let unsubscribe = () => {};
    try {
      unsubscribe = onAuthStateChanged(firebaseAuth, async (user) => {
        if (user) {
          hadUser = true;
          try {
            const token = await user.getIdToken();
            setLcwFirebaseIdToken(token);
          } catch {
            setLcwFirebaseIdToken(null);
          }
          await refreshAdminAccess();
        } else {
          setLcwFirebaseIdToken(null);
          if (hadUser) {
            hadUser = false;
            await refreshAdminAccess();
          }
        }
      });
    } catch {
      // Ignore Firebase listener setup issues when offline or restricted
    }
    return () => {
      try {
        unsubscribe();
      } catch {
        // Ignore cleanup errors
      }
    };
  }, [refreshAdminAccess]);

  // Real-time shared LiveCoinWatch SSE Stream (all users share one backend collector)
  useEffect(() => {
    const currency = safePrefs.quoteCurrency;
    let source: EventSource | null = null;
    let reconnectTimer: number | null = null;
    let disposed = false;

    const applyStreamPayload = (raw: string) => {
      try {
        const payload = JSON.parse(raw) as {
          overview?: MarketOverview | null;
          coins?: CoinItem[] | null;
          currency?: QuoteCurrency;
          syncRunning?: boolean;
          refreshIntervalSeconds?: number;
          lastSyncAt?: number | null;
          connectedClients?: number;
        };
        if (payload.currency && payload.currency !== quoteCurrencyRef.current) {
          return;
        }
        if (payload.overview) {
          setOverview(payload.overview);
        }
        if (Array.isArray(payload.coins) && payload.coins.length > 0) {
          setCoins(payload.coins.filter((c) => !isStablecoinCoin(c)));
          setLoadingMarket(false);
          setMarketError(null);
          setMarketEpoch((n) => n + 1);
        }
        if (
          payload.syncRunning !== undefined ||
          payload.refreshIntervalSeconds !== undefined ||
          payload.connectedClients !== undefined
        ) {
          setStatus((prev) =>
            prev
              ? {
                  ...prev,
                  syncRunning: payload.syncRunning ?? prev.syncRunning,
                  refreshIntervalSeconds:
                    payload.refreshIntervalSeconds ?? prev.refreshIntervalSeconds,
                  lastSyncAt: payload.lastSyncAt ?? prev.lastSyncAt,
                  connectedClients:
                    payload.connectedClients ?? prev.connectedClients,
                }
              : prev,
          );
        }
      } catch {
        // Ignore malformed SSE frames
      }
    };

    const connect = () => {
      if (disposed) return;
      source = new EventSource(
        `/api/lcw/stream?currency=${encodeURIComponent(currency)}`,
      );
      source.onopen = () => {
        sseConnectedRef.current = true;
      };
      source.addEventListener('market:init', (evt) => {
        sseConnectedRef.current = true;
        applyStreamPayload((evt as MessageEvent<string>).data);
      });
      source.addEventListener('market:update', (evt) => {
        sseConnectedRef.current = true;
        applyStreamPayload((evt as MessageEvent<string>).data);
      });
      source.addEventListener('config:updated', () => {
        void fetchApiStatus()
          .then((s) => setStatus(s))
          .catch(() => {});
      });
      source.onerror = () => {
        sseConnectedRef.current = false;
        source?.close();
        source = null;
        if (!disposed) {
          reconnectTimer = window.setTimeout(connect, 4_000);
        }
      };
    };

    connect();

    return () => {
      disposed = true;
      sseConnectedRef.current = false;
      if (reconnectTimer !== null) {
        window.clearTimeout(reconnectTimer);
      }
      source?.close();
    };
  }, [safePrefs.quoteCurrency]);

  // Fallback polling only if SSE stream is disconnected and user enabled auto-refresh
  useEffect(() => {
    const intervalSec = safePrefs.autoRefreshSeconds;
    if (!intervalSec || intervalSec <= 0) return;

    const timer = window.setInterval(() => {
      if (sseConnectedRef.current) return;
      void loadMarketData({
        force: false,
        includeBtc: btcVolumeEnabledRef.current,
        currency: quoteCurrencyRef.current,
      });
    }, intervalSec * 1000);

    return () => window.clearInterval(timer);
  }, [safePrefs.autoRefreshSeconds, loadMarketData]);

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

  // Keep open drawer coin synchronized with live SSE market updates
  const selectedCoin = useMemo(() => {
    if (!selectedCoinCode) return null;
    return (
      enrichedCoins.find((c) => c.code.toUpperCase() === selectedCoinCode) ??
      selectedCoinSnapshot
    );
  }, [selectedCoinCode, enrichedCoins, selectedCoinSnapshot]);

  const mainWatchlistCodes = useMemo(
    () => new Set(watchlistAssets.map((a) => a.baseAsset.toUpperCase())),
    [watchlistAssets],
  );

  // Telegram WebApp BackButton integration
  useEffect(() => {
    const wa = getTelegramWebApp();
    if (!wa) return;

    const hasOverlay = Boolean(selectedCoin || filtersOpen || settingsOpen || groupsOpen);
    const handleBack = () => {
      if (selectedCoin) {
        handleSelectCoin(null);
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
  }, [selectedCoin, filtersOpen, settingsOpen, groupsOpen, handleSelectCoin]);

  const handleToggleFavorite = useCallback(
    (code: string) => {
      const upper = code.toUpperCase();
      getTelegramWebApp()?.HapticFeedback?.selectionChanged?.();
      const exists = safePrefs.favorites.includes(upper);
      const nextFavs = exists
        ? safePrefs.favorites.filter((c) => c !== upper)
        : [...safePrefs.favorites, upper];
      persistPatch({ favorites: nextFavs });
    },
    [safePrefs.favorites, persistPatch],
  );

  // Telegram MainButton contextual action
  useEffect(() => {
    const wa = getTelegramWebApp();
    if (!wa?.MainButton) return;

    if (!selectedCoin) {
      wa.MainButton.hide();
      return;
    }

    const isFav = safePrefs.favorites.includes(selectedCoin.code.toUpperCase());
    const cleanSym = cleanCoinSymbol(selectedCoin.code);
    wa.MainButton.setText(
      lang === 'fa'
        ? isFav
          ? `حذف ${cleanSym} از واچ‌لیست`
          : `افزودن ${cleanSym} به واچ‌لیست`
        : isFav
          ? `Remove ${cleanSym} from Watchlist`
          : `Add ${cleanSym} to Watchlist`,
    );
    wa.MainButton.show();

    const onMainClick = () => {
      handleToggleFavorite(selectedCoin.code);
    };
    wa.MainButton.onClick(onMainClick);

    return () => {
      wa.MainButton?.offClick(onMainClick);
    };
  }, [selectedCoin, safePrefs.favorites, handleToggleFavorite, lang]);

  const selectedCustomGroup = useMemo(
    () => safePrefs.customGroups.find((g) => g.id === safePrefs.selectedGroupId) ?? null,
    [safePrefs.customGroups, safePrefs.selectedGroupId],
  );

  const newCoinsCount = useMemo(
    () => enrichedCoins.filter((c) => Boolean(c.isNew)).length,
    [enrichedCoins],
  );

  // Base filtered universe (all filters EXCEPT bullish/bearish direction) so directional counts are exact
  const baseFilteredCoins = useMemo(() => {
    return filterCoins(enrichedCoins, {
      search: '',
      category: 'All',
      groupCoinCodes: selectedCustomGroup ? selectedCustomGroup.coinCodes : null,
      watchlistOnly: viewMode === 'watchlist',
      favorites: safePrefs.favorites,
      excludeStablecoins: safePrefs.excludeStablecoins,
      rules: safePrefs.activeRules,
      btcVolumeFilter: safePrefs.btcVolumeFilter,
      listingAgeFilter: safePrefs.listingAgeFilter,
      trendFilter: {
        ...safePrefs.trendFilter,
        direction: 'all',
      },
      quoteCurrency: safePrefs.quoteCurrency,
    });
  }, [
    enrichedCoins,
    selectedCustomGroup,
    viewMode,
    safePrefs.favorites,
    safePrefs.excludeStablecoins,
    safePrefs.activeRules,
    safePrefs.btcVolumeFilter,
    safePrefs.listingAgeFilter,
    safePrefs.trendFilter,
    safePrefs.quoteCurrency,
  ]);

  const trendCounts = useMemo(
    () =>
      countTrendDirections(
        baseFilteredCoins,
        safePrefs.trendFilter.timeframe,
        safePrefs.trendFilter.pairScope,
        safePrefs.quoteCurrency,
      ),
    [
      baseFilteredCoins,
      safePrefs.trendFilter.timeframe,
      safePrefs.trendFilter.pairScope,
      safePrefs.quoteCurrency,
    ],
  );

  // Final Filter + Sort pipeline
  const filteredAndSortedCoins = useMemo(() => {
    const filtered =
      safePrefs.trendFilter.direction === 'all'
        ? baseFilteredCoins
        : filterCoins(baseFilteredCoins, {
            search: '',
            category: 'All',
            groupCoinCodes: null,
            watchlistOnly: false,
            favorites: [],
            excludeStablecoins: false,
            rules: [],
            btcVolumeFilter: { enabled: false, timeframe: '24h', min: '', max: '' },
            listingAgeFilter: 'all',
            trendFilter: safePrefs.trendFilter,
            quoteCurrency: safePrefs.quoteCurrency,
          });

    return sortCoins(
      filtered,
      safePrefs.sortKey,
      safePrefs.sortOrder,
      safePrefs.trendFilter.pairScope,
      safePrefs.quoteCurrency,
    );
  }, [
    baseFilteredCoins,
    safePrefs.trendFilter,
    safePrefs.quoteCurrency,
    safePrefs.sortKey,
    safePrefs.sortOrder,
  ]);

  useEffect(() => {
    setPage(1);
  }, [
    safePrefs.preferredCategory,
    safePrefs.selectedGroupId,
    viewMode,
    safePrefs.excludeStablecoins,
    safePrefs.activeRules,
    safePrefs.btcVolumeFilter,
    safePrefs.listingAgeFilter,
    safePrefs.trendFilter,
  ]);

  const pageEnrichCodes = useMemo(() => {
    const start = (page - 1) * safePrefs.pageSize;
    return filteredAndSortedCoins
      .slice(start, start + Math.min(safePrefs.pageSize, 24))
      .map((c) => c.code);
  }, [filteredAndSortedCoins, page, safePrefs.pageSize]);

  pageEnrichCodesRef.current = pageEnrichCodes;
  const pageCodesKey = pageEnrichCodes.join(',');

  const runEnrichmentQueue = useCallback(async () => {
    if (enrichmentBusyRef.current) {
      enrichmentPendingRef.current = true;
      return;
    }
    enrichmentBusyRef.current = true;
    if (enrichmentRetryTimerRef.current !== null) {
      window.clearTimeout(enrichmentRetryTimerRef.current);
      enrichmentRetryTimerRef.current = null;
    }

    let shouldScheduleRetry = false;
    try {
      const FRESH_TTL_MS = 300_000;
      const CHUNK_SIZE = 6;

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

          let deferred = false;
          const [sparkRes, liqRes] = await Promise.allSettled([
            neededSpark.length > 0
              ? fetchSparklines(neededSpark, currency)
              : Promise.resolve<Record<string, number[]>>({}),
            neededLiq.length > 0
              ? fetchLiquidityBatch(neededLiq, currency)
              : Promise.resolve<Record<string, number | null>>({}),
          ]);

          if (quoteCurrencyRef.current !== currency) {
            continue;
          }

          const ts = Date.now();
          if (neededSpark.length > 0) {
            if (sparkRes.status === 'fulfilled') {
              const batch = sparkRes.value;
              const returnedCount = Object.keys(batch).length;
              if (returnedCount > 0) {
                setSparklines((prev) => ({ ...prev, ...batch }));
              } else {
                deferred = true;
              }
              for (const code of neededSpark) {
                const pts = batch[code] ?? batch[code.toUpperCase()];
                if (Array.isArray(pts) && pts.length > 1) {
                  sparklineFetchedAtRef.current.set(`${currency}:${code}`, ts);
                } else {
                  sparklineFetchedAtRef.current.set(
                    `${currency}:${code}`,
                    ts - (FRESH_TTL_MS - 30_000),
                  );
                }
              }
            } else {
              deferred = true;
              for (const code of neededSpark) {
                sparklineFetchedAtRef.current.set(
                  `${currency}:${code}`,
                  ts - (FRESH_TTL_MS - 30_000),
                );
              }
            }
          }

          if (neededLiq.length > 0) {
            if (liqRes.status === 'fulfilled') {
              const batch = liqRes.value;
              const returnedKeys = Object.keys(batch);
              if (returnedKeys.length > 0) {
                setLiquidityMap((prev) => ({ ...prev, ...batch }));
              } else {
                deferred = true;
              }
              for (const code of neededLiq) {
                const upper = code.toUpperCase();
                if (
                  Object.prototype.hasOwnProperty.call(batch, code) ||
                  Object.prototype.hasOwnProperty.call(batch, upper)
                ) {
                  liquidityFetchedAtRef.current.set(`${currency}:${code}`, ts);
                } else {
                  liquidityFetchedAtRef.current.set(
                    `${currency}:${code}`,
                    ts - (FRESH_TTL_MS - 30_000),
                  );
                }
              }
            } else {
              deferred = true;
              for (const code of neededLiq) {
                liquidityFetchedAtRef.current.set(
                  `${currency}:${code}`,
                  ts - (FRESH_TTL_MS - 30_000),
                );
              }
            }
          }

          if (deferred) {
            shouldScheduleRetry = true;
            break;
          }

          await new Promise((r) => setTimeout(r, 350));
        }
      } while (enrichmentPendingRef.current);
    } finally {
      enrichmentBusyRef.current = false;
      if (shouldScheduleRetry) {
        enrichmentRetryTimerRef.current = window.setTimeout(() => {
          enrichmentRetryTimerRef.current = null;
          void runEnrichmentQueue();
        }, 6_000);
      }
    }
  }, []);

  // Trigger chunked sparkline + liquidity enrichment whenever visible page codes, currency, or market epoch change
  useEffect(() => {
    if (!pageCodesKey) return;
    void runEnrichmentQueue();
    return () => {
      if (enrichmentRetryTimerRef.current !== null) {
        window.clearTimeout(enrichmentRetryTimerRef.current);
        enrichmentRetryTimerRef.current = null;
      }
    };
  }, [pageCodesKey, safePrefs.quoteCurrency, marketEpoch, runEnrichmentQueue]);

  const handleQuoteCurrencyChange = (nextCurrency: QuoteCurrency) => {
    if (nextCurrency === safePrefs.quoteCurrency) return;
    quoteCurrencyRef.current = nextCurrency;
    if (enrichmentRetryTimerRef.current !== null) {
      window.clearTimeout(enrichmentRetryTimerRef.current);
      enrichmentRetryTimerRef.current = null;
    }
    setSparklines({});
    setLiquidityMap({});
    sparklineFetchedAtRef.current.clear();
    liquidityFetchedAtRef.current.clear();
    persistPatch({ quoteCurrency: nextCurrency });
    void loadMarketData({ currency: nextCurrency });
  };

  const handleSortChange = (key: SortKey) => {
    const nextOrder =
      safePrefs.sortKey === key
        ? safePrefs.sortOrder === 'asc'
          ? 'desc'
          : 'asc'
        : key === 'rank'
          ? 'asc'
          : 'desc';
    persistPatch({ sortKey: key, sortOrder: nextOrder });
  };

  const handleTrendFilterChange = (nextTrend: TrendFilterConfig) => {
    getTelegramWebApp()?.HapticFeedback?.selectionChanged?.();
    const patch: Partial<UserPreferences> = { trendFilter: nextTrend };
    // Auto-sort by the active trend timeframe when selecting bullish (desc) or bearish (asc)
    if (nextTrend.direction === 'bullish') {
      patch.sortKey = trendTimeframeToSortKey(nextTrend.timeframe);
      patch.sortOrder = 'desc';
    } else if (nextTrend.direction === 'bearish') {
      patch.sortKey = trendTimeframeToSortKey(nextTrend.timeframe);
      patch.sortOrder = 'asc';
    } else if (nextTrend.timeframe !== safePrefs.trendFilter.timeframe) {
      patch.sortKey = trendTimeframeToSortKey(nextTrend.timeframe);
      patch.sortOrder = 'desc';
    }
    persistPatch(patch);
  };

  const handleApplyFilters = (payload: {
    rules: FilterRule[];
    excludeStablecoins: boolean;
    btcVolumeFilter: BtcVolumeFilterConfig;
    trendFilter: TrendFilterConfig;
    listingAgeFilter: ListingAgeFilter;
  }) => {
    getTelegramWebApp()?.HapticFeedback?.notificationOccurred?.('success');
    const patch: Partial<UserPreferences> = {
      activeRules: payload.rules,
      excludeStablecoins: payload.excludeStablecoins,
      btcVolumeFilter: payload.btcVolumeFilter,
      trendFilter: payload.trendFilter,
      listingAgeFilter: payload.listingAgeFilter,
    };
    if (payload.trendFilter.direction === 'bullish') {
      patch.sortKey = trendTimeframeToSortKey(payload.trendFilter.timeframe);
      patch.sortOrder = 'desc';
    } else if (payload.trendFilter.direction === 'bearish') {
      patch.sortKey = trendTimeframeToSortKey(payload.trendFilter.timeframe);
      patch.sortOrder = 'asc';
    }
    persistPatch(patch);
  };

  const handleResetAllFilters = () => {
    const seq = ++patchSeqRef.current;
    setPreferences((prev) =>
      normalizePreferences({
        ...normalizePreferences(prev),
        activeRules: [],
        excludeStablecoins: true,
        btcVolumeFilter: { ...DEFAULT_PREFERENCES.btcVolumeFilter },
        trendFilter: { ...DEFAULT_TREND_FILTER },
        listingAgeFilter: 'all',
        preferredCategory: 'All',
        selectedGroupId: null,
      }),
    );
    void resetWorkspaceApi('filters')
      .then((updated) => {
        if (seq === patchSeqRef.current && updated) {
          setPreferences(normalizePreferences(updated));
        }
      })
      .catch(() => {
        // Local filter reset already applied
      });
  };

  const handleResetWorkspace = async (mode: 'filters' | 'full') => {
    const seq = ++patchSeqRef.current;
    const updated = await resetWorkspaceApi(mode);
    if (seq === patchSeqRef.current && updated) {
      setPreferences(normalizePreferences(updated));
    }
    if (mode === 'full') {
      setViewMode('all');
    }
  };

  const handleSaveGroup = async (group: Partial<CustomCoinGroup> & { name: string }) => {
    const seq = ++patchSeqRef.current;
    const res = await saveCustomGroup(group);
    if (seq === patchSeqRef.current && res?.workspace) {
      setPreferences(normalizePreferences(res.workspace));
    }
  };

  const handleDeleteGroup = async (groupId: string) => {
    const seq = ++patchSeqRef.current;
    const res = await deleteCustomGroup(groupId);
    if (seq === patchSeqRef.current && res?.workspace) {
      setPreferences(normalizePreferences(res.workspace));
    }
  };

  const handleToggleCoinInGroup = (groupId: string, coinCode: string) => {
    const grp = safePrefs.customGroups.find((g) => g.id === groupId);
    if (!grp) return;
    const upper = coinCode.toUpperCase();
    const exists = grp.coinCodes.some((c) => c.toUpperCase() === upper);
    const nextCodes = exists
      ? grp.coinCodes.filter((c) => c.toUpperCase() !== upper)
      : [...grp.coinCodes, upper];
    const seq = ++patchSeqRef.current;
    void saveCustomGroup({
      id: grp.id,
      name: grp.name,
      color: grp.color,
      coinCodes: nextCodes,
    })
      .then((res) => {
        if (seq === patchSeqRef.current && res?.workspace) {
          setPreferences(normalizePreferences(res.workspace));
        }
      })
      .catch(() => {
        // Local group state already applied
      });
  };

  const handleSaveLayout = async (name: string) => {
    const seq = ++patchSeqRef.current;
    const res = await saveWorkspaceLayout(name, {
      viewLayout: safePrefs.viewLayout,
      quoteCurrency: safePrefs.quoteCurrency,
      preferredCategory: safePrefs.preferredCategory,
      selectedGroupId: safePrefs.selectedGroupId,
      sortKey: safePrefs.sortKey,
      sortOrder: safePrefs.sortOrder,
      chartTimeframe: safePrefs.chartTimeframe,
      pageSize: safePrefs.pageSize,
      compactRows: safePrefs.compactRows,
      excludeStablecoins: safePrefs.excludeStablecoins,
      activeRules: safePrefs.activeRules,
      btcVolumeFilter: safePrefs.btcVolumeFilter,
      trendFilter: safePrefs.trendFilter,
      listingAgeFilter: safePrefs.listingAgeFilter,
      visibleColumns: safePrefs.visibleColumns,
      dashboardConfig: safePrefs.dashboardConfig,
    });
    if (seq === patchSeqRef.current && res?.workspace) {
      setPreferences(normalizePreferences(res.workspace));
    }
  };

  const handleRestoreLayout = async (layoutId: string) => {
    const seq = ++patchSeqRef.current;
    const restored = await restoreWorkspaceLayout(layoutId);
    if (seq === patchSeqRef.current && restored) {
      const normalized = normalizePreferences(restored);
      setPreferences(normalized);
      if (normalized.quoteCurrency !== quoteCurrencyRef.current) {
        quoteCurrencyRef.current = normalized.quoteCurrency;
        void loadMarketData({ currency: normalized.quoteCurrency });
      }
    }
  };

  const handleDeleteLayout = async (layoutId: string) => {
    const seq = ++patchSeqRef.current;
    const updated = await deleteWorkspaceLayout(layoutId);
    if (seq === patchSeqRef.current && updated) {
      setPreferences(normalizePreferences(updated));
    }
  };

  const handleSavePreset = (preset: SavedFilterPreset) => {
    persistPatch({ savedPresets: [...safePrefs.savedPresets, preset] });
  };

  const handleDeletePreset = (id: string) => {
    persistPatch({
      savedPresets: safePrefs.savedPresets.filter((p) => p.id !== id),
    });
  };

  const handleAddPriceAlert = (alert: PriceAlert) => {
    persistPatch({ priceAlerts: [...safePrefs.priceAlerts, alert] });
    if (alert.currency === 'USD' && onQuickSetAlert && selectedCoin?.rate) {
      void onQuickSetAlert(
        cleanCoinSymbol(alert.code),
        alert.targetPrice,
        selectedCoin.rate,
      );
    }
  };

  const activeFilterCount =
    safePrefs.activeRules.filter((r) => r.value.trim() !== '').length +
    (safePrefs.listingAgeFilter !== 'all' ? 1 : 0) +
    (safePrefs.trendFilter.direction !== 'all' ? 1 : 0) +
    (safePrefs.selectedGroupId !== null ? 1 : 0) +
    (safePrefs.btcVolumeFilter.enabled &&
    safePrefs.btcVolumeFilter.timeframe === '24h' &&
    (safePrefs.btcVolumeFilter.min.trim() !== '' ||
      safePrefs.btcVolumeFilter.max.trim() !== '')
      ? 1
      : 0);

  const showClearButton = activeFilterCount > 0;

  return (
    <div
      dir={lang === 'fa' ? 'rtl' : 'ltr'}
      className="min-h-[calc(100dvh-2.75rem)] pb-20 md:pb-10 transition-colors bg-[#F8FAFC] dark:bg-[#000000] text-slate-900 dark:text-[#F4F4F5]"
    >
      <div className="max-w-[1440px] mx-auto px-3 sm:px-6 pt-3 sm:pt-4 space-y-3.5">
        {/* Trade Excel-Style Floating Obsidian Capsule Header */}
        <div className="rounded-2xl sm:rounded-full bg-white/95 dark:bg-[#17171B] border border-slate-200/90 dark:border-white/[0.08] shadow-sm dark:shadow-[0_12px_36px_rgba(0,0,0,0.55)] px-3 sm:px-4 py-2 sm:py-1.5 flex flex-wrap items-center justify-between gap-2">
          <nav className="flex items-center p-0.5 rounded-full bg-slate-100/90 dark:bg-[#111114] border border-slate-200/90 dark:border-white/[0.08] shrink-0">
            <button
              type="button"
              onClick={() => setViewMode('all')}
              className={`px-3 py-1 rounded-full text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                viewMode === 'all'
                  ? 'bg-slate-900 dark:bg-[#23232B] text-[#EBD090] dark:text-[#E6C884] font-semibold'
                  : 'text-slate-600 dark:text-[#8E8E93] hover:text-slate-950 dark:hover:text-[#F4F4F5]'
              }`}
            >
              {lang === 'fa' ? 'اسکرینر بازار' : 'Screener'}
            </button>
            <button
              type="button"
              onClick={() => setViewMode('watchlist')}
              className={`px-3 py-1 rounded-full text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                viewMode === 'watchlist'
                  ? 'bg-slate-900 dark:bg-[#23232B] text-[#EBD090] dark:text-[#E6C884] font-semibold'
                  : 'text-slate-600 dark:text-[#8E8E93] hover:text-slate-950 dark:hover:text-[#F4F4F5]'
              }`}
            >
              {lang === 'fa'
                ? `نشان‌شده‌ها · ${safePrefs.favorites.length}`
                : `Watchlist · ${safePrefs.favorites.length}`}
            </button>
          </nav>

          <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
            {telegramUser && (
              <button
                type="button"
                onClick={() => openSettings('workspace')}
                className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-slate-200/90 dark:border-white/[0.08] bg-slate-100/90 dark:bg-[#141418] text-slate-700 dark:text-[#F4F4F5] hover:bg-slate-200/80 dark:hover:bg-[#222227] text-xs whitespace-nowrap transition-colors"
              >
                <User className="w-3.5 h-3.5 text-indigo-500 dark:text-indigo-400" />
                <span className="max-w-[110px] truncate">
                  {telegramUser.username
                    ? `@${telegramUser.username}`
                    : (telegramUser.first_name ?? (lang === 'fa' ? 'معامله‌گر' : 'Trader'))}
                </span>
              </button>
            )}

            {isAdmin && (
              <button
                type="button"
                onClick={() => openSettings('api-control')}
                className="px-3 py-1.5 rounded-full text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 bg-slate-900 dark:bg-[#2B2B30] hover:bg-slate-800 dark:hover:bg-[#34343B] text-[#EBD090] dark:text-[#E6C884] border border-slate-800 dark:border-[#E6C884]/20"
              >
                <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                <span>{lang === 'fa' ? 'مرکز API' : 'API Center'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => void loadMarketData({ force: true })}
              disabled={refreshing}
              aria-label={lang === 'fa' ? 'به‌روزرسانی داده‌های بازار' : 'Refresh market data'}
              title={lang === 'fa' ? 'به‌روزرسانی داده‌های بازار' : 'Refresh market data'}
              className="w-8 h-8 rounded-full border border-slate-200/90 dark:border-white/[0.08] bg-slate-100/90 dark:bg-[#141418] hover:bg-slate-200/80 dark:hover:bg-[#222227] text-slate-600 dark:text-[#F4F4F5] flex items-center justify-center transition-colors shrink-0 disabled:opacity-60"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin text-indigo-500 dark:text-indigo-400' : ''}`}
              />
            </button>

            <button
              type="button"
              aria-label={lang === 'fa' ? 'باز کردن تنظیمات' : 'Open Terminal Settings'}
              title={lang === 'fa' ? 'تنظیمات' : 'Settings'}
              onClick={() => openSettings('workspace')}
              className="flex w-8 h-8 rounded-full border border-slate-200/90 dark:border-white/[0.08] bg-slate-100/90 dark:bg-[#141418] hover:bg-slate-200/80 dark:hover:bg-[#222227] text-slate-600 dark:text-[#F4F4F5] items-center justify-center transition-colors shrink-0"
            >
              <Settings className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={() => setFiltersOpen(true)}
              className="px-3.5 py-1.5 rounded-full bg-indigo-500 hover:bg-indigo-400 text-white font-semibold text-xs flex items-center gap-1.5 transition-all whitespace-nowrap shrink-0 shadow-[0_0_20px_rgba(99,102,241,0.32)]"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>
                {lang === 'fa' ? 'فیلترها' : 'Manage Filters'}
                {activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}
              </span>
            </button>
          </div>
        </div>

        {/* Compact Trade Excel Controls Bar: Quote Currency, Quick Filter, Bullish/Bearish Arrows */}
        <section className="rounded-2xl bg-white/95 dark:bg-[#141418] border border-slate-200/90 dark:border-white/[0.08] p-3">
          <div className="flex items-center gap-2 flex-wrap">
            {/* Quote Currency Segmented Track */}
            <div
              role="group"
              aria-label={lang === 'fa' ? 'ارز مبنا' : 'Quote currency'}
              className="inline-flex items-center p-0.5 rounded-full bg-slate-100/90 dark:bg-[#0D0D10] border border-slate-200/90 dark:border-white/[0.08]"
            >
              <button
                type="button"
                onClick={() => handleQuoteCurrencyChange('USD')}
                className={`px-3 py-1 rounded-full text-xs font-semibold font-mono-tabular transition-colors whitespace-nowrap shrink-0 ${
                  safePrefs.quoteCurrency === 'USD'
                    ? 'bg-slate-900 dark:bg-[#23232B] text-white'
                    : 'text-slate-600 dark:text-[#8E8E93] hover:text-slate-950 dark:hover:text-[#F4F4F5]'
                }`}
              >
                $ USD
              </button>
              <button
                type="button"
                onClick={() => handleQuoteCurrencyChange('BTC')}
                className={`px-3 py-1 rounded-full text-xs font-semibold font-mono-tabular transition-colors whitespace-nowrap shrink-0 ${
                  safePrefs.quoteCurrency === 'BTC'
                    ? 'bg-slate-900 dark:bg-[#23232B] text-[#EBD090] dark:text-[#E6C884]'
                    : 'text-slate-600 dark:text-[#8E8E93] hover:text-slate-950 dark:hover:text-[#F4F4F5]'
                }`}
              >
                ₿ BTC
              </button>
            </div>

              <QuickVolumeFilter
                lang={lang}
                btcVolumeFilter={safePrefs.btcVolumeFilter}
                listingAgeFilter={safePrefs.listingAgeFilter}
                trendFilter={safePrefs.trendFilter}
                quoteCurrency={safePrefs.quoteCurrency}
                matchCount={filteredAndSortedCoins.length}
                newCoinsCount={newCoinsCount}
                onChangeBtcVolume={(next) => persistPatch({ btcVolumeFilter: next })}
                onChangeListingAge={(next: ListingAgeFilter) =>
                  persistPatch({ listingAgeFilter: next })
                }
                onChangeTrendFilter={handleTrendFilterChange}
                onResetQuickFilters={() =>
                  persistPatch({
                    btcVolumeFilter: DEFAULT_PREFERENCES.btcVolumeFilter,
                    listingAgeFilter: 'all',
                    trendFilter: { ...DEFAULT_TREND_FILTER },
                    excludeStablecoins: true,
                  })
                }
              />

              {/* Directional Bullish ↑ / Bearish ↓ Arrows + Multi-Timeframe Selector */}
              <TrendDirectionFilter
                lang={lang}
                trendFilter={safePrefs.trendFilter}
                quoteCurrency={safePrefs.quoteCurrency}
                bullishCount={trendCounts.bullish}
                bearishCount={trendCounts.bearish}
                onChange={handleTrendFilterChange}
              />

              {showClearButton && (
                <button
                  type="button"
                  onClick={handleResetAllFilters}
                  className="px-3 py-1.5 rounded-full text-xs font-medium border border-slate-200/90 dark:border-white/[0.08] bg-slate-100/90 dark:bg-[#17171B] text-slate-600 dark:text-[#8E8E93] hover:text-slate-950 dark:hover:text-[#F4F4F5] transition-colors whitespace-nowrap shrink-0"
                >
                  {lang === 'fa' ? 'پاک‌کردن فیلترها' : 'Clear Filters'}
                </button>
              )}
          </div>
        </section>

        {/* Market Display: Cards Layout */}
        <CoinCardList
          lang={lang}
          coins={filteredAndSortedCoins}
          loading={loadingMarket}
          error={marketError}
          quoteCurrency={safePrefs.quoteCurrency}
          trendFilter={safePrefs.trendFilter}
          favorites={safePrefs.favorites}
          onToggleFavorite={handleToggleFavorite}
          sortKey={safePrefs.sortKey}
          sortOrder={safePrefs.sortOrder}
          onSortChange={handleSortChange}
          onSelectCoin={handleSelectCoin}
          sparklines={sparklines}
          liquidityMap={liquidityMap}
          page={page}
          pageSize={safePrefs.pageSize}
          onPageChange={setPage}
          onRetry={() => void loadMarketData({ force: true })}
          onOpenSettings={() => openSettings(isAdmin ? 'api-control' : 'workspace')}
          isKeyMissing={status !== null && !status.liveCoinWatchConfigured}
        />
      </div>

      {/* Manage Filters Modal */}
      <ManageFiltersModal
        open={filtersOpen}
        onClose={() => setFiltersOpen(false)}
        lang={lang}
        quoteCurrency={safePrefs.quoteCurrency}
        activeRules={safePrefs.activeRules}
        excludeStablecoins={safePrefs.excludeStablecoins}
        btcVolumeFilter={safePrefs.btcVolumeFilter}
        trendFilter={safePrefs.trendFilter}
        listingAgeFilter={safePrefs.listingAgeFilter}
        savedPresets={safePrefs.savedPresets}
        onApply={handleApplyFilters}
        onSavePreset={handleSavePreset}
        onDeletePreset={handleDeletePreset}
        onResetAll={handleResetAllFilters}
      />

      {/* Coin Details & Interactive Chart Drawer */}
      <CoinDetailsDrawer
        coin={selectedCoin}
        quoteCurrency={safePrefs.quoteCurrency}
        marketUpdatedAt={overview?.updatedAt ?? null}
        onClose={() => handleSelectCoin(null)}
        isFavorite={
          selectedCoin
            ? safePrefs.favorites.includes(selectedCoin.code.toUpperCase())
            : false
        }
        onToggleFavorite={handleToggleFavorite}
        preferredTimeframe={safePrefs.chartTimeframe}
        onTimeframeChange={(tf: ChartTimeframe) => persistPatch({ chartTimeframe: tf })}
        priceAlerts={safePrefs.priceAlerts}
        onAddAlert={handleAddPriceAlert}
        onRemoveAlert={(id: string) =>
          persistPatch({
            priceAlerts: safePrefs.priceAlerts.filter((a) => a.id !== id),
          })
        }
        customGroups={safePrefs.customGroups}
        onToggleCoinInGroup={handleToggleCoinInGroup}
        onOpenGroupsManager={() => setGroupsOpen(true)}
        isInMainWatchlist={
          selectedCoin
            ? mainWatchlistCodes.has(selectedCoin.code.toUpperCase()) ||
              mainWatchlistCodes.has(cleanCoinSymbol(selectedCoin.code).toUpperCase())
            : false
        }
        onAddToMainWatchlist={onAddToWatchlist}
        onOpenInChart={onOpenCoinChart}
        lang={lang}
        theme={theme}
      />

      {/* Personal Custom Categories & Groups Modal */}
      <CustomGroupsModal
        lang={lang}
        open={groupsOpen}
        onClose={() => setGroupsOpen(false)}
        groups={safePrefs.customGroups}
        selectedGroupId={safePrefs.selectedGroupId}
        coins={coins}
        onSelectGroup={(groupId) => persistPatch({ selectedGroupId: groupId })}
        onSaveGroup={handleSaveGroup}
        onDeleteGroup={handleDeleteGroup}
      />

      {/* Settings & Workspace Layout Modal */}
      <SettingsModal
        lang={lang}
        open={settingsOpen}
        initialSection={settingsInitialSection}
        onClose={() => setSettingsOpen(false)}
        preferences={safePrefs}
        status={status}
        isTelegramMiniApp={isTelegramMiniApp}
        telegramUser={telegramUser}
        isAdmin={isAdmin}
        adminActor={adminActor}
        adminMethod={adminMethod}
        onAdminAuthChanged={refreshAdminAccess}
        onMarketSynced={() => void loadMarketData({ force: false })}
        onUpdatePreferences={persistPatch}
        onSaveLayout={handleSaveLayout}
        onRestoreLayout={handleRestoreLayout}
        onDeleteLayout={handleDeleteLayout}
        onResetWorkspace={handleResetWorkspace}
      />
    </div>
  );
}
