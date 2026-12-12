import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Check,
  Columns3,
  Copy,
  Edit3,
  Plus,
  RotateCcw,
  Search,
  Trash2,
} from 'lucide-react';
import {
  ColumnKey,
  ComputedTrade,
  FilterState,
  MarketType,
  Trade,
  TradeDirection,
  TradeTimeframe,
} from '../types/trading';
import {
  formatCurrency,
  formatJalaliDate,
  formatPrice,
  round2,
} from '../utils/calculations';
import { MISTAKE_OPTIONS, SETUP_OPTIONS } from '../data/seedTrades';
import { formatMistakeLabel, Lang, TEXT } from '../i18n/translations';

interface TradeSpreadsheetProps {
  trades: ComputedTrade[];
  allTradesCount: number;
  initialCapital: number;
  filters: FilterState;
  onFiltersChange: (next: FilterState) => void;
  onUpdateTrade: (id: string, patch: Partial<Trade>) => void;
  onDeleteTrades: (ids: string[]) => void;
  onDuplicateTrades: (ids: string[]) => void;
  onAddBlankRow: () => string;
  onOpenEditModal: (trade: ComputedTrade) => void;
  useJalali: boolean;
  lang: Lang;
}

interface ColumnDef {
  key: ColumnKey;
  letter: string;
  width: string;
  align: 'start' | 'end' | 'center';
  editable: boolean;
  type: 'date' | 'time' | 'text' | 'number' | 'select' | 'formula';
  options?: string[];
  formulaExpr?: (row: number) => string;
}

const ALL_COLUMNS: ColumnDef[] = [
  { key: 'date', letter: 'A', width: 'w-28', align: 'center', editable: true, type: 'date' },
  { key: 'time', letter: 'B', width: 'w-20', align: 'center', editable: true, type: 'time' },
  { key: 'symbol', letter: 'C', width: 'w-28', align: 'start', editable: true, type: 'text' },
  {
    key: 'market',
    letter: 'D',
    width: 'w-24',
    align: 'center',
    editable: true,
    type: 'select',
    options: ['Futures', 'Spot'],
  },
  {
    key: 'direction',
    letter: 'E',
    width: 'w-24',
    align: 'center',
    editable: true,
    type: 'select',
    options: ['LONG', 'SHORT'],
  },
  { key: 'entryPrice', letter: 'F', width: 'w-28', align: 'end', editable: true, type: 'number' },
  { key: 'exitPrice', letter: 'G', width: 'w-28', align: 'end', editable: true, type: 'number' },
  { key: 'stopLoss', letter: 'H', width: 'w-28', align: 'end', editable: true, type: 'number' },
  { key: 'takeProfit', letter: 'I', width: 'w-28', align: 'end', editable: true, type: 'number' },
  { key: 'volume', letter: 'J', width: 'w-24', align: 'end', editable: true, type: 'number' },
  { key: 'leverage', letter: 'K', width: 'w-20', align: 'center', editable: true, type: 'number' },
  {
    key: 'marginUsed',
    letter: 'L',
    width: 'w-28',
    align: 'end',
    editable: false,
    type: 'formula',
    formulaExpr: (r) => `=(F${r}*J${r})/K${r}`,
  },
  { key: 'fee', letter: 'M', width: 'w-24', align: 'end', editable: true, type: 'number' },
  {
    key: 'grossPnl',
    letter: 'N',
    width: 'w-28',
    align: 'end',
    editable: false,
    type: 'formula',
    formulaExpr: (r) => `=(G${r}-F${r})*J${r}`,
  },
  {
    key: 'netPnl',
    letter: 'O',
    width: 'w-32',
    align: 'end',
    editable: false,
    type: 'formula',
    formulaExpr: (r) => `=N${r}-M${r}`,
  },
  {
    key: 'roiPercent',
    letter: 'P',
    width: 'w-24',
    align: 'end',
    editable: false,
    type: 'formula',
    formulaExpr: (r) => `=(O${r}/EQUITY_BEFORE(${r}))*100`,
  },
  {
    key: 'plannedRR',
    letter: 'Q',
    width: 'w-20',
    align: 'end',
    editable: false,
    type: 'formula',
    formulaExpr: (r) => `=ABS(I${r}-F${r})/ABS(F${r}-H${r})`,
  },
  {
    key: 'realizedR',
    letter: 'R',
    width: 'w-20',
    align: 'end',
    editable: false,
    type: 'formula',
    formulaExpr: (r) => `=O${r}/RISK_DOLLAR(${r})`,
  },
  {
    key: 'equityAfter',
    letter: 'S',
    width: 'w-32',
    align: 'end',
    editable: false,
    type: 'formula',
    formulaExpr: (r) => (r === 1 ? `=INITIAL_CAPITAL+O1` : `=S${r - 1}+O${r}`),
  },
  {
    key: 'outcome',
    letter: 'T',
    width: 'w-24',
    align: 'center',
    editable: false,
    type: 'formula',
    formulaExpr: (r) => `=IF(O${r}>0,"WIN",IF(O${r}<0,"LOSS","BE"))`,
  },
  {
    key: 'setup',
    letter: 'U',
    width: 'w-36',
    align: 'start',
    editable: true,
    type: 'select',
    options: SETUP_OPTIONS,
  },
  {
    key: 'timeframe',
    letter: 'V',
    width: 'w-20',
    align: 'center',
    editable: true,
    type: 'select',
    options: ['5m', '15m', '1h', '4h', '1D'],
  },
  {
    key: 'mistake',
    letter: 'W',
    width: 'w-40',
    align: 'start',
    editable: true,
    type: 'select',
    options: MISTAKE_OPTIONS,
  },
  { key: 'notes', letter: 'X', width: 'w-56', align: 'start', editable: true, type: 'text' },
];

const DEFAULT_VISIBLE: Record<ColumnKey, boolean> = {
  date: true,
  time: false,
  symbol: true,
  market: true,
  direction: true,
  entryPrice: true,
  exitPrice: true,
  stopLoss: true,
  takeProfit: true,
  volume: true,
  leverage: true,
  marginUsed: true,
  fee: true,
  grossPnl: false,
  netPnl: true,
  roiPercent: true,
  plannedRR: true,
  realizedR: true,
  equityAfter: true,
  outcome: true,
  setup: true,
  timeframe: false,
  mistake: true,
  notes: true,
};

export const TradeSpreadsheet: React.FC<TradeSpreadsheetProps> = ({
  trades,
  allTradesCount,
  initialCapital,
  filters,
  onFiltersChange,
  onUpdateTrade,
  onDeleteTrades,
  onDuplicateTrades,
  onAddBlankRow,
  onOpenEditModal,
  useJalali,
  lang,
}) => {
  const t = TEXT[lang];

  const [visibleCols, setVisibleCols] = useState<Record<ColumnKey, boolean>>(() => {
    try {
      const saved = localStorage.getItem('crypto_excel_cols_v2');
      if (saved) return { ...DEFAULT_VISIBLE, ...JSON.parse(saved) };
    } catch {
      // ignore
    }
    return DEFAULT_VISIBLE;
  });

  const [showColMenu, setShowColMenu] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [sortBy, setSortBy] = useState<{ key: ColumnKey; dir: 'asc' | 'desc' }>({
    key: 'date',
    dir: 'asc',
  });

  const [activeCell, setActiveCell] = useState<{ rowId: string; colKey: ColumnKey } | null>(null);
  const [editingCell, setEditingCell] = useState<{ rowId: string; colKey: ColumnKey } | null>(null);
  const [editValue, setEditValue] = useState<string>('');
  const [formulaBarValue, setFormulaBarValue] = useState<string>('');

  const inputRef = useRef<HTMLInputElement | HTMLSelectElement | null>(null);
  const colMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem('crypto_excel_cols_v2', JSON.stringify(visibleCols));
    } catch {
      // ignore
    }
  }, [visibleCols]);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (colMenuRef.current && !colMenuRef.current.contains(e.target as Node)) {
        setShowColMenu(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const activeColumns = useMemo(
    () => ALL_COLUMNS.filter((c) => visibleCols[c.key]),
    [visibleCols]
  );

  const sortedTrades = useMemo(() => {
    const arr = [...trades];
    arr.sort((a, b) => {
      const valA = a[sortBy.key];
      const valB = b[sortBy.key];
      let cmp = 0;
      if (typeof valA === 'number' && typeof valB === 'number') {
        cmp = valA - valB;
      } else {
        cmp = String(valA || '').localeCompare(String(valB || ''));
      }
      if (cmp === 0 && sortBy.key === 'date') {
        cmp = (a.time || '').localeCompare(b.time || '');
      }
      return sortBy.dir === 'asc' ? cmp : -cmp;
    });
    return arr;
  }, [trades, sortBy]);

  const activeCellInfo = useMemo(() => {
    if (!activeCell) return null;
    const rowIdx = sortedTrades.findIndex((tr) => tr.id === activeCell.rowId);
    const colDef = ALL_COLUMNS.find((c) => c.key === activeCell.colKey);
    if (rowIdx === -1 || !colDef) return null;
    const trade = sortedTrades[rowIdx];
    const coord = `${colDef.letter}${rowIdx + 1}`;
    const rawVal = trade[colDef.key];
    const formulaText =
      colDef.type === 'formula' && colDef.formulaExpr
        ? `${colDef.formulaExpr(rowIdx + 1)}   ➜   ${String(rawVal)}`
        : String(rawVal ?? '');
    return { rowIdx, trade, colDef, coord, rawVal, formulaText };
  }, [activeCell, sortedTrades]);

  useEffect(() => {
    if (activeCellInfo) {
      setFormulaBarValue(
        activeCellInfo.colDef.editable
          ? String(activeCellInfo.rawVal ?? '')
          : activeCellInfo.formulaText
      );
    } else {
      setFormulaBarValue('');
    }
  }, [activeCellInfo]);

  useEffect(() => {
    if (editingCell && inputRef.current) {
      inputRef.current.focus();
      if (inputRef.current instanceof HTMLInputElement) {
        inputRef.current.select();
      }
    }
  }, [editingCell]);

  const startEditing = useCallback((trade: ComputedTrade, colDef: ColumnDef) => {
    if (!colDef.editable) return;
    setActiveCell({ rowId: trade.id, colKey: colDef.key });
    setEditingCell({ rowId: trade.id, colKey: colDef.key });
    setEditValue(String(trade[colDef.key] ?? ''));
  }, []);

  const commitEdit = useCallback(
    (overrideVal?: string) => {
      if (!editingCell) return;
      const colDef = ALL_COLUMNS.find((c) => c.key === editingCell.colKey);
      if (!colDef || !colDef.editable) {
        setEditingCell(null);
        return;
      }
      const valToUse = overrideVal !== undefined ? overrideVal : editValue;
      const patch: Partial<Trade> = {};

      if (colDef.type === 'number') {
        const num = parseFloat(valToUse);
        if (Number.isFinite(num) && num >= 0) {
          if (colDef.key === 'leverage') {
            patch.leverage = Math.max(1, Math.min(125, Math.round(num)));
          } else {
            (patch as Record<string, unknown>)[colDef.key] = num;
          }
        }
      } else if (colDef.key === 'symbol') {
        patch.symbol = valToUse.trim().toUpperCase() || 'BTCUSDT';
      } else if (colDef.key === 'market') {
        const m = valToUse as MarketType;
        patch.market = m;
        if (m === 'Spot') {
          patch.leverage = 1;
          patch.direction = 'LONG';
        }
      } else if (colDef.key === 'direction') {
        patch.direction = valToUse as TradeDirection;
      } else if (colDef.key === 'timeframe') {
        patch.timeframe = valToUse as TradeTimeframe;
      } else {
        (patch as Record<string, unknown>)[colDef.key] = valToUse;
      }

      if (Object.keys(patch).length > 0) {
        onUpdateTrade(editingCell.rowId, patch);
      }
      setEditingCell(null);
    },
    [editingCell, editValue, onUpdateTrade]
  );

  const handleGridKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (!activeCell || editingCell) return;
    const rowIdx = sortedTrades.findIndex((tr) => tr.id === activeCell.rowId);
    const colIdx = activeColumns.findIndex((c) => c.key === activeCell.colKey);
    if (rowIdx === -1 || colIdx === -1) return;

    const isRtl = lang === 'fa';

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      const nextRow = Math.min(sortedTrades.length - 1, rowIdx + 1);
      setActiveCell({ rowId: sortedTrades[nextRow].id, colKey: activeCell.colKey });
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      const prevRow = Math.max(0, rowIdx - 1);
      setActiveCell({ rowId: sortedTrades[prevRow].id, colKey: activeCell.colKey });
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      const targetIdx = isRtl
        ? Math.min(activeColumns.length - 1, colIdx + 1)
        : Math.max(0, colIdx - 1);
      setActiveCell({ rowId: activeCell.rowId, colKey: activeColumns[targetIdx].key });
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      const targetIdx = isRtl
        ? Math.max(0, colIdx - 1)
        : Math.min(activeColumns.length - 1, colIdx + 1);
      setActiveCell({ rowId: activeCell.rowId, colKey: activeColumns[targetIdx].key });
    } else if (e.key === 'Enter' || e.key === 'F2') {
      e.preventDefault();
      startEditing(sortedTrades[rowIdx], activeColumns[colIdx]);
    }
  };

  const handleToggleSelectAll = () => {
    if (selectedIds.size === sortedTrades.length && sortedTrades.length > 0) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(sortedTrades.map((tr) => tr.id)));
    }
  };

  const handleToggleRow = (id: string) => {
    const next = new Set(selectedIds);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelectedIds(next);
  };

  const handleSort = (key: ColumnKey) => {
    setSortBy((prev) =>
      prev.key === key ? { key, dir: prev.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: 'asc' }
    );
  };

  const totals = useMemo(() => {
    const totalMargin = round2(sortedTrades.reduce((s, tr) => s + tr.marginUsed, 0));
    const totalFee = round2(sortedTrades.reduce((s, tr) => s + tr.fee, 0));
    const totalGross = round2(sortedTrades.reduce((s, tr) => s + tr.grossPnl, 0));
    const totalNet = round2(sortedTrades.reduce((s, tr) => s + tr.netPnl, 0));
    const rrList = sortedTrades.filter((tr) => tr.plannedRR > 0);
    const avgPlannedRR =
      rrList.length > 0 ? round2(rrList.reduce((s, tr) => s + tr.plannedRR, 0) / rrList.length) : 0;
    const realRList = sortedTrades.filter((tr) => tr.riskDollar > 0);
    const avgRealizedR =
      realRList.length > 0
        ? round2(realRList.reduce((s, tr) => s + tr.realizedR, 0) / realRList.length)
        : 0;
    const totalRoi = initialCapital > 0 ? round2((totalNet / initialCapital) * 100) : 0;
    const endingEquity =
      sortedTrades.length > 0
        ? sortedTrades[sortedTrades.length - 1].equityAfter
        : initialCapital;

    return {
      totalMargin,
      totalFee,
      totalGross,
      totalNet,
      avgPlannedRR,
      avgRealizedR,
      totalRoi,
      endingEquity,
    };
  }, [sortedTrades, initialCapital]);

  const hasActiveFilters =
    filters.search !== '' ||
    filters.market !== 'ALL' ||
    filters.direction !== 'ALL' ||
    filters.outcome !== 'ALL' ||
    filters.setup !== 'ALL' ||
    filters.dateFrom !== '' ||
    filters.dateTo !== '';

  const renderCellDisplay = (trade: ComputedTrade, col: ColumnDef) => {
    switch (col.key) {
      case 'date':
        return (
          <span className="font-mono-num text-xs text-slate-700 dark:text-slate-300">
            {useJalali ? formatJalaliDate(trade.date) : trade.date}
          </span>
        );
      case 'time':
        return <span className="font-mono-num text-xs text-slate-500 dark:text-slate-400">{trade.time || '—'}</span>;
      case 'symbol':
        return (
          <span className="font-mono-num text-xs font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            {trade.symbol}
          </span>
        );
      case 'market':
        return (
          <span className="text-xs text-slate-600 dark:text-slate-400">
            {trade.market === 'Futures' ? t.grid.futures : t.grid.spot}
          </span>
        );
      case 'direction':
        return (
          <span
            className={`inline-flex items-center gap-1 text-xs font-semibold ${
              trade.direction === 'LONG'
                ? 'text-emerald-700 dark:text-emerald-400'
                : 'text-rose-700 dark:text-rose-400'
            }`}
          >
            {trade.direction === 'LONG' ? (
              <ArrowUp className="w-3.5 h-3.5" />
            ) : (
              <ArrowDown className="w-3.5 h-3.5" />
            )}
            <span>{trade.direction === 'LONG' ? t.grid.long : t.grid.short}</span>
          </span>
        );
      case 'entryPrice':
      case 'exitPrice':
      case 'stopLoss':
      case 'takeProfit': {
        const num = trade[col.key];
        return (
          <span className="font-mono-num text-xs text-slate-800 dark:text-slate-200" dir="ltr">
            {num > 0 ? formatPrice(num) : '—'}
          </span>
        );
      }
      case 'volume':
        return (
          <span className="font-mono-num text-xs font-medium text-slate-800 dark:text-slate-200" dir="ltr">
            {trade.volume}
          </span>
        );
      case 'leverage':
        return (
          <span className="font-mono-num text-xs font-semibold text-sky-700 dark:text-sky-400" dir="ltr">
            {trade.market === 'Spot' ? '1x' : `${trade.leverage}x`}
          </span>
        );
      case 'marginUsed':
        return (
          <span className="font-mono-num text-xs text-slate-700 dark:text-slate-300" dir="ltr">
            {formatCurrency(trade.marginUsed)}
          </span>
        );
      case 'fee':
        return (
          <span className="font-mono-num text-xs text-slate-500 dark:text-slate-400" dir="ltr">
            ${trade.fee.toFixed(2)}
          </span>
        );
      case 'grossPnl':
        return (
          <span
            className={`font-mono-num text-xs font-medium ${
              trade.grossPnl > 0
                ? 'text-emerald-700 dark:text-emerald-400'
                : trade.grossPnl < 0
                ? 'text-rose-700 dark:text-rose-400'
                : 'text-slate-500'
            }`}
            dir="ltr"
          >
            {formatCurrency(trade.grossPnl, true)}
          </span>
        );
      case 'netPnl':
        return (
          <span
            className={`font-mono-num text-xs font-bold ${
              trade.netPnl > 0
                ? 'text-emerald-700 dark:text-emerald-400'
                : trade.netPnl < 0
                ? 'text-rose-700 dark:text-rose-400'
                : 'text-slate-500 dark:text-slate-400'
            }`}
            dir="ltr"
          >
            {formatCurrency(trade.netPnl, true)}
          </span>
        );
      case 'roiPercent':
        return (
          <span
            className={`font-mono-num text-xs font-medium ${
              trade.roiPercent > 0
                ? 'text-emerald-700 dark:text-emerald-400'
                : trade.roiPercent < 0
                ? 'text-rose-700 dark:text-rose-400'
                : 'text-slate-500'
            }`}
            dir="ltr"
          >
            {trade.roiPercent > 0 ? `+${trade.roiPercent.toFixed(2)}%` : `${trade.roiPercent.toFixed(2)}%`}
          </span>
        );
      case 'plannedRR':
        return (
          <span className="font-mono-num text-xs text-slate-700 dark:text-slate-300" dir="ltr">
            {trade.plannedRR > 0 ? `1:${trade.plannedRR.toFixed(2)}` : '—'}
          </span>
        );
      case 'realizedR':
        return (
          <span
            className={`font-mono-num text-xs font-semibold ${
              trade.realizedR > 0
                ? 'text-emerald-700 dark:text-emerald-400'
                : trade.realizedR < 0
                ? 'text-rose-700 dark:text-rose-400'
                : 'text-slate-500'
            }`}
            dir="ltr"
          >
            {trade.riskDollar > 0
              ? `${trade.realizedR > 0 ? '+' : ''}${trade.realizedR.toFixed(2)}R`
              : '—'}
          </span>
        );
      case 'equityAfter':
        return (
          <span className="font-mono-num text-xs font-semibold text-slate-900 dark:text-slate-100" dir="ltr">
            {formatCurrency(trade.equityAfter)}
          </span>
        );
      case 'outcome':
        return (
          <span
            className={`text-xs font-semibold ${
              trade.outcome === 'WIN'
                ? 'text-emerald-700 dark:text-emerald-400'
                : trade.outcome === 'LOSS'
                ? 'text-rose-700 dark:text-rose-400'
                : 'text-amber-600 dark:text-amber-400'
            }`}
          >
            {trade.outcome === 'WIN' ? t.grid.win : trade.outcome === 'LOSS' ? t.grid.loss : t.grid.be}
          </span>
        );
      case 'setup':
        return <span className="text-xs text-slate-700 dark:text-slate-300 truncate">{trade.setup || '—'}</span>;
      case 'timeframe':
        return <span className="font-mono-num text-xs text-slate-600 dark:text-slate-400">{trade.timeframe}</span>;
      case 'mistake':
        return (
          <span
            className={`text-xs truncate ${
              trade.mistake && trade.mistake !== 'بدون خطا'
                ? 'text-amber-700 dark:text-amber-400 font-medium'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            {formatMistakeLabel(trade.mistake, lang)}
          </span>
        );
      case 'notes':
        return (
          <span className="text-xs text-slate-600 dark:text-slate-400 truncate block max-w-[210px]" title={trade.notes}>
            {trade.notes || '—'}
          </span>
        );
      default:
        return null;
    }
  };

  return (
    <div className="flex flex-col border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 rounded-lg overflow-hidden">
      {/* Filter & Actions Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={filters.search}
              onChange={(e) => onFiltersChange({ ...filters, search: e.target.value })}
              placeholder={t.grid.searchPlaceholder}
              className="w-60 ps-9 pe-3 py-1.5 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md focus:outline-none focus:border-sky-500 text-slate-800 dark:text-slate-200"
            />
          </div>

          <select
            value={filters.market}
            onChange={(e) =>
              onFiltersChange({ ...filters, market: e.target.value as FilterState['market'] })
            }
            className="px-2.5 py-1.5 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md text-slate-700 dark:text-slate-300 focus:outline-none focus:border-sky-500"
          >
            <option value="ALL">{t.grid.allMarkets}</option>
            <option value="Futures">{t.grid.futuresOnly}</option>
            <option value="Spot">{t.grid.spotOnly}</option>
          </select>

          <select
            value={filters.direction}
            onChange={(e) =>
              onFiltersChange({ ...filters, direction: e.target.value as FilterState['direction'] })
            }
            className="px-2.5 py-1.5 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md text-slate-700 dark:text-slate-300 focus:outline-none focus:border-sky-500"
          >
            <option value="ALL">{t.grid.allDirections}</option>
            <option value="LONG">{t.grid.longOnly}</option>
            <option value="SHORT">{t.grid.shortOnly}</option>
          </select>

          <select
            value={filters.outcome}
            onChange={(e) =>
              onFiltersChange({ ...filters, outcome: e.target.value as FilterState['outcome'] })
            }
            className="px-2.5 py-1.5 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md text-slate-700 dark:text-slate-300 focus:outline-none focus:border-sky-500"
          >
            <option value="ALL">{t.grid.allOutcomes}</option>
            <option value="WIN">{t.grid.winOnly}</option>
            <option value="LOSS">{t.grid.lossOnly}</option>
            <option value="BE">{t.grid.beOnly}</option>
          </select>

          <select
            value={filters.setup}
            onChange={(e) => onFiltersChange({ ...filters, setup: e.target.value })}
            className="px-2.5 py-1.5 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md text-slate-700 dark:text-slate-300 focus:outline-none focus:border-sky-500"
          >
            <option value="ALL">{t.grid.allSetups}</option>
            {SETUP_OPTIONS.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={() =>
                onFiltersChange({
                  search: '',
                  market: 'ALL',
                  direction: 'ALL',
                  outcome: 'ALL',
                  setup: 'ALL',
                  dateFrom: '',
                  dateTo: '',
                })
              }
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 rounded-md whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{t.grid.clearFilters}</span>
            </button>
          )}
        </div>

        <div className="flex items-center gap-2">
          {selectedIds.size > 0 && (
            <div className="flex items-center gap-1.5 pe-2 border-e border-slate-200 dark:border-slate-800">
              <span className="text-xs text-slate-600 dark:text-slate-400">
                {t.grid.selectedRows(selectedIds.size)}
              </span>
              <button
                type="button"
                onClick={() => {
                  onDuplicateTrades(Array.from(selectedIds));
                  setSelectedIds(new Set());
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>{t.grid.copy}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onDeleteTrades(Array.from(selectedIds));
                  setSelectedIds(new Set());
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-rose-700 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900 rounded-md hover:bg-rose-100 dark:hover:bg-rose-950 whitespace-nowrap shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{t.grid.delete}</span>
              </button>
            </div>
          )}

          <div className="relative" ref={colMenuRef}>
            <button
              type="button"
              onClick={() => setShowColMenu((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              <Columns3 className="w-3.5 h-3.5" />
              <span>{t.grid.columnsBtn}</span>
            </button>
            {showColMenu && (
              <div className="absolute end-0 top-full mt-1.5 w-60 max-h-80 overflow-y-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg shadow-lg z-40 p-2">
                <div className="text-xs font-semibold text-slate-500 dark:text-slate-400 px-2 py-1 mb-1 border-b border-slate-100 dark:border-slate-800">
                  {t.grid.columnsTitle}
                </div>
                {ALL_COLUMNS.map((c) => (
                  <label
                    key={c.key}
                    className="flex items-center justify-between px-2 py-1.5 text-xs rounded hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <span className="text-slate-800 dark:text-slate-200">
                      <span className="font-mono-num text-slate-400 me-1.5">{c.letter}</span>
                      {t.cols[c.key]}
                    </span>
                    <input
                      type="checkbox"
                      checked={!!visibleCols[c.key]}
                      onChange={() =>
                        setVisibleCols((prev) => ({ ...prev, [c.key]: !prev[c.key] }))
                      }
                      className="rounded border-slate-300 text-sky-600 focus:ring-sky-500"
                    />
                  </label>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Excel Formula Bar (fx) */}
      <div className="flex items-center gap-2 px-3 py-1.5 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950">
        <div
          className="w-16 text-center py-1 px-2 text-xs font-mono-num font-semibold bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded text-slate-700 dark:text-slate-300 shrink-0"
          dir="ltr"
        >
          {activeCellInfo ? activeCellInfo.coord : '—'}
        </div>
        <div className="px-2 py-1 text-xs font-mono-num font-bold italic text-sky-700 dark:text-sky-400 border-e border-slate-200 dark:border-slate-800 shrink-0">
          fx
        </div>
        <input
          type="text"
          dir="ltr"
          value={formulaBarValue}
          readOnly={!activeCellInfo || !activeCellInfo.colDef.editable}
          onChange={(e) => {
            setFormulaBarValue(e.target.value);
            if (activeCellInfo && activeCellInfo.colDef.editable) {
              setEditingCell({ rowId: activeCellInfo.trade.id, colKey: activeCellInfo.colDef.key });
              setEditValue(e.target.value);
            }
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && activeCellInfo?.colDef.editable) {
              commitEdit(formulaBarValue);
            }
          }}
          placeholder={t.grid.formulaPlaceholder}
          className={`flex-1 px-2 py-1 text-xs font-mono-num bg-transparent focus:outline-none ${
            activeCellInfo && !activeCellInfo.colDef.editable
              ? 'text-sky-700 dark:text-sky-400'
              : 'text-slate-800 dark:text-slate-200'
          }`}
        />
        <span className="hidden md:inline text-xs text-slate-400 shrink-0">
          {t.grid.showingCount(sortedTrades.length, allTradesCount)}
        </span>
      </div>

      {/* Main Excel Data Grid */}
      <div
        className="excel-scroll overflow-x-auto max-h-[540px] relative focus:outline-none"
        tabIndex={0}
        onKeyDown={handleGridKeyDown}
      >
        <table className="w-full border-collapse text-start">
          <thead className="sticky top-0 z-20 bg-slate-100 dark:bg-slate-800/95 border-b border-slate-300 dark:border-slate-700">
            <tr>
              <th className="w-10 px-2 py-2 border-e border-slate-200 dark:border-slate-700 text-center">
                <input
                  type="checkbox"
                  checked={sortedTrades.length > 0 && selectedIds.size === sortedTrades.length}
                  onChange={handleToggleSelectAll}
                  aria-label="Select all rows"
                  className="rounded border-slate-300 text-sky-600 focus:ring-sky-500"
                />
              </th>
              <th className="w-12 px-2 py-2 border-e border-slate-200 dark:border-slate-700 text-center text-[11px] font-mono-num text-slate-500 dark:text-slate-400">
                #
              </th>
              {activeColumns.map((col) => (
                <th
                  key={col.key}
                  onClick={() => handleSort(col.key)}
                  className={`${col.width} px-2.5 py-2 border-e border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer select-none hover:bg-slate-200/70 dark:hover:bg-slate-700/70 transition-colors whitespace-nowrap`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="truncate">
                      <span className="font-mono-num text-[10px] text-slate-400 me-1">{col.letter}</span>
                      {t.cols[col.key]}
                      {col.type === 'formula' && (
                        <span className="font-mono-num text-[10px] text-sky-600 dark:text-sky-400 ms-1">
                          ƒ
                        </span>
                      )}
                    </span>
                    <ArrowUpDown
                      className={`w-3 h-3 shrink-0 ${
                        sortBy.key === col.key
                          ? 'text-sky-600 dark:text-sky-400'
                          : 'text-slate-400 opacity-50'
                      }`}
                    />
                  </div>
                </th>
              ))}
              <th className="w-20 px-2 py-2 text-center text-xs font-semibold text-slate-600 dark:text-slate-300 whitespace-nowrap">
                {t.grid.actions}
              </th>
            </tr>
          </thead>

          <tbody className="divide-y divide-slate-200 dark:divide-slate-800 bg-white dark:bg-slate-900">
            {sortedTrades.length === 0 ? (
              <tr>
                <td colSpan={activeColumns.length + 3} className="py-12 text-center">
                  <p className="text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {t.grid.emptyTitle}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
                    {t.grid.emptyDesc}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      const newId = onAddBlankRow();
                      setActiveCell({ rowId: newId, colKey: 'symbol' });
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-sky-600 hover:bg-sky-700 rounded-md"
                  >
                    <Plus className="w-4 h-4" />
                    <span>{t.grid.addFirstRow}</span>
                  </button>
                </td>
              </tr>
            ) : (
              sortedTrades.map((trade, idx) => {
                const isSelectedRow = selectedIds.has(trade.id);
                return (
                  <tr
                    key={trade.id}
                    className={`h-10 transition-colors ${
                      isSelectedRow
                        ? 'bg-sky-50/70 dark:bg-sky-950/30'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    <td className="px-2 py-1.5 border-e border-slate-200 dark:border-slate-800 text-center">
                      <input
                        type="checkbox"
                        checked={isSelectedRow}
                        onChange={() => handleToggleRow(trade.id)}
                        aria-label={`Row ${idx + 1}`}
                        className="rounded border-slate-300 text-sky-600 focus:ring-sky-500"
                      />
                    </td>
                    <td className="px-2 py-1.5 border-e border-slate-200 dark:border-slate-800 text-center font-mono-num text-[11px] text-slate-400 bg-slate-50/60 dark:bg-slate-900/80">
                      {idx + 1}
                    </td>

                    {activeColumns.map((col) => {
                      const isActive =
                        activeCell?.rowId === trade.id && activeCell?.colKey === col.key;
                      const isEditing =
                        editingCell?.rowId === trade.id && editingCell?.colKey === col.key;

                      const formulaTint =
                        col.type === 'formula' ? 'bg-slate-50/50 dark:bg-slate-950/40' : '';

                      return (
                        <td
                          key={col.key}
                          onClick={() => {
                            if (
                              editingCell &&
                              (editingCell.rowId !== trade.id || editingCell.colKey !== col.key)
                            ) {
                              commitEdit();
                            }
                            setActiveCell({ rowId: trade.id, colKey: col.key });
                          }}
                          onDoubleClick={() => startEditing(trade, col)}
                          className={`${col.width} px-2.5 py-1.5 border-e border-slate-200 dark:border-slate-800 whitespace-nowrap cursor-cell relative ${formulaTint} ${
                            col.align === 'end'
                              ? 'text-end'
                              : col.align === 'center'
                              ? 'text-center'
                              : 'text-start'
                          } ${
                            isActive
                              ? 'outline-2 -outline-offset-2 outline-sky-600 dark:outline-sky-400 z-10'
                              : ''
                          }`}
                        >
                          {isEditing ? (
                            col.type === 'select' ? (
                              <select
                                ref={(el) => {
                                  inputRef.current = el;
                                }}
                                value={editValue}
                                onChange={(e) => {
                                  setEditValue(e.target.value);
                                  commitEdit(e.target.value);
                                }}
                                onBlur={() => commitEdit()}
                                onKeyDown={(e) => {
                                  if (e.key === 'Escape') setEditingCell(null);
                                }}
                                className="w-full px-1 py-0.5 text-xs bg-white dark:bg-slate-950 border border-sky-500 rounded focus:outline-none text-slate-900 dark:text-slate-100"
                              >
                                {col.options?.map((opt) => (
                                  <option key={opt} value={opt}>
                                    {col.key === 'mistake' ? formatMistakeLabel(opt, lang) : opt}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <input
                                ref={(el) => {
                                  inputRef.current = el;
                                }}
                                type={col.type === 'date' ? 'date' : col.type === 'time' ? 'time' : 'text'}
                                dir={col.type === 'number' || col.key === 'symbol' ? 'ltr' : 'auto'}
                                value={editValue}
                                onChange={(e) => setEditValue(e.target.value)}
                                onBlur={() => commitEdit()}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    commitEdit();
                                  } else if (e.key === 'Escape') {
                                    e.preventDefault();
                                    setEditingCell(null);
                                  }
                                }}
                                className="w-full px-1.5 py-0.5 text-xs font-mono-num bg-white dark:bg-slate-950 border border-sky-500 rounded focus:outline-none text-slate-900 dark:text-slate-100"
                              />
                            )
                          ) : (
                            renderCellDisplay(trade, col)
                          )}
                        </td>
                      );
                    })}

                    <td className="px-2 py-1 text-center whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onOpenEditModal(trade)}
                          title={t.grid.editModalTitle}
                          className="p-1 text-slate-400 hover:text-sky-600 dark:hover:text-sky-400 rounded transition-colors"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteTrades([trade.id])}
                          title={t.grid.deleteRowTitle}
                          className="p-1 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 rounded transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>

          {/* Sticky Excel Summary Totals Footer */}
          {sortedTrades.length > 0 && (
            <tfoot className="sticky bottom-0 z-20 bg-slate-100 dark:bg-slate-800 border-t-2 border-slate-300 dark:border-slate-700 font-semibold">
              <tr className="h-10 text-xs">
                <td className="px-2 border-e border-slate-200 dark:border-slate-700 text-center">
                  <Check className="w-3.5 h-3.5 text-slate-400 mx-auto" />
                </td>
                <td className="px-2 border-e border-slate-200 dark:border-slate-700 text-center text-[11px] text-slate-600 dark:text-slate-300">
                  {t.grid.sumLabel}
                </td>
                {activeColumns.map((col) => {
                  if (col.key === 'date') {
                    return (
                      <td
                        key={col.key}
                        className="px-2.5 border-e border-slate-200 dark:border-slate-700 text-center text-slate-600 dark:text-slate-300"
                      >
                        {t.grid.tradesCount(sortedTrades.length)}
                      </td>
                    );
                  }
                  if (col.key === 'marginUsed') {
                    return (
                      <td
                        key={col.key}
                        dir="ltr"
                        className="px-2.5 border-e border-slate-200 dark:border-slate-700 text-end font-mono-num text-slate-700 dark:text-slate-200"
                      >
                        {formatCurrency(totals.totalMargin)}
                      </td>
                    );
                  }
                  if (col.key === 'fee') {
                    return (
                      <td
                        key={col.key}
                        dir="ltr"
                        className="px-2.5 border-e border-slate-200 dark:border-slate-700 text-end font-mono-num text-slate-600 dark:text-slate-300"
                      >
                        ${totals.totalFee.toFixed(2)}
                      </td>
                    );
                  }
                  if (col.key === 'grossPnl') {
                    return (
                      <td
                        key={col.key}
                        dir="ltr"
                        className={`px-2.5 border-e border-slate-200 dark:border-slate-700 text-end font-mono-num ${
                          totals.totalGross >= 0
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-rose-700 dark:text-rose-400'
                        }`}
                      >
                        {formatCurrency(totals.totalGross, true)}
                      </td>
                    );
                  }
                  if (col.key === 'netPnl') {
                    return (
                      <td
                        key={col.key}
                        dir="ltr"
                        className={`px-2.5 border-e border-slate-200 dark:border-slate-700 text-end font-mono-num font-bold ${
                          totals.totalNet >= 0
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-rose-700 dark:text-rose-400'
                        }`}
                      >
                        {formatCurrency(totals.totalNet, true)}
                      </td>
                    );
                  }
                  if (col.key === 'roiPercent') {
                    return (
                      <td
                        key={col.key}
                        dir="ltr"
                        className={`px-2.5 border-e border-slate-200 dark:border-slate-700 text-end font-mono-num ${
                          totals.totalRoi >= 0
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-rose-700 dark:text-rose-400'
                        }`}
                      >
                        {totals.totalRoi > 0 ? `+${totals.totalRoi}%` : `${totals.totalRoi}%`}
                      </td>
                    );
                  }
                  if (col.key === 'plannedRR') {
                    return (
                      <td
                        key={col.key}
                        dir="ltr"
                        className="px-2.5 border-e border-slate-200 dark:border-slate-700 text-end font-mono-num text-slate-700 dark:text-slate-300"
                      >
                        ~1:{totals.avgPlannedRR}
                      </td>
                    );
                  }
                  if (col.key === 'realizedR') {
                    return (
                      <td
                        key={col.key}
                        dir="ltr"
                        className={`px-2.5 border-e border-slate-200 dark:border-slate-700 text-end font-mono-num ${
                          totals.avgRealizedR >= 0
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-rose-700 dark:text-rose-400'
                        }`}
                      >
                        ~{totals.avgRealizedR > 0 ? '+' : ''}
                        {totals.avgRealizedR}R
                      </td>
                    );
                  }
                  if (col.key === 'equityAfter') {
                    return (
                      <td
                        key={col.key}
                        dir="ltr"
                        className="px-2.5 border-e border-slate-200 dark:border-slate-700 text-end font-mono-num text-slate-900 dark:text-white"
                      >
                        {formatCurrency(totals.endingEquity)}
                      </td>
                    );
                  }
                  return (
                    <td
                      key={col.key}
                      className="px-2.5 border-e border-slate-200 dark:border-slate-700 text-slate-400"
                    />
                  );
                })}
                <td className="px-2" />
              </tr>
            </tfoot>
          )}
        </table>
      </div>

      {/* Bottom Sheet Quick Row Add Footer */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/80">
        <button
          type="button"
          onClick={() => {
            const newId = onAddBlankRow();
            setActiveCell({ rowId: newId, colKey: 'symbol' });
          }}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-sky-700 dark:text-sky-400 hover:bg-sky-50 dark:hover:bg-sky-950/50 border border-sky-200 dark:border-sky-900 rounded-md transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>{t.grid.addRowBtn}</span>
        </button>

        <div className="flex items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
          <span>{t.grid.hintEdit}</span>
          <span aria-hidden="true">·</span>
          <span>{t.grid.hintFormula}</span>
        </div>
      </div>
    </div>
  );
};
