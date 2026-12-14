import React, { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { lazyWithRetry } from '../../lib/lazyWithRetry';
import { buildScopedStorageKey } from '../../lib/scopedStorage';
import {
  ArrowDownRight,
  ArrowUpDown,
  ArrowUpRight,
  Award,
  Check,
  Copy,
  FileText,
  FlaskConical,
  ImagePlus,
  LayoutGrid,
  Pencil,
  PlayCircle,
  Plus,
  RotateCcw,
  Share2,
  Table2,
  Trash2,
  X,
} from 'lucide-react';
import {
  CRYPTO_COINS,
  CRYPTO_EXCHANGES,
  CRYPTO_MINDSETS,
  CRYPTO_STRATEGIES,
  CRYPTO_TIMEFRAMES,
  ENGLISH_MONTHS,
  PERSIAN_MONTHS,
  cycleConfirmationState,
  getChecklistItemLabel,
  getMonthName,
  getRowConfirmation,
  withRowConfirmationPatch,
} from '../utils/cryptoOptions';
import {
  ChecklistItemConfig,
  CryptoOrderType,
  CryptoStatus,
  CryptoTradeRow,
} from '../types/cryptoTrade';
import { ExcelMode } from '../types/trade';
import {
  CryptoPartialStats,
  computeCryptoNetPnl,
  computeCryptoPartialStats,
  computeCryptoPositionSize,
  computeCryptoRealizedPnl,
  computeCryptoRR,
  getEffectiveCryptoStatus,
} from '../utils/cryptoCalcShared';
import {
  formatDecimal,
  formatSignedUsd,
  formatUsd,
} from '../utils/tradeCalculations';
import { AppLang, CRYPTO_LABELS } from '../utils/cryptoI18n';
import { isInsideTelegramMiniApp } from '../utils/telegramWebApp';
import { CryptoTradeCardsView } from './CryptoTradeCardsView';
import { NewCryptoPositionModal } from './NewCryptoPositionModal';

const CryptoImageViewerModal = lazyWithRetry(() =>
  import('./CryptoImageViewerModal').then((m) => ({
    default: m.CryptoImageViewerModal,
  }))
);
const TradePnlCardModal = lazyWithRetry(() =>
  import('./TradePnlCardModal').then((m) => ({
    default: m.TradePnlCardModal,
  }))
);

interface CryptoTradeSheetProps {
  rows: CryptoTradeRow[];
  excelMode: ExcelMode;
  onChangeMode: (mode: ExcelMode) => void;
  modeCounts: Record<ExcelMode, number>;
  initialBalance: number;
  checklistItems: ChecklistItemConfig[];
  onUpdateChecklistItems: (items: ChecklistItemConfig[]) => void;
  onUpdateRow: (id: string, patch: Partial<CryptoTradeRow>) => void;
  onSaveNewRow: (row: CryptoTradeRow) => void;
  onDuplicateRows: (ids: string[]) => void;
  onDeleteRows: (ids: string[]) => void;
  onResetSample: () => void;
  onOpenCoinChart?: (coin: string) => void;
  onShareTelegramPhoto?: (payload: {
    dataUrl: string;
    caption?: string;
    coin?: string;
    mode?: string;
  }) => Promise<{ ok: boolean; error?: string; detail?: string }>;
  onOpenShareRows?: (
    subset: CryptoTradeRow[],
    scope: 'filtered' | 'selected',
    filteredRows?: CryptoTradeRow[]
  ) => void;
  userScopeKey?: string;
  lang: AppLang;
}

type BaseColKey =
  | 'day'
  | 'month'
  | 'year'
  | 'hour'
  | 'minute'
  | 'exchange'
  | 'coin'
  | 'touches'
  | 'strategy'
  | 'side'
  | 'entryPrice'
  | 'margin'
  | 'leverage'
  | 'size'
  | 'orderType'
  | 'timeframe'
  | 'fee'
  | 'mindset'
  | 'stopLoss'
  | 'takeProfit'
  | 'rr'
  | 'exitPrice'
  | 'partialPct'
  | 'remainingPct'
  | 'remainingSize'
  | 'status'
  | 'pnl'
  | 'images'
  | 'notes';

type ConfirmColKey = `confirm:${string}`;
type CryptoColKey = BaseColKey | ConfirmColKey;

function isConfirmKey(key: CryptoColKey): key is ConfirmColKey {
  return key.startsWith('confirm:');
}

function getConfirmIdFromColKey(key: ConfirmColKey): string {
  return key.slice('confirm:'.length);
}

function toExcelColLetter(index: number): string {
  let n = index;
  let out = '';
  while (n >= 0) {
    out = String.fromCharCode(65 + (n % 26)) + out;
    n = Math.floor(n / 26) - 1;
  }
  return out;
}

interface CryptoColDef {
  key: CryptoColKey;
  confirmId?: string;
  letter: string;
  label: string;
  widthClass: string;
  numeric?: boolean;
  calculated?: boolean;
  group: 'time' | 'exec' | 'psych' | 'confirm' | 'risk';
  listId?: string;
}

const PRE_CONFIRM_COLUMNS: Omit<CryptoColDef, 'letter'>[] = [
  // Date & Time
  { key: 'day', label: 'Day', widthClass: 'min-w-[60px]', numeric: true, group: 'time' },
  { key: 'month', label: 'Month', widthClass: 'min-w-[108px]', group: 'time' },
  { key: 'year', label: 'Year', widthClass: 'min-w-[68px]', numeric: true, group: 'time' },
  { key: 'hour', label: 'Hour', widthClass: 'min-w-[60px]', numeric: true, group: 'time' },
  { key: 'minute', label: 'Min', widthClass: 'min-w-[60px]', numeric: true, group: 'time' },

  // Execution & Sizing
  { key: 'exchange', label: 'Exchange', widthClass: 'min-w-[104px]', group: 'exec', listId: 'cr-exchanges' },
  { key: 'coin', label: 'Coin', widthClass: 'min-w-[110px]', group: 'exec', listId: 'cr-coins' },
  { key: 'touches', label: 'Touches', widthClass: 'min-w-[74px]', numeric: true, group: 'exec' },
  { key: 'strategy', label: 'Strategy', widthClass: 'min-w-[118px]', group: 'exec', listId: 'cr-strategies' },
  { key: 'side', label: 'Side', widthClass: 'min-w-[84px]', group: 'exec' },
  { key: 'entryPrice', label: 'Entry', widthClass: 'min-w-[98px]', numeric: true, group: 'exec' },
  { key: 'margin', label: 'Margin ($)', widthClass: 'min-w-[96px]', numeric: true, group: 'exec' },
  { key: 'leverage', label: 'Lev (x)', widthClass: 'min-w-[76px]', numeric: true, group: 'exec' },
  { key: 'size', label: 'Size ($)', widthClass: 'min-w-[102px]', numeric: true, calculated: true, group: 'exec' },
  { key: 'orderType', label: 'Order Type', widthClass: 'min-w-[104px]', group: 'exec' },
  { key: 'timeframe', label: 'Timeframe', widthClass: 'min-w-[92px]', group: 'exec' },
  { key: 'fee', label: 'Fee ($)', widthClass: 'min-w-[78px]', numeric: true, group: 'exec' },

  // Psychology
  { key: 'mindset', label: 'Mindset', widthClass: 'min-w-[104px]', group: 'psych', listId: 'cr-mindsets' },
];

const POST_CONFIRM_COLUMNS: Omit<CryptoColDef, 'letter'>[] = [
  // Risk, Targets & Outcome
  { key: 'stopLoss', label: 'Stop Loss', widthClass: 'min-w-[98px]', numeric: true, group: 'risk' },
  { key: 'takeProfit', label: 'Take Profit', widthClass: 'min-w-[98px]', numeric: true, group: 'risk' },
  { key: 'rr', label: 'R:R', widthClass: 'min-w-[74px]', numeric: true, calculated: true, group: 'risk' },
  { key: 'exitPrice', label: 'Exit Price', widthClass: 'min-w-[98px]', numeric: true, group: 'risk' },
  { key: 'partialPct', label: 'Partial (%)', widthClass: 'min-w-[96px]', numeric: true, group: 'risk' },
  { key: 'remainingPct', label: 'Remain (%)', widthClass: 'min-w-[92px]', numeric: true, calculated: true, group: 'risk' },
  { key: 'remainingSize', label: 'Remain Size ($)', widthClass: 'min-w-[118px]', numeric: true, calculated: true, group: 'risk' },
  { key: 'status', label: 'Status', widthClass: 'min-w-[88px]', group: 'risk' },
  { key: 'pnl', label: 'Net PnL ($)', widthClass: 'min-w-[112px]', numeric: true, calculated: true, group: 'risk' },
  { key: 'images', label: 'Charts', widthClass: 'min-w-[118px]', group: 'risk' },
  { key: 'notes', label: 'Notes', widthClass: 'min-w-[180px] max-w-[240px]', group: 'risk' },
];

type SideFilter = 'ALL' | 'Long' | 'Short';
type SortKey = 'none' | 'coin' | 'margin' | 'leverage' | 'rr' | 'pnl';

export function CryptoTradeSheet({
  rows,
  excelMode,
  onChangeMode,
  modeCounts,
  initialBalance,
  checklistItems,
  onUpdateChecklistItems,
  onUpdateRow,
  onSaveNewRow,
  onDuplicateRows,
  onDeleteRows,
  onResetSample,
  onOpenCoinChart,
  onShareTelegramPhoto,
  onOpenShareRows,
  userScopeKey,
  lang,
}: CryptoTradeSheetProps) {
  const t = CRYPTO_LABELS[lang];

  const columns = useMemo<CryptoColDef[]>(() => {
    const confirmCols: Omit<CryptoColDef, 'letter'>[] = checklistItems.map(
      (item) => ({
        key: `confirm:${item.id}`,
        confirmId: item.id,
        label: getChecklistItemLabel(item, lang),
        widthClass: 'min-w-[90px]',
        group: 'confirm',
      })
    );
    return [
      ...PRE_CONFIRM_COLUMNS,
      ...confirmCols,
      ...POST_CONFIRM_COLUMNS,
    ].map((col, idx) => ({
      ...col,
      letter: toExcelColLetter(idx + 1),
    }));
  }, [checklistItems, lang]);

  const scopedViewModeKey = useMemo(
    () => buildScopedStorageKey('excel_trade_view_mode_v1', userScopeKey),
    [userScopeKey]
  );

  const [viewMode, setViewMode] = useState<'table' | 'cards'>(() => {
    try {
      const saved = localStorage.getItem(scopedViewModeKey);
      if (saved === 'cards' || saved === 'table') return saved;
      if (isInsideTelegramMiniApp() || (typeof window !== 'undefined' && window.innerWidth < 768)) {
        return 'cards';
      }
      return 'table';
    } catch {
      return 'table';
    }
  });
  const handleChangeViewMode = (mode: 'table' | 'cards') => {
    setViewMode(mode);
    try {
      localStorage.setItem(scopedViewModeKey, mode);
    } catch {
      // Ignore storage quota errors
    }
  };

  const [sideFilter, setSideFilter] = useState<SideFilter>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'Open' | 'Win' | 'Loss' | 'BE'>('ALL');
  const [sortKey, setSortKey] = useState<SortKey>('none');
  const [sortAsc, setSortAsc] = useState(true);
  const [visibleRowCount, setVisibleRowCount] = useState(60);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingModalRow, setEditingModalRow] = useState<CryptoTradeRow | null>(
    null
  );
  const [viewerRowId, setViewerRowId] = useState<string | null>(null);
  const [pnlCardRowId, setPnlCardRowId] = useState<string | null>(null);

  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [activeCell, setActiveCell] = useState<{
    rowId: string;
    colKey: CryptoColKey;
  } | null>(null);
  const [editingCell, setEditingCell] = useState<{
    rowId: string;
    colKey: CryptoColKey;
  } | null>(null);
  const [draftVal, setDraftVal] = useState('');
  const [confirmReset, setConfirmReset] = useState(false);
  const [hoverPreview, setHoverPreview] = useState<{
    rowId: string;
    x: number;
    y: number;
  } | null>(null);
  const hoverCloseTimer = useRef<number | null>(null);

  const clearHoverCloseTimer = () => {
    if (hoverCloseTimer.current !== null) {
      window.clearTimeout(hoverCloseTimer.current);
      hoverCloseTimer.current = null;
    }
  };

  useEffect(() => () => clearHoverCloseTimer(), []);

  useEffect(() => {
    const preloadTimer = window.setTimeout(() => {
      void import('./CryptoImageViewerModal');
      void import('./TradePnlCardModal');
    }, 1200);
    return () => window.clearTimeout(preloadTimer);
  }, []);

  const openHoverPreview = (
    rowId: string,
    el: HTMLElement
  ) => {
    clearHoverCloseTimer();
    const rect = el.getBoundingClientRect();
    const cardW = 320;
    const cardH = 260;
    const x = Math.min(window.innerWidth - cardW - 12, Math.max(12, rect.left));
    const y =
      rect.bottom + 8 + cardH > window.innerHeight
        ? Math.max(12, rect.top - cardH - 8)
        : rect.bottom + 8;
    setHoverPreview({ rowId, x, y });
  };

  const scheduleCloseHoverPreview = () => {
    clearHoverCloseTimer();
    hoverCloseTimer.current = window.setTimeout(() => {
      setHoverPreview(null);
    }, 180);
  };

  const rowNumberMap = useMemo(() => {
    const map = new Map<string, number>();
    rows.forEach((r, i) => map.set(r.id, i + 1));
    return map;
  }, [rows]);

  const rowMetricsMap = useMemo(() => {
    const map = new Map<
      string,
      {
        partialStats: CryptoPartialStats;
        size: number | null;
        rr: number | null;
        pnl: number | null;
        rawPnl: number | null;
        effectiveStatus: 'Open' | 'Win' | 'Loss' | 'BE';
      }
    >();
    for (const r of rows) {
      const partialStats = computeCryptoPartialStats(r);
      const pnl = computeCryptoRealizedPnl(r);
      const rawPnl =
        r.manualPnl !== null ? r.manualPnl : pnl ?? computeCryptoNetPnl(r);
      map.set(r.id, {
        partialStats,
        size: partialStats.originalSize ?? computeCryptoPositionSize(r),
        rr: computeCryptoRR(r),
        pnl,
        rawPnl,
        effectiveStatus: getEffectiveCryptoStatus(r, pnl),
      });
    }
    return map;
  }, [rows]);

  const filteredRows = useMemo(() => {
    const list = rows.filter((row) => {
      if (sideFilter !== 'ALL' && row.side !== sideFilter) return false;
      if (
        statusFilter !== 'ALL' &&
        (rowMetricsMap.get(row.id)?.effectiveStatus ?? 'Open') !== statusFilter
      ) {
        return false;
      }
      return true;
    });

    if (sortKey === 'none') return list;
    return [...list].sort((a, b) => {
      let cmp = 0;
      if (sortKey === 'coin') cmp = a.coin.localeCompare(b.coin);
      else if (sortKey === 'margin') cmp = (a.margin ?? 0) - (b.margin ?? 0);
      else if (sortKey === 'leverage') cmp = (a.leverage ?? 0) - (b.leverage ?? 0);
      else if (sortKey === 'rr')
        cmp =
          (rowMetricsMap.get(a.id)?.rr ?? -Infinity) -
          (rowMetricsMap.get(b.id)?.rr ?? -Infinity);
      else if (sortKey === 'pnl')
        cmp =
          (rowMetricsMap.get(a.id)?.pnl ?? -Infinity) -
          (rowMetricsMap.get(b.id)?.pnl ?? -Infinity);
      return sortAsc ? cmp : -cmp;
    });
  }, [rows, rowMetricsMap, sideFilter, statusFilter, sortKey, sortAsc]);

  useEffect(() => {
    setVisibleRowCount(60);
  }, [excelMode, sideFilter, statusFilter, sortKey, sortAsc, viewMode]);

  const visibleTableRows = useMemo(
    () => filteredRows.slice(0, visibleRowCount),
    [filteredRows, visibleRowCount],
  );

  const summary = useMemo(() => {
    let wins = 0;
    let losses = 0;
    let openCount = 0;
    let totalMargin = 0;
    let totalFees = 0;
    let totalRemainingSize = 0;
    let totalPnl = 0;
    let rrSum = 0;
    let rrCount = 0;

    for (const r of filteredRows) {
      totalMargin += r.margin ?? 0;
      const partialSliceFees = (r.partialCloses ?? []).reduce(
        (acc, p) => acc + (p.fee && Number.isFinite(p.fee) ? p.fee : 0),
        0,
      );
      totalFees += (r.fee ?? 0) + partialSliceFees;
      const m = rowMetricsMap.get(r.id);
      const pStats = m?.partialStats ?? computeCryptoPartialStats(r);
      const rr = m?.rr ?? null;
      if (rr !== null && Number.isFinite(rr)) {
        rrSum += rr;
        rrCount += 1;
      }
      const pnl = m?.pnl ?? null;
      const effectiveStatus = m?.effectiveStatus ?? getEffectiveCryptoStatus(r, pnl);
      const isOpen = effectiveStatus === 'Open';
      if (isOpen) {
        openCount += 1;
        totalRemainingSize += pStats.remainingSize ?? 0;
        if (pnl !== null) {
          totalPnl += pnl;
        }
      } else {
        const effectivePnl = pnl ?? 0;
        totalPnl += effectivePnl;
        if (pnl !== null) {
          if (pnl > 0.0001) wins += 1;
          else if (pnl < -0.0001) losses += 1;
        } else if (effectiveStatus === 'Win') {
          wins += 1;
        } else if (effectiveStatus === 'Loss') {
          losses += 1;
        }
      }
    }

    const decisive = wins + losses;
    return {
      count: filteredRows.length,
      wins,
      losses,
      openCount,
      winRate: decisive > 0 ? (wins / decisive) * 100 : 0,
      totalMargin,
      totalFees,
      totalRemainingSize,
      totalPnl,
      avgRR: rrCount > 0 ? rrSum / rrCount : null,
    };
  }, [filteredRows, rowMetricsMap]);

  const sectionBalance = useMemo(() => {
    const net = rows.reduce(
      (sum, r) => sum + (rowMetricsMap.get(r.id)?.pnl ?? 0),
      0
    );
    return initialBalance + net;
  }, [rows, rowMetricsMap, initialBalance]);

  const getRawValue = (row: CryptoTradeRow, key: CryptoColKey): string => {
    const m = rowMetricsMap.get(row.id);
    if (key === 'size') {
      const s = m?.size ?? null;
      return s !== null ? s.toFixed(2) : '';
    }
    if (key === 'partialPct') {
      const pStats = m?.partialStats ?? computeCryptoPartialStats(row);
      return pStats.closedPct > 0 ? String(Number(pStats.closedPct.toFixed(2))) : '';
    }
    if (key === 'remainingPct') {
      const pStats = m?.partialStats ?? computeCryptoPartialStats(row);
      return String(Number(pStats.remainingPct.toFixed(2)));
    }
    if (key === 'remainingSize') {
      const pStats = m?.partialStats ?? computeCryptoPartialStats(row);
      return pStats.remainingSize !== null ? pStats.remainingSize.toFixed(2) : '';
    }
    if (key === 'rr') {
      const rr = m?.rr ?? null;
      return rr !== null ? rr.toFixed(2) : '';
    }
    if (key === 'pnl') {
      if (row.manualPnl !== null) return String(row.manualPnl);
      const p = m?.rawPnl ?? null;
      return p !== null ? p.toFixed(2) : '';
    }
    if (key === 'images') {
      const count = row.images?.length ?? 0;
      return count > 0
        ? `${count} ${count === 1 ? t.photoSingular : t.photoPlural}`
        : '';
    }
    if (isConfirmKey(key)) {
      return getRowConfirmation(row, getConfirmIdFromColKey(key));
    }
    const v =
      row[
        key as Exclude<
          BaseColKey,
          'size' | 'partialPct' | 'remainingPct' | 'remainingSize' | 'rr' | 'pnl'
        >
      ];
    return v === null || v === undefined ? '' : String(v);
  };

  const commitCell = (rowId: string, key: CryptoColKey, raw: string) => {
    const trimmed = raw.trim();
    const toNum = (s: string): number | null => {
      if (!s) return null;
      const normalized = s
        .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
        .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
        .replace(/[\u2212\u2013\u2014]/g, '-')
        .replace(/[٫,٬]/g, (ch) => (ch === '٫' ? '.' : ''))
        .replace(/[$,x%\s]/gi, '');
      if (!normalized) return null;
      const n = Number(normalized);
      return Number.isFinite(n) ? n : null;
    };

    if (key === 'day') {
      if (trimmed === '') onUpdateRow(rowId, { day: null });
      else {
        const n = toNum(trimmed);
        if (n !== null) onUpdateRow(rowId, { day: Math.min(31, Math.max(1, Math.round(n))) });
      }
    } else if (key === 'month') {
      if (trimmed === '') onUpdateRow(rowId, { month: null });
      else {
        const n = toNum(trimmed);
        if (n !== null) onUpdateRow(rowId, { month: Math.min(12, Math.max(1, Math.round(n))) });
      }
    } else if (key === 'year') {
      if (trimmed === '') onUpdateRow(rowId, { year: null });
      else {
        const n = toNum(trimmed);
        if (n !== null && n > 0) onUpdateRow(rowId, { year: Math.round(n) });
      }
    } else if (key === 'hour') {
      if (trimmed === '') onUpdateRow(rowId, { hour: null });
      else {
        const n = toNum(trimmed);
        if (n !== null) onUpdateRow(rowId, { hour: Math.min(23, Math.max(0, Math.round(n))) });
      }
    } else if (key === 'minute') {
      if (trimmed === '') onUpdateRow(rowId, { minute: null });
      else {
        const n = toNum(trimmed);
        if (n !== null) onUpdateRow(rowId, { minute: Math.min(59, Math.max(0, Math.round(n))) });
      }
    } else if (key === 'touches') {
      if (trimmed === '') onUpdateRow(rowId, { touches: null });
      else {
        const n = toNum(trimmed);
        if (n !== null && n >= 0) onUpdateRow(rowId, { touches: Math.round(n) });
      }
    } else if (key === 'entryPrice') {
      if (trimmed === '') onUpdateRow(rowId, { entryPrice: null, manualPnl: null });
      else {
        const n = toNum(trimmed);
        if (n !== null && n > 0) onUpdateRow(rowId, { entryPrice: n, manualPnl: null });
      }
    } else if (key === 'margin') {
      if (trimmed === '') onUpdateRow(rowId, { margin: null, manualPnl: null });
      else {
        const n = toNum(trimmed);
        if (n !== null && n >= 0) onUpdateRow(rowId, { margin: n, manualPnl: null });
      }
    } else if (key === 'leverage') {
      if (trimmed === '') onUpdateRow(rowId, { leverage: null, manualPnl: null });
      else {
        const n = toNum(trimmed);
        if (n !== null && n > 0) onUpdateRow(rowId, { leverage: n, manualPnl: null });
      }
    } else if (key === 'fee') {
      if (trimmed === '') onUpdateRow(rowId, { fee: null, manualPnl: null });
      else {
        const n = toNum(trimmed);
        if (n !== null && n >= 0) onUpdateRow(rowId, { fee: n, manualPnl: null });
      }
    } else if (key === 'stopLoss') {
      if (trimmed === '') onUpdateRow(rowId, { stopLoss: null });
      else {
        const n = toNum(trimmed);
        if (n !== null && n >= 0) onUpdateRow(rowId, { stopLoss: n });
      }
    } else if (key === 'takeProfit') {
      if (trimmed === '') onUpdateRow(rowId, { takeProfit: null });
      else {
        const n = toNum(trimmed);
        if (n !== null && n >= 0) onUpdateRow(rowId, { takeProfit: n });
      }
    } else if (key === 'exitPrice') {
      if (trimmed === '') onUpdateRow(rowId, { exitPrice: null, manualPnl: null });
      else {
        const n = toNum(trimmed);
        if (n !== null && n >= 0) onUpdateRow(rowId, { exitPrice: n, manualPnl: null });
      }
    } else if (key === 'partialPct') {
      const existing = rows.find((r) => r.id === rowId);
      if (trimmed === '') {
        onUpdateRow(rowId, { partialCloses: [], manualPnl: null });
      } else {
        const n = toNum(trimmed);
        if (n !== null && n >= 0 && n <= 100) {
          if (n === 0) {
            onUpdateRow(rowId, { partialCloses: [], manualPnl: null });
          } else if (!existing?.partialCloses || existing.partialCloses.length <= 1) {
            const first = existing?.partialCloses?.[0];
            onUpdateRow(rowId, {
              partialCloses: [
                {
                  id: first?.id ?? `pc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                  percent: n,
                  price: first?.price ?? null,
                  fee: first?.fee ?? null,
                  note: first?.note,
                },
              ],
              manualPnl: null,
            });
          }
        }
      }
    } else if (key === 'pnl') onUpdateRow(rowId, { manualPnl: toNum(trimmed) });
    else if (key === 'coin') onUpdateRow(rowId, { coin: trimmed.toUpperCase() });
    else if (
      key === 'exchange' ||
      key === 'strategy' ||
      key === 'timeframe' ||
      key === 'mindset'
    ) {
      onUpdateRow(rowId, { [key]: trimmed });
    }
  };

  const isModalOnlyCol = (key: CryptoColKey) =>
    key === 'images' || key === 'notes';

  const isReadOnlyCalcCol = (key: CryptoColKey) =>
    key === 'size' ||
    key === 'rr' ||
    key === 'remainingPct' ||
    key === 'remainingSize';

  const cycleConfirm = (row: CryptoTradeRow, itemId: string) => {
    const current = getRowConfirmation(row, itemId);
    const next = cycleConfirmationState(current);
    onUpdateRow(row.id, withRowConfirmationPatch(row, itemId, next));
  };

  const startEdit = (row: CryptoTradeRow, key: CryptoColKey) => {
    if (isModalOnlyCol(key) || isReadOnlyCalcCol(key)) return;
    if (key === 'side') {
      setActiveCell({ rowId: row.id, colKey: key });
      setEditingCell(null);
      onUpdateRow(row.id, {
        side: row.side === 'Long' ? 'Short' : 'Long',
        manualPnl: null,
      });
      return;
    }
    if (isConfirmKey(key)) {
      setActiveCell({ rowId: row.id, colKey: key });
      setEditingCell(null);
      cycleConfirm(row, getConfirmIdFromColKey(key));
      return;
    }
    if (key === 'partialPct' && (row.partialCloses?.length ?? 0) > 1) {
      handleOpenEditModal(row);
      return;
    }
    setActiveCell({ rowId: row.id, colKey: key });
    setEditingCell({ rowId: row.id, colKey: key });
    setDraftVal(getRawValue(row, key));
  };

  const handleSort = (k: SortKey) => {
    if (sortKey === k) {
      if (!sortAsc) setSortKey('none');
      else setSortAsc(false);
    } else {
      setSortKey(k);
      setSortAsc(true);
    }
  };

  const handleOpenNewModal = () => {
    setEditingModalRow(null);
    setIsModalOpen(true);
  };

  const handleOpenEditModal = (row: CryptoTradeRow) => {
    setEditingModalRow(row);
    setIsModalOpen(true);
  };

  const handleModalSave = (savedRow: CryptoTradeRow, addAnother: boolean) => {
    if (editingModalRow) {
      onUpdateRow(savedRow.id, savedRow);
      setIsModalOpen(false);
      setEditingModalRow(null);
    } else {
      onSaveNewRow(savedRow);
      setSideFilter('ALL');
      setStatusFilter('ALL');
      if (!addAnother) {
        setIsModalOpen(false);
      }
    }
  };

  const handleGridKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (!activeCell || editingCell) return;
    const rIdx = filteredRows.findIndex((r) => r.id === activeCell.rowId);
    const cIdx = columns.findIndex((c) => c.key === activeCell.colKey);
    if (rIdx === -1 || cIdx === -1) return;

    const isRtl = lang === 'fa';
    const nextColKey = isRtl ? 'ArrowLeft' : 'ArrowRight';
    const prevColKey = isRtl ? 'ArrowRight' : 'ArrowLeft';

    if (e.key === 'ArrowDown' && rIdx < filteredRows.length - 1) {
      e.preventDefault();
      setActiveCell({ rowId: filteredRows[rIdx + 1].id, colKey: activeCell.colKey });
    } else if (e.key === 'ArrowUp' && rIdx > 0) {
      e.preventDefault();
      setActiveCell({ rowId: filteredRows[rIdx - 1].id, colKey: activeCell.colKey });
    } else if (e.key === nextColKey && cIdx < columns.length - 1) {
      e.preventDefault();
      setActiveCell({ rowId: activeCell.rowId, colKey: columns[cIdx + 1].key });
    } else if (e.key === prevColKey && cIdx > 0) {
      e.preventDefault();
      setActiveCell({ rowId: activeCell.rowId, colKey: columns[cIdx - 1].key });
    } else if (e.key === 'Enter' || e.key === 'F2') {
      e.preventDefault();
      startEdit(filteredRows[rIdx], activeCell.colKey);
    }
  };

  const selectedArray = Array.from(selectedIds);

  return (
    <div
      dir={lang === 'fa' ? 'rtl' : 'ltr'}
      className="flex-1 flex flex-col min-h-0 bg-[#F8FAFC] dark:bg-[#000000] text-slate-900 dark:text-slate-100"
    >
      {/* 4-Section Workbook Switcher: Trade Excel / Backtest / Forward Test / Prop */}
      <div className="bg-[#F8FAFC] dark:bg-[#000000] px-3 md:px-6 pb-2 pt-0.5 shrink-0 flex justify-center">
        <div className="w-full max-w-3xl grid grid-cols-2 sm:grid-cols-4 gap-0.5 p-1 rounded-2xl sm:rounded-full bg-white/95 dark:bg-[#141418] border border-slate-200/90 dark:border-white/[0.08] shadow-xs">
          {(
            [
              { id: 'live', label: t.modeLive, icon: Table2 },
              { id: 'backtest', label: t.modeBacktest, icon: FlaskConical },
              { id: 'forward', label: t.modeForward, icon: PlayCircle },
              { id: 'prop', label: t.modeProp, icon: Award },
            ] as const
          ).map((sec) => {
            const Icon = sec.icon;
            const isActive = excelMode === sec.id;
            return (
              <button
                key={sec.id}
                type="button"
                onClick={() => onChangeMode(sec.id)}
                className={`inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs rounded-xl sm:rounded-full transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isActive
                    ? 'bg-slate-900 dark:bg-[#23232B] text-[#EBD090] dark:text-[#E6C884] font-semibold'
                    : 'text-slate-600 dark:text-[#8E8E93] hover:text-slate-900 dark:hover:text-zinc-200 hover:bg-slate-100/70 dark:hover:bg-white/[0.04]'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">{sec.label}</span>
                <span
                  dir="ltr"
                  className={`text-[11px] font-mono-num opacity-80 ${
                    isActive
                      ? 'text-[#EBD090] dark:text-[#E6C884]'
                      : 'text-slate-400 dark:text-zinc-500'
                  }`}
                >
                  · {modeCounts[sec.id]}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Capsule Action Header & Filter Controls */}
      <div className="bg-[#F8FAFC] dark:bg-[#000000] px-3 md:px-6 pb-2.5 space-y-2 shrink-0">
        <div className="max-w-[1600px] mx-auto flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-base md:text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap">
              {excelMode === 'live'
                ? t.modeLive
                : excelMode === 'backtest'
                  ? t.modeBacktest
                  : excelMode === 'forward'
                    ? t.modeForward
                    : t.modeProp}
            </h1>
            <div className="hidden sm:flex items-center gap-2 text-xs text-slate-500 dark:text-zinc-400">
              <span>
                {t.capitalShort}{' '}
                <strong dir="ltr" className="font-mono-num text-slate-800 dark:text-zinc-200">
                  {formatUsd(initialBalance)}
                </strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {t.balanceShort}{' '}
                <strong
                  dir="ltr"
                  className={`font-mono-num ${
                    sectionBalance > initialBalance
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : sectionBalance < initialBalance
                        ? 'text-rose-700 dark:text-rose-400'
                        : 'text-slate-800 dark:text-zinc-200'
                  }`}
                >
                  {formatUsd(sectionBalance)}
                </strong>
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {!confirmReset ? (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                title={excelMode === 'live' ? t.resetBtn : t.clearBtn}
                className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-zinc-300 bg-white dark:bg-[#141418] border border-slate-200/90 dark:border-white/[0.08] hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#1E1E26] rounded-full transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span className="hidden sm:inline">
                  {excelMode === 'live' ? t.resetBtn : t.clearBtn}
                </span>
              </button>
            ) : (
              <div className="inline-flex items-center gap-2 min-h-[36px] px-3 py-1 bg-white dark:bg-[#141418] border border-rose-300 dark:border-rose-800/80 rounded-full text-xs">
                <span className="text-rose-600 dark:text-rose-400">
                  {excelMode === 'live' ? t.resetConfirm : t.clearConfirm}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    onResetSample();
                    setConfirmReset(false);
                  }}
                  className="font-semibold text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
                >
                  {t.yes}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="text-slate-500 hover:underline cursor-pointer"
                >
                  {t.cancel}
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={handleOpenNewModal}
              className="inline-flex items-center gap-1.5 min-h-[36px] px-4 py-1.5 text-xs font-semibold text-white bg-indigo-500 hover:bg-indigo-400 rounded-full shadow-[0_0_20px_rgba(99,102,241,0.32)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>{t.newPosition}</span>
            </button>
          </div>
        </div>

        {/* Filter Capsule Row: Side Segmented Track + Status Pills + View Mode Switcher */}
        <div className="max-w-[1600px] mx-auto flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            {/* Side Segmented Capsule (All | Long | Short) */}
            <div
              role="group"
              aria-label={lang === 'fa' ? 'فیلتر بر اساس جهت' : 'Filter by side'}
              className="inline-flex items-center p-1 bg-white/95 dark:bg-[#141418] border border-slate-200/90 dark:border-white/[0.08] rounded-full"
            >
              {(['ALL', 'Long', 'Short'] as const).map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => setSideFilter(opt)}
                  className={`px-3 py-1 text-xs font-medium rounded-full transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    sideFilter === opt
                      ? 'bg-slate-900 dark:bg-[#23232B] text-white font-semibold'
                      : 'text-slate-600 dark:text-[#8E8E93] hover:text-slate-900 dark:hover:text-zinc-200'
                  }`}
                >
                  {opt === 'ALL' ? t.filterAll : opt === 'Long' ? t.sideLong : t.sideShort}
                </button>
              ))}
            </div>

            {/* Status Filter Capsule Pills */}
            <div
              role="group"
              aria-label={lang === 'fa' ? 'فیلتر بر اساس وضعیت' : 'Filter by status'}
              className="flex flex-wrap items-center gap-1.5"
            >
              {(
                [
                  { id: 'ALL', label: t.statusAll },
                  { id: 'Open', label: t.statusOpen },
                  { id: 'Win', label: t.statusWin },
                  { id: 'Loss', label: t.statusLoss },
                  { id: 'BE', label: t.statusBEShort },
                ] as const
              ).map((st) => {
                const active = statusFilter === st.id;
                return (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => setStatusFilter(st.id)}
                    className={`px-3 py-1 text-xs font-medium rounded-full border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? 'border-indigo-500/80 bg-indigo-500/15 text-indigo-700 dark:text-indigo-300'
                        : 'border-slate-200/90 dark:border-white/[0.08] bg-white/95 dark:bg-[#141418] text-slate-600 dark:text-[#8E8E93] hover:text-slate-900 dark:hover:text-zinc-200'
                    }`}
                  >
                    {st.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {selectedArray.length === 1 && (
              <button
                type="button"
                onClick={() => {
                  const target = rows.find((r) => r.id === selectedArray[0]);
                  if (target) handleOpenEditModal(target);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-[#141418] border border-slate-200/90 dark:border-white/[0.08] hover:bg-slate-100 dark:hover:bg-[#1F1F27] rounded-full transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{t.edit}</span>
              </button>
            )}

            {selectedArray.length > 0 && (
              <>
                {onOpenShareRows && (
                  <button
                    type="button"
                    onClick={() => {
                      const chosen = rows.filter((r) => selectedIds.has(r.id));
                      onOpenShareRows(chosen, 'selected', filteredRows);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-amber-800 dark:text-[#E6C884] bg-amber-500/12 border border-amber-500/30 hover:bg-amber-500/20 rounded-full transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Share2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>
                      {t.shareSelectedBtn} ({selectedArray.length})
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    onDuplicateRows(selectedArray);
                    setSelectedIds(new Set());
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-[#141418] border border-slate-200/90 dark:border-white/[0.08] hover:bg-slate-100 dark:hover:bg-[#1F1F27] rounded-full transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>
                    {t.duplicate} ({selectedArray.length})
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    onDeleteRows(selectedArray);
                    setSelectedIds(new Set());
                    setActiveCell(null);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-rose-700 dark:text-rose-400 bg-white dark:bg-[#141418] border border-rose-200 dark:border-rose-900/60 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-full transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>
                    {t.del} ({selectedArray.length})
                  </span>
                </button>
              </>
            )}

            {selectedArray.length === 0 &&
              onOpenShareRows &&
              filteredRows.length > 0 &&
              filteredRows.length !== rows.length && (
                <button
                  type="button"
                  onClick={() =>
                    onOpenShareRows(filteredRows, 'filtered', filteredRows)
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-amber-800 dark:text-[#E6C884] bg-amber-500/12 border border-amber-500/30 hover:bg-amber-500/20 rounded-full transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Share2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>
                    {t.shareFilteredBtn} ({filteredRows.length})
                  </span>
                </button>
              )}

            {/* Table / Cards Segmented Capsule Switcher */}
            <div
              role="group"
              aria-label={t.viewModeLabel}
              className="inline-flex items-center p-1 bg-white/95 dark:bg-[#141418] border border-slate-200/90 dark:border-white/[0.08] rounded-full"
            >
              <button
                type="button"
                onClick={() => handleChangeViewMode('table')}
                className={`inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium rounded-full transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  viewMode === 'table'
                    ? 'bg-slate-900 dark:bg-[#23232B] text-[#EBD090] dark:text-[#E6C884]'
                    : 'text-slate-600 dark:text-[#8E8E93] hover:text-slate-900 dark:hover:text-zinc-200'
                }`}
              >
                <Table2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{t.viewTable}</span>
              </button>
              <button
                type="button"
                onClick={() => handleChangeViewMode('cards')}
                className={`inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium rounded-full transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  viewMode === 'cards'
                    ? 'bg-slate-900 dark:bg-[#23232B] text-[#EBD090] dark:text-[#E6C884]'
                    : 'text-slate-600 dark:text-[#8E8E93] hover:text-slate-900 dark:hover:text-zinc-200'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{t.viewCards}</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Main High-Density Excel Grid or Compact Cards View */}
      {filteredRows.length === 0 ? (
        <div className="flex-1 flex items-center justify-center p-6">
          <div className="max-w-md w-full rounded-2xl border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#141418] p-8 text-center space-y-4 shadow-xs dark:shadow-[0_12px_32px_rgba(0,0,0,0.4)]">
            <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-[#1C1C24] border border-slate-200 dark:border-white/[0.08] flex items-center justify-center text-indigo-600 dark:text-indigo-400 mx-auto">
              <LayoutGrid className="w-5 h-5" aria-hidden="true" />
            </div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              {rows.length === 0 ? t.emptyTitle : t.emptySearchTitle}
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              {rows.length === 0 ? t.emptyDesc : t.emptySearchDesc}
            </p>
            <div className="flex items-center justify-center gap-3">
              {rows.length === 0 ? (
                <button
                  type="button"
                  onClick={handleOpenNewModal}
                  className="inline-flex items-center gap-2 px-5 py-2 text-xs font-semibold text-white bg-indigo-500 hover:bg-indigo-400 rounded-full shadow-[0_0_20px_rgba(99,102,241,0.32)] transition-colors cursor-pointer"
                >
                  <Plus className="w-4 h-4" aria-hidden="true" />
                  <span>{t.addFirst}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setSideFilter('ALL');
                    setStatusFilter('ALL');
                  }}
                  className="px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-[#23232B] hover:bg-slate-200 dark:hover:bg-[#2D2D36] rounded-full transition-colors cursor-pointer"
                >
                  {t.clearFilters}
                </button>
              )}
            </div>
          </div>
        </div>
      ) : viewMode === 'cards' ? (
        <CryptoTradeCardsView
          rows={filteredRows}
          checklistItems={checklistItems}
          rowNumberMap={rowNumberMap}
          rowMetricsMap={rowMetricsMap}
          selectedIds={selectedIds}
          onToggleSelect={(id) => {
            const next = new Set(selectedIds);
            if (next.has(id)) next.delete(id);
            else next.add(id);
            setSelectedIds(next);
          }}
          onOpenEdit={handleOpenEditModal}
          onOpenViewer={(rowId) => setViewerRowId(rowId)}
          onOpenPnlCard={(targetRow) => setPnlCardRowId(targetRow.id)}
          onShareRow={
            onOpenShareRows
              ? (targetRow) =>
                  onOpenShareRows([targetRow], 'selected', filteredRows)
              : undefined
          }
          onDuplicateRow={(id) => onDuplicateRows([id])}
          onDeleteRow={(id) => {
            onDeleteRows([id]);
            if (activeCell?.rowId === id) {
              setActiveCell(null);
            }
            if (selectedIds.has(id)) {
              const next = new Set(selectedIds);
              next.delete(id);
              setSelectedIds(next);
            }
          }}
          onOpenCoinChart={onOpenCoinChart}
          lang={lang}
        />
      ) : (
        <div
          className="flex-1 mx-3 md:mx-6 mb-1 rounded-2xl border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#121216] shadow-xs dark:shadow-[0_10px_28px_rgba(0,0,0,0.35)] overflow-auto sheet-scroll relative outline-none"
          tabIndex={0}
          onKeyDown={handleGridKeyDown}
        >
          {/* Preset Datalists for rapid Excel data entry */}
          <datalist id="cr-exchanges">
            {CRYPTO_EXCHANGES.map((v) => (
              <option key={v} value={v} />
            ))}
          </datalist>
          <datalist id="cr-coins">
            {CRYPTO_COINS.map((v) => (
              <option key={v} value={v} />
            ))}
          </datalist>
          <datalist id="cr-strategies">
            {CRYPTO_STRATEGIES.map((v) => (
              <option key={v} value={v} />
            ))}
          </datalist>
          <datalist id="cr-mindsets">
            {CRYPTO_MINDSETS.map((v) => (
              <option key={v} value={v} />
            ))}
          </datalist>

          <table className="w-max min-w-full border-collapse text-xs select-none">
            <thead className="sticky top-0 z-20 bg-slate-100 dark:bg-[#121216]">
              {/* Group Header Row */}
              <tr className="border-b border-slate-200 dark:border-[#24242A] text-[11px] font-semibold tracking-wide">
                <th
                  colSpan={2}
                  className="py-1.5 px-2 border-e border-slate-200 dark:border-[#24242A] bg-slate-100 dark:bg-[#121216] text-slate-500 dark:text-slate-400 sticky start-0 z-30"
                >
                  {t.groupPosition}
                </th>
                <th
                  colSpan={5}
                  className="py-1.5 px-2 border-e border-slate-200 dark:border-[#24242A] bg-slate-100 dark:bg-[#121216] text-slate-600 dark:text-slate-300 text-center"
                >
                  {t.groupDateTime}
                </th>
                <th
                  colSpan={12}
                  className="py-1.5 px-2 border-e border-slate-200 dark:border-[#24242A] bg-slate-100 dark:bg-[#121216] text-slate-600 dark:text-slate-300 text-center"
                >
                  {t.groupExec}
                </th>
                <th
                  colSpan={1}
                  className="py-1.5 px-2 border-e border-slate-200 dark:border-[#24242A] bg-slate-100 dark:bg-[#121216] text-slate-600 dark:text-slate-300 text-center"
                >
                  {t.groupPsych}
                </th>
                {checklistItems.length > 0 && (
                  <th
                    colSpan={checklistItems.length}
                    className="py-1.5 px-2 border-e border-slate-200 dark:border-[#24242A] bg-violet-50/70 dark:bg-violet-950/25 text-violet-800 dark:text-violet-300 text-center"
                  >
                    {t.groupConfirm}
                  </th>
                )}
                <th
                  colSpan={11}
                  className="py-1.5 px-2 border-e border-slate-200 dark:border-[#24242A] bg-slate-100 dark:bg-[#121216] text-slate-600 dark:text-slate-300 text-center"
                >
                  {t.groupRisk}
                </th>
              </tr>

              {/* Excel Column Letters Row */}
              <tr className="border-b border-slate-200 dark:border-[#24242A] text-[10px] font-mono-num text-slate-400 dark:text-slate-500 bg-slate-100/70 dark:bg-[#121216]/80">
                <th className="w-8 py-0.5 border-e border-slate-200 dark:border-[#24242A] sticky start-0 z-30 bg-slate-100 dark:bg-[#121216]" />
                <th className="w-11 py-0.5 border-e border-slate-200 dark:border-[#24242A] sticky start-8 z-30 bg-slate-100 dark:bg-[#121216] text-center font-normal">
                  A
                </th>
                {columns.map((col) => (
                  <th
                    key={col.key}
                    className="py-0.5 px-2 border-e border-slate-200 dark:border-[#24242A] text-center font-normal"
                  >
                    {col.letter}
                  </th>
                ))}
              </tr>

              {/* Column Labels Row */}
              <tr className="border-b-2 border-slate-300 dark:border-[#2E2E36] bg-slate-50 dark:bg-[#121216] text-slate-700 dark:text-slate-200">
                <th className="w-8 py-2 px-2 border-e border-slate-200 dark:border-[#24242A] text-center sticky start-0 z-30 bg-slate-50 dark:bg-[#121216]">
                  <input
                    type="checkbox"
                    aria-label={lang === 'fa' ? 'انتخاب همه پوزیشن‌ها' : 'Select all positions'}
                    checked={
                      filteredRows.length > 0 &&
                      filteredRows.every((r) => selectedIds.has(r.id))
                    }
                    onChange={() => {
                      if (
                        filteredRows.length > 0 &&
                        filteredRows.every((r) => selectedIds.has(r.id))
                      ) {
                        setSelectedIds(new Set());
                      } else {
                        setSelectedIds(new Set(filteredRows.map((r) => r.id)));
                      }
                    }}
                    className="accent-violet-500 cursor-pointer"
                  />
                </th>

                <th className="w-11 py-2 px-2 border-e border-slate-200 dark:border-[#24242A] text-center font-mono-num font-bold sticky start-8 z-30 bg-slate-50 dark:bg-[#121216]">
                  #
                </th>

                {columns.map((col) => {
                  const sortableKey: SortKey | null =
                    col.key === 'coin'
                      ? 'coin'
                      : col.key === 'margin'
                        ? 'margin'
                        : col.key === 'leverage'
                          ? 'leverage'
                          : col.key === 'rr'
                            ? 'rr'
                            : col.key === 'pnl'
                              ? 'pnl'
                              : null;

                  const colLabel = col.confirmId
                    ? col.label
                    : t.cols[col.key as BaseColKey];

                  return (
                    <th
                      key={col.key}
                      className={`py-2 px-2.5 border-e border-slate-200 dark:border-[#24242A] font-semibold whitespace-nowrap ${col.widthClass} ${
                        col.group === 'confirm'
                          ? 'text-center bg-violet-50/30 dark:bg-violet-950/15'
                          : col.numeric
                            ? 'text-end'
                            : 'text-start'
                      }`}
                    >
                      {sortableKey ? (
                        <button
                          type="button"
                          onClick={() => handleSort(sortableKey)}
                          className={`inline-flex items-center gap-1 hover:text-violet-600 dark:hover:text-violet-400 cursor-pointer ${
                            sortKey === sortableKey
                              ? 'text-violet-600 dark:text-violet-400'
                              : ''
                          }`}
                        >
                          <span>{colLabel}</span>
                          <ArrowUpDown className="w-3 h-3 opacity-60" aria-hidden="true" />
                        </button>
                      ) : (
                        <span>{colLabel}</span>
                      )}
                    </th>
                  );
                })}
              </tr>
            </thead>

            <tbody className="divide-y divide-slate-200 dark:divide-[#24242A] bg-white dark:bg-[#0B0B0D]">
              {visibleTableRows.map((row, rIdx) => {
                const isChecked = selectedIds.has(row.id);
                const metrics = rowMetricsMap.get(row.id);
                const partialStats =
                  metrics?.partialStats ?? computeCryptoPartialStats(row);
                const size = metrics?.size ?? partialStats.originalSize;
                const rr = metrics?.rr ?? null;
                const pnl = metrics?.pnl ?? null;
                const posNum = rowNumberMap.get(row.id) ?? rIdx + 1;

                return (
                  <tr
                    key={row.id}
                    className={`group h-10 transition-colors ${
                      isChecked
                        ? 'bg-violet-50/40 dark:bg-violet-950/20'
                        : 'hover:bg-slate-50 dark:hover:bg-[#16161B]'
                    }`}
                  >
                    {/* Sticky Checkbox */}
                    <td className="w-8 border-e border-slate-200 dark:border-[#24242A] text-center sticky start-0 z-10 bg-slate-50 dark:bg-[#121216]">
                      <input
                        type="checkbox"
                        aria-label={
                          lang === 'fa'
                            ? `انتخاب پوزیشن ${posNum}`
                            : `Select position ${posNum}`
                        }
                        checked={isChecked}
                        onChange={() =>
                          setSelectedIds((prev) => {
                            const next = new Set(prev);
                            if (next.has(row.id)) next.delete(row.id);
                            else next.add(row.id);
                            return next;
                          })
                        }
                        className="accent-violet-500 cursor-pointer"
                      />
                    </td>

                    {/* Sticky # Counter with hover Quick Edit trigger */}
                    <td
                      onMouseEnter={(e) => openHoverPreview(row.id, e.currentTarget)}
                      onMouseLeave={scheduleCloseHoverPreview}
                      className="w-11 border-e border-slate-200 dark:border-[#24242A] text-center font-mono-num font-semibold text-slate-500 dark:text-slate-400 sticky start-8 z-10 bg-slate-50 dark:bg-[#121216]"
                    >
                      <span className="group-hover:hidden">{posNum}</span>
                      <button
                        type="button"
                        onClick={() => {
                          setHoverPreview(null);
                          handleOpenEditModal(row);
                        }}
                        aria-label={`${t.edit} #${posNum}`}
                        title={t.editPositionBtn}
                        className="hidden group-hover:inline-flex items-center justify-center w-7 h-7 text-violet-600 dark:text-violet-400 hover:bg-violet-500/15 rounded-sm cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </td>

                    {columns.map((col) => {
                      const isActive =
                        activeCell?.rowId === row.id &&
                        activeCell?.colKey === col.key;
                      const isEditing =
                        editingCell?.rowId === row.id &&
                        editingCell?.colKey === col.key;

                      const ringClass = isActive
                        ? 'ring-2 ring-inset ring-violet-500 bg-violet-50/25 dark:bg-violet-950/25'
                        : '';

                      // Side toggle cell (double-click or Enter/F2 to toggle)
                      if (col.key === 'side') {
                        return (
                          <td
                            key={col.key}
                            onClick={() => {
                              setActiveCell({ rowId: row.id, colKey: col.key });
                              setEditingCell(null);
                            }}
                            onDoubleClick={() => {
                              setActiveCell({ rowId: row.id, colKey: col.key });
                              setEditingCell(null);
                              onUpdateRow(row.id, {
                                side: row.side === 'Long' ? 'Short' : 'Long',
                              });
                            }}
                            className={`border-e border-slate-200 dark:border-[#24242A] px-2 cursor-cell select-none ${ringClass}`}
                          >
                            <div
                              className={`w-full h-10 inline-flex items-center gap-1 font-semibold whitespace-nowrap ${
                                row.side === 'Long'
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : row.side === 'Short'
                                    ? 'text-rose-700 dark:text-rose-400'
                                    : 'text-slate-400'
                              }`}
                            >
                              {row.side === 'Long' ? (
                                <>
                                  <ArrowUpRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                  <span>{t.sideLong}</span>
                                </>
                              ) : row.side === 'Short' ? (
                                <>
                                  <ArrowDownRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                  <span>{t.sideShort}</span>
                                </>
                              ) : (
                                <span>—</span>
                              )}
                            </div>
                          </td>
                        );
                      }

                      // Month dropdown (double-click or Enter/F2 to edit)
                      if (col.key === 'month') {
                        const monthList = lang === 'fa' ? PERSIAN_MONTHS : ENGLISH_MONTHS;
                        const monthLabel = getMonthName(row.month, lang) || '—';
                        return (
                          <td
                            key={col.key}
                            dir={lang === 'fa' ? 'rtl' : 'ltr'}
                            onClick={() => {
                              setActiveCell({ rowId: row.id, colKey: col.key });
                              setEditingCell(null);
                            }}
                            onDoubleClick={() => startEdit(row, col.key)}
                            className={`border-e border-slate-200 dark:border-[#24242A] ${
                              isEditing
                                ? 'p-0 ring-2 ring-inset ring-violet-500 bg-white dark:bg-[#141418]'
                                : `px-2.5 cursor-cell text-start whitespace-nowrap ${
                                    row.month ? 'text-slate-800 dark:text-slate-200' : 'text-slate-500'
                                  } ${ringClass}`
                            }`}
                          >
                            {isEditing ? (
                              <select
                                autoFocus
                                dir={lang === 'fa' ? 'rtl' : 'ltr'}
                                aria-label={t.cols.month}
                                value={row.month !== null ? String(row.month) : ''}
                                onBlur={() => setEditingCell(null)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Escape' || e.key === 'Enter') {
                                    e.preventDefault();
                                    setEditingCell(null);
                                  }
                                }}
                                onChange={(e) => {
                                  const v = e.target.value;
                                  onUpdateRow(row.id, {
                                    month: v ? Number(v) : null,
                                  });
                                  setEditingCell(null);
                                }}
                                className="w-full h-10 px-2 bg-transparent text-slate-800 dark:text-slate-200 focus:outline-none cursor-pointer"
                              >
                                <option value="" className="bg-white dark:bg-[#121216]">—</option>
                                {monthList.map((name, idx) => (
                                  <option
                                    key={name}
                                    value={String(idx + 1)}
                                    className="bg-white dark:bg-[#121216]"
                                  >
                                    {name}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              monthLabel
                            )}
                          </td>
                        );
                      }

                      // Order Type dropdown (double-click or Enter/F2 to edit)
                      if (col.key === 'orderType') {
                        const otLabel = row.orderType
                          ? t.orderTypes[row.orderType] ?? row.orderType
                          : '—';
                        return (
                          <td
                            key={col.key}
                            onClick={() => {
                              setActiveCell({ rowId: row.id, colKey: col.key });
                              setEditingCell(null);
                            }}
                            onDoubleClick={() => startEdit(row, col.key)}
                            className={`border-e border-slate-200 dark:border-[#24242A] ${
                              isEditing
                                ? 'p-0 ring-2 ring-inset ring-violet-500 bg-white dark:bg-[#141418]'
                                : `px-2.5 cursor-cell text-start whitespace-nowrap ${
                                    row.orderType ? 'text-slate-800 dark:text-slate-200' : 'text-slate-500'
                                  } ${ringClass}`
                            }`}
                          >
                            {isEditing ? (
                              <select
                                autoFocus
                                aria-label={t.cols.orderType}
                                value={row.orderType}
                                onBlur={() => setEditingCell(null)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Escape' || e.key === 'Enter') {
                                    e.preventDefault();
                                    setEditingCell(null);
                                  }
                                }}
                                onChange={(e) => {
                                  onUpdateRow(row.id, {
                                    orderType: e.target.value as CryptoOrderType | '',
                                  });
                                  setEditingCell(null);
                                }}
                                className="w-full h-10 px-2 bg-transparent text-slate-800 dark:text-slate-200 focus:outline-none cursor-pointer"
                              >
                                <option value="" className="bg-white dark:bg-[#121216]">—</option>
                                <option value="Limit" className="bg-white dark:bg-[#121216]">{t.orderTypes.Limit}</option>
                                <option value="Market" className="bg-white dark:bg-[#121216]">{t.orderTypes.Market}</option>
                                <option value="Stop Buy" className="bg-white dark:bg-[#121216]">{t.orderTypes['Stop Buy']}</option>
                                <option value="Stop Sell" className="bg-white dark:bg-[#121216]">{t.orderTypes['Stop Sell']}</option>
                              </select>
                            ) : (
                              otLabel
                            )}
                          </td>
                        );
                      }

                      // Timeframe dropdown (double-click or Enter/F2 to edit)
                      if (col.key === 'timeframe') {
                        return (
                          <td
                            key={col.key}
                            dir="ltr"
                            onClick={() => {
                              setActiveCell({ rowId: row.id, colKey: col.key });
                              setEditingCell(null);
                            }}
                            onDoubleClick={() => startEdit(row, col.key)}
                            className={`border-e border-slate-200 dark:border-[#24242A] ${
                              isEditing
                                ? 'p-0 ring-2 ring-inset ring-violet-500 bg-white dark:bg-[#141418]'
                                : `px-2.5 cursor-cell font-mono-num text-start whitespace-nowrap ${
                                    row.timeframe ? 'text-slate-800 dark:text-slate-200' : 'text-slate-500'
                                  } ${ringClass}`
                            }`}
                          >
                            {isEditing ? (
                              <select
                                autoFocus
                                dir="ltr"
                                aria-label={t.cols.timeframe}
                                value={row.timeframe}
                                onBlur={() => setEditingCell(null)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Escape' || e.key === 'Enter') {
                                    e.preventDefault();
                                    setEditingCell(null);
                                  }
                                }}
                                onChange={(e) => {
                                  onUpdateRow(row.id, { timeframe: e.target.value });
                                  setEditingCell(null);
                                }}
                                className="w-full h-10 px-2 bg-transparent font-mono-num text-slate-800 dark:text-slate-200 focus:outline-none cursor-pointer"
                              >
                                <option value="" className="bg-white dark:bg-[#121216]">—</option>
                                {CRYPTO_TIMEFRAMES.map((tf) => (
                                  <option
                                    key={tf}
                                    value={tf}
                                    className="bg-white dark:bg-[#121216]"
                                  >
                                    {tf}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              row.timeframe || '—'
                            )}
                          </td>
                        );
                      }

                      // Status dropdown (double-click or Enter/F2 to edit)
                      if (col.key === 'status') {
                        const statusDisplay =
                          row.status === 'Win'
                            ? t.statusWin
                            : row.status === 'Loss'
                              ? t.statusLoss
                              : row.status === 'Open'
                                ? t.statusOpen
                                : row.status === 'BE'
                                  ? t.statusBEShort
                                  : '—';
                        const statusColorCls =
                          row.status === 'Win'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : row.status === 'Loss'
                              ? 'text-rose-700 dark:text-rose-400'
                              : row.status === 'Open'
                                ? 'text-amber-600 dark:text-amber-400'
                                : 'text-slate-600 dark:text-slate-400';

                        return (
                          <td
                            key={col.key}
                            onClick={() => {
                              setActiveCell({ rowId: row.id, colKey: col.key });
                              setEditingCell(null);
                            }}
                            onDoubleClick={() => startEdit(row, col.key)}
                            className={`border-e border-slate-200 dark:border-[#24242A] ${
                              isEditing
                                ? 'p-0 ring-2 ring-inset ring-violet-500 bg-white dark:bg-[#141418]'
                                : `px-2.5 cursor-cell font-medium text-start whitespace-nowrap ${statusColorCls} ${ringClass}`
                            }`}
                          >
                            {isEditing ? (
                              <select
                                autoFocus
                                aria-label={t.cols.status}
                                value={row.status}
                                onBlur={() => setEditingCell(null)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Escape' || e.key === 'Enter') {
                                    e.preventDefault();
                                    setEditingCell(null);
                                  }
                                }}
                                onChange={(e) => {
                                  onUpdateRow(row.id, {
                                    status: e.target.value as CryptoStatus | '',
                                  });
                                  setEditingCell(null);
                                }}
                                className={`w-full h-10 px-2 bg-transparent font-medium focus:outline-none cursor-pointer ${statusColorCls}`}
                              >
                                <option value="" className="bg-white dark:bg-[#121216]">—</option>
                                <option value="Open" className="bg-white dark:bg-[#121216] text-amber-500">{t.statusOpen}</option>
                                <option value="Win" className="bg-white dark:bg-[#121216] text-emerald-500">{t.statusWin}</option>
                                <option value="Loss" className="bg-white dark:bg-[#121216] text-rose-500">{t.statusLoss}</option>
                                <option value="BE" className="bg-white dark:bg-[#121216] text-slate-400">{t.statusBEShort}</option>
                              </select>
                            ) : (
                              statusDisplay
                            )}
                          </td>
                        );
                      }

                      // Entry Confirmation Toggle Cells (double-click or Enter/F2 to cycle Uptrend / Range / Downtrend)
                      if (isConfirmKey(col.key)) {
                        const cKey = col.key;
                        const itemId = getConfirmIdFromColKey(cKey);
                        const cVal = getRowConfirmation(row, itemId);
                        return (
                          <td
                            key={cKey}
                            onClick={() => {
                              setActiveCell({ rowId: row.id, colKey: cKey });
                              setEditingCell(null);
                            }}
                            onDoubleClick={() => {
                              setActiveCell({ rowId: row.id, colKey: cKey });
                              setEditingCell(null);
                              cycleConfirm(row, itemId);
                            }}
                            title={t.confirmTooltip}
                            className={`border-e border-slate-200 dark:border-[#24242A] px-1.5 py-0 text-center bg-violet-50/15 dark:bg-violet-950/10 cursor-cell select-none hover:bg-violet-100/40 dark:hover:bg-violet-900/20 ${ringClass}`}
                          >
                            <div className="w-full h-10 flex items-center justify-center">
                              {cVal === 'uptrend' ? (
                                <span className="inline-flex items-center justify-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30 whitespace-nowrap">
                                  {t.confirmUptrendShort}
                                </span>
                              ) : cVal === 'range' ? (
                                <span className="inline-flex items-center justify-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30 whitespace-nowrap">
                                  {t.confirmRangeShort}
                                </span>
                              ) : cVal === 'downtrend' ? (
                                <span className="inline-flex items-center justify-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-rose-500/15 text-rose-700 dark:text-rose-400 border border-rose-500/30 whitespace-nowrap">
                                  {t.confirmDowntrendShort}
                                </span>
                              ) : cVal === 'pass' ? (
                                <span className="inline-flex items-center justify-center w-6 h-6 rounded-sm bg-emerald-500/15 text-emerald-500 dark:text-emerald-400">
                                  <Check className="w-4 h-4 stroke-[2.75]" aria-label={t.confirmPass} />
                                </span>
                              ) : cVal === 'fail' ? (
                                <span className="inline-flex items-center justify-center w-6 h-6 rounded-sm bg-rose-500/15 text-rose-500 dark:text-rose-400">
                                  <X className="w-4 h-4 stroke-[2.75]" aria-label={t.confirmFail} />
                                </span>
                              ) : (
                                <span className="text-slate-400 dark:text-zinc-600">
                                  —
                                </span>
                              )}
                            </div>
                          </td>
                        );
                      }

                      // Calculated read-only: Size ($) & R:R
                      if (col.key === 'size') {
                        return (
                          <td
                            key={col.key}
                            dir="ltr"
                            onClick={() => {
                              setActiveCell({ rowId: row.id, colKey: col.key });
                              setEditingCell(null);
                            }}
                            className={`border-e border-slate-200 dark:border-[#24242A] px-2.5 text-end font-mono-num text-slate-600 dark:text-slate-300 bg-slate-50/40 dark:bg-[#141418]/40 ${ringClass}`}
                          >
                            {size !== null ? formatUsd(size) : '—'}
                          </td>
                        );
                      }

                      if (col.key === 'rr') {
                        return (
                          <td
                            key={col.key}
                            dir="ltr"
                            onClick={() => {
                              setActiveCell({ rowId: row.id, colKey: col.key });
                              setEditingCell(null);
                            }}
                            className={`border-e border-slate-200 dark:border-[#24242A] px-2.5 text-end font-mono-num text-slate-700 dark:text-slate-300 bg-slate-50/40 dark:bg-[#141418]/40 ${ringClass}`}
                          >
                            {rr !== null ? `1:${rr.toFixed(2)}` : '—'}
                          </td>
                        );
                      }

                      if (col.key === 'remainingPct') {
                        return (
                          <td
                            key={col.key}
                            dir="ltr"
                            onClick={() => {
                              setActiveCell({ rowId: row.id, colKey: col.key });
                              setEditingCell(null);
                            }}
                            className={`border-e border-slate-200 dark:border-[#24242A] px-2.5 text-end font-mono-num bg-slate-50/40 dark:bg-[#141418]/40 ${
                              partialStats.closedPct > 0
                                ? 'text-amber-700 dark:text-amber-300 font-semibold'
                                : 'text-slate-600 dark:text-slate-300'
                            } ${ringClass}`}
                          >
                            {`${Number(partialStats.remainingPct.toFixed(1))}%`}
                          </td>
                        );
                      }

                      if (col.key === 'remainingSize') {
                        return (
                          <td
                            key={col.key}
                            dir="ltr"
                            onClick={() => {
                              setActiveCell({ rowId: row.id, colKey: col.key });
                              setEditingCell(null);
                            }}
                            className={`border-e border-slate-200 dark:border-[#24242A] px-2.5 text-end font-mono-num bg-slate-50/40 dark:bg-[#141418]/40 ${
                              partialStats.closedPct > 0
                                ? 'text-amber-700 dark:text-amber-300 font-semibold'
                                : 'text-slate-600 dark:text-slate-300'
                            } ${ringClass}`}
                          >
                            {partialStats.remainingSize !== null
                              ? formatUsd(partialStats.remainingSize)
                              : '—'}
                          </td>
                        );
                      }

                      // Per-position chart screenshots cell
                      if (col.key === 'images') {
                        const imgs = row.images ?? [];
                        return (
                          <td
                            key={col.key}
                            onMouseEnter={(e) => openHoverPreview(row.id, e.currentTarget)}
                            onMouseLeave={scheduleCloseHoverPreview}
                            onClick={() => {
                              setActiveCell({ rowId: row.id, colKey: col.key });
                              setEditingCell(null);
                            }}
                            className={`border-e border-slate-200 dark:border-[#24242A] px-2 py-0.5 ${ringClass}`}
                          >
                            <button
                              type="button"
                              onClick={() => {
                                setHoverPreview(null);
                                setViewerRowId(row.id);
                              }}
                              className="w-full h-8 inline-flex items-center justify-center gap-1.5 px-2 rounded-sm hover:bg-violet-500/15 transition-colors cursor-pointer whitespace-nowrap"
                            >
                              {imgs.length > 0 ? (
                                <>
                                  <img
                                    src={imgs[0].dataUrl}
                                    alt={imgs[0].name}
                                    referrerPolicy="no-referrer"
                                    className="w-6 h-6 object-cover rounded-xs border border-slate-300 dark:border-[#2E2E36] shrink-0"
                                  />
                                  <span className="text-[11px] font-medium font-mono-num text-violet-600 dark:text-violet-400">
                                    {imgs.length}{' '}
                                    {imgs.length === 1
                                      ? t.photoSingular
                                      : t.photoPlural}
                                  </span>
                                </>
                              ) : (
                                <span className="inline-flex items-center gap-1 text-[11px] text-slate-500 dark:text-zinc-400 hover:text-violet-400">
                                  <ImagePlus className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                  <span>{t.addPhoto}</span>
                                </span>
                              )}
                            </button>
                          </td>
                        );
                      }

                      // Per-position notes / description cell (hover preview + click to edit notes & photos)
                      if (col.key === 'notes') {
                        const noteText = row.notes?.trim() ?? '';
                        return (
                          <td
                            key={col.key}
                            onMouseEnter={(e) => openHoverPreview(row.id, e.currentTarget)}
                            onMouseLeave={scheduleCloseHoverPreview}
                            onClick={() => {
                              setActiveCell({ rowId: row.id, colKey: col.key });
                              setEditingCell(null);
                            }}
                            className={`border-e border-slate-200 dark:border-[#24242A] px-2 py-0.5 max-w-[240px] ${ringClass}`}
                          >
                            <button
                              type="button"
                              onClick={() => {
                                setHoverPreview(null);
                                setViewerRowId(row.id);
                              }}
                              className="w-full h-8 inline-flex items-center gap-1.5 px-1.5 rounded-sm hover:bg-violet-500/15 transition-colors cursor-pointer text-start min-w-0"
                            >
                              <FileText
                                className={`w-3.5 h-3.5 shrink-0 ${
                                  noteText
                                    ? 'text-violet-500 dark:text-violet-400'
                                    : 'text-slate-400 dark:text-zinc-500'
                                }`}
                                aria-hidden="true"
                              />
                              <span
                                className={`truncate text-[11px] ${
                                  noteText
                                    ? 'text-slate-700 dark:text-zinc-200'
                                    : 'text-slate-400 dark:text-zinc-500'
                                }`}
                              >
                                {noteText || t.addNotes}
                              </span>
                            </button>
                          </td>
                        );
                      }

                      // Inline editable input mode
                      if (isEditing) {
                        return (
                          <td
                            key={col.key}
                            className="border-e border-slate-200 dark:border-[#24242A] p-0 ring-2 ring-inset ring-violet-500 bg-white dark:bg-[#141418]"
                          >
                            <input
                              autoFocus
                              dir={col.numeric || col.key === 'coin' ? 'ltr' : undefined}
                              type="text"
                              inputMode={col.numeric ? 'decimal' : undefined}
                              list={col.listId}
                              value={draftVal}
                              onChange={(e) => setDraftVal(e.target.value)}
                              onBlur={() => {
                                commitCell(row.id, col.key, draftVal);
                                setEditingCell(null);
                              }}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  commitCell(row.id, col.key, draftVal);
                                  setEditingCell(null);
                                  if (rIdx < filteredRows.length - 1) {
                                    setActiveCell({
                                      rowId: filteredRows[rIdx + 1].id,
                                      colKey: col.key,
                                    });
                                  }
                                } else if (e.key === 'Tab') {
                                  e.preventDefault();
                                  commitCell(row.id, col.key, draftVal);
                                  setEditingCell(null);
                                  const idx = columns.findIndex(
                                    (c) => c.key === col.key
                                  );
                                  if (idx >= 0 && idx < columns.length - 1) {
                                    setActiveCell({
                                      rowId: row.id,
                                      colKey: columns[idx + 1].key,
                                    });
                                  }
                                } else if (e.key === 'Escape') {
                                  setEditingCell(null);
                                }
                              }}
                              className={`w-full h-10 px-2.5 bg-transparent text-slate-900 dark:text-slate-100 focus:outline-none ${
                                col.numeric ? 'font-mono-num text-end' : 'text-start'
                              } ${col.key === 'coin' ? 'uppercase font-mono-num' : ''}`}
                            />
                          </td>
                        );
                      }

                      // Display mode
                      let content: React.ReactNode = '—';
                      let cls = 'text-slate-800 dark:text-slate-200';

                      if (col.key === 'pnl') {
                        content = formatSignedUsd(pnl);
                        cls =
                          pnl === null
                            ? 'text-slate-500'
                            : pnl > 0
                              ? 'text-emerald-700 dark:text-emerald-400 font-semibold'
                              : pnl < 0
                                ? 'text-rose-700 dark:text-rose-400 font-semibold'
                                : 'text-slate-500';
                      } else if (col.key === 'hour' || col.key === 'minute') {
                        const n = row[col.key];
                        content = n !== null ? String(n).padStart(2, '0') : '—';
                        cls = n !== null ? 'text-slate-600 dark:text-slate-300' : 'text-slate-500';
                      } else if (col.key === 'day') {
                        const n = row[col.key];
                        content = n !== null ? String(n).padStart(2, '0') : '—';
                        cls = n !== null ? 'text-slate-600 dark:text-slate-300' : 'text-slate-500';
                      } else if (col.key === 'year' || col.key === 'touches') {
                        const n = row[col.key];
                        content = n !== null ? String(n) : '—';
                        cls = n !== null ? 'text-slate-600 dark:text-slate-300' : 'text-slate-500';
                      } else if (col.key === 'partialPct') {
                        content =
                          partialStats.closedPct > 0
                            ? partialStats.sliceCount > 1
                              ? `${Number(partialStats.closedPct.toFixed(1))}% (${partialStats.sliceCount})`
                              : `${Number(partialStats.closedPct.toFixed(1))}%`
                            : '—';
                        cls =
                          partialStats.closedPct > 0
                            ? 'text-emerald-700 dark:text-emerald-400 font-semibold'
                            : 'text-slate-500';
                      } else if (col.key === 'leverage') {
                        content = row.leverage !== null ? `${row.leverage}x` : '—';
                        cls = 'text-amber-600 dark:text-amber-400 font-semibold';
                      } else if (col.key === 'margin' || col.key === 'fee') {
                        const v = row[col.key];
                        content = v !== null ? formatUsd(v) : '—';
                      } else if (col.numeric) {
                        const v = row[col.key as keyof CryptoTradeRow] as
                          | number
                          | null;
                        content = formatDecimal(v, 5);
                        if (v === null) cls = 'text-slate-500';
                      } else if (col.key === 'coin') {
                        content = row.coin || '—';
                        cls =
                          'font-mono-num font-semibold text-slate-900 dark:text-slate-100';
                      } else {
                        content =
                          (row[col.key as keyof CryptoTradeRow] as string) || '—';
                      }

                      return (
                        <td
                          key={col.key}
                          dir={col.numeric || col.key === 'coin' ? 'ltr' : undefined}
                          onClick={() => {
                            setActiveCell({ rowId: row.id, colKey: col.key });
                            setEditingCell(null);
                          }}
                          onDoubleClick={() => startEdit(row, col.key)}
                          className={`border-e border-slate-200 dark:border-[#24242A] px-2.5 cursor-cell whitespace-nowrap ${
                            col.numeric
                              ? 'text-end font-mono-num'
                              : 'text-start'
                          } ${cls} ${ringClass}`}
                        >
                          {content}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
              {filteredRows.length > visibleRowCount && (
                <tr>
                  <td
                    colSpan={columns.length + 2}
                    className="py-2.5 px-4 text-center bg-slate-50/80 dark:bg-[#0E0E13]"
                  >
                    <button
                      type="button"
                      onClick={() => setVisibleRowCount((prev) => prev + 60)}
                      className="px-4 py-1.5 rounded-full border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#181820] hover:bg-slate-100 dark:hover:bg-[#22222C] text-xs font-medium text-slate-700 dark:text-zinc-200 transition-colors cursor-pointer"
                    >
                      {lang === 'fa'
                        ? `نمایش بیشتر (${filteredRows.length - visibleRowCount} پوزیشن باقی‌مانده)`
                        : `Show more (${filteredRows.length - visibleRowCount} positions remaining)`}
                    </button>
                  </td>
                </tr>
              )}
            </tbody>

            {/* Sticky Excel Summary Footer */}
            <tfoot className="sticky bottom-0 z-20 bg-slate-100 dark:bg-[#121216] border-t-2 border-slate-300 dark:border-[#2E2E36] text-xs font-semibold">
              <tr>
                <td className="py-2.5 border-e border-slate-200 dark:border-[#24242A] sticky start-0 z-30 bg-slate-100 dark:bg-[#121216]" />
                <td className="py-2.5 px-2 border-e border-slate-200 dark:border-[#24242A] text-center font-mono-num text-slate-500 sticky start-8 z-30 bg-slate-100 dark:bg-[#121216]">
                  Σ
                </td>
                <td
                  colSpan={11}
                  className="py-2.5 px-3 border-e border-slate-200 dark:border-[#24242A] text-slate-600 dark:text-slate-300"
                >
                  {t.totalPositions}{' '}
                  <span className="font-mono-num text-slate-900 dark:text-slate-100">{summary.count}</span>
                  <span className="mx-2 text-slate-400">·</span>
                  {t.winRateLabel}{' '}
                  <span dir="ltr" className="inline-block font-mono-num text-slate-900 dark:text-slate-100">{summary.winRate.toFixed(1)}%</span>
                </td>
                <td dir="ltr" className="py-2.5 px-2.5 border-e border-slate-200 dark:border-[#24242A] text-end font-mono-num text-slate-900 dark:text-slate-100">
                  {formatUsd(summary.totalMargin)}
                </td>
                <td
                  colSpan={4}
                  className="py-2.5 px-2.5 border-e border-slate-200 dark:border-[#24242A]"
                />
                <td dir="ltr" className="py-2.5 px-2.5 border-e border-slate-200 dark:border-[#24242A] text-end font-mono-num text-slate-700 dark:text-slate-300">
                  {formatUsd(summary.totalFees)}
                </td>
                <td
                  colSpan={checklistItems.length + 3}
                  className="py-2.5 px-2.5 border-e border-slate-200 dark:border-[#24242A] text-slate-500 dark:text-slate-400 font-normal"
                >
                  {t.confirmSummary}
                </td>
                <td dir="ltr" className="py-2.5 px-2.5 border-e border-slate-200 dark:border-[#24242A] text-end font-mono-num text-slate-800 dark:text-slate-200">
                  {summary.avgRR !== null ? `1:${summary.avgRR.toFixed(2)}` : '—'}
                </td>
                <td
                  colSpan={3}
                  className="py-2.5 px-2.5 border-e border-slate-200 dark:border-[#24242A]"
                />
                <td dir="ltr" className="py-2.5 px-2.5 border-e border-slate-200 dark:border-[#24242A] text-end font-mono-num text-amber-700 dark:text-amber-300">
                  {summary.totalRemainingSize > 0 ? formatUsd(summary.totalRemainingSize) : '—'}
                </td>
                <td className="py-2.5 px-2.5 border-e border-slate-200 dark:border-[#24242A]" />
                <td
                  dir="ltr"
                  className={`py-2.5 px-2.5 border-e border-slate-200 dark:border-[#24242A] text-end font-mono-num ${
                    summary.totalPnl > 0
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : summary.totalPnl < 0
                        ? 'text-rose-700 dark:text-rose-400'
                        : 'text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {formatSignedUsd(summary.totalPnl)}
                </td>
                <td className="py-2.5 px-2.5 border-e border-slate-200 dark:border-[#24242A]" />
                <td className="py-2.5 px-2.5 border-e border-slate-200 dark:border-[#24242A]" />
              </tr>
            </tfoot>
          </table>
        </div>
      )}

      {/* Floating Hover Inspector & Quick-Edit Card */}
      {hoverPreview && (() => {
        const hoveredRow = rows.find((r) => r.id === hoverPreview.rowId);
        if (!hoveredRow) return null;
        const posNum =
          rowNumberMap.get(hoveredRow.id) ??
          rows.findIndex((r) => r.id === hoveredRow.id) + 1;
        const imgs = hoveredRow.images ?? [];
        const noteText = hoveredRow.notes?.trim() ?? '';

        return (
          <div
            onMouseEnter={clearHoverCloseTimer}
            onMouseLeave={scheduleCloseHoverPreview}
            style={{ left: hoverPreview.x, top: hoverPreview.y }}
            className="fixed z-40 w-80 bg-white dark:bg-[#141418] border border-slate-200 dark:border-[#2E2E36] shadow-2xl p-3.5 space-y-2.5"
          >
            <div className="flex items-center justify-between gap-2 border-b border-slate-200 dark:border-[#24242A] pb-2 text-xs">
              <div className="flex items-center gap-2 font-mono-num font-semibold text-slate-900 dark:text-slate-100">
                <span>#{posNum}</span>
                <span>{hoveredRow.coin || '—'}</span>
                {hoveredRow.side && (
                  <span
                    className={
                      hoveredRow.side === 'Long'
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-rose-600 dark:text-rose-400'
                    }
                  >
                    {hoveredRow.side === 'Long' ? t.sideLong : t.sideShort}
                  </span>
                )}
              </div>
              {imgs.length > 0 && (
                <span className="text-[11px] font-mono-num text-violet-600 dark:text-violet-400">
                  {imgs.length} {imgs.length === 1 ? t.photoSingular : t.photoPlural}
                </span>
              )}
            </div>

            {imgs.length > 0 && (
              <div className="grid grid-cols-3 gap-1.5">
                {imgs.slice(0, 3).map((img) => (
                  <img
                    key={img.id}
                    src={img.dataUrl}
                    alt={img.name}
                    referrerPolicy="no-referrer"
                    className="w-full h-16 object-cover border border-slate-200 dark:border-[#2B2B33] bg-black rounded-xs"
                  />
                ))}
              </div>
            )}

            <div className="text-xs text-slate-700 dark:text-zinc-300 bg-slate-50 dark:bg-[#0B0B0D] border border-slate-200 dark:border-[#24242A] p-2 rounded-xs max-h-24 overflow-y-auto whitespace-pre-wrap">
              {noteText || (
                <span className="text-slate-400 dark:text-zinc-500">
                  {t.notesEmpty}
                </span>
              )}
            </div>

            <div className="flex items-center gap-2 pt-0.5">
              <button
                type="button"
                onClick={() => {
                  setHoverPreview(null);
                  setViewerRowId(hoveredRow.id);
                }}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-[11px] font-semibold text-white bg-violet-600 hover:bg-violet-500 rounded-sm transition-colors cursor-pointer"
              >
                <FileText className="w-3 h-3 shrink-0" aria-hidden="true" />
                <span>{t.editNotesPhotosBtn}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setHoverPreview(null);
                  setPnlCardRowId(hoveredRow.id);
                }}
                title={t.pnlCardBtn}
                className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-amber-700 dark:text-[#E6C884] bg-amber-50 dark:bg-[#E6C884]/10 hover:bg-amber-100 dark:hover:bg-[#E6C884]/20 border border-amber-200 dark:border-[#E6C884]/35 rounded-sm transition-colors cursor-pointer"
              >
                <Award className="w-3 h-3 shrink-0" aria-hidden="true" />
                <span>{t.pnlCardBtn}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setHoverPreview(null);
                  handleOpenEditModal(hoveredRow);
                }}
                className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-slate-700 dark:text-zinc-200 bg-slate-100 dark:bg-[#1E1E24] hover:bg-slate-200 dark:hover:bg-[#27272F] border border-slate-200 dark:border-[#2E2E36] rounded-sm transition-colors cursor-pointer"
              >
                <Pencil className="w-3 h-3 shrink-0" aria-hidden="true" />
                <span>{t.edit}</span>
              </button>
            </div>
          </div>
        );
      })()}

      <Suspense fallback={null}>
        {isModalOpen && (
          <NewCryptoPositionModal
            isOpen={isModalOpen}
            positionNumber={
              editingModalRow
                ? rowNumberMap.get(editingModalRow.id) ?? 1
                : rows.length + 1
            }
            editingRow={editingModalRow}
            checklistItems={checklistItems}
            onUpdateChecklistItems={onUpdateChecklistItems}
            lang={lang}
            onClose={() => {
              setIsModalOpen(false);
              setEditingModalRow(null);
            }}
            onSave={handleModalSave}
          />
        )}

        {viewerRowId && (
          <CryptoImageViewerModal
            row={rows.find((r) => r.id === viewerRowId) ?? null}
            positionNumber={rowNumberMap.get(viewerRowId) ?? 0}
            excelMode={excelMode}
            lang={lang}
            onClose={() => setViewerRowId(null)}
            onUpdateImages={(rowId, images) => onUpdateRow(rowId, { images })}
            onUpdateNotes={(rowId, notes) => onUpdateRow(rowId, { notes })}
            onEditFullPosition={(targetRow) => handleOpenEditModal(targetRow)}
            onShareTelegramPhoto={onShareTelegramPhoto}
          />
        )}

        {pnlCardRowId && (
          <TradePnlCardModal
            row={rows.find((r) => r.id === pnlCardRowId) ?? null}
            excelMode={excelMode}
            lang={lang}
            onClose={() => setPnlCardRowId(null)}
            onShareTelegramPhoto={onShareTelegramPhoto}
          />
        )}
      </Suspense>
    </div>
  );
}
