import { memo, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  Award,
  Check,
  Copy,
  ImagePlus,
  LineChart,
  Pencil,
  Share2,
  Trash2,
  X,
} from 'lucide-react';
import {
  ENGLISH_MONTHS,
  PERSIAN_MONTHS,
  getChecklistItemLabel,
  getRowConfirmation,
} from '../utils/cryptoOptions';
import { ChecklistItemConfig, CryptoTradeRow } from '../types/cryptoTrade';
import {
  type CryptoPartialStats,
  computeCryptoPartialStats,
  computeCryptoRealizedPnl,
  computeCryptoRR,
  getEffectiveCryptoStatus,
} from '../utils/cryptoCalcShared';
import { AppLang, CRYPTO_LABELS } from '../utils/cryptoI18n';
import {
  formatDecimal,
  formatSignedUsd,
  formatUsd,
} from '../utils/tradeCalculations';

export interface PrecomputedCardMetrics {
  partialStats: CryptoPartialStats;
  size: number | null;
  rr: number | null;
  pnl: number | null;
}

interface CryptoTradeCardsViewProps {
  rows: CryptoTradeRow[];
  checklistItems: ChecklistItemConfig[];
  rowNumberMap?: Map<string, number>;
  rowMetricsMap?: Map<string, PrecomputedCardMetrics>;
  selectedIds: Set<string>;
  onToggleSelect: (id: string) => void;
  onOpenEdit: (row: CryptoTradeRow) => void;
  onOpenViewer: (rowId: string) => void;
  onOpenPnlCard: (row: CryptoTradeRow) => void;
  onShareRow?: (row: CryptoTradeRow) => void;
  onDuplicateRow: (id: string) => void;
  onDeleteRow: (id: string) => void;
  onOpenCoinChart?: (coin: string) => void;
  lang: AppLang;
}

export const CryptoTradeCardsView = memo(function CryptoTradeCardsView({
  rows,
  checklistItems,
  rowNumberMap,
  rowMetricsMap,
  selectedIds,
  onToggleSelect,
  onOpenEdit,
  onOpenViewer,
  onOpenPnlCard,
  onShareRow,
  onDuplicateRow,
  onDeleteRow,
  onOpenCoinChart,
  lang,
}: CryptoTradeCardsViewProps) {
  const t = CRYPTO_LABELS[lang];
  const [visibleCount, setVisibleCount] = useState(48);
  const sentinelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setVisibleCount((prev) => (rows.length <= 48 ? 48 : Math.min(prev, rows.length)));
  }, [rows.length]);

  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || visibleCount >= rows.length || typeof IntersectionObserver === 'undefined') {
      return;
    }
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisibleCount((prev) => Math.min(rows.length, prev + 48));
        }
      },
      { rootMargin: '280px' },
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [visibleCount, rows.length]);

  const visibleRows = useMemo(
    () => rows.slice(0, visibleCount),
    [rows, visibleCount],
  );

  const confirmFields = useMemo(
    () =>
      checklistItems.map((item) => ({
        id: item.id,
        label: getChecklistItemLabel(item, lang),
      })),
    [checklistItems, lang],
  );

  const formatDateStr = (row: CryptoTradeRow) => {
    const monthList = lang === 'fa' ? PERSIAN_MONTHS : ENGLISH_MONTHS;
    const monthName =
      row.month && row.month >= 1 && row.month <= 12
        ? monthList[row.month - 1]
        : '';
    const dateParts = [
      row.day ? String(row.day).padStart(2, '0') : '',
      monthName,
      row.year ? String(row.year) : '',
    ]
      .filter(Boolean)
      .join(' ');
    const timeStr =
      row.hour !== null && row.minute !== null
        ? `${String(row.hour).padStart(2, '0')}:${String(row.minute).padStart(2, '0')}`
        : '';
    return { dateParts, timeStr };
  };

  return (
    <div className="flex-1 flex flex-col min-h-0">
      <div className="flex-1 overflow-y-auto px-3 md:px-6 py-3">
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 max-w-[1600px] mx-auto">
          {visibleRows.map((row, idx) => {
            const posNum = rowNumberMap?.get(row.id) ?? idx + 1;
            const isSelected = selectedIds.has(row.id);
            const precomputed = rowMetricsMap?.get(row.id);
            const pnl = precomputed ? precomputed.pnl : computeCryptoRealizedPnl(row);
            const rr = precomputed ? precomputed.rr : computeCryptoRR(row);
            const partialStats = precomputed
              ? precomputed.partialStats
              : computeCryptoPartialStats(row);
            const size = precomputed ? precomputed.size : partialStats.originalSize;
            const imgs = row.images ?? [];
            const noteText = row.notes?.trim() ?? '';
            const { dateParts, timeStr } = formatDateStr(row);

            const effectiveStatus = getEffectiveCryptoStatus(row, pnl);
            const statusLabel =
              effectiveStatus === 'Win'
                ? t.statusWin
                : effectiveStatus === 'Loss'
                  ? t.statusLoss
                  : effectiveStatus === 'BE'
                    ? t.statusBEShort
                    : t.statusOpen;

            const statusCls =
              effectiveStatus === 'Win'
                ? 'text-emerald-700 dark:text-emerald-400'
                : effectiveStatus === 'Loss'
                  ? 'text-rose-700 dark:text-rose-400'
                  : effectiveStatus === 'BE'
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-indigo-600 dark:text-indigo-400';

            const pnlCls =
              pnl === null
                ? 'text-slate-500 dark:text-zinc-400'
                : pnl > 0
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : pnl < 0
                    ? 'text-rose-700 dark:text-rose-400'
                    : 'text-slate-700 dark:text-zinc-300';

            const orderTypeDisplay = row.orderType
              ? t.orderTypes[row.orderType] ?? row.orderType
              : '—';

            return (
              <article
                key={row.id}
                className={`rounded-2xl bg-white dark:bg-[#141418] border transition-colors p-4 flex flex-col justify-between gap-3 shadow-xs dark:shadow-[0_8px_24px_rgba(0,0,0,0.32)] ${
                  isSelected
                    ? 'border-amber-400 dark:border-[#E6C884]/70 ring-1 ring-amber-400/40 dark:ring-[#E6C884]/30'
                    : 'border-slate-200/90 dark:border-white/[0.08] hover:border-slate-300 dark:hover:border-white/[0.16]'
                }`}
              >
                {/* 1. Header: Gold Index Square + Coin + Side + Date/Time + Net PnL + Status */}
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onToggleSelect(row.id)}
                        aria-pressed={isSelected}
                        aria-label={
                          lang === 'fa'
                            ? `انتخاب پوزیشن ${posNum}`
                            : `Select position ${posNum}`
                        }
                        className={`inline-flex items-center justify-center min-w-[26px] h-[26px] px-1.5 rounded-lg text-xs font-bold font-mono-num shrink-0 border transition-all cursor-pointer bg-gradient-to-br from-amber-200 via-[#F3DA99] to-amber-300/90 text-amber-950 dark:from-[#E6C884]/35 dark:via-[#D5B05A]/28 dark:to-[#B8923E]/22 dark:text-[#F5DFA4] dark:shadow-[inset_0_1px_0_rgba(255,236,179,0.22),0_2px_8px_rgba(230,200,132,0.12)] ${
                          isSelected
                            ? 'border-amber-500 dark:border-[#E6C884] ring-2 ring-amber-400/50 dark:ring-[#E6C884]/45'
                            : 'border-amber-400/80 dark:border-[#E6C884]/60 hover:border-amber-500 dark:hover:border-[#E6C884]/85'
                        }`}
                      >
                        {posNum}
                      </button>
                      {onOpenCoinChart && row.coin ? (
                        <button
                          type="button"
                          dir="ltr"
                          onClick={() => onOpenCoinChart(row.coin)}
                          title={
                            lang === 'fa'
                              ? 'باز کردن چارت زنده این ارز'
                              : 'Open live chart for this coin'
                          }
                          className="inline-flex items-center gap-1 text-sm font-bold font-mono-num text-slate-900 dark:text-slate-100 hover:text-blue-600 dark:hover:text-[#60A5FA] transition-colors truncate cursor-pointer group/coin"
                        >
                          <span className="truncate">{row.coin}</span>
                          <LineChart
                            className="w-3.5 h-3.5 shrink-0 text-slate-400 dark:text-zinc-500 group-hover/coin:text-blue-600 dark:group-hover/coin:text-[#60A5FA] transition-colors"
                            aria-hidden="true"
                          />
                        </button>
                      ) : (
                        <span
                          dir="ltr"
                          className="text-sm font-bold font-mono-num text-slate-900 dark:text-slate-100 truncate"
                        >
                          {row.coin || '—'}
                        </span>
                      )}
                      {row.side && (
                        <span
                          className={`inline-flex items-center gap-0.5 text-xs font-semibold shrink-0 ${
                            row.side === 'Long'
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-rose-700 dark:text-rose-400'
                          }`}
                        >
                          {row.side === 'Long' ? (
                            <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                          ) : (
                            <ArrowDownRight className="w-3.5 h-3.5" aria-hidden="true" />
                          )}
                          <span>
                            {row.side === 'Long' ? t.sideLong : t.sideShort}
                          </span>
                        </span>
                      )}
                    </div>

                    <div
                      dir={lang === 'fa' ? 'rtl' : 'ltr'}
                      className="text-[11px] font-mono-num text-slate-500 dark:text-zinc-400 text-start truncate"
                    >
                      {dateParts || timeStr ? (
                        <>
                          {dateParts && <span>{dateParts}</span>}
                          {dateParts && timeStr && <span className="mx-1">·</span>}
                          {timeStr && <span dir="ltr">{timeStr}</span>}
                        </>
                      ) : (
                        '—'
                      )}
                    </div>
                  </div>

                  <div className="text-end shrink-0">
                    <div
                      dir="ltr"
                      className={`text-base font-bold font-mono-num ${pnlCls}`}
                    >
                      {formatSignedUsd(pnl)}
                    </div>
                    <div className={`text-[11px] font-semibold ${statusCls}`}>
                      {statusLabel}
                    </div>
                  </div>
                </div>

                {/* 2. Complete Position Details (Outlined 2-col grid with side-by-side label & value) */}
                <div className="grid grid-cols-2 gap-1.5 pt-2.5 border-t border-slate-100 dark:border-[#202028] text-xs">
                  <div className="min-w-0 rounded-xl border border-slate-200/80 dark:border-white/[0.07] bg-slate-50/75 dark:bg-[#101014] px-2.5 py-1.5 flex items-center justify-between gap-2">
                    <span className="text-[11px] text-slate-500 dark:text-zinc-400 truncate">
                      {t.cols.exchange}
                    </span>
                    <span className="font-semibold text-slate-900 dark:text-slate-100 truncate max-w-[58%] text-end">
                      {row.exchange || '—'}
                    </span>
                  </div>

                  <div className="min-w-0 rounded-xl border border-slate-200/80 dark:border-white/[0.07] bg-slate-50/75 dark:bg-[#101014] px-2.5 py-1.5 flex items-center justify-between gap-2">
                    <span className="text-[11px] text-slate-500 dark:text-zinc-400 truncate">
                      {t.cols.strategy}
                    </span>
                    <span className="font-semibold text-slate-900 dark:text-slate-100 truncate max-w-[58%] text-end">
                      {row.strategy || '—'}
                    </span>
                  </div>

                  <div className="min-w-0 rounded-xl border border-slate-200/80 dark:border-white/[0.07] bg-slate-50/75 dark:bg-[#101014] px-2.5 py-1.5 flex items-center justify-between gap-2">
                    <span className="text-[11px] text-slate-500 dark:text-zinc-400 truncate">
                      {t.cols.orderType}
                    </span>
                    <span className="font-semibold text-slate-900 dark:text-slate-100 truncate max-w-[58%] text-end">
                      {orderTypeDisplay}
                    </span>
                  </div>

                  <div className="min-w-0 rounded-xl border border-slate-200/80 dark:border-white/[0.07] bg-slate-50/75 dark:bg-[#101014] px-2.5 py-1.5 flex items-center justify-between gap-2">
                    <span className="text-[11px] text-slate-500 dark:text-zinc-400 truncate">
                      {t.cols.timeframe}
                    </span>
                    <span
                      dir="ltr"
                      className="font-mono-num font-semibold text-slate-900 dark:text-slate-100 shrink-0"
                    >
                      {row.timeframe || '—'}
                    </span>
                  </div>

                  <div className="min-w-0 rounded-xl border border-slate-200/80 dark:border-white/[0.07] bg-slate-50/75 dark:bg-[#101014] px-2.5 py-1.5 flex items-center justify-between gap-2">
                    <span className="text-[11px] text-slate-500 dark:text-zinc-400 truncate">
                      {t.cols.margin}
                    </span>
                    <span
                      dir="ltr"
                      className="font-mono-num font-semibold text-slate-900 dark:text-slate-100 shrink-0"
                    >
                      {row.margin !== null ? formatUsd(row.margin) : '—'}
                    </span>
                  </div>

                  <div className="min-w-0 rounded-xl border border-slate-200/80 dark:border-white/[0.07] bg-slate-50/75 dark:bg-[#101014] px-2.5 py-1.5 flex items-center justify-between gap-2">
                    <span className="text-[11px] text-slate-500 dark:text-zinc-400 truncate">
                      {t.cols.leverage}
                    </span>
                    <span
                      dir="ltr"
                      className="font-mono-num font-semibold text-amber-600 dark:text-amber-400 shrink-0"
                    >
                      {row.leverage !== null ? `${row.leverage}x` : '—'}
                    </span>
                  </div>

                  <div className="min-w-0 rounded-xl border border-slate-200/80 dark:border-white/[0.07] bg-slate-50/75 dark:bg-[#101014] px-2.5 py-1.5 flex items-center justify-between gap-2">
                    <span className="text-[11px] text-slate-500 dark:text-zinc-400 truncate">
                      {t.cols.size}
                    </span>
                    <span
                      dir="ltr"
                      className="font-mono-num font-semibold text-slate-900 dark:text-slate-100 shrink-0"
                    >
                      {size !== null ? formatUsd(size) : '—'}
                    </span>
                  </div>

                  <div className="min-w-0 rounded-xl border border-slate-200/80 dark:border-white/[0.07] bg-slate-50/75 dark:bg-[#101014] px-2.5 py-1.5 flex items-center justify-between gap-2">
                    <span className="text-[11px] text-slate-500 dark:text-zinc-400 truncate">
                      {t.cols.fee}
                    </span>
                    <span
                      dir="ltr"
                      className="font-mono-num font-semibold text-slate-700 dark:text-zinc-300 shrink-0"
                    >
                      {row.fee !== null ? formatUsd(row.fee) : '—'}
                    </span>
                  </div>

                  <div className="min-w-0 rounded-xl border border-slate-200/80 dark:border-white/[0.07] bg-slate-50/75 dark:bg-[#101014] px-2.5 py-1.5 flex items-center justify-between gap-2">
                    <span className="text-[11px] text-slate-500 dark:text-zinc-400 truncate">
                      {t.cols.entryPrice}
                    </span>
                    <span
                      dir="ltr"
                      className="font-mono-num font-semibold text-slate-900 dark:text-slate-100 shrink-0"
                    >
                      {formatDecimal(row.entryPrice, 5)}
                    </span>
                  </div>

                  <div className="min-w-0 rounded-xl border border-slate-200/80 dark:border-white/[0.07] bg-slate-50/75 dark:bg-[#101014] px-2.5 py-1.5 flex items-center justify-between gap-2">
                    <span className="text-[11px] text-slate-500 dark:text-zinc-400 truncate">
                      {t.cols.exitPrice}
                    </span>
                    <span
                      dir="ltr"
                      className="font-mono-num font-semibold text-slate-900 dark:text-slate-100 shrink-0"
                    >
                      {formatDecimal(row.exitPrice, 5)}
                    </span>
                  </div>

                  <div className="min-w-0 rounded-xl border border-slate-200/80 dark:border-white/[0.07] bg-slate-50/75 dark:bg-[#101014] px-2.5 py-1.5 flex items-center justify-between gap-2">
                    <span className="text-[11px] text-slate-500 dark:text-zinc-400 truncate">
                      {t.cols.stopLoss}
                    </span>
                    <span
                      dir="ltr"
                      className="font-mono-num font-semibold text-rose-700 dark:text-rose-400 shrink-0"
                    >
                      {formatDecimal(row.stopLoss, 5)}
                    </span>
                  </div>

                  <div className="min-w-0 rounded-xl border border-slate-200/80 dark:border-white/[0.07] bg-slate-50/75 dark:bg-[#101014] px-2.5 py-1.5 flex items-center justify-between gap-2">
                    <span className="text-[11px] text-slate-500 dark:text-zinc-400 truncate">
                      {t.cols.takeProfit}
                    </span>
                    <span
                      dir="ltr"
                      className="font-mono-num font-semibold text-emerald-700 dark:text-emerald-400 shrink-0"
                    >
                      {formatDecimal(row.takeProfit, 5)}
                    </span>
                  </div>

                  <div className="min-w-0 rounded-xl border border-slate-200/80 dark:border-white/[0.07] bg-slate-50/75 dark:bg-[#101014] px-2.5 py-1.5 flex items-center justify-between gap-2">
                    <span className="text-[11px] text-slate-500 dark:text-zinc-400 truncate">
                      {t.cols.touches}
                    </span>
                    <span
                      dir="ltr"
                      className="font-mono-num font-semibold text-slate-900 dark:text-slate-100 shrink-0"
                    >
                      {row.touches !== null ? row.touches : '—'}
                    </span>
                  </div>

                  <div className="min-w-0 rounded-xl border border-slate-200/80 dark:border-white/[0.07] bg-slate-50/75 dark:bg-[#101014] px-2.5 py-1.5 flex items-center justify-between gap-2">
                    <span className="text-[11px] text-slate-500 dark:text-zinc-400 truncate">
                      {t.cols.rr}
                    </span>
                    <span
                      dir="ltr"
                      className="font-mono-num font-semibold text-violet-700 dark:text-violet-400 shrink-0"
                    >
                      {rr !== null ? `1:${rr.toFixed(2)}` : '—'}
                    </span>
                  </div>

                  <div className="min-w-0 col-span-2 rounded-xl border border-slate-200/80 dark:border-white/[0.07] bg-slate-50/75 dark:bg-[#101014] px-2.5 py-1.5 flex items-center justify-between gap-2">
                    <span className="text-[11px] text-slate-500 dark:text-zinc-400 truncate">
                      {t.cols.mindset}
                    </span>
                    <span className="font-semibold text-slate-900 dark:text-slate-100 truncate max-w-[65%] text-end">
                      {row.mindset || '—'}
                    </span>
                  </div>
                </div>

                {/* 2b. Partial Profit / Remaining Size Strip (read-only) */}
                {partialStats.closedPct > 0 && (
                  <div className="rounded-xl border border-emerald-200/80 dark:border-emerald-900/50 bg-emerald-50/40 dark:bg-emerald-950/20 px-3 py-2 space-y-1.5 select-none">
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                        {t.partialClosedLabel}:{' '}
                        <span dir="ltr" className="font-mono-num">
                          {partialStats.closedPct.toFixed(0)}%
                        </span>
                        {partialStats.partialPnl !== null && (
                          <span dir="ltr" className="font-mono-num ms-1.5">
                            ({formatSignedUsd(partialStats.partialPnl)})
                          </span>
                        )}
                      </span>
                      <span className="font-semibold text-amber-700 dark:text-amber-300">
                        {t.partialRemainLabel}:{' '}
                        <span dir="ltr" className="font-mono-num">
                          {partialStats.remainingPct.toFixed(0)}%
                          {partialStats.remainingSize !== null
                            ? ` · ${formatUsd(partialStats.remainingSize)}`
                            : ''}
                        </span>
                      </span>
                    </div>

                    <div className="h-1.5 w-full rounded-full overflow-hidden bg-slate-200 dark:bg-[#1E1E26] flex">
                      <div
                        style={{ width: `${partialStats.closedPct}%` }}
                        className="h-full bg-emerald-500"
                      />
                      {partialStats.remainingPct > 0 && (
                        <div
                          style={{ width: `${partialStats.remainingPct}%` }}
                          className="h-full bg-amber-400/75 dark:bg-amber-400/55"
                        />
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-2 text-[10px] text-slate-500 dark:text-zinc-400">
                      <span>
                        {t.partialOrigSizeLabel}:{' '}
                        <strong dir="ltr" className="font-mono-num text-slate-800 dark:text-zinc-200">
                          {size !== null ? formatUsd(size) : '—'}
                        </strong>
                      </span>
                      <span>
                        {t.partialRemainMarginLabel}:{' '}
                        <strong dir="ltr" className="font-mono-num text-slate-800 dark:text-zinc-200">
                          {partialStats.remainingMargin !== null
                            ? formatUsd(partialStats.remainingMargin)
                            : '—'}
                        </strong>
                      </span>
                    </div>
                  </div>
                )}

                {/* 3. Read-Only Confirmation Strip (editable via Edit modal or Table) */}
                {confirmFields.length > 0 && (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 pt-2.5 border-t border-slate-100 dark:border-white/[0.06] select-none">
                    {confirmFields.map((cf) => {
                      const val = getRowConfirmation(row, cf.id);
                      return (
                        <div
                          key={cf.id}
                          className={`px-2 py-1 text-[10px] border rounded-lg flex items-center justify-between gap-1 ${
                            val === 'uptrend' || val === 'pass'
                              ? 'border-emerald-300/80 dark:border-emerald-800/70 bg-emerald-50/70 dark:bg-emerald-950/25 text-emerald-700 dark:text-emerald-400'
                              : val === 'range'
                                ? 'border-amber-300/80 dark:border-amber-800/70 bg-amber-50/70 dark:bg-amber-950/25 text-amber-700 dark:text-amber-300'
                                : val === 'downtrend' || val === 'fail'
                                  ? 'border-rose-300/80 dark:border-rose-800/70 bg-rose-50/70 dark:bg-rose-950/25 text-rose-700 dark:text-rose-400'
                                  : 'border-slate-200 dark:border-white/[0.06] bg-slate-50 dark:bg-[#101014] text-slate-500 dark:text-zinc-400'
                          }`}
                        >
                          <span className="truncate font-medium">{cf.label}</span>
                          {val === 'uptrend' ? (
                            <span className="font-semibold shrink-0">{t.confirmUptrendShort}</span>
                          ) : val === 'range' ? (
                            <span className="font-semibold shrink-0">{t.confirmRangeShort}</span>
                          ) : val === 'downtrend' ? (
                            <span className="font-semibold shrink-0">{t.confirmDowntrendShort}</span>
                          ) : val === 'pass' ? (
                            <Check className="w-3 h-3 shrink-0" aria-hidden="true" />
                          ) : val === 'fail' ? (
                            <X className="w-3 h-3 shrink-0" aria-hidden="true" />
                          ) : (
                            <span className="opacity-50 shrink-0">—</span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* 4. Charts & Notes Block */}
                <button
                  type="button"
                  onClick={() => onOpenViewer(row.id)}
                  className="w-full text-start rounded-xl border border-slate-200/80 dark:border-white/[0.07] bg-slate-50/60 dark:bg-[#101014] p-2.5 flex items-start gap-2.5 hover:border-slate-300 dark:hover:border-white/[0.15] transition-colors cursor-pointer"
                >
                  {imgs.length > 0 ? (
                    <span className="flex items-center gap-1 shrink-0">
                      {imgs.slice(0, 3).map((img) => (
                        <img
                          key={img.id}
                          src={img.dataUrl}
                          alt={img.name}
                          referrerPolicy="no-referrer"
                          className="w-11 h-11 object-cover rounded-lg border border-slate-200 dark:border-white/[0.08]"
                        />
                      ))}
                      {imgs.length > 3 && (
                        <span className="w-11 h-11 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-100 dark:bg-[#1A1A22] flex items-center justify-center text-[11px] font-mono-num font-semibold text-slate-600 dark:text-zinc-300">
                          +{imgs.length - 3}
                        </span>
                      )}
                    </span>
                  ) : (
                    <span className="w-9 h-9 rounded-lg border border-dashed border-slate-200 dark:border-white/[0.12] flex items-center justify-center text-slate-400 dark:text-zinc-500 shrink-0">
                      <ImagePlus className="w-4 h-4" aria-hidden="true" />
                    </span>
                  )}

                  <span className="block min-w-0 flex-1 space-y-0.5">
                    <span className="text-[10px] font-medium text-slate-500 dark:text-zinc-400 flex items-center gap-1.5">
                      <span>{t.cols.notes}</span>
                      {imgs.length > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-1 text-violet-600 dark:text-violet-400 font-mono-num">
                            <span>
                              {imgs.length}{' '}
                              {imgs.length === 1 ? t.photoSingular : t.photoPlural}
                            </span>
                            <Share2 className="w-3 h-3 opacity-80" aria-hidden="true" />
                          </span>
                        </>
                      )}
                    </span>
                    <span
                      className={`block text-xs leading-relaxed ${
                        noteText
                          ? 'text-slate-700 dark:text-zinc-300 line-clamp-3'
                          : 'text-slate-400 dark:text-zinc-500 italic'
                      }`}
                    >
                      {noteText || t.notesEmpty}
                    </span>
                  </span>
                </button>

                {/* 5. Card Footer Actions */}
                <div className="pt-2 border-t border-slate-100 dark:border-white/[0.06] flex items-center justify-end gap-2 text-xs">
                  {onShareRow && (
                    <button
                      type="button"
                      onClick={() => onShareRow(row)}
                      title={t.shareBtn}
                      className="h-8 px-2.5 inline-flex items-center gap-1 rounded-full border border-indigo-300/80 dark:border-indigo-400/30 bg-indigo-50/85 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-200 hover:bg-indigo-100 dark:hover:bg-indigo-500/20 font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Share2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => onOpenPnlCard(row)}
                    title={t.pnlCardBtn}
                    className="h-8 px-3 inline-flex items-center gap-1.5 rounded-full border border-amber-300/80 dark:border-[#E6C884]/35 bg-amber-50/85 dark:bg-[#E6C884]/10 text-amber-800 dark:text-[#F0D590] hover:bg-amber-100 dark:hover:bg-[#E6C884]/20 font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Award className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>{t.pnlCardBtn}</span>
                  </button>

                  <div className="flex items-center gap-1 shrink-0 p-0.5 rounded-full bg-slate-100/80 dark:bg-[#1C1C22] border border-slate-200/70 dark:border-white/[0.06]">
                    <button
                      type="button"
                      onClick={() => onOpenEdit(row)}
                      title={t.edit}
                      className="w-7 h-7 inline-flex items-center justify-center text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-white dark:hover:bg-[#282830] rounded-full transition-colors cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDuplicateRow(row.id)}
                      title={t.duplicate}
                      className="w-7 h-7 inline-flex items-center justify-center text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-white dark:hover:bg-[#282830] rounded-full transition-colors cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteRow(row.id)}
                      title={t.del}
                      className="w-7 h-7 inline-flex items-center justify-center text-slate-500 dark:text-zinc-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-full transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
        {rows.length > visibleCount && (
          <div ref={sentinelRef} className="py-5 text-center">
            <button
              type="button"
              onClick={() => setVisibleCount((prev) => prev + 48)}
              className="px-5 py-2 rounded-full border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#141418] hover:bg-slate-100 dark:hover:bg-[#1E1E26] text-xs font-medium text-slate-700 dark:text-zinc-200 transition-colors cursor-pointer"
            >
              {lang === 'fa'
                ? `نمایش بیشتر (${rows.length - visibleCount} پوزیشن باقی‌مانده)`
                : `Show more (${rows.length - visibleCount} positions remaining)`}
            </button>
          </div>
        )}
      </div>
    </div>
  );
});
