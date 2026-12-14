import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { lazyWithRetry } from '../lib/lazyWithRetry';
import type { AppLanguage, AppTheme } from '../../shared/types';
import { CryptoTradeSheet } from './components/CryptoTradeSheet';
import { SheetTabsBar } from './components/SheetTabsBar';
import { TopBar } from './components/TopBar';
import type { ShareScope } from './components/TradeExcelShareModal';
import { CryptoTradeRow } from './types/cryptoTrade';
import { ExcelMode, SheetTab, WorkbookSettings } from './types/trade';
import { computeCryptoRealizedPnl } from './utils/cryptoCalcShared';
import {
  buildCryptoTradesXlsxArtifact,
  computeTradeExcelStats,
  exportCryptoTradesToXlsx,
  importCryptoTradesFromFile,
} from './utils/cryptoExcelIO';
import { CRYPTO_LABELS } from './utils/cryptoI18n';
import {
  loadCryptoRowsFromIdb,
  saveCryptoRowsToIdb,
} from './utils/cryptoImageStorage';
import { DEFAULT_SETTINGS, sanitizeChecklistItems } from './utils/cryptoOptions';
import {
  getFullscreenState,
  subscribeFullscreenChange,
  toggleAppFullscreen,
} from './utils/telegramWebApp';

const AnalyticsSheet = lazyWithRetry(() =>
  import('./components/AnalyticsSheet').then((m) => ({
    default: m.AnalyticsSheet,
  }))
);
const PositionCalculatorSheet = lazyWithRetry(() =>
  import('./components/PositionCalculatorSheet').then((m) => ({
    default: m.PositionCalculatorSheet,
  }))
);
const TradeExcelSettingsSheet = lazyWithRetry(() =>
  import('./components/TradeExcelSettingsSheet').then((m) => ({
    default: m.TradeExcelSettingsSheet,
  }))
);
const TradeExcelShareModal = lazyWithRetry(() =>
  import('./components/TradeExcelShareModal').then((m) => ({
    default: m.TradeExcelShareModal,
  }))
);

const MODE_STORAGE_KEYS: Record<ExcelMode, string> = {
  live: 'excel_crypto_rows_v2',
  backtest: 'excel_crypto_backtest_v1',
  forward: 'excel_crypto_forward_v1',
  prop: 'excel_crypto_prop_v1',
};

const STORAGE_MODE_KEY = 'excel_trade_mode_v1';
const STORAGE_SETTINGS_KEY = 'excel_trade_settings_v1';

function getModeStorageKey(mode: ExcelMode, userScopeKey: string): string {
  return `${MODE_STORAGE_KEYS[mode]}_${userScopeKey}`;
}

function getActiveModeStorageKey(userScopeKey: string): string {
  return `${STORAGE_MODE_KEY}_${userScopeKey}`;
}

function getSettingsStorageKey(userScopeKey: string): string {
  return `${STORAGE_SETTINGS_KEY}_${userScopeKey}`;
}

function loadInitialRowsForMode(
  mode: ExcelMode,
  userScopeKey: string
): CryptoTradeRow[] {
  try {
    const raw = localStorage.getItem(getModeStorageKey(mode, userScopeKey));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function loadInitialRowsByMode(
  userScopeKey: string
): Record<ExcelMode, CryptoTradeRow[]> {
  return {
    live: loadInitialRowsForMode('live', userScopeKey),
    backtest: loadInitialRowsForMode('backtest', userScopeKey),
    forward: loadInitialRowsForMode('forward', userScopeKey),
    prop: loadInitialRowsForMode('prop', userScopeKey),
  };
}

function loadInitialMode(userScopeKey: string): ExcelMode {
  try {
    const saved = localStorage.getItem(getActiveModeStorageKey(userScopeKey));
    if (
      saved === 'backtest' ||
      saved === 'forward' ||
      saved === 'prop' ||
      saved === 'live'
    ) {
      return saved;
    }
    return 'live';
  } catch {
    return 'live';
  }
}

function parseSettingsObject(rawObj: unknown): WorkbookSettings {
  if (!rawObj || typeof rawObj !== 'object') return DEFAULT_SETTINGS;
  const parsed = rawObj as Partial<WorkbookSettings>;
  const baseBalance =
    typeof parsed.initialBalance === 'number'
      ? parsed.initialBalance
      : DEFAULT_SETTINGS.initialBalance;
  const byMode: Partial<Record<ExcelMode, number>> =
    parsed.initialBalanceByMode ?? {};
  return {
    initialBalance: baseBalance,
    initialBalanceByMode: {
      live: typeof byMode.live === 'number' ? byMode.live : baseBalance,
      backtest:
        typeof byMode.backtest === 'number'
          ? byMode.backtest
          : DEFAULT_SETTINGS.initialBalanceByMode.backtest,
      forward:
        typeof byMode.forward === 'number'
          ? byMode.forward
          : DEFAULT_SETTINGS.initialBalanceByMode.forward,
      prop:
        typeof byMode.prop === 'number'
          ? byMode.prop
          : DEFAULT_SETTINGS.initialBalanceByMode.prop,
    },
    defaultRiskPercent:
      typeof parsed.defaultRiskPercent === 'number'
        ? parsed.defaultRiskPercent
        : DEFAULT_SETTINGS.defaultRiskPercent,
    defaultFee:
      typeof parsed.defaultFee === 'number'
        ? parsed.defaultFee
        : DEFAULT_SETTINGS.defaultFee,
    checklistItems: sanitizeChecklistItems(parsed.checklistItems),
  };
}

function loadInitialSettings(userScopeKey: string): WorkbookSettings {
  try {
    const raw = localStorage.getItem(getSettingsStorageKey(userScopeKey));
    if (!raw) return DEFAULT_SETTINGS;
    return parseSettingsObject(JSON.parse(raw));
  } catch {
    return DEFAULT_SETTINGS;
  }
}

function buildTradeExcelSyncPayload(
  excelMode: ExcelMode,
  rowsByMode: Record<ExcelMode, CryptoTradeRow[]>,
  settings: WorkbookSettings,
  stripImages = false
) {
  const mapRows = (list: CryptoTradeRow[]) =>
    stripImages ? list.map(({ images: _imgs, ...rest }) => rest) : list;
  return {
    excelMode,
    rowsByMode: {
      live: mapRows(rowsByMode.live),
      backtest: mapRows(rowsByMode.backtest),
      forward: mapRows(rowsByMode.forward),
      prop: mapRows(rowsByMode.prop),
    },
    settings,
  };
}

function buildTradeExcelSyncSignature(
  excelMode: ExcelMode,
  rowsByMode: Record<ExcelMode, CryptoTradeRow[]>,
  settings: WorkbookSettings
): string {
  const imageManifest = {
    live: rowsByMode.live.map((r) => [r.id, ...(r.images ?? []).map((i) => i.id)]),
    backtest: rowsByMode.backtest.map((r) => [
      r.id,
      ...(r.images ?? []).map((i) => i.id),
    ]),
    forward: rowsByMode.forward.map((r) => [
      r.id,
      ...(r.images ?? []).map((i) => i.id),
    ]),
    prop: rowsByMode.prop.map((r) => [r.id, ...(r.images ?? []).map((i) => i.id)]),
  };
  return JSON.stringify({
    payload: buildTradeExcelSyncPayload(excelMode, rowsByMode, settings, true),
    imageManifest,
  });
}

export interface TradeExcelTelegramSummary {
  mode: ExcelMode;
  totalTrades: number;
  openCount: number;
  winCount: number;
  lossCount: number;
  beCount: number;
  netPnl: number;
  initialBalance: number;
  recentSymbols: string[];
}

interface TradeExcelViewProps {
  lang: AppLanguage;
  theme: AppTheme;
  userScopeKey: string;
  authHeaders: (extra?: Record<string, string>) => Record<string, string>;
  onToggleLanguage: () => void;
  onToggleTheme: () => void;
  onOpenCoinChart?: (coin: string) => void;
  onSendTelegramSummary?: (
    summary: TradeExcelTelegramSummary
  ) => Promise<{ ok: boolean; error?: string }>;
  onSendTelegramExcel?: (payload: {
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
  }) => Promise<{ ok: boolean; error?: string; detail?: string }>;
  onShareTelegramPhoto?: (payload: {
    dataUrl: string;
    caption?: string;
    coin?: string;
    mode?: string;
  }) => Promise<{ ok: boolean; error?: string; detail?: string }>;
}

export default function TradeExcelView({
  lang,
  theme,
  userScopeKey,
  authHeaders,
  onToggleLanguage,
  onToggleTheme,
  onOpenCoinChart,
  onSendTelegramSummary,
  onSendTelegramExcel,
  onShareTelegramPhoto,
}: TradeExcelViewProps) {
  const [initialBoot] = useState(() => {
    const mode = loadInitialMode(userScopeKey);
    const rows = loadInitialRowsByMode(userScopeKey);
    const cfg = loadInitialSettings(userScopeKey);
    return {
      mode,
      rows,
      cfg,
      syncSig: buildTradeExcelSyncSignature(mode, rows, cfg),
    };
  });
  const [excelMode, setExcelMode] = useState<ExcelMode>(initialBoot.mode);
  const [rowsByMode, setRowsByMode] = useState<
    Record<ExcelMode, CryptoTradeRow[]>
  >(initialBoot.rows);
  const [settings, setSettings] = useState<WorkbookSettings>(initialBoot.cfg);
  const [activeSheet, setActiveSheet] = useState<SheetTab>('crypto');
  const [isFullscreen, setIsFullscreen] = useState<boolean>(getFullscreenState);
  const [sendingTelegram, setSendingTelegram] = useState<boolean>(false);
  const [shareModalState, setShareModalState] = useState<{
    open: boolean;
    initialScope: ShareScope;
    filteredRows?: CryptoTradeRow[];
    selectedRows?: CryptoTradeRow[];
  }>({ open: false, initialScope: 'all' });

  const authHeadersRef = useRef(authHeaders);
  authHeadersRef.current = authHeaders;

  const idbHydratedRef = useRef<Record<ExcelMode, boolean>>({
    live: false,
    backtest: false,
    forward: false,
    prop: false,
  });
  const userMutatedModesRef = useRef<Record<ExcelMode, boolean>>({
    live: false,
    backtest: false,
    forward: false,
    prop: false,
  });
  const serverHydratedRef = useRef<boolean>(false);
  const lastSyncedJsonRef = useRef<string>(initialBoot.syncSig);
  const lastPersistedLsRef = useRef<
    Record<ExcelMode, CryptoTradeRow[] | null>
  >({
    live: null,
    backtest: null,
    forward: null,
    prop: null,
  });
  const lastPersistedIdbRef = useRef<
    Record<ExcelMode, CryptoTradeRow[] | null>
  >({
    live: null,
    backtest: null,
    forward: null,
    prop: null,
  });

  // Hydrate full rows from per-user IndexedDB and isolated backend database (/api/trade-excel)
  useEffect(() => {
    let active = true;
    const modes: ExcelMode[] = ['live', 'backtest', 'forward', 'prop'];
    serverHydratedRef.current = false;

    const idbPromise = Promise.all(
      modes.map((m) => loadCryptoRowsFromIdb(m, userScopeKey))
    );
    const serverPromise = fetch('/api/trade-excel', {
      cache: 'no-store',
      headers: authHeadersRef.current(),
    })
      .then(async (res) => {
        if (!res.ok) return null;
        const data = (await res.json()) as {
          tradeExcel?: {
            excelMode?: ExcelMode;
            rowsByMode?: Partial<Record<ExcelMode, CryptoTradeRow[]>>;
            settings?: unknown;
          } | null;
        };
        return data.tradeExcel ?? null;
      })
      .catch(() => null);

    void Promise.all([idbPromise, serverPromise]).then(
      ([idbResults, serverData]) => {
        if (!active) return;

        const anyUserMutated =
          userMutatedModesRef.current.live ||
          userMutatedModesRef.current.backtest ||
          userMutatedModesRef.current.forward ||
          userMutatedModesRef.current.prop;

        const idbMap: Record<ExcelMode, CryptoTradeRow[] | null> = {
          live: idbResults[0],
          backtest: idbResults[1],
          forward: idbResults[2],
          prop: idbResults[3],
        };

        if (serverData && !anyUserMutated) {
          const nextMode: ExcelMode =
            serverData.excelMode === 'backtest' ||
            serverData.excelMode === 'forward' ||
            serverData.excelMode === 'prop' ||
            serverData.excelMode === 'live'
              ? serverData.excelMode
              : 'live';
          const nextSettings = serverData.settings
            ? parseSettingsObject(serverData.settings)
            : initialBoot.cfg;

          const mergeWithIdbImages = (
            mode: ExcelMode,
            srvRows: CryptoTradeRow[] | undefined
          ): CryptoTradeRow[] => {
            const base = Array.isArray(srvRows) ? srvRows : [];
            const idbRows = idbMap[mode] ?? [];
            if (idbRows.length === 0) return base;
            const imgById = new Map(
              idbRows
                .filter((r) => Array.isArray(r.images) && r.images.length > 0)
                .map((r) => [r.id, r.images])
            );
            if (imgById.size === 0) return base;
            // Only fill in IDB images when the server row omitted `images` (legacy/light sync);
            // preserve intentionally emptied `images: []`.
            return base.map((r) =>
              !Array.isArray(r.images) && imgById.has(r.id)
                ? { ...r, images: imgById.get(r.id) }
                : r
            );
          };

          const srvRbm = serverData.rowsByMode ?? {};
          const mergedRowsByMode: Record<ExcelMode, CryptoTradeRow[]> = {
            live: mergeWithIdbImages('live', srvRbm.live),
            backtest: mergeWithIdbImages('backtest', srvRbm.backtest),
            forward: mergeWithIdbImages('forward', srvRbm.forward),
            prop: mergeWithIdbImages('prop', srvRbm.prop),
          };

          modes.forEach((m) => {
            idbHydratedRef.current[m] = true;
          });

          lastSyncedJsonRef.current = buildTradeExcelSyncSignature(
            nextMode,
            mergedRowsByMode,
            nextSettings
          );
          setExcelMode(nextMode);
          setSettings(nextSettings);
          setRowsByMode(mergedRowsByMode);
        } else {
          setRowsByMode((prev) => {
            const next = { ...prev };
            let changed = false;
            modes.forEach((mode, idx) => {
              idbHydratedRef.current[mode] = true;
              if (userMutatedModesRef.current[mode]) return;
              const saved = idbResults[idx];
              if (saved !== null) {
                if (saved.length === 0 && prev[mode].length > 0) return;
                next[mode] = saved;
                lastPersistedIdbRef.current[mode] = saved;
                changed = true;
              }
            });
            return changed ? next : prev;
          });
        }

        serverHydratedRef.current = true;
      }
    );

    return () => {
      active = false;
    };
  }, [userScopeKey]);

  // Track fullscreen changes
  useEffect(() => {
    setIsFullscreen(getFullscreenState());
    return subscribeFullscreenChange(() => {
      setIsFullscreen(getFullscreenState());
    });
  }, []);

  // Persist active mode selection per user
  useEffect(() => {
    try {
      localStorage.setItem(getActiveModeStorageKey(userScopeKey), excelMode);
    } catch {
      // Ignore storage quota errors
    }
  }, [excelMode, userScopeKey]);

  // Persist workbook settings per user
  useEffect(() => {
    try {
      localStorage.setItem(
        getSettingsStorageKey(userScopeKey),
        JSON.stringify(settings)
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [settings, userScopeKey]);

  // Persist dirty mode rows independently (debounced 180ms) to IndexedDB + localStorage
  useEffect(() => {
    const modes: ExcelMode[] = ['live', 'backtest', 'forward', 'prop'];
    const timer = window.setTimeout(() => {
      modes.forEach((mode) => {
        const modeRows = rowsByMode[mode];
        if (
          idbHydratedRef.current[mode] &&
          modeRows !== lastPersistedIdbRef.current[mode]
        ) {
          lastPersistedIdbRef.current[mode] = modeRows;
          void saveCryptoRowsToIdb(modeRows, mode, userScopeKey);
        }
        if (modeRows !== lastPersistedLsRef.current[mode]) {
          lastPersistedLsRef.current[mode] = modeRows;
          try {
            const lightRows = modeRows.map(({ images: _imgs, ...rest }) => rest);
            localStorage.setItem(
              getModeStorageKey(mode, userScopeKey),
              JSON.stringify(lightRows)
            );
          } catch {
            // Ignore storage quota errors
          }
        }
      });
    }, 180);

    return () => window.clearTimeout(timer);
  }, [rowsByMode, userScopeKey]);

  // Debounced per-user server database sync (/api/trade-excel)
  useEffect(() => {
    if (!serverHydratedRef.current) return;

    const timer = window.setTimeout(() => {
      const syncSig = buildTradeExcelSyncSignature(
        excelMode,
        rowsByMode,
        settings
      );
      if (syncSig === lastSyncedJsonRef.current) return;

      const fullPayload = buildTradeExcelSyncPayload(
        excelMode,
        rowsByMode,
        settings,
        false
      );
      const lightPayload = {
        ...buildTradeExcelSyncPayload(excelMode, rowsByMode, settings, true),
        preserveExistingImages: true,
      };
      void (async () => {
        try {
          let res = await fetch('/api/trade-excel', {
            method: 'PUT',
            headers: authHeadersRef.current({ 'Content-Type': 'application/json' }),
            body: JSON.stringify(fullPayload),
          });
          if (res.status === 413) {
            res = await fetch('/api/trade-excel', {
              method: 'PUT',
              headers: authHeadersRef.current({ 'Content-Type': 'application/json' }),
              body: JSON.stringify(lightPayload),
            });
          }
          if (res.ok) {
            lastSyncedJsonRef.current = syncSig;
          }
        } catch {
          // Local storage / IDB already holds latest copy
        }
      })();
    }, 600);

    return () => window.clearTimeout(timer);
  }, [excelMode, rowsByMode, settings]);

  const activeRows = rowsByMode[excelMode];

  const modeCounts = useMemo<Record<ExcelMode, number>>(
    () => ({
      live: rowsByMode.live.length,
      backtest: rowsByMode.backtest.length,
      forward: rowsByMode.forward.length,
      prop: rowsByMode.prop.length,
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

  const handleUpdateSettings = useCallback((patch: Partial<WorkbookSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleUpdateCryptoRow = useCallback(
    (id: string, patch: Partial<CryptoTradeRow>) => {
      userMutatedModesRef.current[excelMode] = true;
      idbHydratedRef.current[excelMode] = true;
      setRowsByMode((prev) => ({
        ...prev,
        [excelMode]: prev[excelMode].map((row) =>
          row.id === id ? { ...row, ...patch } : row
        ),
      }));
    },
    [excelMode]
  );

  const handleSaveNewCryptoRow = useCallback(
    (newRow: CryptoTradeRow) => {
      userMutatedModesRef.current[excelMode] = true;
      idbHydratedRef.current[excelMode] = true;
      setRowsByMode((prev) => ({
        ...prev,
        [excelMode]: [...prev[excelMode], newRow],
      }));
    },
    [excelMode]
  );

  const handleDuplicateCryptoRows = useCallback(
    (ids: string[]) => {
      userMutatedModesRef.current[excelMode] = true;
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
    },
    [excelMode]
  );

  const handleDeleteCryptoRows = useCallback(
    (ids: string[]) => {
      userMutatedModesRef.current[excelMode] = true;
      idbHydratedRef.current[excelMode] = true;
      const idSet = new Set(ids);
      setRowsByMode((prev) => ({
        ...prev,
        [excelMode]: prev[excelMode].filter((r) => !idSet.has(r.id)),
      }));
    },
    [excelMode]
  );

  const handleImportCryptoFile = async (file: File): Promise<number> => {
    userMutatedModesRef.current[excelMode] = true;
    idbHydratedRef.current[excelMode] = true;
    const imported = await importCryptoTradesFromFile(
      file,
      settings.checklistItems
    );
    if (imported.length > 0) {
      setRowsByMode((prev) => ({
        ...prev,
        [excelMode]: [...prev[excelMode], ...imported],
      }));
    }
    return imported.length;
  };

  const handleResetCryptoSample = () => {
    userMutatedModesRef.current[excelMode] = true;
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
          : excelMode === 'forward'
            ? 'forward-test-trades.xlsx'
            : 'prop-trades.xlsx';
    const sheetTitle =
      excelMode === 'live'
        ? CRYPTO_LABELS[lang].modeLive
        : excelMode === 'backtest'
          ? CRYPTO_LABELS[lang].modeBacktest
          : excelMode === 'forward'
            ? CRYPTO_LABELS[lang].modeForward
            : CRYPTO_LABELS[lang].modeProp;
    void exportCryptoTradesToXlsx(
      activeRows,
      filename,
      sheetTitle,
      settings.checklistItems,
      lang
    );
  };

  const handleToggleFullscreen = () => {
    void toggleAppFullscreen().then((next) => {
      setIsFullscreen(next);
    });
  };

  const isDark = theme === 'dark';

  const handleSetDark = (wantDark: boolean) => {
    if (wantDark !== isDark) {
      onToggleTheme();
    }
  };

  const handleChangeLang = (wantLang: AppLanguage) => {
    if (wantLang !== lang) {
      onToggleLanguage();
    }
  };

  const handleQuickSendTelegramExcel = async () => {
    if (sendingTelegram) return;
    if (!onSendTelegramExcel && !onSendTelegramSummary) return;
    setSendingTelegram(true);
    try {
      const stats = computeTradeExcelStats(
        activeRows,
        settings.initialBalanceByMode[excelMode]
      );
      if (onSendTelegramExcel && activeRows.length > 0) {
        const filename =
          excelMode === 'live'
            ? 'trade-excel.xlsx'
            : excelMode === 'backtest'
              ? 'backtest-trades.xlsx'
              : excelMode === 'forward'
                ? 'forward-test-trades.xlsx'
                : 'prop-trades.xlsx';
        const sheetTitle =
          excelMode === 'live'
            ? CRYPTO_LABELS[lang].modeLive
            : excelMode === 'backtest'
              ? CRYPTO_LABELS[lang].modeBacktest
              : excelMode === 'forward'
                ? CRYPTO_LABELS[lang].modeForward
                : CRYPTO_LABELS[lang].modeProp;
        const artifact = await buildCryptoTradesXlsxArtifact(
          activeRows,
          filename,
          sheetTitle,
          settings.checklistItems,
          lang
        );
        await onSendTelegramExcel({
          base64: artifact.base64,
          filename: artifact.filename,
          mode: excelMode,
          totalTrades: stats.totalTrades,
          openCount: stats.openCount,
          winCount: stats.winCount,
          lossCount: stats.lossCount,
          beCount: stats.beCount,
          netPnl: stats.netPnl,
          initialBalance: settings.initialBalanceByMode[excelMode],
          recentSymbols: stats.recentSymbols,
        });
      } else if (onSendTelegramSummary) {
        await onSendTelegramSummary({
          mode: excelMode,
          totalTrades: stats.totalTrades,
          openCount: stats.openCount,
          winCount: stats.winCount,
          lossCount: stats.lossCount,
          beCount: stats.beCount,
          netPnl: stats.netPnl,
          initialBalance: settings.initialBalanceByMode[excelMode],
          recentSymbols: stats.recentSymbols,
        });
      }
    } finally {
      setSendingTelegram(false);
    }
  };

  return (
    <div className="flex-1 h-[calc(100dvh-2.75rem)] min-h-0 flex flex-col overflow-hidden bg-[#F8FAFC] dark:bg-[#000000] text-slate-900 dark:text-[#F4F4F5]">
      <TopBar
        onSelectSheet={setActiveSheet}
        onExportXlsx={handleExportActiveXlsx}
        onOpenShare={() =>
          setShareModalState({ open: true, initialScope: 'all' })
        }
        onSendTelegram={
          onSendTelegramExcel || onSendTelegramSummary
            ? () => void handleQuickSendTelegramExcel()
            : undefined
        }
        sendingTelegram={sendingTelegram}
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
          checklistItems={settings.checklistItems}
          onUpdateChecklistItems={(items) =>
            handleUpdateSettings({ checklistItems: items })
          }
          onUpdateRow={handleUpdateCryptoRow}
          onSaveNewRow={handleSaveNewCryptoRow}
          onDuplicateRows={handleDuplicateCryptoRows}
          onDeleteRows={handleDeleteCryptoRows}
          onResetSample={handleResetCryptoSample}
          onOpenCoinChart={onOpenCoinChart}
          onShareTelegramPhoto={onShareTelegramPhoto}
          onOpenShareRows={(subset, scope, filteredList) =>
            setShareModalState({
              open: true,
              initialScope: scope,
              selectedRows: scope === 'selected' ? subset : undefined,
              filteredRows: filteredList ?? (scope === 'filtered' ? subset : undefined),
            })
          }
          userScopeKey={userScopeKey}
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
            initialBalance={settings.initialBalanceByMode[excelMode]}
            lang={lang}
          />
        )}

        {activeSheet === 'settings' && (
          <TradeExcelSettingsSheet
            rows={activeRows}
            excelMode={excelMode}
            onChangeMode={setExcelMode}
            modeCounts={modeCounts}
            isDark={isDark}
            onSetDark={handleSetDark}
            lang={lang}
            onChangeLang={handleChangeLang}
            settings={settings}
            onUpdateSettings={handleUpdateSettings}
            onImportFile={handleImportCryptoFile}
            onResetSample={handleResetCryptoSample}
          />
        )}
        {shareModalState.open && (
          <TradeExcelShareModal
            isOpen={shareModalState.open}
            onClose={() =>
              setShareModalState((prev) => ({ ...prev, open: false }))
            }
            excelMode={excelMode}
            allRows={activeRows}
            filteredRows={shareModalState.filteredRows ?? activeRows}
            selectedRows={shareModalState.selectedRows ?? []}
            initialScope={shareModalState.initialScope}
            initialBalance={settings.initialBalanceByMode[excelMode]}
            checklistItems={settings.checklistItems}
            lang={lang}
            onSendTelegramSummary={onSendTelegramSummary}
            onSendTelegramExcel={onSendTelegramExcel}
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
      />
    </div>
  );
}
