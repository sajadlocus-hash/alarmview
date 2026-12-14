import {
  BarChart2,
  BarChart3,
  CandlestickChart,
  ChevronDown,
} from 'lucide-react';
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  AlarmCondition,
  AlarmFrequency,
  AlarmTriggerMode,
  AppLanguage,
  AppPreferences,
  AppTheme,
  AuthSessionResponse,
  CandleBar,
  ChartInterval,
  MarketTicker,
  NotificationLog,
  PriceAlarm,
  TelegramRole,
  TelegramStatus,
  TelegramUser,
  WatchlistAsset,
  WatchlistCollection,
  WatchlistFlagColor,
} from '../shared/types';
import AlarmPanel from './components/AlarmPanel';
import AllAlarmsView from './components/AllAlarmsView';
import BottomNavBar from './components/BottomNavBar';
import CoinBadge from './components/CoinBadge';
import PreferencesControls from './components/PreferencesControls';
import TradingChart from './components/TradingChart';
import WatchlistPanel from './components/WatchlistPanel';
import { playAlarmSound, setAlarmSoundScopeKey } from './lib/alarmSounds';
import {
  formatCompactVolume,
  formatPrice,
  formatTimeframeDisplay,
} from './lib/format';
import { getTranslations } from './lib/i18n';
import { LazyErrorBoundary, lazyWithRetry } from './lib/lazyWithRetry';
import { buildScopedStorageKey } from './lib/scopedStorage';
import type { TradeExcelTelegramSummary } from './tradeExcel/TradeExcelView';
import {
  getFullscreenState,
  subscribeFullscreenChange,
  syncTelegramSafeAreaVars,
  toggleAppFullscreen,
} from './tradeExcel/utils/telegramWebApp';

const NotificationsView = lazyWithRetry(
  () => import('./components/NotificationsView'),
);
const TradeExcelView = lazyWithRetry(
  () => import('./tradeExcel/TradeExcelView'),
);
const WatchlistAnalysisView = lazyWithRetry(
  () => import('./components/WatchlistAnalysisView'),
);
const LiveCoinWatchView = lazyWithRetry(
  () => import('./liveCoinWatch/LiveCoinWatchView'),
);
const HelpGuideView = lazyWithRetry(
  () => import('./components/HelpGuideView'),
);
const AdminSettingsView = lazyWithRetry(
  () => import('./components/AdminSettingsView'),
);
const TradeChecklistView = lazyWithRetry(
  () => import('./components/TradeChecklistView'),
);
const PortfolioView = lazyWithRetry(
  () => import('./components/PortfolioView'),
);
const TradingSessionsView = lazyWithRetry(
  () => import('./components/TradingSessionsView'),
);
const TradeScenariosView = lazyWithRetry(
  () => import('./components/TradeScenariosView'),
);
const MacroNewsView = lazyWithRetry(
  () => import('./components/MacroNewsView'),
);
const HomeView = lazyWithRetry(
  () => import('./components/HomeView'),
);
const FlowView = lazyWithRetry(
  () => import('./components/FlowView'),
);

function TabLoadingFallback() {
  return (
    <div className="flex-1 flex items-center justify-center min-h-[40dvh]">
      <div className="w-5 h-5 rounded-full border-2 border-slate-300 dark:border-[#232836] border-t-[#2962FF] animate-spin" />
    </div>
  );
}

type ActiveTab =
  | 'home'
  | 'workspace'
  | 'watchlist'
  | 'alarms'
  | 'portfolio'
  | 'sessions'
  | 'scenarios'
  | 'news'
  | 'notifications'
  | 'tradeExcel'
  | 'checklist'
  | 'flow'
  | 'liveCoinWatch'
  | 'adminSettings'
  | 'help';

const ALLOWED_DEEP_LINK_TABS = new Set<ActiveTab>([
  'home',
  'workspace',
  'watchlist',
  'alarms',
  'portfolio',
  'sessions',
  'scenarios',
  'news',
  'notifications',
  'tradeExcel',
  'checklist',
  'flow',
  'liveCoinWatch',
  'adminSettings',
  'help',
]);

function readInitialTabFromUrl(): ActiveTab {
  try {
    const raw = new URLSearchParams(window.location.search).get('tab')?.trim();
    if (raw && ALLOWED_DEEP_LINK_TABS.has(raw as ActiveTab)) {
      return raw as ActiveTab;
    }
  } catch {
    // Ignore malformed URLs
  }
  return 'home';
}

const PREF_LANG_KEY = 'alarmview_lang';
const PREF_THEME_KEY = 'alarmview_theme';
const WORKSPACE_TOKEN_KEY = 'alarmview_workspace_token';
const NOTIF_SEEN_AT_KEY = 'alarmview_notif_seen_at';

function readStoredNotifSeenAt(userScopeKey?: string): number {
  try {
    const raw = window.localStorage.getItem(
      buildScopedStorageKey(NOTIF_SEEN_AT_KEY, userScopeKey),
    );
    const num = raw ? Number(raw) : 0;
    return Number.isFinite(num) && num > 0 ? num : 0;
  } catch {
    return 0;
  }
}

function readStoredLanguage(): AppLanguage {
  try {
    return window.localStorage.getItem(PREF_LANG_KEY) === 'en' ? 'en' : 'fa';
  } catch {
    return 'fa';
  }
}

function readStoredTheme(): AppTheme {
  try {
    return window.localStorage.getItem(PREF_THEME_KEY) === 'light'
      ? 'light'
      : 'dark';
  } catch {
    return 'dark';
  }
}

function readStoredWorkspaceToken(): string | null {
  try {
    const val = window.localStorage.getItem(WORKSPACE_TOKEN_KEY)?.trim();
    return val || null;
  } catch {
    return null;
  }
}

function saveStoredWorkspaceToken(token: string | null): void {
  try {
    if (token) {
      window.localStorage.setItem(WORKSPACE_TOKEN_KEY, token);
    } else {
      window.localStorage.removeItem(WORKSPACE_TOKEN_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

function isSpotScopedAlarm(alarm: PriceAlarm): boolean {
  if (alarm.alarmScope === 'spot') return true;
  const note = alarm.note?.trim() ?? '';
  return (
    note.startsWith('تارگت اسپات سبد') ||
    note.startsWith('استاپ اسپات سبد') ||
    note.startsWith('Spot Target (') ||
    note.startsWith('Spot Stop (')
  );
}

function fingerprintAlarms(list: PriceAlarm[]): string {
  let out = String(list.length);
  for (let i = 0; i < list.length; i += 1) {
    const a = list[i];
    out += `|${a.id}:${a.status}:${a.targetPrice}:${a.condition}:${a.triggerMode ?? ''}:${a.confirmTimeframe ?? ''}:${a.lastTriggeredAt ?? ''}:${a.note ?? ''}:${a.alarmScope ?? ''}:${a.textOnly ? 1 : 0}:${a.showSma7 ? 1 : 0}:${a.showRsi ? 1 : 0}`;
  }
  return out;
}

function fingerprintLogs(list: NotificationLog[]): string {
  const first = list[0];
  const last = list[list.length - 1];
  return `${list.length}|${first?.id ?? ''}:${first?.deliveryStatus ?? ''}:${first?.hasChartImage ? 1 : 0}:${first?.eventType ?? ''}|${last?.id ?? ''}`;
}

function fingerprintTickers(list: MarketTicker[]): string {
  let out = String(list.length);
  for (let i = 0; i < list.length; i += 1) {
    const tk = list[i];
    out += `|${tk.symbol}:${tk.price}:${tk.change24h}`;
  }
  return out;
}

function fingerprintWatchlist(list: WatchlistAsset[]): string {
  let out = String(list.length);
  for (let i = 0; i < list.length; i += 1) {
    out += `|${list[i].symbol}`;
  }
  return out;
}

function fingerprintWatchlists(list: WatchlistCollection[]): string {
  let out = String(list.length);
  for (let i = 0; i < list.length; i += 1) {
    const wl = list[i];
    const flags = wl.flags ? Object.entries(wl.flags).map(([k, v]) => `${k}=${v}`).join(',') : '';
    out += `|${wl.id}:${wl.name}:${wl.assets.length}:${wl.assets[0]?.symbol ?? ''}:${flags}`;
  }
  return out;
}

function mergeCandleBars(
  base: CandleBar[],
  incoming: CandleBar[],
  maxBars = 12000,
): CandleBar[] {
  const byTime = new Map<number, CandleBar>();
  for (const b of base) {
    byTime.set(b.time, b);
  }
  for (const b of incoming) {
    byTime.set(b.time, b);
  }
  const merged = Array.from(byTime.values()).sort((a, b) => a.time - b.time);
  if (merged.length > maxBars) {
    return merged.slice(merged.length - maxBars);
  }
  return merged;
}

export default function App() {
  const [lang, setLang] = useState<AppLanguage>(readStoredLanguage);
  const [theme, setTheme] = useState<AppTheme>(readStoredTheme);
  const lastLocalPrefWriteRef = useRef<number>(0);
  const prefSyncVersionRef = useRef<number>(0);
  const langRef = useRef<AppLanguage>(lang);
  langRef.current = lang;
  const themeRef = useRef<AppTheme>(theme);
  themeRef.current = theme;

  const t = useMemo(() => getTranslations(lang), [lang]);
  const tRef = useRef(t);
  tRef.current = t;

  const [activeTab, setActiveTab] = useState<ActiveTab>(readInitialTabFromUrl);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(getFullscreenState);
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [workspaceToken, setWorkspaceToken] = useState<string | null>(
    readStoredWorkspaceToken,
  );
  const [workspaceId, setWorkspaceId] = useState<string | null>(null);
  const [authUser, setAuthUser] = useState<TelegramUser | null>(null);
  const [authRole, setAuthRole] = useState<TelegramRole | null>(null);
  const [authChecked, setAuthChecked] = useState<boolean>(false);
  const [telegramInitData, setTelegramInitData] = useState<string>('');
  const [verifiedAdminUser, setVerifiedAdminUser] = useState<TelegramUser | null>(
    null,
  );

  const userScopeKey = useMemo(
    () => (authUser?.chatId ? `tg_${authUser.chatId}` : workspaceId || 'ws_guest'),
    [authUser?.chatId, workspaceId],
  );

  const [watchlist, setWatchlist] = useState<WatchlistAsset[]>([
    { symbol: 'SUIUSDT', baseAsset: 'SUI', nameFa: 'سویی', nameEn: 'Sui' },
  ]);
  const [watchlists, setWatchlists] = useState<WatchlistCollection[]>(() => [
    {
      id: 'default',
      name: readStoredLanguage() === 'en' ? 'Main Watchlist' : 'واچ‌لیست اصلی',
      assets: [
        { symbol: 'SUIUSDT', baseAsset: 'SUI', nameFa: 'سویی', nameEn: 'Sui' },
      ],
      flags: {},
      createdAt: '',
    },
  ]);
  const [activeWatchlistId, setActiveWatchlistId] = useState<string>('default');
  const [tickers, setTickers] = useState<MarketTicker[]>([]);
  const [selectedSymbol, setSelectedSymbol] = useState<string>('SUIUSDT');
  const [interval, setIntervalValue] = useState<ChartInterval>('1h');
  const [alertTimeframes, setAlertTimeframes] = useState<ChartInterval[]>([
    '1h',
  ]);
  const [tfMenuOpen, setTfMenuOpen] = useState<boolean>(false);
  const tfMenuRef = useRef<HTMLDivElement | null>(null);
  const [chartType, setChartType] = useState<'candles' | 'area'>('candles');
  const [showVolume, setShowVolume] = useState<boolean>(true);
  const [bars, setBars] = useState<CandleBar[]>([]);
  const [chartSource, setChartSource] = useState<string>('');
  const [chartLoading, setChartLoading] = useState<boolean>(true);
  const [chartError, setChartError] = useState<string | null>(null);
  const [loadingMoreHistory, setLoadingMoreHistory] = useState<boolean>(false);
  const [hasMoreHistory, setHasMoreHistory] = useState<boolean>(true);

  const [alarms, setAlarms] = useState<PriceAlarm[]>([]);
  const [logs, setLogs] = useState<NotificationLog[]>([]);
  const [lastSeenNotifAt, setLastSeenNotifAt] = useState<number>(() =>
    readStoredNotifSeenAt(userScopeKey),
  );
  const [telegramStatus, setTelegramStatus] = useState<TelegramStatus | null>(
    null,
  );
  const [draftPrice, setDraftPrice] = useState<string>('');

  const draftPriceTouchedRef = useRef(false);
  const klineAbortRef = useRef<AbortController | null>(null);
  const olderKlineAbortRef = useRef<AbortController | null>(null);
  const klineReqSeqRef = useRef<number>(0);
  const loadingMoreHistoryRef = useRef<boolean>(false);
  const hasMoreHistoryRef = useRef<boolean>(true);
  const lastOlderBeforeRef = useRef<number | null>(null);
  const lastAlarmMutationAtRef = useRef<number>(0);
  const lastWatchlistMutationAtRef = useRef<number>(0);
  const activeTabRef = useRef<ActiveTab>(activeTab);
  activeTabRef.current = activeTab;
  const selectedSymbolRef = useRef<string>(selectedSymbol);
  selectedSymbolRef.current = selectedSymbol;
  const prevActiveTabRef = useRef<ActiveTab>(activeTab);
  const alarmsFpRef = useRef<string>('');
  const logsFpRef = useRef<string>('');
  const seenLogIdsRef = useRef<Set<string>>(new Set());
  const logsHydratedRef = useRef<boolean>(false);
  const tickersFpRef = useRef<string>('');
  const watchlistFpRef = useRef<string>('');
  const watchlistsFpRef = useRef<string>('');
  const alarmsInFlightRef = useRef<boolean>(false);
  const tickersInFlightRef = useRef<boolean>(false);

  const tickersRef = useRef(tickers);
  tickersRef.current = tickers;
  const barsRef = useRef(bars);
  barsRef.current = bars;
  const alarmsRef = useRef(alarms);
  alarmsRef.current = alarms;

  // Sync HTML root attributes (dark class, RTL/LTR dir, lang, title) and localStorage
  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', theme === 'dark');
    root.lang = lang;
    root.dir = lang === 'fa' ? 'rtl' : 'ltr';
    document.title = t.docTitle;
    try {
      window.localStorage.setItem(PREF_LANG_KEY, lang);
      window.localStorage.setItem(PREF_THEME_KEY, theme);
    } catch {
      // Ignore storage errors
    }
  }, [lang, theme, t.docTitle]);

  const showToast = useCallback(
    (_text: string, _type: 'info' | 'success' | 'error' = 'info') => {
      // On-screen toast banners disabled per user preference
    },
    [],
  );

  const authHeaders = useCallback(
    (extra: Record<string, string> = {}): Record<string, string> => {
      const headers: Record<string, string> = {
        'X-Requested-With': 'XMLHttpRequest',
        'X-App-Language': langRef.current,
        ...extra,
      };
      if (authToken) {
        headers.Authorization = `Bearer ${authToken}`;
      }
      if (workspaceToken) {
        headers['X-Workspace-Token'] = workspaceToken;
      }
      if (telegramInitData) {
        headers['X-Telegram-Init-Data'] = telegramInitData;
      }
      return headers;
    },
    [authToken, telegramInitData, workspaceToken],
  );

  const persistPreferences = useCallback(
    async (patch: Partial<AppPreferences>) => {
      lastLocalPrefWriteRef.current = Date.now();
      prefSyncVersionRef.current += 1;
      try {
        await fetch('/api/preferences', {
          method: 'PATCH',
          headers: authHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify(patch),
        });
      } catch {
        // Silent
      }
    },
    [authHeaders],
  );

  const fetchPreferences = useCallback(async () => {
    try {
      if (Date.now() - lastLocalPrefWriteRef.current < 4000) return;
      const reqVersion = prefSyncVersionRef.current;
      const res = await fetch('/api/preferences', {
        headers: authHeaders(),
      });
      if (!res.ok) return;
      const data = (await res.json()) as Partial<AppPreferences> & {
        persisted?: boolean;
      };
      if (
        reqVersion !== prefSyncVersionRef.current ||
        Date.now() - lastLocalPrefWriteRef.current < 4000
      ) {
        return;
      }
      // Keep UI language strictly per-browser in localStorage; never overwrite it from server state
      if (data.persisted === false) {
        return;
      }
      if (data.theme === 'dark' || data.theme === 'light') {
        setTheme((prev) => (prev === data.theme ? prev : data.theme!));
      }
    } catch {
      // Silent retry
    }
  }, [authHeaders]);

  const handleToggleLanguage = useCallback(() => {
    const nextLang: AppLanguage = langRef.current === 'fa' ? 'en' : 'fa';
    lastLocalPrefWriteRef.current = Date.now();
    prefSyncVersionRef.current += 1;
    setLang(nextLang);
    try {
      window.localStorage.setItem(PREF_LANG_KEY, nextLang);
    } catch {
      // Ignore storage errors
    }
    if (authToken) {
      void persistPreferences({ language: nextLang });
    }
    const nextT = getTranslations(nextLang);
    showToast(
      nextLang === 'en' ? nextT.prefs.langChangedEn : nextT.prefs.langChangedFa,
      'info',
    );
  }, [authToken, persistPreferences, showToast]);

  const handleToggleTheme = useCallback(() => {
    const nextTheme: AppTheme = themeRef.current === 'dark' ? 'light' : 'dark';
    lastLocalPrefWriteRef.current = Date.now();
    prefSyncVersionRef.current += 1;
    setTheme(nextTheme);
    try {
      window.localStorage.setItem(PREF_THEME_KEY, nextTheme);
    } catch {
      // Ignore storage errors
    }
    void persistPreferences({ theme: nextTheme });
    showToast(
      nextTheme === 'dark'
        ? tRef.current.prefs.themeChangedDark
        : tRef.current.prefs.themeChangedLight,
      'info',
    );
  }, [persistPreferences, showToast]);

  const handleAuthenticated = useCallback(
    (
      user: TelegramUser,
      sessionToken: string,
      role?: TelegramRole | null,
    ) => {
      setAuthUser(user);
      setAuthToken(sessionToken);
      setAuthRole(role ?? null);
      setAuthChecked(true);
      showToast(
        `${tRef.current.toasts.welcomePrefix} ${user.firstName}${tRef.current.toasts.welcomeSuffix}`,
        'success',
      );
    },
    [showToast],
  );

  const handleLogout = useCallback(() => {
    void fetch('/api/auth/logout', {
      method: 'POST',
      headers: authHeaders(),
    }).catch(() => {});
    setAuthToken(null);
    setAuthUser(null);
    setAuthRole(null);
    alarmsFpRef.current = '';
    logsFpRef.current = '';
    seenLogIdsRef.current.clear();
    logsHydratedRef.current = false;
    setAlarms([]);
    setLogs([]);
    setActiveTab('workspace');
    showToast(tRef.current.toasts.loggedOut, 'info');
  }, [authHeaders, showToast]);

  const fetchAlarmsAndLogs = useCallback(async () => {
    if (alarmsInFlightRef.current) return;
    alarmsInFlightRef.current = true;
    const reqStartedAt = Date.now();
    try {
      const res = await fetch('/api/alarms', {
        cache: 'no-store',
        headers: authHeaders(),
      });
      if ((res.status === 401 || res.status === 403) && authToken) {
        const errData = (await res.json().catch(() => ({}))) as {
          error?: string;
        };
        setAuthToken(null);
        setAuthUser(null);
        setAuthRole(null);
        alarmsFpRef.current = '';
        logsFpRef.current = '';
        seenLogIdsRef.current.clear();
        logsHydratedRef.current = false;
        setAlarms([]);
        setLogs([]);
        showToast(errData.error || tRef.current.toasts.loggedOut, 'error');
        return;
      }
      if (!res.ok) return;
      const data = (await res.json()) as {
        alarms: PriceAlarm[];
        logs: NotificationLog[];
      };
      if (reqStartedAt < lastAlarmMutationAtRef.current) return;

      const nextAlarms = data.alarms ?? [];
      const nextLogs = data.logs ?? [];
      const curLang = langRef.current;

      const prevActiveIds = new Set(
        alarmsRef.current
          .filter((a) => a.status === 'active')
          .map((a) => a.id),
      );
      const newlyTriggered = nextAlarms.find(
        (a) => a.status === 'triggered' && prevActiveIds.has(a.id),
      );
      let playedSoundForPriceAlarm = false;
      if (newlyTriggered) {
        playedSoundForPriceAlarm = true;
        playAlarmSound();
        const isCandleClose = newlyTriggered.triggerMode === 'candle_close';
        const displayPrice = formatPrice(
          isCandleClose
            ? (newlyTriggered.lastEvaluatedPrice ?? newlyTriggered.createdPrice)
            : newlyTriggered.targetPrice,
        );
        const tfBadge = formatTimeframeDisplay(
          newlyTriggered.confirmTimeframe ??
            newlyTriggered.timeframes?.[0] ??
            '1h',
        );
        showToast(
          isCandleClose
            ? curLang === 'en'
              ? `${newlyTriggered.baseAsset} (${tfBadge}) candle closed at $${displayPrice} · Moved to Triggered`
              : `کندل ${tfBadge} ارز ${newlyTriggered.baseAsset} روی $${displayPrice} بسته شد و آلارم ارسال گردید`
            : curLang === 'en'
              ? `${newlyTriggered.baseAsset} reached $${displayPrice} · Cleared from chart & moved to Triggered`
              : `آلارم ${newlyTriggered.baseAsset} روی $${displayPrice} عمل کرد، از چارت پاک شد و به بخش عمل‌کرده رفت`,
          'info',
        );
      }

      if (!logsHydratedRef.current) {
        for (const l of nextLogs) {
          seenLogIdsRef.current.add(l.id);
        }
        logsHydratedRef.current = true;
      } else {
        const nowMs = Date.now();
        let shouldPlayEventSound = false;
        for (const l of nextLogs) {
          if (!seenLogIdsRef.current.has(l.id)) {
            seenLogIdsRef.current.add(l.id);
            const ev = l.eventType;
            if (
              ev === 'session' ||
              ev === 'news' ||
              ev === 'portfolio_stop' ||
              ev === 'portfolio_target' ||
              ev === 'test'
            ) {
              const createdMs = Date.parse(l.createdAt);
              if (!Number.isFinite(createdMs) || nowMs - createdMs <= 120_000) {
                shouldPlayEventSound = true;
              }
            }
          }
        }
        if (shouldPlayEventSound && !playedSoundForPriceAlarm) {
          playAlarmSound();
        }
      }

      const nextAlarmsFp = fingerprintAlarms(nextAlarms);
      if (nextAlarmsFp !== alarmsFpRef.current) {
        alarmsFpRef.current = nextAlarmsFp;
        setAlarms(nextAlarms);
      }
      const nextLogsFp = fingerprintLogs(nextLogs);
      if (nextLogsFp !== logsFpRef.current) {
        logsFpRef.current = nextLogsFp;
        setLogs(nextLogs);
      }
    } catch {
      // Silent retry
    } finally {
      alarmsInFlightRef.current = false;
    }
  }, [authHeaders, authToken, showToast]);

  const fetchTickers = useCallback(async (forceFresh = false, symbolOverride?: string) => {
    if (!forceFresh && tickersInFlightRef.current) return;
    tickersInFlightRef.current = true;
    const reqStartedAt = Date.now();
    try {
      const params = new URLSearchParams();
      if (forceFresh) params.set('fresh', '1');
      const activeSym = (symbolOverride ?? selectedSymbolRef.current).trim().toUpperCase();
      if (activeSym && activeSym.endsWith('USDT')) {
        params.set('symbols', activeSym);
      }
      const qs = params.toString();
      const res = await fetch(
        qs ? `/api/market/tickers?${qs}` : '/api/market/tickers',
        {
          cache: 'no-store',
          headers: authHeaders(),
        },
      );
      if (!res.ok) return;
      const data = (await res.json()) as {
        tickers: MarketTicker[];
        watchlist: WatchlistAsset[];
        watchlists?: WatchlistCollection[];
        activeWatchlistId?: string;
        triggeredCount?: number;
      };
      if (Array.isArray(data.tickers)) {
        const nextTickersFp = fingerprintTickers(data.tickers);
        if (nextTickersFp !== tickersFpRef.current) {
          tickersFpRef.current = nextTickersFp;
          setTickers(data.tickers);
        }
      }
      if (reqStartedAt >= lastWatchlistMutationAtRef.current) {
        if (Array.isArray(data.watchlist)) {
          const nextWlFp = fingerprintWatchlist(data.watchlist);
          if (nextWlFp !== watchlistFpRef.current) {
            watchlistFpRef.current = nextWlFp;
            setWatchlist(data.watchlist);
          }
        }
        if (Array.isArray(data.watchlists) && data.watchlists.length > 0) {
          const nextWlsFp = fingerprintWatchlists(data.watchlists);
          if (nextWlsFp !== watchlistsFpRef.current) {
            watchlistsFpRef.current = nextWlsFp;
            setWatchlists(data.watchlists);
          }
        }
        if (typeof data.activeWatchlistId === 'string') {
          setActiveWatchlistId((prev) =>
            prev === data.activeWatchlistId ? prev : data.activeWatchlistId!,
          );
        }
      }
      if (data.triggeredCount && data.triggeredCount > 0) {
        void fetchAlarmsAndLogs();
      }
    } catch {
      // Silent retry
    } finally {
      tickersInFlightRef.current = false;
    }
  }, [authHeaders, fetchAlarmsAndLogs]);

  const fetchTelegramStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/telegram/status', {
        cache: 'no-store',
        headers: authHeaders(),
      });
      if (!res.ok) return;
      const data = (await res.json()) as TelegramStatus;
      setTelegramStatus((prev) => {
        if (
          prev &&
          prev.configured === data.configured &&
          prev.hasToken === data.hasToken &&
          prev.hasChatId === data.hasChatId &&
          prev.ownerClaimed === data.ownerClaimed &&
          prev.maskedToken === data.maskedToken &&
          prev.chatId === data.chatId &&
          prev.botUsername === data.botUsername &&
          prev.botName === data.botName &&
          prev.publicUrl === data.publicUrl &&
          prev.effectiveOrigin === data.effectiveOrigin
        ) {
          return prev;
        }
        return data;
      });
    } catch {
      // Silent
    }
  }, [authHeaders]);

  const fetchKlines = useCallback(
    async (
      symbol: string,
      tf: ChartInterval,
      isInitial = false,
      forceFresh = false,
    ) => {
      if (isInitial) {
        olderKlineAbortRef.current?.abort();
        olderKlineAbortRef.current = null;
        loadingMoreHistoryRef.current = false;
        hasMoreHistoryRef.current = true;
        lastOlderBeforeRef.current = null;
        setLoadingMoreHistory(false);
        setHasMoreHistory(true);
        setBars([]);
        setChartSource('');
        setChartLoading(true);
        setChartError(null);
      }

      klineAbortRef.current?.abort();
      const controller = new AbortController();
      klineAbortRef.current = controller;
      const reqSeq = ++klineReqSeqRef.current;

      try {
        const freshQuery = forceFresh ? '&fresh=1' : '';
        const limitQuery = isInitial ? '&limit=1000' : '&limit=300';
        const res = await fetch(
          `/api/market/klines?symbol=${encodeURIComponent(symbol)}&interval=${encodeURIComponent(tf)}${limitQuery}${freshQuery}`,
          { signal: controller.signal, cache: 'no-store' },
        );
        const data = (await res.json()) as {
          bars?: CandleBar[];
          source?: string;
          hasMore?: boolean;
          error?: string;
        };
        if (reqSeq !== klineReqSeqRef.current) return;
        if (!res.ok || !Array.isArray(data.bars)) {
          throw new Error(data.error ?? t.chart.chartFetchFailed);
        }
        const incomingBars = data.bars;
        if (isInitial) {
          setBars(incomingBars);
          const canLoadMore = data.hasMore ?? incomingBars.length >= 20;
          hasMoreHistoryRef.current = canLoadMore;
          setHasMoreHistory(canLoadMore);
        } else {
          setBars((prev) =>
            prev.length === 0 ? incomingBars : mergeCandleBars(prev, incomingBars),
          );
        }
        setChartSource(data.source ?? '');
        setChartError(null);
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        if (reqSeq !== klineReqSeqRef.current) return;
        if (isInitial) {
          setBars([]);
          setChartError(
            err instanceof Error ? err.message : t.chart.chartFetchFailed,
          );
        }
      } finally {
        if (reqSeq === klineReqSeqRef.current) {
          setChartLoading(false);
        }
      }
    },
    [t.chart.chartFetchFailed],
  );

  const handleLoadOlderKlines = useCallback(
    async (oldestBarTime: number) => {
      if (
        !Number.isFinite(oldestBarTime) ||
        oldestBarTime <= 0 ||
        loadingMoreHistoryRef.current ||
        !hasMoreHistoryRef.current ||
        lastOlderBeforeRef.current === oldestBarTime
      ) {
        return;
      }

      const activeSeq = klineReqSeqRef.current;
      loadingMoreHistoryRef.current = true;
      lastOlderBeforeRef.current = oldestBarTime;
      setLoadingMoreHistory(true);

      olderKlineAbortRef.current?.abort();
      const controller = new AbortController();
      olderKlineAbortRef.current = controller;

      try {
        const res = await fetch(
          `/api/market/klines?symbol=${encodeURIComponent(selectedSymbol)}&interval=${encodeURIComponent(interval)}&limit=1000&before=${Math.floor(oldestBarTime)}`,
          { signal: controller.signal, cache: 'no-store' },
        );
        const data = (await res.json()) as {
          bars?: CandleBar[];
          hasMore?: boolean;
        };
        if (activeSeq !== klineReqSeqRef.current) return;
        if (!res.ok || !Array.isArray(data.bars)) {
          lastOlderBeforeRef.current = null;
          return;
        }
        const olderBars = data.bars.filter((b) => b.time < oldestBarTime);
        if (olderBars.length === 0) {
          hasMoreHistoryRef.current = false;
          setHasMoreHistory(false);
          return;
        }
        setBars((prev) => mergeCandleBars(olderBars, prev));
        const moreLeft = data.hasMore ?? olderBars.length >= 20;
        hasMoreHistoryRef.current = moreLeft;
        setHasMoreHistory(moreLeft);
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        lastOlderBeforeRef.current = null;
      } finally {
        if (activeSeq === klineReqSeqRef.current) {
          loadingMoreHistoryRef.current = false;
          setLoadingMoreHistory(false);
        }
      }
    },
    [interval, selectedSymbol],
  );

  // Handle Telegram Mini App initData or ?tg_login=... deep-link
  useEffect(() => {
    const tgWebApp = (
      window as unknown as {
        Telegram?: {
          WebApp?: {
            initData?: string;
            ready?: () => void;
            expand?: () => void;
          };
        };
      }
    ).Telegram?.WebApp;

    if (tgWebApp) {
      tgWebApp.ready?.();
      tgWebApp.expand?.();
      syncTelegramSafeAreaVars();
    }

    const params = new URLSearchParams(window.location.search);
    const tgLoginToken = params.get('tg_login');
    const webAppInitData = tgWebApp?.initData?.trim() || '';
    if (webAppInitData) {
      setTelegramInitData(webAppInitData);
    }

    // Strictly verify Telegram WebApp initData with backend before ever showing Admin Settings
    let adminVerifyCancelled = false;
    if (webAppInitData) {
      void (async () => {
        try {
          const accessRes = await fetch('/api/admin/access', {
            cache: 'no-store',
            headers: {
              'X-Telegram-Init-Data': webAppInitData,
              'X-Requested-With': 'XMLHttpRequest',
            },
          });
          if (!adminVerifyCancelled && accessRes.ok) {
            const accessData = (await accessRes.json()) as {
              authorized?: boolean;
              user?: TelegramUser;
            };
            if (accessData.authorized && accessData.user) {
              setVerifiedAdminUser(accessData.user);
            } else {
              setVerifiedAdminUser(null);
            }
          } else if (!adminVerifyCancelled) {
            setVerifiedAdminUser(null);
          }
        } catch {
          if (!adminVerifyCancelled) setVerifiedAdminUser(null);
        }
      })();
    } else {
      setVerifiedAdminUser(null);
    }

    if (tgLoginToken) {
      window.history.replaceState({}, '', window.location.pathname);
      void (async () => {
        try {
          const res = await fetch('/api/auth/telegram/exchange', {
            method: 'POST',
            cache: 'no-store',
            headers: {
              'Content-Type': 'application/json',
              'X-Requested-With': 'XMLHttpRequest',
            },
            body: JSON.stringify({ token: tgLoginToken }),
          });
          const data = (await res.json()) as {
            ok?: boolean;
            sessionToken?: string;
            user?: TelegramUser;
            role?: TelegramRole | null;
            error?: string;
          };
          if (res.ok && data.ok && data.sessionToken && data.user) {
            handleAuthenticated(data.user, data.sessionToken, data.role);
          } else {
            showToast(data.error ?? tRef.current.toasts.loginExpired, 'error');
          }
        } catch {
          showToast(tRef.current.toasts.loginVerifyError, 'error');
        } finally {
          setAuthChecked(true);
        }
      })();
      return;
    }

    let cancelled = false;
    void (async () => {
      try {
        const storedWs = readStoredWorkspaceToken();
        const sessionHeaders: Record<string, string> = {
          'X-Requested-With': 'XMLHttpRequest',
        };
        if (storedWs) {
          sessionHeaders['X-Workspace-Token'] = storedWs;
        }
        if (webAppInitData) {
          sessionHeaders['X-Telegram-Init-Data'] = webAppInitData;
        }
        const sessionRes = await fetch('/api/auth/session', {
          cache: 'no-store',
          headers: sessionHeaders,
        });
        if (sessionRes.ok) {
          const sessionData = (await sessionRes.json()) as AuthSessionResponse;
          if (!cancelled && sessionData.workspaceId) {
            setWorkspaceId(sessionData.workspaceId);
          }
          if (!cancelled && sessionData.workspaceToken) {
            setWorkspaceToken(sessionData.workspaceToken);
            saveStoredWorkspaceToken(sessionData.workspaceToken);
          }
          if (
            !cancelled &&
            sessionData.authenticated &&
            sessionData.user &&
            sessionData.sessionToken
          ) {
            setAuthUser(sessionData.user);
            setAuthToken(sessionData.sessionToken);
            setAuthRole(sessionData.role ?? null);
          }
        }
      } catch {
        // Ignore session check failure and try Mini App initData if present
      }

      if (!cancelled && webAppInitData) {
        try {
          const res = await fetch('/api/auth/telegram/webapp', {
            method: 'POST',
            cache: 'no-store',
            headers: {
              'Content-Type': 'application/json',
              'X-Requested-With': 'XMLHttpRequest',
            },
            body: JSON.stringify({ initData: webAppInitData }),
          });
          const data = (await res.json()) as {
            ok?: boolean;
            sessionToken?: string;
            user?: TelegramUser;
            role?: TelegramRole | null;
            error?: string;
          };
          if (!cancelled && res.ok && data.ok && data.sessionToken && data.user) {
            handleAuthenticated(data.user, data.sessionToken, data.role);
          } else if (!cancelled && data.error) {
            showToast(data.error, 'error');
          }
        } catch {
          // Silent fallback
        }
      }

      if (!cancelled) {
        setAuthChecked(true);
      }
    })();

    return () => {
      cancelled = true;
      adminVerifyCancelled = true;
    };
  }, [handleAuthenticated, showToast]);

  useEffect(() => {
    void fetchTelegramStatus();

    const statusTimer = window.setInterval(() => {
      if (document.hidden) return;
      void fetchTelegramStatus();
    }, 30000);

    const handleVisibility = () => {
      if (!document.hidden) {
        void fetchTelegramStatus();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      window.clearInterval(statusTimer);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [fetchTelegramStatus, authUser?.chatId]);

  useEffect(() => {
    setAlarmSoundScopeKey(userScopeKey);
    setLastSeenNotifAt(readStoredNotifSeenAt(userScopeKey));
  }, [userScopeKey]);

  const prevUserScopeRef = useRef<string>(userScopeKey);
  useEffect(() => {
    if (prevUserScopeRef.current === userScopeKey) return;
    prevUserScopeRef.current = userScopeKey;
    alarmsFpRef.current = '';
    logsFpRef.current = '';
    watchlistFpRef.current = '';
    watchlistsFpRef.current = '';
    setAlarms([]);
    setLogs([]);
    if (authChecked) {
      void fetchPreferences();
      void fetchAlarmsAndLogs();
      void fetchTickers(true);
    }
  }, [authChecked, fetchAlarmsAndLogs, fetchPreferences, fetchTickers, userScopeKey]);

  useEffect(() => {
    if (!authChecked) return;

    void fetchPreferences();
    void fetchTickers(false);

    const tickerTimer = window.setInterval(() => {
      if (document.hidden) return;
      if (
        activeTabRef.current !== 'workspace' &&
        activeTabRef.current !== 'watchlist' &&
        activeTabRef.current !== 'alarms' &&
        activeTabRef.current !== 'portfolio'
      ) {
        return;
      }
      void fetchTickers(false);
    }, 2500);

    const handleVisibility = () => {
      if (!document.hidden) {
        void fetchPreferences();
        void fetchTickers(false);
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    const excelPreloadTimer = window.setTimeout(() => {
      void import('./tradeExcel/TradeExcelView');
    }, 1800);

    return () => {
      window.clearInterval(tickerTimer);
      window.clearTimeout(excelPreloadTimer);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [authChecked, fetchPreferences, fetchTickers]);

  useEffect(() => {
    if (!authChecked) return;

    void fetchAlarmsAndLogs();
    let tickCount = 0;
    const timer = window.setInterval(() => {
      if (document.hidden) return;
      tickCount += 1;
      const isAlarmTab =
        activeTabRef.current === 'workspace' ||
        activeTabRef.current === 'watchlist' ||
        activeTabRef.current === 'alarms' ||
        activeTabRef.current === 'sessions' ||
        activeTabRef.current === 'news' ||
        activeTabRef.current === 'notifications';
      if (!isAlarmTab && tickCount % 4 !== 0) return;
      void fetchAlarmsAndLogs();
    }, 3000);

    const handleVisibility = () => {
      if (!document.hidden) {
        void fetchAlarmsAndLogs();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [authChecked, fetchAlarmsAndLogs]);

  useEffect(() => {
    if (!authChecked) return;
    if (prevActiveTabRef.current === activeTab) return;
    prevActiveTabRef.current = activeTab;
    if (
      activeTab === 'alarms' ||
      activeTab === 'notifications' ||
      activeTab === 'sessions' ||
      activeTab === 'news' ||
      activeTab === 'workspace' ||
      activeTab === 'watchlist'
    ) {
      void fetchAlarmsAndLogs();
    }
    if (
      activeTab === 'alarms' ||
      activeTab === 'workspace' ||
      activeTab === 'watchlist' ||
      activeTab === 'portfolio'
    ) {
      void fetchTickers(false);
    }
  }, [
    activeTab,
    authChecked,
    fetchAlarmsAndLogs,
    fetchTickers,
  ]);

  useEffect(() => {
    if (activeTab !== 'workspace') {
      return;
    }
    void fetchKlines(selectedSymbol, interval, true, true);
    if (authChecked) {
      void fetchTickers(true, selectedSymbol);
    }
    const refreshMs = interval === '1m' || interval === '5m' ? 4000 : 10000;
    const klineTimer = window.setInterval(() => {
      if (document.hidden || activeTabRef.current !== 'workspace') {
        return;
      }
      void fetchKlines(selectedSymbol, interval, false, false);
    }, refreshMs);

    const handleVisibility = () => {
      if (!document.hidden && activeTabRef.current === 'workspace') {
        void fetchKlines(selectedSymbol, interval, false, false);
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      klineAbortRef.current?.abort();
      window.clearInterval(klineTimer);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [activeTab, selectedSymbol, interval, authChecked, fetchKlines, fetchTickers]);

  const currentAsset = useMemo(
    () =>
      watchlist.find((w) => w.symbol === selectedSymbol) ?? {
        symbol: selectedSymbol,
        baseAsset: selectedSymbol.replace(/USDT$/, ''),
        nameFa: selectedSymbol.replace(/USDT$/, ''),
        nameEn: selectedSymbol.replace(/USDT$/, ''),
      },
    [watchlist, selectedSymbol],
  );

  const currentTicker = useMemo(
    () => tickers.find((tk) => tk.symbol === selectedSymbol),
    [tickers, selectedSymbol],
  );

  // Populate initial draftPrice once from live market ticker until edited or switched
  useEffect(() => {
    if (!draftPriceTouchedRef.current && !draftPrice && currentTicker) {
      setDraftPrice(String(currentTicker.price));
    }
  }, [currentTicker, draftPrice]);

  const handleDraftPriceChange = useCallback((val: string) => {
    draftPriceTouchedRef.current = true;
    setDraftPrice(val);
  }, []);

  const handleSelectInterval = useCallback((tf: ChartInterval) => {
    setIntervalValue(tf);
    setAlertTimeframes([tf]);
    setTfMenuOpen(false);
  }, []);

  useEffect(() => {
    if (!tfMenuOpen) return;
    const onPointerDownOutside = (e: PointerEvent) => {
      if (tfMenuRef.current && !tfMenuRef.current.contains(e.target as Node)) {
        setTfMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setTfMenuOpen(false);
    };
    window.addEventListener('pointerdown', onPointerDownOutside);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDownOutside);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [tfMenuOpen]);

  const handleSelectSymbol = useCallback((symbol: string) => {
    draftPriceTouchedRef.current = false;
    setSelectedSymbol(symbol);
    const nextTicker = tickersRef.current.find((tk) => tk.symbol === symbol);
    setDraftPrice(nextTicker ? String(nextTicker.price) : '');
  }, []);

  const handleAddSymbol = useCallback(
    async (symbol: string) => {
      lastWatchlistMutationAtRef.current = Date.now();
      try {
        const res = await fetch('/api/watchlist', {
          method: 'POST',
          headers: authHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({ symbol, watchlistId: activeWatchlistId }),
        });
        const data = (await res.json()) as {
          asset?: WatchlistAsset;
          watchlist?: WatchlistAsset[];
          watchlists?: WatchlistCollection[];
          activeWatchlistId?: string;
          error?: string;
        };
        if (!res.ok || !data.asset) {
          return { ok: false, error: data.error ?? t.watchlist.notFound };
        }
        lastWatchlistMutationAtRef.current = Date.now();
        if (data.watchlist) setWatchlist(data.watchlist);
        if (Array.isArray(data.watchlists)) setWatchlists(data.watchlists);
        if (typeof data.activeWatchlistId === 'string') {
          setActiveWatchlistId(data.activeWatchlistId);
        }
        await fetchTickers();
        handleSelectSymbol(data.asset.symbol);
        showToast(
          `${data.asset.baseAsset}/USDT ${t.toasts.watchlistAddedSuffix}`,
          'success',
        );
        return { ok: true };
      } catch {
        return { ok: false, error: t.toasts.serverError };
      }
    },
    [
      activeWatchlistId,
      authHeaders,
      fetchTickers,
      handleSelectSymbol,
      showToast,
      t.toasts.serverError,
      t.toasts.watchlistAddedSuffix,
      t.watchlist.notFound,
    ],
  );

  const handleRemoveSymbol = useCallback(
    async (symbol: string) => {
      lastWatchlistMutationAtRef.current = Date.now();
      try {
        const res = await fetch(
          `/api/watchlist/${encodeURIComponent(symbol)}?watchlistId=${encodeURIComponent(activeWatchlistId)}`,
          {
            method: 'DELETE',
            headers: authHeaders(),
          },
        );
        if (!res.ok) return;
        const data = (await res.json()) as {
          watchlist: WatchlistAsset[];
          watchlists?: WatchlistCollection[];
          activeWatchlistId?: string;
        };
        lastWatchlistMutationAtRef.current = Date.now();
        setWatchlist(data.watchlist);
        if (Array.isArray(data.watchlists)) setWatchlists(data.watchlists);
        if (typeof data.activeWatchlistId === 'string') {
          setActiveWatchlistId(data.activeWatchlistId);
        }
        if (selectedSymbol === symbol && data.watchlist.length > 0) {
          handleSelectSymbol(data.watchlist[0].symbol);
        }
      } catch {
        // Ignore
      }
    },
    [activeWatchlistId, authHeaders, handleSelectSymbol, selectedSymbol],
  );

  const handleSwitchWatchlist = useCallback(
    async (id: string) => {
      lastWatchlistMutationAtRef.current = Date.now();
      try {
        const res = await fetch('/api/watchlists/active', {
          method: 'PATCH',
          headers: authHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({ watchlistId: id }),
        });
        if (!res.ok) return;
        const data = (await res.json()) as {
          watchlists: WatchlistCollection[];
          activeWatchlistId: string;
          watchlist: WatchlistAsset[];
        };
        lastWatchlistMutationAtRef.current = Date.now();
        setWatchlists(data.watchlists);
        setActiveWatchlistId(data.activeWatchlistId);
        setWatchlist(data.watchlist);
        if (
          data.watchlist.length > 0 &&
          !data.watchlist.some((w) => w.symbol === selectedSymbol)
        ) {
          handleSelectSymbol(data.watchlist[0].symbol);
        }
      } catch {
        // Silent
      }
    },
    [authHeaders, handleSelectSymbol, selectedSymbol],
  );

  const handleCreateWatchlist = useCallback(
    async (name: string, copyFromCurrent: boolean): Promise<boolean> => {
      lastWatchlistMutationAtRef.current = Date.now();
      try {
        const res = await fetch('/api/watchlists', {
          method: 'POST',
          headers: authHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({
            name,
            copyFromId: copyFromCurrent ? activeWatchlistId : undefined,
          }),
        });
        if (!res.ok) return false;
        const data = (await res.json()) as {
          watchlists: WatchlistCollection[];
          activeWatchlistId: string;
          watchlist: WatchlistAsset[];
        };
        lastWatchlistMutationAtRef.current = Date.now();
        setWatchlists(data.watchlists);
        setActiveWatchlistId(data.activeWatchlistId);
        setWatchlist(data.watchlist);
        showToast(t.watchlist.watchlistCreatedToast, 'success');
        return true;
      } catch {
        return false;
      }
    },
    [activeWatchlistId, authHeaders, showToast, t.watchlist.watchlistCreatedToast],
  );

  const handleRenameWatchlist = useCallback(
    async (id: string, name: string): Promise<boolean> => {
      lastWatchlistMutationAtRef.current = Date.now();
      try {
        const res = await fetch(`/api/watchlists/${encodeURIComponent(id)}`, {
          method: 'PATCH',
          headers: authHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({ name }),
        });
        if (!res.ok) return false;
        const data = (await res.json()) as {
          watchlists: WatchlistCollection[];
          activeWatchlistId: string;
        };
        lastWatchlistMutationAtRef.current = Date.now();
        setWatchlists(data.watchlists);
        setActiveWatchlistId(data.activeWatchlistId);
        showToast(t.watchlist.watchlistRenamedToast, 'success');
        return true;
      } catch {
        return false;
      }
    },
    [authHeaders, showToast, t.watchlist.watchlistRenamedToast],
  );

  const handleDeleteWatchlist = useCallback(
    async (id: string) => {
      lastWatchlistMutationAtRef.current = Date.now();
      try {
        const res = await fetch(`/api/watchlists/${encodeURIComponent(id)}`, {
          method: 'DELETE',
          headers: authHeaders(),
        });
        if (!res.ok) return;
        const data = (await res.json()) as {
          watchlists: WatchlistCollection[];
          activeWatchlistId: string;
          watchlist: WatchlistAsset[];
        };
        lastWatchlistMutationAtRef.current = Date.now();
        setWatchlists(data.watchlists);
        setActiveWatchlistId(data.activeWatchlistId);
        setWatchlist(data.watchlist);
        if (
          data.watchlist.length > 0 &&
          !data.watchlist.some((w) => w.symbol === selectedSymbol)
        ) {
          handleSelectSymbol(data.watchlist[0].symbol);
        }
        showToast(t.watchlist.watchlistDeletedToast, 'info');
      } catch {
        // Ignore
      }
    },
    [
      authHeaders,
      handleSelectSymbol,
      selectedSymbol,
      showToast,
      t.watchlist.watchlistDeletedToast,
    ],
  );

  const handleSetFlag = useCallback(
    async (symbol: string, color: WatchlistFlagColor | null) => {
      lastWatchlistMutationAtRef.current = Date.now();
      try {
        const res = await fetch(
          `/api/watchlists/${encodeURIComponent(activeWatchlistId)}/flag`,
          {
            method: 'PATCH',
            headers: authHeaders({ 'Content-Type': 'application/json' }),
            body: JSON.stringify({ symbol, color }),
          },
        );
        if (!res.ok) return;
        const data = (await res.json()) as {
          watchlists: WatchlistCollection[];
          activeWatchlistId: string;
        };
        lastWatchlistMutationAtRef.current = Date.now();
        setWatchlists(data.watchlists);
        setActiveWatchlistId(data.activeWatchlistId);
      } catch {
        // Ignore
      }
    },
    [activeWatchlistId, authHeaders],
  );

  const handleCreateAlarm = useCallback(
    async (input: {
      symbol: string;
      targetPrice: number;
      condition: AlarmCondition;
      triggerMode?: AlarmTriggerMode;
      confirmTimeframe?: ChartInterval;
      frequency: AlarmFrequency;
      timeframes?: ChartInterval[];
      textOnly?: boolean;
      showSma7?: boolean;
      showRsi?: boolean;
      note: string;
      currentPrice?: number;
    }) => {
      lastAlarmMutationAtRef.current = Date.now();
      const payload = JSON.stringify({
        ...input,
        triggerMode: input.triggerMode ?? 'instant',
        confirmTimeframe:
          input.triggerMode === 'candle_close'
            ? input.confirmTimeframe ?? interval
            : undefined,
        createdTimeframe:
          input.triggerMode === 'candle_close'
            ? input.confirmTimeframe ?? interval
            : interval,
        timeframes: input.timeframes ?? alertTimeframes,
        textOnly: Boolean(input.textOnly),
        showSma7: !input.textOnly && Boolean(input.showSma7),
        showRsi: !input.textOnly && Boolean(input.showRsi),
      });

      const sendRequest = () =>
        fetch('/api/alarms', {
          method: 'POST',
          credentials: 'same-origin',
          headers: authHeaders({ 'Content-Type': 'application/json' }),
          body: payload,
        });

      try {
        let res: Response;
        try {
          res = await sendRequest();
        } catch {
          await new Promise((r) => window.setTimeout(r, 550));
          res = await sendRequest();
        }

        if (res.status === 502 || res.status === 503 || res.status === 504) {
          await new Promise((r) => window.setTimeout(r, 550));
          res = await sendRequest();
        }

        let data: { alarm?: PriceAlarm; error?: string } = {};
        try {
          const rawText = await res.text();
          if (rawText) {
            data = JSON.parse(rawText) as { alarm?: PriceAlarm; error?: string };
          }
        } catch {
          data = {};
        }

        if (!res.ok || !data.alarm) {
          return {
            ok: false,
            error:
              data.error ??
              (res.status >= 500
                ? `${t.toasts.serverError} (${res.status})`
                : t.toasts.serverError),
          };
        }
        lastAlarmMutationAtRef.current = Date.now();
        alarmsFpRef.current = '';
        setAlarms((prev) => [
          data.alarm!,
          ...prev.filter((a) => a.id !== data.alarm!.id),
        ]);
        showToast(
          data.alarm.triggerMode === 'candle_close' && data.alarm.confirmTimeframe
            ? `${data.alarm.baseAsset} (${data.alarm.confirmTimeframe}) ${t.toasts.alarmCreatedSuffix}`
            : `${data.alarm.baseAsset} @ $${formatPrice(data.alarm.targetPrice)} ${t.toasts.alarmCreatedSuffix}`,
          'success',
        );
        window.setTimeout(() => void fetchAlarmsAndLogs(), 700);
        return { ok: true };
      } catch {
        return { ok: false, error: t.toasts.serverError };
      }
    },
    [
      alertTimeframes,
      authHeaders,
      fetchAlarmsAndLogs,
      interval,
      showToast,
      t.toasts.alarmCreatedSuffix,
      t.toasts.serverError,
    ],
  );

  const handleQuickCreateAlarm = useCallback(
    async (input: {
      targetPrice: number;
      condition: AlarmCondition;
      triggerMode?: AlarmTriggerMode;
      confirmTimeframe?: ChartInterval;
      timeframes: ChartInterval[];
      textOnly?: boolean;
      showSma7?: boolean;
      showRsi?: boolean;
      note: string;
    }): Promise<{ ok: boolean; error?: string }> => {
      const tk = tickersRef.current.find((x) => x.symbol === selectedSymbol);
      const b = barsRef.current;
      const refPrice = tk?.price ?? b[b.length - 1]?.close ?? input.targetPrice;
      if (input.triggerMode !== 'candle_close' && input.targetPrice > 0) {
        draftPriceTouchedRef.current = true;
        setDraftPrice(String(input.targetPrice));
      }
      setAlertTimeframes(input.timeframes);
      return handleCreateAlarm({
        symbol: selectedSymbol,
        targetPrice: input.targetPrice,
        condition: input.condition,
        triggerMode: input.triggerMode ?? 'instant',
        confirmTimeframe: input.confirmTimeframe,
        frequency: 'once',
        timeframes: input.timeframes,
        textOnly: Boolean(input.textOnly),
        showSma7: Boolean(input.showSma7),
        showRsi: Boolean(input.showRsi),
        note: input.note,
        currentPrice: refPrice,
      });
    },
    [handleCreateAlarm, selectedSymbol],
  );

  const handleMoveAlarm = useCallback(
    async (alarm: PriceAlarm, newPrice: number) => {
      if (alarm.status === 'triggered') return;
      const tk = tickersRef.current.find((x) => x.symbol === alarm.symbol);
      const b = barsRef.current;
      const refPrice =
        tk?.price ??
        b[b.length - 1]?.close ??
        alarm.lastEvaluatedPrice ??
        alarm.createdPrice;
      const nextCondition: AlarmCondition =
        newPrice >= refPrice ? 'above' : 'below';

      lastAlarmMutationAtRef.current = Date.now();
      setAlarms((prev) =>
        prev.map((a) =>
          a.id === alarm.id
            ? {
                ...a,
                targetPrice: newPrice,
                condition: nextCondition,
                status: 'active',
              }
            : a,
        ),
      );

      try {
        const res = await fetch(
          `/api/alarms/${encodeURIComponent(alarm.id)}`,
          {
            method: 'PATCH',
            credentials: 'same-origin',
            headers: authHeaders({ 'Content-Type': 'application/json' }),
            body: JSON.stringify({
              targetPrice: newPrice,
              condition: nextCondition,
              status: 'active',
              chartTimeframe: interval,
            }),
          },
        );
        if (!res.ok) {
          alarmsFpRef.current = '';
          await fetchAlarmsAndLogs();
          showToast(t.toasts.alarmMoveError, 'error');
          return;
        }
        const data = (await res.json().catch(() => ({}))) as {
          alarm?: PriceAlarm;
        };
        if (!data.alarm) {
          alarmsFpRef.current = '';
          await fetchAlarmsAndLogs();
          showToast(t.toasts.alarmMoveError, 'error');
          return;
        }
        lastAlarmMutationAtRef.current = Date.now();
        alarmsFpRef.current = '';
        setAlarms((prev) =>
          prev.map((a) => (a.id === alarm.id ? data.alarm! : a)),
        );
        showToast(
          `${alarm.baseAsset} ${t.toasts.alarmMovedMid} $${formatPrice(newPrice)} ${t.toasts.alarmMovedSuffix}`,
          'success',
        );
        window.setTimeout(() => void fetchAlarmsAndLogs(), 700);
      } catch {
        alarmsFpRef.current = '';
        await fetchAlarmsAndLogs();
        showToast(t.toasts.alarmMoveError, 'error');
      }
    },
    [
      authHeaders,
      fetchAlarmsAndLogs,
      interval,
      showToast,
      t.toasts.alarmMoveError,
      t.toasts.alarmMovedMid,
      t.toasts.alarmMovedSuffix,
    ],
  );

  const handleDeleteAlarm = useCallback(
    async (id: string) => {
      const snapshot = alarmsRef.current;
      lastAlarmMutationAtRef.current = Date.now();
      alarmsFpRef.current = '';
      setAlarms((prev) => prev.filter((a) => a.id !== id));
      try {
        const res = await fetch(`/api/alarms/${encodeURIComponent(id)}`, {
          method: 'DELETE',
          credentials: 'same-origin',
          headers: authHeaders(),
        });
        if (!res.ok) {
          setAlarms(snapshot);
          await fetchAlarmsAndLogs();
          return;
        }
        lastAlarmMutationAtRef.current = Date.now();
        showToast(t.toasts.alarmDeleted, 'info');
      } catch {
        setAlarms(snapshot);
        await fetchAlarmsAndLogs();
      }
    },
    [authHeaders, fetchAlarmsAndLogs, showToast, t.toasts.alarmDeleted],
  );

  const handleClearTriggeredAlarms = useCallback(async () => {
    const snapshot = alarmsRef.current;
    lastAlarmMutationAtRef.current = Date.now();
    alarmsFpRef.current = '';
    setAlarms((prev) => prev.filter((a) => a.status !== 'triggered'));
    try {
      const res = await fetch('/api/alarms/triggered', {
        method: 'DELETE',
        credentials: 'same-origin',
        headers: authHeaders(),
      });
      if (!res.ok) {
        setAlarms(snapshot);
        await fetchAlarmsAndLogs();
        return;
      }
      lastAlarmMutationAtRef.current = Date.now();
      showToast(
        lang === 'en'
          ? 'Triggered alarms cleared.'
          : 'آلارم‌های عمل‌کرده پاکسازی شدند.',
        'info',
      );
    } catch {
      setAlarms(snapshot);
      await fetchAlarmsAndLogs();
    }
  }, [authHeaders, fetchAlarmsAndLogs, lang, showToast]);

  const markNotificationsSeen = useCallback(
    (latestIso?: string) => {
      const candidateMs = latestIso ? Date.parse(latestIso) : Date.now();
      const nextMs = Number.isFinite(candidateMs)
        ? Math.max(Date.now(), candidateMs)
        : Date.now();
      setLastSeenNotifAt(nextMs);
      try {
        window.localStorage.setItem(
          buildScopedStorageKey(NOTIF_SEEN_AT_KEY, userScopeKey),
          String(nextMs),
        );
      } catch {
        // Ignore storage errors
      }
    },
    [userScopeKey],
  );

  const handleClearLogs = useCallback(async () => {
    try {
      const res = await fetch('/api/logs', {
        method: 'DELETE',
        headers: authHeaders(),
      });
      if (res.ok) {
        logsFpRef.current = '';
        setLogs([]);
        markNotificationsSeen();
        showToast(t.toasts.logsCleared, 'info');
      }
    } catch {
      // Ignore
    }
  }, [authHeaders, markNotificationsSeen, showToast, t.toasts.logsCleared]);

  const handleSendTradeSummaryToTelegram = useCallback(
    async (summary: TradeExcelTelegramSummary) => {
      try {
        const res = await fetch('/api/telegram/send-trade-summary', {
          method: 'POST',
          headers: authHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify(summary),
        });
        const data = (await res.json()) as {
          ok: boolean;
          detail?: string;
          error?: string;
        };
        await fetchAlarmsAndLogs();
        if (data.ok) {
          showToast(
            langRef.current === 'en'
              ? 'Trade Excel summary sent to Telegram.'
              : 'گزارش خلاصه اکسل ترید به ربات تلگرام ارسال شد.',
            'success',
          );
        } else {
          showToast(data.error || t.toasts.serverError, 'error');
        }
        return data;
      } catch {
        showToast(t.toasts.serverError, 'error');
        return { ok: false, error: t.toasts.serverError };
      }
    },
    [authHeaders, fetchAlarmsAndLogs, showToast, t.toasts.serverError],
  );

  const handleShareTradePhotoToTelegram = useCallback(
    async (payload: {
      dataUrl: string;
      caption?: string;
      coin?: string;
      mode?: string;
    }) => {
      try {
        const res = await fetch('/api/trade-excel/share-photo', {
          method: 'POST',
          headers: authHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify(payload),
        });
        const rawText = await res.text();
        let data: { ok: boolean; detail?: string; error?: string } | null = null;
        try {
          data = rawText
            ? (JSON.parse(rawText) as { ok: boolean; detail?: string; error?: string })
            : null;
        } catch {
          data = null;
        }
        if (!data) {
          const fallbackError =
            res.status === 413
              ? langRef.current === 'en'
                ? 'Image file is too large for upload. Please try again.'
                : 'حجم تصویر برای ارسال زیاد است. لطفاً دوباره امتحان کنید.'
              : langRef.current === 'en'
                ? `Server error (HTTP ${res.status})`
                : `خطای سرور (کد ${res.status})`;
          showToast(fallbackError, 'error');
          return { ok: false, error: fallbackError };
        }
        void fetchAlarmsAndLogs();
        if (data.ok) {
          showToast(
            langRef.current === 'en'
              ? 'Snapshot sent to Telegram.'
              : 'تصویر با موفقیت به تلگرام ارسال شد.',
            'success',
          );
        } else {
          showToast(data.error || t.toasts.serverError, 'error');
        }
        return data;
      } catch {
        showToast(t.toasts.serverError, 'error');
        return { ok: false, error: t.toasts.serverError };
      }
    },
    [authHeaders, fetchAlarmsAndLogs, showToast, t.toasts.serverError],
  );

  const handleSendTradeExcelToTelegram = useCallback(
    async (payload: {
      base64: string;
      filename: string;
      mode?: string;
      totalTrades?: number;
      openCount?: number;
      winCount?: number;
      lossCount?: number;
      beCount?: number;
      netPnl?: number;
      initialBalance?: number;
      hideAmounts?: boolean;
      recentSymbols?: string[];
    }) => {
      try {
        const res = await fetch('/api/telegram/send-trade-excel', {
          method: 'POST',
          headers: authHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify(payload),
        });
        const rawText = await res.text();
        let data: { ok: boolean; detail?: string; error?: string } | null = null;
        try {
          data = rawText
            ? (JSON.parse(rawText) as { ok: boolean; detail?: string; error?: string })
            : null;
        } catch {
          data = null;
        }
        if (!data) {
          const fallbackError =
            res.status === 413
              ? langRef.current === 'en'
                ? 'Excel file is too large for upload.'
                : 'حجم فایل اکسل برای ارسال زیاد است.'
              : langRef.current === 'en'
                ? `Server error (HTTP ${res.status})`
                : `خطای سرور (کد ${res.status})`;
          showToast(fallbackError, 'error');
          return { ok: false, error: fallbackError };
        }
        void fetchAlarmsAndLogs();
        if (data.ok) {
          showToast(
            langRef.current === 'en'
              ? 'Trade Excel file sent to Telegram.'
              : 'فایل اکسل ترید به ربات تلگرام ارسال شد.',
            'success',
          );
        } else {
          showToast(data.error || t.toasts.serverError, 'error');
        }
        return data;
      } catch {
        showToast(t.toasts.serverError, 'error');
        return { ok: false, error: t.toasts.serverError };
      }
    },
    [authHeaders, fetchAlarmsAndLogs, showToast, t.toasts.serverError],
  );

  const handlePrimaryHeaderAction = useCallback(() => {
    setActiveTab('workspace');
    window.setTimeout(() => {
      document.getElementById('target-price-input')?.focus();
    }, 60);
  }, []);

  const handleChartSelectPrice = useCallback(
    (price: number) => {
      draftPriceTouchedRef.current = true;
      setDraftPrice(String(price));
      showToast(
        `${t.toasts.priceSelectedPrefix} $${formatPrice(price)} ${t.toasts.priceSelectedSuffix}`,
        'info',
      );
    },
    [showToast, t.toasts.priceSelectedPrefix, t.toasts.priceSelectedSuffix],
  );

  const handleChartQuickCreate = useCallback(
    (input: {
      targetPrice: number;
      condition: AlarmCondition;
      triggerMode?: AlarmTriggerMode;
      confirmTimeframe?: ChartInterval;
      timeframes: ChartInterval[];
      textOnly?: boolean;
      showSma7?: boolean;
      showRsi?: boolean;
      note: string;
    }) => handleQuickCreateAlarm(input),
    [handleQuickCreateAlarm],
  );

  const handleChartMoveAlarm = useCallback(
    (alarm: PriceAlarm, newPrice: number) => {
      void handleMoveAlarm(alarm, newPrice);
    },
    [handleMoveAlarm],
  );

  const handleCandleClose = useCallback(() => {
    void fetchKlines(selectedSymbol, interval, false, true);
  }, [fetchKlines, selectedSymbol, interval]);

  const handleSelectSymbolAndChart = useCallback(
    (sym: string, tf?: ChartInterval) => {
      handleSelectSymbol(sym);
      if (tf) {
        handleSelectInterval(tf);
      }
      setActiveTab('workspace');
    },
    [handleSelectInterval, handleSelectSymbol],
  );

  const handleRefreshAlarmsAndMarket = useCallback(async () => {
    await Promise.all([fetchTickers(true), fetchAlarmsAndLogs()]);
  }, [fetchAlarmsAndLogs, fetchTickers]);

  const handleOpenCoinChartFromExcel = useCallback(
    (rawCoin: string) => {
      const cleaned = rawCoin
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, '');
      if (!cleaned) return;
      const symbol = cleaned.endsWith('USDT')
        ? cleaned
        : `${cleaned.replace(/(USD|PERP|USDC)$/, '')}USDT`;
      handleSelectSymbol(symbol);
      setActiveTab('workspace');
    },
    [handleSelectSymbol],
  );

  const futuresChartAlarms = useMemo(
    () => alarms.filter((a) => !isSpotScopedAlarm(a)),
    [alarms],
  );

  const activeAlarmsForSelected = useMemo(
    () =>
      futuresChartAlarms.filter(
        (a) => a.symbol === selectedSymbol && a.status === 'active',
      ),
    [futuresChartAlarms, selectedSymbol],
  );

  // Strictly hidden unless Telegram WebApp initData is verified by the backend as the configured admin
  const canAccessAdminSettings = Boolean(verifiedAdminUser && telegramInitData);

  useEffect(() => {
    if (activeTab === 'adminSettings' && !canAccessAdminSettings) {
      setActiveTab('workspace');
    }
  }, [activeTab, canAccessAdminSettings]);

  const handleAddSymbolFromLcw = useCallback(
    async (coinCode: string) => {
      const res = await handleAddSymbol(coinCode);
      if (!res.ok && res.error) {
        showToast(res.error, 'error');
      }
    },
    [handleAddSymbol, showToast],
  );

  const handleQuickSetAlertFromLcw = useCallback(
    async (
      coinCode: string,
      targetPrice: number,
      currentPrice: number,
    ): Promise<boolean> => {
      const cleaned = coinCode
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, '');
      if (!cleaned) return false;
      const symbol = cleaned.endsWith('USDT') ? cleaned : `${cleaned}USDT`;
      const condition: AlarmCondition =
        targetPrice >= currentPrice ? 'above' : 'below';
      const res = await handleCreateAlarm({
        symbol,
        targetPrice,
        condition,
        triggerMode: 'instant',
        frequency: 'once',
        note: 'LiveCoinWatch',
        currentPrice,
      });
      if (!res.ok && res.error) {
        showToast(res.error, 'error');
        return false;
      }
      return res.ok;
    },
    [handleCreateAlarm, showToast],
  );

  const navItems = useMemo(() => {
    const items: Array<{ id: Exclude<ActiveTab, 'notifications'>; label: string }> = [
      { id: 'home', label: t.nav.home },
      { id: 'workspace', label: t.nav.workspace },
      { id: 'alarms', label: t.nav.alarms },
      { id: 'watchlist', label: t.nav.watchlist },
      { id: 'portfolio', label: t.nav.portfolio },
      { id: 'sessions', label: t.nav.sessions },
      { id: 'scenarios', label: t.nav.scenarios },
      { id: 'news', label: t.nav.news },
      { id: 'flow', label: t.nav.flow },
      { id: 'liveCoinWatch', label: t.nav.liveCoinWatch },
      { id: 'tradeExcel', label: t.nav.tradeExcel },
      { id: 'checklist', label: t.nav.checklist },
    ];
    if (canAccessAdminSettings) {
      items.push({ id: 'adminSettings', label: t.nav.adminSettings });
    }
    items.push({ id: 'help', label: t.nav.help });
    return items;
  }, [canAccessAdminSettings, t.nav]);

  const activeAlarmsCount = useMemo(
    () => futuresChartAlarms.filter((a) => a.status === 'active').length,
    [futuresChartAlarms],
  );

  useEffect(() => {
    if (activeTab === 'notifications') {
      markNotificationsSeen(logs[0]?.createdAt);
    }
  }, [activeTab, logs, markNotificationsSeen]);

  const unreadNotificationsCount = useMemo(() => {
    if (activeTab === 'notifications') return 0;
    let count = 0;
    for (let i = 0; i < logs.length; i += 1) {
      const createdMs = Date.parse(logs[i].createdAt);
      if (!Number.isFinite(createdMs) || createdMs > lastSeenNotifAt) {
        count += 1;
      }
    }
    return count;
  }, [activeTab, lastSeenNotifAt, logs]);

  useEffect(() => {
    setIsFullscreen(getFullscreenState());
    return subscribeFullscreenChange(() => {
      setIsFullscreen(getFullscreenState());
    });
  }, []);

  const handleToggleFullscreen = useCallback(() => {
    void toggleAppFullscreen().then((next) => {
      setIsFullscreen(next);
    });
  }, []);

  const handleOpenNotifications = useCallback(() => {
    markNotificationsSeen(logs[0]?.createdAt);
    setActiveTab('notifications');
  }, [logs, markNotificationsSeen]);

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-clip flex flex-col pb-[calc(64px+var(--av-safe-bottom,0px))] bg-[#F8FAFC] dark:bg-[#000000] text-slate-900 dark:text-[#F4F4F5]">
      {/* Minimal Clean Top App Bar (Navigation Anchored at Bottom) */}
      <header
        style={{ paddingTop: 'var(--av-safe-top, 0px)' }}
        className="sticky top-0 z-30 transform-gpu w-full max-w-full flex items-center justify-between gap-2 px-3 sm:px-5 min-h-11 bg-white/[0.98] dark:bg-[#000000]/[0.98] border-b border-slate-200/90 dark:border-white/[0.08]"
      >
        {/* Brand Wordmark */}
        <button
          type="button"
          onClick={() => setActiveTab('home')}
          className="font-display text-sm sm:text-base font-bold tracking-tight text-slate-950 dark:text-[#F4F4F5] whitespace-nowrap shrink-0 cursor-pointer"
        >
          AlarmView
        </button>

        {/* Quick Global Fullscreen, Language, Theme & Notifications Switcher */}
        <PreferencesControls
          lang={lang}
          theme={theme}
          onToggleLanguage={handleToggleLanguage}
          onToggleTheme={handleToggleTheme}
          onOpenNotifications={handleOpenNotifications}
          unreadNotificationsCount={unreadNotificationsCount}
          notificationsActive={activeTab === 'notifications'}
          isFullscreen={isFullscreen}
          onToggleFullscreen={handleToggleFullscreen}
        />
      </header>

      {/* Main Content Viewport */}
      {activeTab === 'home' && (
        <main className="flex-1 flex flex-col min-h-0">
          <LazyErrorBoundary lang={lang}>
            <Suspense fallback={<TabLoadingFallback />}>
              <HomeView
                key={userScopeKey}
                lang={lang}
                userScopeKey={userScopeKey}
                authHeaders={authHeaders}
                authUser={authUser}
                watchlist={watchlist}
                tickers={tickers}
                alarms={futuresChartAlarms}
                logs={logs}
                telegramStatus={telegramStatus}
                onNavigateTab={setActiveTab}
                onSelectSymbolAndChart={handleSelectSymbolAndChart}
              />
            </Suspense>
          </LazyErrorBoundary>
        </main>
      )}

      {activeTab === 'workspace' && (
        <main className="flex-1 w-full max-w-full flex flex-col lg:flex-row min-h-[calc(100dvh-6.75rem)]">
          {/* Watchlist Panel */}
          <WatchlistPanel
            watchlists={watchlists}
            activeWatchlistId={activeWatchlistId}
            tickers={tickers}
            alarms={futuresChartAlarms}
            selectedSymbol={selectedSymbol}
            lang={lang}
            onSelectSymbol={handleSelectSymbol}
            onAddSymbol={handleAddSymbol}
            onRemoveSymbol={handleRemoveSymbol}
            onSwitchWatchlist={handleSwitchWatchlist}
            onCreateWatchlist={handleCreateWatchlist}
            onRenameWatchlist={handleRenameWatchlist}
            onDeleteWatchlist={handleDeleteWatchlist}
            onSetFlag={handleSetFlag}
          />

          {/* Center Chart Workspace */}
          <section className="flex-1 flex flex-col min-w-0 bg-white dark:bg-[#000000]">
            {/* Asset Header & Compact Obsidian Capsule Toolbar */}
            <div className="relative z-30 w-full max-w-full px-2.5 sm:px-4 py-2 bg-white/95 dark:bg-[#000000] border-b border-slate-200/90 dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-2 sm:gap-3">
              <div className="flex items-center gap-2 sm:gap-4 min-w-0">
                <div className="flex items-center gap-2 min-w-0">
                  <CoinBadge baseAsset={currentAsset.baseAsset} size="sm" />
                  <div className="flex items-baseline gap-1.5 min-w-0">
                    <h1 className="font-display text-sm sm:text-base font-bold text-slate-950 dark:text-[#F4F4F5] whitespace-nowrap">
                      {currentAsset.baseAsset}
                      <span className="text-slate-400 dark:text-[#8E8E93] font-medium text-xs sm:text-sm">
                        /USDT
                      </span>
                    </h1>
                    <span className="hidden sm:inline text-xs text-slate-500 dark:text-[#8E8E93] truncate">
                      {lang === 'en' ? currentAsset.nameEn : currentAsset.nameFa}
                    </span>
                  </div>
                </div>

                <div className="flex items-center" dir="ltr">
                  <span className="font-mono-num text-sm sm:text-base font-semibold text-slate-950 dark:text-[#F4F4F5]">
                    {currentTicker ? `$${formatPrice(currentTicker.price)}` : '—'}
                  </span>
                </div>

                {currentTicker && (
                  <div className="hidden xl:flex items-center gap-4 text-[11px] text-slate-500 dark:text-[#8E8E93] border-e border-slate-200/90 dark:border-white/[0.08] pe-4">
                    <span className="inline-flex items-center gap-1 whitespace-nowrap">
                      <span>{t.chart.high24hLabel}</span>
                      <strong
                        className="font-mono-num text-emerald-600 dark:text-emerald-400 font-semibold"
                        dir="ltr"
                      >
                        ${formatPrice(currentTicker.high24h)}
                      </strong>
                    </span>
                    <span className="inline-flex items-center gap-1 whitespace-nowrap">
                      <span>{t.chart.low24hLabel}</span>
                      <strong
                        className="font-mono-num text-rose-600 dark:text-rose-400 font-semibold"
                        dir="ltr"
                      >
                        ${formatPrice(currentTicker.low24h)}
                      </strong>
                    </span>
                    <span className="inline-flex items-center gap-1 whitespace-nowrap">
                      <span>{t.chart.vol24hLabel}</span>
                      <strong
                        className="font-mono-num text-indigo-600 dark:text-indigo-300 font-semibold"
                        dir="ltr"
                      >
                        {formatCompactVolume(currentTicker.volume24h)}
                      </strong>
                    </span>
                    {chartSource && (
                      <span className="inline-flex items-center gap-1 whitespace-nowrap">
                        <span>{t.chart.feedLabel}</span>
                        <strong
                          className="text-slate-700 dark:text-[#E6C884] font-semibold"
                          dir="ltr"
                        >
                          {chartSource}
                        </strong>
                      </span>
                    )}
                  </div>
                )}
              </div>

              {/* Compact Trade Excel-style Capsule Timeframe & Chart Style Controls */}
              <div className="flex items-center gap-1.5 max-w-full min-w-0">
                <div
                  ref={tfMenuRef}
                  className="relative flex items-center gap-0.5 p-0.5 bg-slate-100/90 dark:bg-[#141418] border border-slate-200/90 dark:border-white/[0.08] rounded-full"
                  dir="ltr"
                >
                  {/* Quick pinned favorites on wide desktop */}
                  <div className="hidden xl:flex items-center gap-0.5">
                    {(['15m', '1h', '4h', '1d'] as const).map((tf) => (
                      <button
                        key={tf}
                        type="button"
                        onClick={() => handleSelectInterval(tf)}
                        className={`px-2.5 py-1 text-xs font-mono-num rounded-full whitespace-nowrap transition-all duration-150 cursor-pointer ${
                          interval === tf
                            ? 'bg-slate-900 dark:bg-[#23232B] text-white font-semibold'
                            : 'text-slate-600 dark:text-[#8E8E93] hover:text-slate-950 dark:hover:text-zinc-200'
                        }`}
                      >
                        {tf}
                      </button>
                    ))}
                  </div>

                  {/* Compact Capsule Dropdown Trigger */}
                  <button
                    type="button"
                    onClick={() => setTfMenuOpen((prev) => !prev)}
                    aria-expanded={tfMenuOpen}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-mono-num rounded-full whitespace-nowrap transition-all duration-150 cursor-pointer ${
                      tfMenuOpen ||
                      !(['15m', '1h', '4h', '1d'] as readonly string[]).includes(interval)
                        ? 'bg-indigo-500 text-white font-semibold shadow-[0_0_14px_rgba(99,102,241,0.3)]'
                        : 'bg-slate-900 dark:bg-[#23232B] xl:bg-transparent xl:dark:bg-transparent text-white xl:text-slate-600 xl:dark:text-[#8E8E93] font-semibold xl:font-medium xl:hover:text-slate-950 xl:dark:hover:text-zinc-200'
                    }`}
                  >
                    <span className="xl:hidden">{interval}</span>
                    {!(['15m', '1h', '4h', '1d'] as readonly string[]).includes(interval) && (
                      <span className="hidden xl:inline">{interval}</span>
                    )}
                    <ChevronDown
                      className={`w-3.5 h-3.5 transition-transform duration-150 ${
                        tfMenuOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>

                  {/* Floating 3x3 Timeframe Popover */}
                  {tfMenuOpen && (
                    <div
                      dir="ltr"
                      className={`absolute top-full mt-1.5 z-50 w-[184px] p-1.5 rounded-2xl bg-white dark:bg-[#141418] border border-slate-200/90 dark:border-white/[0.08] shadow-2xl grid grid-cols-3 gap-1 ${
                        lang === 'fa' ? 'left-0' : 'right-0'
                      }`}
                    >
                      {(
                        ['1m', '5m', '15m', '30m', '1h', '4h', '1d', '1w', '1M'] as const
                      ).map((tf) => (
                        <button
                          key={tf}
                          type="button"
                          onClick={() => handleSelectInterval(tf)}
                          className={`py-1.5 px-2 text-xs font-mono-num rounded-full text-center transition-all cursor-pointer ${
                            interval === tf
                              ? 'bg-indigo-500 text-white font-semibold shadow-[0_0_12px_rgba(99,102,241,0.3)]'
                              : 'text-slate-700 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-[#23232B]'
                          }`}
                        >
                          {tf}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-0.5 p-0.5 bg-slate-100/90 dark:bg-[#141418] border border-slate-200/90 dark:border-white/[0.08] rounded-full">
                  <button
                    type="button"
                    onClick={() => setChartType('candles')}
                    title={t.chart.candlesTitle}
                    className={`p-1.5 rounded-full transition-all duration-150 cursor-pointer ${
                      chartType === 'candles'
                        ? 'bg-slate-900 dark:bg-[#23232B] text-[#EBD090] dark:text-[#E6C884]'
                        : 'text-slate-500 dark:text-[#8E8E93] hover:text-slate-950 dark:hover:text-white'
                    }`}
                  >
                    <CandlestickChart className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setChartType('area')}
                    title={t.chart.areaTitle}
                    className={`p-1.5 rounded-full transition-all duration-150 cursor-pointer ${
                      chartType === 'area'
                        ? 'bg-slate-900 dark:bg-[#23232B] text-[#EBD090] dark:text-[#E6C884]'
                        : 'text-slate-500 dark:text-[#8E8E93] hover:text-slate-950 dark:hover:text-white'
                    }`}
                  >
                    <BarChart2 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowVolume((prev) => !prev)}
                    title={t.chart.toggleVolumeTitle}
                    className={`p-1.5 rounded-full transition-all duration-150 cursor-pointer ${
                      showVolume
                        ? 'bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 ring-1 ring-inset ring-indigo-500/40'
                        : 'text-slate-500 dark:text-[#8E8E93] hover:text-slate-950 dark:hover:text-white'
                    }`}
                  >
                    <BarChart3 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>

            {/* Interactive Lightweight Charts Canvas */}
            <TradingChart
              key={userScopeKey}
              symbol={selectedSymbol}
              bars={bars}
              interval={interval}
              chartType={chartType}
              showVolume={showVolume}
              alarms={activeAlarmsForSelected}
              currentPrice={currentTicker?.price}
              loading={chartLoading}
              loadingMoreHistory={loadingMoreHistory}
              hasMoreHistory={hasMoreHistory}
              error={chartError}
              lang={lang}
              theme={theme}
              userScopeKey={userScopeKey}
              onSelectPrice={handleChartSelectPrice}
              onQuickCreateAlarm={handleChartQuickCreate}
              onMoveAlarm={handleChartMoveAlarm}
              onDeleteAlarm={handleDeleteAlarm}
              onCandleClose={handleCandleClose}
              onSelectInterval={handleSelectInterval}
              onLoadOlderHistory={handleLoadOlderKlines}
            />
          </section>

          {/* Alarm Builder */}
          <AlarmPanel
            asset={currentAsset}
            ticker={currentTicker}
            telegramStatus={telegramStatus}
            authUser={authUser}
            lang={lang}
            activeChartInterval={interval}
            onSelectChartInterval={handleSelectInterval}
            draftPrice={draftPrice}
            selectedTimeframes={alertTimeframes}
            onSelectedTimeframesChange={setAlertTimeframes}
            onDraftPriceChange={handleDraftPriceChange}
            onCreateAlarm={handleCreateAlarm}
            onLogout={handleLogout}
          />
        </main>
      )}

      {activeTab === 'watchlist' && (
        <main className="flex-1 flex flex-col">
          <LazyErrorBoundary lang={lang}>
            <Suspense fallback={<TabLoadingFallback />}>
              <WatchlistAnalysisView
                key={userScopeKey}
                watchlists={watchlists}
                activeWatchlistId={activeWatchlistId}
                tickers={tickers}
                alarms={futuresChartAlarms}
                selectedSymbol={selectedSymbol}
                lang={lang}
                theme={theme}
                userScopeKey={userScopeKey}
                authHeaders={authHeaders}
                onSelectSymbol={handleSelectSymbol}
                onAddSymbol={handleAddSymbol}
                onRemoveSymbol={handleRemoveSymbol}
                onSwitchWatchlist={handleSwitchWatchlist}
                onCreateWatchlist={handleCreateWatchlist}
                onRenameWatchlist={handleRenameWatchlist}
                onDeleteWatchlist={handleDeleteWatchlist}
                onSetFlag={handleSetFlag}
              />
            </Suspense>
          </LazyErrorBoundary>
        </main>
      )}

      {activeTab === 'alarms' && (
        <main className="flex-1 flex flex-col">
          <AllAlarmsView
            key={userScopeKey}
            alarms={futuresChartAlarms}
            tickers={tickers}
            lang={lang}
            userScopeKey={userScopeKey}
            onSelectSymbolAndChart={handleSelectSymbolAndChart}
            onMoveAlarm={handleMoveAlarm}
            onDeleteAlarm={handleDeleteAlarm}
            onClearTriggered={handleClearTriggeredAlarms}
            onGoCreate={handlePrimaryHeaderAction}
            onRefresh={handleRefreshAlarmsAndMarket}
          />
        </main>
      )}

      {activeTab === 'portfolio' && (
        <main className="flex-1 flex flex-col min-h-0">
          <LazyErrorBoundary lang={lang}>
            <Suspense fallback={<TabLoadingFallback />}>
              <PortfolioView
                key={userScopeKey}
                lang={lang}
                authHeaders={authHeaders}
                marketTickers={tickers}
                watchlistAssets={watchlist}
                onSelectSymbolAndChart={handleSelectSymbolAndChart}
              />
            </Suspense>
          </LazyErrorBoundary>
        </main>
      )}

      {activeTab === 'sessions' && (
        <main className="flex-1 flex flex-col min-h-0">
          <LazyErrorBoundary lang={lang}>
            <Suspense fallback={<TabLoadingFallback />}>
              <TradingSessionsView
                key={userScopeKey}
                lang={lang}
                userScopeKey={userScopeKey}
                authHeaders={authHeaders}
                telegramStatus={telegramStatus}
              />
            </Suspense>
          </LazyErrorBoundary>
        </main>
      )}

      {activeTab === 'scenarios' && (
        <main className="flex-1 flex flex-col min-h-0">
          <LazyErrorBoundary lang={lang}>
            <Suspense fallback={<TabLoadingFallback />}>
              <TradeScenariosView
                key={userScopeKey}
                lang={lang}
                userScopeKey={userScopeKey}
                authHeaders={authHeaders}
                tickers={tickers}
                watchlist={watchlist}
                telegramStatus={telegramStatus}
                onCreateAlarm={handleCreateAlarm}
              />
            </Suspense>
          </LazyErrorBoundary>
        </main>
      )}

      {activeTab === 'news' && (
        <main className="flex-1 flex flex-col min-h-0">
          <LazyErrorBoundary lang={lang}>
            <Suspense fallback={<TabLoadingFallback />}>
              <MacroNewsView
                key={userScopeKey}
                lang={lang}
                userScopeKey={userScopeKey}
                authHeaders={authHeaders}
                telegramStatus={telegramStatus}
              />
            </Suspense>
          </LazyErrorBoundary>
        </main>
      )}

      {activeTab === 'tradeExcel' && (
        <main className="flex-1 flex flex-col min-h-0">
          <LazyErrorBoundary lang={lang}>
            <Suspense fallback={<TabLoadingFallback />}>
              <TradeExcelView
                key={userScopeKey}
                lang={lang}
                theme={theme}
                userScopeKey={userScopeKey}
                authHeaders={authHeaders}
                onToggleLanguage={handleToggleLanguage}
                onToggleTheme={handleToggleTheme}
                onOpenCoinChart={handleOpenCoinChartFromExcel}
                onSendTelegramSummary={handleSendTradeSummaryToTelegram}
                onSendTelegramExcel={handleSendTradeExcelToTelegram}
                onShareTelegramPhoto={handleShareTradePhotoToTelegram}
              />
            </Suspense>
          </LazyErrorBoundary>
        </main>
      )}

      {activeTab === 'checklist' && (
        <main className="flex-1 flex flex-col min-h-0">
          <LazyErrorBoundary lang={lang}>
            <Suspense fallback={<TabLoadingFallback />}>
              <TradeChecklistView
                key={userScopeKey}
                lang={lang}
                userScopeKey={userScopeKey}
                authHeaders={authHeaders}
                watchlist={watchlist}
                defaultSymbol={selectedSymbol}
                onToast={showToast}
              />
            </Suspense>
          </LazyErrorBoundary>
        </main>
      )}

      {activeTab === 'flow' && (
        <main className="flex-1 flex flex-col min-h-0">
          <LazyErrorBoundary lang={lang}>
            <Suspense fallback={<TabLoadingFallback />}>
              <FlowView key={userScopeKey} lang={lang} authHeaders={authHeaders} />
            </Suspense>
          </LazyErrorBoundary>
        </main>
      )}

      {activeTab === 'liveCoinWatch' && (
        <main className="flex-1 flex flex-col min-h-0">
          <LazyErrorBoundary lang={lang}>
            <Suspense fallback={<TabLoadingFallback />}>
              <LiveCoinWatchView
                key={userScopeKey}
                lang={lang}
                theme={theme}
                authHeaders={authHeaders}
                watchlistAssets={watchlist}
                onAddToWatchlist={handleAddSymbolFromLcw}
                onQuickSetAlert={handleQuickSetAlertFromLcw}
                onOpenCoinChart={handleOpenCoinChartFromExcel}
              />
            </Suspense>
          </LazyErrorBoundary>
        </main>
      )}

      {activeTab === 'notifications' && (
        <main className="flex-1 flex flex-col">
          <LazyErrorBoundary lang={lang}>
            <Suspense fallback={<TabLoadingFallback />}>
              <NotificationsView
                key={userScopeKey}
                logs={logs}
                lang={lang}
                authHeaders={authHeaders}
                onRefresh={fetchAlarmsAndLogs}
                onClearAll={handleClearLogs}
                onSelectSymbolAndChart={handleSelectSymbolAndChart}
              />
            </Suspense>
          </LazyErrorBoundary>
        </main>
      )}

      {activeTab === 'adminSettings' &&
        canAccessAdminSettings &&
        verifiedAdminUser && (
          <main className="flex-1 w-full max-w-full flex flex-col">
            <LazyErrorBoundary lang={lang}>
              <Suspense fallback={<TabLoadingFallback />}>
                <AdminSettingsView
                  telegramInitData={telegramInitData}
                  adminUser={verifiedAdminUser}
                  lang={lang}
                  onToast={showToast}
                />
              </Suspense>
            </LazyErrorBoundary>
          </main>
        )}

      {activeTab === 'help' && (
        <main className="flex-1 w-full max-w-full flex flex-col">
          <LazyErrorBoundary lang={lang}>
            <Suspense fallback={<TabLoadingFallback />}>
              <HelpGuideView
                lang={lang}
                telegramStatus={telegramStatus}
                authRole={authRole}
                onNavigateTab={(tab) => setActiveTab(tab)}
              />
            </Suspense>
          </LazyErrorBoundary>
        </main>
      )}

      {/* Sleek Fixed Bottom Navigation Bar */}
      <BottomNavBar
        items={navItems}
        activeTab={activeTab === 'notifications' ? undefined : activeTab}
        lang={lang}
        activeAlarmsCount={activeAlarmsCount}
        onSelectTab={setActiveTab}
      />
    </div>
  );
}
