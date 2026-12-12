import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { ShieldAlert } from 'lucide-react';
import { CryptoTradeSheet } from './components/CryptoTradeSheet';
import { SheetTabsBar } from './components/SheetTabsBar';
import { TopBar } from './components/TopBar';
import { DEFAULT_SETTINGS } from './utils/cryptoOptions';
import { CryptoTradeRow } from './types/cryptoTrade';
import { ExcelMode, SheetTab, WorkbookSettings } from './types/trade';
import { computeCryptoRealizedPnl } from './utils/cryptoCalcShared';
import {
  exportCryptoTradesToXlsx,
  importCryptoTradesFromFile,
} from './utils/cryptoExcelIO';
import { AppLang, CRYPTO_LABELS } from './utils/cryptoI18n';
import {
  loadCryptoRowsFromIdb,
  saveCryptoRowsToIdb,
} from './utils/cryptoImageStorage';

const AnalyticsSheet = lazy(() =>
  import('./components/AnalyticsSheet').then((m) => ({
    default: m.AnalyticsSheet,
  }))
);
const PositionCalculatorSheet = lazy(() =>
  import('./components/PositionCalculatorSheet').then((m) => ({
    default: m.PositionCalculatorSheet,
  }))
);
const SettingsSheet = lazy(() =>
  import('./components/SettingsSheet').then((m) => ({
    default: m.SettingsSheet,
  }))
);
import {
  getFullscreenState,
  getMiniAppLaunchParams,
  getTelegramInitData,
  requestMiniAppFullscreenOnLaunch,
  subscribeMiniAppFullscreen,
  syncTelegramMiniAppChrome,
  toggleAppFullscreen,
} from './utils/telegramWebApp';

const MODE_STORAGE_KEYS: Record<ExcelMode, string> = {
  live: 'excel_crypto_rows_v2',
  backtest: 'excel_crypto_backtest_v1',
  forward: 'excel_crypto_forward_v1',
};

const STORAGE_MODE_KEY = 'excel_trade_mode_v1';
const STORAGE_SETTINGS_KEY = 'excel_trade_settings_v1';
const STORAGE_THEME_KEY = 'excel_trade_theme_v2';
const STORAGE_LANG_KEY = 'excel_trade_lang_v1';

function loadInitialRowsForMode(mode: ExcelMode): CryptoTradeRow[] {
  const fallback: CryptoTradeRow[] = [];
  try {
    const raw = localStorage.getItem(MODE_STORAGE_KEYS[mode]);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : fallback;
  } catch {
    return fallback;
  }
}

function loadInitialRowsByMode(): Record<ExcelMode, CryptoTradeRow[]> {
  return {
    live: loadInitialRowsForMode('live'),
    backtest: loadInitialRowsForMode('backtest'),
    forward: loadInitialRowsForMode('forward'),
  };
}

function loadInitialMode(): ExcelMode {
  const launch = getMiniAppLaunchParams();
  if (launch.mode) return launch.mode;
  try {
    const saved = localStorage.getItem(STORAGE_MODE_KEY);
    if (saved === 'backtest' || saved === 'forward' || saved === 'live') {
      return saved;
    }
    return 'live';
  } catch {
    return 'live';
  }
}

function loadInitialSettings(): WorkbookSettings {
  try {
    const raw = localStorage.getItem(STORAGE_SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw);
    const baseBalance =
      typeof parsed.initialBalance === 'number'
        ? parsed.initialBalance
        : DEFAULT_SETTINGS.initialBalance;
    const byMode = parsed.initialBalanceByMode ?? {};
    return {
      initialBalance: baseBalance,
      initialBalanceByMode: {
        live:
          typeof byMode.live === 'number' ? byMode.live : baseBalance,
        backtest:
          typeof byMode.backtest === 'number'
            ? byMode.backtest
            : DEFAULT_SETTINGS.initialBalanceByMode.backtest,
        forward:
          typeof byMode.forward === 'number'
            ? byMode.forward
            : DEFAULT_SETTINGS.initialBalanceByMode.forward,
      },
      defaultRiskPercent:
        typeof parsed.defaultRiskPercent === 'number'
          ? parsed.defaultRiskPercent
          : DEFAULT_SETTINGS.defaultRiskPercent,
      defaultFee:
        typeof parsed.defaultFee === 'number'
          ? parsed.defaultFee
          : DEFAULT_SETTINGS.defaultFee,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

function loadInitialDark(): boolean {
  try {
    const saved = localStorage.getItem(STORAGE_THEME_KEY);
    if (saved === 'light') return false;
    return true;
  } catch {
    return true;
  }
}

function loadInitialLang(): AppLang {
  const launch = getMiniAppLaunchParams();
  if (launch.lang) return launch.lang;
  try {
    const saved = localStorage.getItem(STORAGE_LANG_KEY);
    if (saved === 'en') return 'en';
    return 'fa';
  } catch {
    return 'fa';
  }
}

function mergeModeRows(
  baseRows: CryptoTradeRow[],
  localRows: CryptoTradeRow[],
  remoteRows: CryptoTradeRow[]
): CryptoTradeRow[] {
  const baseMap = new Map(baseRows.map((r) => [r.id, JSON.stringify(r)]));
  const localMap = new Map(localRows.map((r) => [r.id, r]));
  const localSer = new Map(localRows.map((r) => [r.id, JSON.stringify(r)]));
  const remoteMap = new Map(remoteRows.map((r) => [r.id, JSON.stringify(r)]));

  const merged: CryptoTradeRow[] = [];
  const seen = new Set<string>();

  for (const remoteRow of remoteRows) {
    const id = remoteRow.id;
    seen.add(id);
    const localRow = localMap.get(id);
    const baseJson = baseMap.get(id);

    if (!localRow) {
      if (baseJson === undefined) {
        merged.push(remoteRow);
      }
      continue;
    }

    const lJson = localSer.get(id)!;
    const rJson = remoteMap.get(id)!;
    if (lJson === rJson) {
      merged.push(remoteRow);
    } else if (baseJson !== undefined && rJson === baseJson) {
      merged.push(localRow);
    } else if (baseJson !== undefined && lJson === baseJson) {
      merged.push(remoteRow);
    } else {
      merged.push({ ...remoteRow, ...localRow });
    }
  }

  for (const localRow of localRows) {
    if (!seen.has(localRow.id) && !baseMap.has(localRow.id)) {
      merged.push(localRow);
    }
  }

  return merged;
}

function mergeRowsByMode(
  base: Record<ExcelMode, CryptoTradeRow[]>,
  local: Record<ExcelMode, CryptoTradeRow[]>,
  remote: Record<ExcelMode, CryptoTradeRow[]>
): Record<ExcelMode, CryptoTradeRow[]> {
  return {
    live: mergeModeRows(base.live, local.live, remote.live),
    backtest: mergeModeRows(base.backtest, local.backtest, remote.backtest),
    forward: mergeModeRows(base.forward, local.forward, remote.forward),
  };
}

export default function App() {
  const [excelMode, setExcelMode] = useState<ExcelMode>(loadInitialMode);
  const [rowsByMode, setRowsByMode] = useState<
    Record<ExcelMode, CryptoTradeRow[]>
  >(loadInitialRowsByMode);
  const [settings, setSettings] = useState<WorkbookSettings>(loadInitialSettings);
  const [activeSheet, setActiveSheet] = useState<SheetTab>('crypto');
  const [isDark, setIsDark] = useState<boolean>(loadInitialDark);
  const [lang, setLang] = useState<AppLang>(loadInitialLang);
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [miniAppDenied, setMiniAppDenied] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(getFullscreenState);
  const adminTokenRef = useRef<string | null>(null);
  adminTokenRef.current = adminToken;
  const idbHydratedRef = useRef<Record<ExcelMode, boolean>>({
    live: false,
    backtest: false,
    forward: false,
  });
  const serverSyncedRef = useRef(false);
  const suppressSyncPushRef = useRef(false);
  const lastServerVersionRef = useRef(0);
  const clientSyncIdRef = useRef(
    `client-${Math.random().toString(36).slice(2, 10)}`
  );
  const lastSyncedRowsRef = useRef<Record<ExcelMode, CryptoTradeRow[]>>(rowsByMode);
  const lastSyncedBalancesRef = useRef<Record<ExcelMode, number>>(
    settings.initialBalanceByMode
  );
  const lastSyncedMetaRef = useRef<{ activeMode: ExcelMode; lang: AppLang }>({
    activeMode: excelMode,
    lang,
  });
  const latestStateRef = useRef({
    rowsByMode,
    settings,
    excelMode,
    lang,
  });
  latestStateRef.current = { rowsByMode, settings, excelMode, lang };

  // Hydrate full rows from IndexedDB, then bootstrap or sync with backend server
  useEffect(() => {
    let active = true;
    const modes: ExcelMode[] = ['live', 'backtest', 'forward'];

    void Promise.all(modes.map((m) => loadCryptoRowsFromIdb(m))).then(
      async (results) => {
        if (!active) return;
        const hydratedRows: Record<ExcelMode, CryptoTradeRow[]> = {
          ...latestStateRef.current.rowsByMode,
        };
        modes.forEach((mode, idx) => {
          idbHydratedRef.current[mode] = true;
          const saved = results[idx];
          if (saved !== null) {
            hydratedRows[mode] = saved;
          }
        });

        try {
          const res = await fetch('/api/workbook');
          if (!active) return;
          if (res.ok) {
            const server = (await res.json()) as {
              initialized: boolean;
              version: number;
              activeMode?: ExcelMode;
              lang?: AppLang;
              initialBalanceByMode?: Record<ExcelMode, number>;
              rowsByMode?: Record<ExcelMode, CryptoTradeRow[]>;
            };

            const countRows = (r?: Record<ExcelMode, CryptoTradeRow[]>) =>
              r ? r.live.length + r.backtest.length + r.forward.length : 0;
            const serverTotal = countRows(server.rowsByMode);
            const localTotal = countRows(hydratedRows);
            const shouldBootstrap =
              !server.initialized ||
              ((server.version ?? 0) <= 1 && serverTotal === 0 && localTotal > 0);
            const launchParams = getMiniAppLaunchParams();

            if (shouldBootstrap) {
              const bootRes = await fetch('/api/workbook/bootstrap', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  activeMode: latestStateRef.current.excelMode,
                  lang: latestStateRef.current.lang,
                  initialBalanceByMode:
                    latestStateRef.current.settings.initialBalanceByMode,
                  rowsByMode: hydratedRows,
                }),
              });
              if (bootRes.ok && active) {
                const bootData = (await bootRes.json()) as { version: number };
                lastServerVersionRef.current = bootData.version;
              }
              lastSyncedRowsRef.current = hydratedRows;
              lastSyncedBalancesRef.current =
                latestStateRef.current.settings.initialBalanceByMode;
              lastSyncedMetaRef.current = {
                activeMode: latestStateRef.current.excelMode,
                lang: latestStateRef.current.lang,
              };
              suppressSyncPushRef.current = true;
              setRowsByMode(hydratedRows);
              serverSyncedRef.current = true;
              return;
            }

            const nextMode =
              !launchParams.mode &&
              (server.activeMode === 'live' ||
                server.activeMode === 'backtest' ||
                server.activeMode === 'forward')
                ? server.activeMode
                : latestStateRef.current.excelMode;
            const nextLang =
              !launchParams.lang &&
              (server.lang === 'en' || server.lang === 'fa')
                ? server.lang
                : latestStateRef.current.lang;

            lastServerVersionRef.current = server.version;
            lastSyncedMetaRef.current = { activeMode: nextMode, lang: nextLang };
            suppressSyncPushRef.current = true;
            if (nextMode !== latestStateRef.current.excelMode) {
              setExcelMode(nextMode);
            }
            if (nextLang !== latestStateRef.current.lang) {
              setLang(nextLang);
            }
            if (server.rowsByMode) {
              lastSyncedRowsRef.current = server.rowsByMode;
              setRowsByMode(server.rowsByMode);
            } else {
              lastSyncedRowsRef.current = hydratedRows;
              setRowsByMode(hydratedRows);
            }
            if (server.initialBalanceByMode) {
              const serverBalances = server.initialBalanceByMode;
              lastSyncedBalancesRef.current = serverBalances;
              setSettings((prev) => ({
                ...prev,
                initialBalance: serverBalances.live,
                initialBalanceByMode: serverBalances,
              }));
            }
            serverSyncedRef.current = true;
            return;
          }
        } catch {
          // Offline or server unavailable; keep local IndexedDB state
        }

        lastSyncedRowsRef.current = hydratedRows;
        suppressSyncPushRef.current = true;
        setRowsByMode(hydratedRows);
        serverSyncedRef.current = true;
      }
    );

    return () => {
      active = false;
    };
  }, []);

  // Real-time Server-Sent Events (SSE) subscription for updates made via Telegram Bot / other sessions
  useEffect(() => {
    let disposed = false;
    let source: EventSource | null = null;
    let reconnectTimer: number | null = null;

    const connect = () => {
      if (disposed) return;
      source = new EventSource('/api/sync/events');

      source.onmessage = async (event) => {
        try {
          const msg = JSON.parse(event.data) as {
            type?: string;
            version?: number;
            source?: string;
          };
          if (
            msg.type === 'workbook_updated' &&
            msg.source !== clientSyncIdRef.current &&
            typeof msg.version === 'number' &&
            msg.version > lastServerVersionRef.current
          ) {
            const res = await fetch('/api/workbook');
            if (!res.ok || disposed) return;
            const server = (await res.json()) as {
              version: number;
              activeMode?: ExcelMode;
              lang?: AppLang;
              initialBalanceByMode?: Record<ExcelMode, number>;
              rowsByMode?: Record<ExcelMode, CryptoTradeRow[]>;
            };
            lastServerVersionRef.current = server.version;
            suppressSyncPushRef.current = true;
            if (msg.source === 'telegram') {
              const nextMode =
                server.activeMode === 'live' ||
                server.activeMode === 'backtest' ||
                server.activeMode === 'forward'
                  ? server.activeMode
                  : latestStateRef.current.excelMode;
              const nextLang =
                server.lang === 'en' || server.lang === 'fa'
                  ? server.lang
                  : latestStateRef.current.lang;
              lastSyncedMetaRef.current = { activeMode: nextMode, lang: nextLang };
              if (nextMode !== latestStateRef.current.excelMode) {
                setExcelMode(nextMode);
              }
              if (nextLang !== latestStateRef.current.lang) {
                setLang(nextLang);
              }
            }
            if (server.rowsByMode) {
              lastSyncedRowsRef.current = server.rowsByMode;
              setRowsByMode(server.rowsByMode);
            }
            if (server.initialBalanceByMode) {
              const serverBalances = server.initialBalanceByMode;
              lastSyncedBalancesRef.current = serverBalances;
              setSettings((prev) => ({
                ...prev,
                initialBalance: serverBalances.live,
                initialBalanceByMode: serverBalances,
              }));
            }
          }
        } catch {
          // Ignore malformed SSE frame
        }
      };

      source.onerror = () => {
        if (disposed) return;
        if (source && source.readyState === EventSource.CLOSED) {
          source.close();
          source = null;
          if (reconnectTimer === null) {
            reconnectTimer = window.setTimeout(() => {
              reconnectTimer = null;
              connect();
            }, 4000);
          }
        }
      };
    };

    connect();

    return () => {
      disposed = true;
      if (reconnectTimer !== null) {
        window.clearTimeout(reconnectTimer);
      }
      source?.close();
    };
  }, []);

  const lastPersistedLsRef = useRef<
    Record<ExcelMode, CryptoTradeRow[] | null>
  >({
    live: null,
    backtest: null,
    forward: null,
  });
  const lastPersistedIdbRef = useRef<
    Record<ExcelMode, CryptoTradeRow[] | null>
  >({
    live: null,
    backtest: null,
    forward: null,
  });

  // Push local workbook changes to backend server (debounced, delta-aware, conflict-safe)
  useEffect(() => {
    if (!serverSyncedRef.current) return;
    if (suppressSyncPushRef.current) {
      suppressSyncPushRef.current = false;
      return;
    }

    const modes: ExcelMode[] = ['live', 'backtest', 'forward'];
    const changedRowsPayload: Partial<Record<ExcelMode, CryptoTradeRow[]>> = {};
    let hasRowChanges = false;
    for (const m of modes) {
      if (rowsByMode[m] !== lastSyncedRowsRef.current[m]) {
        changedRowsPayload[m] = rowsByMode[m];
        hasRowChanges = true;
      }
    }

    const balancesChanged =
      settings.initialBalanceByMode !== lastSyncedBalancesRef.current;
    const sendBalances = balancesChanged && Boolean(adminTokenRef.current);
    const modeChanged = excelMode !== lastSyncedMetaRef.current.activeMode;
    const langChanged = lang !== lastSyncedMetaRef.current.lang;

    if (!hasRowChanges && !sendBalances && !modeChanged && !langChanged) {
      return;
    }

    const pushedBalances = settings.initialBalanceByMode;
    const pushedMeta = { activeMode: excelMode, lang };

    const timer = window.setTimeout(async () => {
      try {
        const bodyPayload: Record<string, unknown> = {
          expectedVersion: lastServerVersionRef.current,
          clientId: clientSyncIdRef.current,
          activeMode: pushedMeta.activeMode,
          lang: pushedMeta.lang,
        };
        if (sendBalances) {
          bodyPayload.initialBalanceByMode = pushedBalances;
        }
        if (hasRowChanges) {
          bodyPayload.rowsByMode = changedRowsPayload;
        }

        const res = await fetch('/api/workbook/sync', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(adminTokenRef.current
              ? { Authorization: `Bearer ${adminTokenRef.current}` }
              : {}),
          },
          body: JSON.stringify(bodyPayload),
        });

        if (res.status === 401) {
          setAdminToken(null);
          return;
        }

        if (res.status === 409) {
          // Server has newer changes (e.g. from Telegram Bot or another device); 3-way merge without losing un-synced local edits
          const pullRes = await fetch('/api/workbook');
          if (pullRes.ok) {
            const server = (await pullRes.json()) as {
              version: number;
              activeMode?: ExcelMode;
              lang?: AppLang;
              initialBalanceByMode?: Record<ExcelMode, number>;
              rowsByMode?: Record<ExcelMode, CryptoTradeRow[]>;
            };
            const baseRows = lastSyncedRowsRef.current;
            const localSnapshot = latestStateRef.current.rowsByMode;
            lastServerVersionRef.current = server.version;
            if (server.rowsByMode) {
              lastSyncedRowsRef.current = server.rowsByMode;
              const merged = mergeRowsByMode(
                baseRows,
                localSnapshot,
                server.rowsByMode
              );
              const differsFromServer =
                JSON.stringify(merged) !== JSON.stringify(server.rowsByMode);
              if (differsFromServer) {
                suppressSyncPushRef.current = false;
                setRowsByMode(merged);
              } else {
                suppressSyncPushRef.current = true;
                setRowsByMode(server.rowsByMode);
              }
            }
            if (server.initialBalanceByMode) {
              const serverBalances = server.initialBalanceByMode;
              lastSyncedBalancesRef.current = serverBalances;
              setSettings((prev) => ({
                ...prev,
                initialBalance: serverBalances.live,
                initialBalanceByMode: serverBalances,
              }));
            }
          }
          return;
        }

        if (res.ok) {
          const data = (await res.json()) as { version?: number };
          if (typeof data.version === 'number') {
            lastServerVersionRef.current = data.version;
          }
          if (hasRowChanges) {
            lastSyncedRowsRef.current = {
              ...lastSyncedRowsRef.current,
              ...changedRowsPayload,
            };
          }
          if (sendBalances) {
            lastSyncedBalancesRef.current = pushedBalances;
          }
          lastSyncedMetaRef.current = pushedMeta;
        }
      } catch {
        // Ignore transient sync error
      }
    }, 350);

    return () => window.clearTimeout(timer);
  }, [rowsByMode, settings.initialBalanceByMode, excelMode, lang]);

  // Persist active mode selection
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_MODE_KEY, excelMode);
    } catch {
      // Ignore storage quota errors
    }
  }, [excelMode]);

  // Persist each dirty section independently (debounced 180ms) to IndexedDB + localStorage
  useEffect(() => {
    const modes: ExcelMode[] = ['live', 'backtest', 'forward'];
    const timer = window.setTimeout(() => {
      modes.forEach((mode) => {
        const modeRows = rowsByMode[mode];
        if (
          idbHydratedRef.current[mode] &&
          modeRows !== lastPersistedIdbRef.current[mode]
        ) {
          lastPersistedIdbRef.current[mode] = modeRows;
          void saveCryptoRowsToIdb(modeRows, mode);
        }
        if (modeRows !== lastPersistedLsRef.current[mode]) {
          lastPersistedLsRef.current[mode] = modeRows;
          try {
            const lightRows = modeRows.map(({ images: _imgs, ...rest }) => rest);
            localStorage.setItem(
              MODE_STORAGE_KEYS[mode],
              JSON.stringify(lightRows)
            );
          } catch {
            // Ignore storage quota errors
          }
        }
      });
    }, 180);

    return () => window.clearTimeout(timer);
  }, [rowsByMode]);

  useEffect(() => {
    requestMiniAppFullscreenOnLaunch();
    setIsFullscreen(getFullscreenState());
    const unsubscribe = subscribeMiniAppFullscreen(() => {
      setIsFullscreen(getFullscreenState());
    });

    const initData = getTelegramInitData();
    if (!initData) return unsubscribe;
    void fetch('/api/telegram/miniapp-auth', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ initData }),
    })
      .then((res) => {
        if (res.status === 403 || res.status === 401) {
          setMiniAppDenied(true);
        }
      })
      .catch(() => {});

    return unsubscribe;
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    if (isDark) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    syncTelegramMiniAppChrome(isDark);
    try {
      localStorage.setItem(STORAGE_THEME_KEY, isDark ? 'dark' : 'light');
    } catch {
      // Ignore storage quota errors
    }
  }, [isDark]);

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'fa' ? 'rtl' : 'ltr';
    try {
      localStorage.setItem(STORAGE_LANG_KEY, lang);
    } catch {
      // Ignore storage quota errors
    }
  }, [lang]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_SETTINGS_KEY, JSON.stringify(settings));
    } catch {
      // Ignore storage quota errors
    }
  }, [settings]);

  const handleUpdateSettings = (patch: Partial<WorkbookSettings>) => {
    const next = { ...latestStateRef.current.settings, ...patch };
    const pushedBalances = next.initialBalanceByMode;
    setSettings(next);
    if (serverSyncedRef.current && adminTokenRef.current) {
      const prevSyncedBalances = lastSyncedBalancesRef.current;
      const prevSyncedMeta = lastSyncedMetaRef.current;
      lastSyncedBalancesRef.current = pushedBalances;
      const snapshot = latestStateRef.current;
      lastSyncedMetaRef.current = {
        activeMode: snapshot.excelMode,
        lang: snapshot.lang,
      };
      void fetch('/api/workbook/sync', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminTokenRef.current}`,
        },
        body: JSON.stringify({
          expectedVersion: lastServerVersionRef.current,
          clientId: clientSyncIdRef.current,
          activeMode: snapshot.excelMode,
          lang: snapshot.lang,
          initialBalanceByMode: pushedBalances,
        }),
      })
        .then(async (res) => {
          if (res.status === 401) {
            lastSyncedBalancesRef.current = prevSyncedBalances;
            lastSyncedMetaRef.current = prevSyncedMeta;
            setAdminToken(null);
            return null;
          }
          if (res.status === 409) {
            const pullRes = await fetch('/api/workbook');
            if (pullRes.ok) {
              const server = (await pullRes.json()) as {
                version: number;
                initialBalanceByMode?: Record<ExcelMode, number>;
                rowsByMode?: Record<ExcelMode, CryptoTradeRow[]>;
              };
              const baseRows = lastSyncedRowsRef.current;
              const localSnapshot = latestStateRef.current.rowsByMode;
              lastServerVersionRef.current = server.version;
              if (server.rowsByMode) {
                lastSyncedRowsRef.current = server.rowsByMode;
                const merged = mergeRowsByMode(
                  baseRows,
                  localSnapshot,
                  server.rowsByMode
                );
                const differsFromServer =
                  JSON.stringify(merged) !== JSON.stringify(server.rowsByMode);
                if (differsFromServer) {
                  suppressSyncPushRef.current = false;
                  setRowsByMode(merged);
                } else {
                  suppressSyncPushRef.current = true;
                  setRowsByMode(server.rowsByMode);
                }
              }
              if (server.initialBalanceByMode) {
                const serverBalances = server.initialBalanceByMode;
                lastSyncedBalancesRef.current = serverBalances;
                setSettings((prev) => ({
                  ...prev,
                  initialBalance: serverBalances.live,
                  initialBalanceByMode: serverBalances,
                }));
              }
            }
            return null;
          }
          if (!res.ok) {
            lastSyncedBalancesRef.current = prevSyncedBalances;
            lastSyncedMetaRef.current = prevSyncedMeta;
            return null;
          }
          return res.json();
        })
        .then((data: { version?: number } | null) => {
          if (data && typeof data.version === 'number') {
            lastServerVersionRef.current = data.version;
          }
        })
        .catch(() => {
          lastSyncedBalancesRef.current = prevSyncedBalances;
          lastSyncedMetaRef.current = prevSyncedMeta;
        });
    }
  };

  const activeRows = rowsByMode[excelMode];

  const modeCounts = useMemo<Record<ExcelMode, number>>(
    () => ({
      live: rowsByMode.live.length,
      backtest: rowsByMode.backtest.length,
      forward: rowsByMode.forward.length,
    }),
    [rowsByMode]
  );

  const cryptoTotalPnl = useMemo(
    () =>
      activeRows.reduce(
        (sum, r) => sum + (computeCryptoRealizedPnl(r) ?? 0),
        0
      ),
    [activeRows]
  );

  const handleUpdateCryptoRow = (
    id: string,
    patch: Partial<CryptoTradeRow>
  ) => {
    idbHydratedRef.current[excelMode] = true;
    setRowsByMode((prev) => ({
      ...prev,
      [excelMode]: prev[excelMode].map((row) =>
        row.id === id ? { ...row, ...patch } : row
      ),
    }));
  };

  const handleSaveNewCryptoRow = (newRow: CryptoTradeRow) => {
    idbHydratedRef.current[excelMode] = true;
    setRowsByMode((prev) => ({
      ...prev,
      [excelMode]: [...prev[excelMode], newRow],
    }));
  };

  const handleDuplicateCryptoRows = (ids: string[]) => {
    idbHydratedRef.current[excelMode] = true;
    const idSet = new Set(ids);
    setRowsByMode((prev) => {
      const additions: CryptoTradeRow[] = [];
      for (const r of prev[excelMode]) {
        if (idSet.has(r.id)) {
          additions.push({
            ...r,
            id: `cr-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            partialCloses: r.partialCloses?.map((pc, idx) => ({
              ...pc,
              id: `pc-${Date.now()}-${Math.random().toString(36).slice(2, 7)}-${idx}`,
            })),
            images: r.images?.map((img) => ({
              ...img,
              id: `img-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            })),
          });
        }
      }
      return {
        ...prev,
        [excelMode]: [...prev[excelMode], ...additions],
      };
    });
  };

  const handleDeleteCryptoRows = (ids: string[]) => {
    idbHydratedRef.current[excelMode] = true;
    const idSet = new Set(ids);
    setRowsByMode((prev) => ({
      ...prev,
      [excelMode]: prev[excelMode].filter((r) => !idSet.has(r.id)),
    }));
  };

  const handleImportCryptoFile = async (file: File): Promise<number> => {
    idbHydratedRef.current[excelMode] = true;
    const imported = await importCryptoTradesFromFile(file);
    if (imported.length > 0) {
      setRowsByMode((prev) => ({
        ...prev,
        [excelMode]: [...prev[excelMode], ...imported],
      }));
    }
    return imported.length;
  };

  const handleResetCryptoSample = () => {
    idbHydratedRef.current[excelMode] = true;
    setRowsByMode((prev) => ({
      ...prev,
      [excelMode]: [],
    }));
  };

  const handleExportActiveXlsx = () => {
    const filename =
      excelMode === 'live'
        ? 'trade-excel.xlsx'
        : excelMode === 'backtest'
          ? 'backtest-trades.xlsx'
          : 'forward-test-trades.xlsx';
    const sheetTitle =
      excelMode === 'live'
        ? CRYPTO_LABELS[lang].modeLive
        : excelMode === 'backtest'
          ? CRYPTO_LABELS[lang].modeBacktest
          : CRYPTO_LABELS[lang].modeForward;
    void exportCryptoTradesToXlsx(activeRows, filename, sheetTitle);
  };

  if (miniAppDenied) {
    const deniedLabels = CRYPTO_LABELS[lang];
    return (
      <div
        dir={lang === 'fa' ? 'rtl' : 'ltr'}
        className="h-screen flex items-center justify-center p-6 bg-slate-50 dark:bg-[#0B0B0D] text-slate-900 dark:text-[#F4F4F5]"
      >
        <div className="max-w-md w-full bg-white dark:bg-[#121216] border border-rose-200 dark:border-rose-900/50 rounded-2xl p-6 text-center space-y-3 shadow-sm">
          <div className="w-12 h-12 rounded-full bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 flex items-center justify-center mx-auto">
            <ShieldAlert className="w-6 h-6" aria-hidden="true" />
          </div>
          <h1 className="text-base font-bold">{deniedLabels.tgMiniAppDeniedTitle}</h1>
          <p className="text-xs leading-relaxed text-slate-600 dark:text-zinc-400">
            {deniedLabels.tgMiniAppDeniedDesc}
          </p>
        </div>
      </div>
    );
  }

  const handleToggleFullscreen = () => {
    void toggleAppFullscreen().then((next) => {
      setIsFullscreen(next);
    });
  };

  return (
    <div className="h-screen flex flex-col overflow-hidden bg-slate-50 dark:bg-[#0B0B0D] text-slate-900 dark:text-[#F4F4F5] pt-[var(--tg-safe-top)]">
      <TopBar
        onSelectSheet={setActiveSheet}
        onExportXlsx={handleExportActiveXlsx}
        isFullscreen={isFullscreen}
        onToggleFullscreen={handleToggleFullscreen}
        lang={lang}
      />

      {activeSheet === 'crypto' && (
        <CryptoTradeSheet
          key={excelMode}
          rows={activeRows}
          excelMode={excelMode}
          onChangeMode={setExcelMode}
          modeCounts={modeCounts}
          initialBalance={settings.initialBalanceByMode[excelMode]}
          onUpdateRow={handleUpdateCryptoRow}
          onSaveNewRow={handleSaveNewCryptoRow}
          onDuplicateRows={handleDuplicateCryptoRows}
          onDeleteRows={handleDeleteCryptoRows}
          onResetSample={handleResetCryptoSample}
          lang={lang}
        />
      )}

      <Suspense fallback={null}>
        {activeSheet === 'analytics' && (
          <AnalyticsSheet
            rowsByMode={rowsByMode}
            excelMode={excelMode}
            onChangeMode={setExcelMode}
            initialBalanceByMode={settings.initialBalanceByMode}
            lang={lang}
            onGoToCryptoSheet={() => setActiveSheet('crypto')}
          />
        )}

        {activeSheet === 'calculator' && (
          <PositionCalculatorSheet
            defaultRiskPercent={settings.defaultRiskPercent}
            lang={lang}
          />
        )}

        {activeSheet === 'settings' && (
          <SettingsSheet
            rows={activeRows}
            excelMode={excelMode}
            onChangeMode={setExcelMode}
            modeCounts={modeCounts}
            isDark={isDark}
            onSetDark={setIsDark}
            lang={lang}
            onChangeLang={setLang}
            settings={settings}
            onUpdateSettings={handleUpdateSettings}
            onImportFile={handleImportCryptoFile}
            onResetSample={handleResetCryptoSample}
            adminToken={adminToken}
            onSetAdminToken={setAdminToken}
          />
        )}
      </Suspense>

      <SheetTabsBar
        activeSheet={activeSheet}
        onSelectSheet={setActiveSheet}
        excelMode={excelMode}
        initialBalance={settings.initialBalanceByMode[excelMode]}
        totalRows={activeRows.length}
        totalNetPnl={cryptoTotalPnl}
        lang={lang}
        isAdminUnlocked={Boolean(adminToken)}
      />
    </div>
  );
}
