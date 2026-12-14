import { useMemo, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  Award,
  Coins,
  FlaskConical,
  PlayCircle,
  Table2,
} from 'lucide-react';
import { CryptoTradeRow } from '../types/cryptoTrade';
import { EquityPoint, ExcelMode } from '../types/trade';
import {
  type CryptoAnalyticsStats,
  computeCryptoAnalytics,
} from '../utils/cryptoCalcShared';
import { AppLang, CRYPTO_LABELS } from '../utils/cryptoI18n';
import { formatSignedUsd, formatUsd } from '../utils/tradeCalculations';

interface AnalyticsSheetProps {
  rowsByMode: Record<ExcelMode, CryptoTradeRow[]>;
  excelMode: ExcelMode;
  onChangeMode: (mode: ExcelMode) => void;
  initialBalanceByMode: Record<ExcelMode, number>;
  lang: AppLang;
  onGoToCryptoSheet: () => void;
}

interface EquityCurveCardProps {
  curve: EquityPoint[];
  totalTrades: number;
  totalNetPnl: number;
  activeInitialBalance: number;
  goToActiveLabel: string;
  onGoToCryptoSheet: () => void;
  t: (typeof CRYPTO_LABELS)[AppLang];
}

function EquityCurveCard({
  curve,
  totalTrades,
  totalNetPnl,
  activeInitialBalance,
  goToActiveLabel,
  onGoToCryptoSheet,
  t,
}: EquityCurveCardProps) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const activePoint: EquityPoint | null =
    hoveredIdx !== null && curve[hoveredIdx]
      ? curve[hoveredIdx]
      : curve.length > 0
        ? curve[curve.length - 1]
        : null;

  const chartWidth = 860;
  const chartHeight = 250;
  const padX = 56;
  const padY = 24;
  const innerW = chartWidth - padX * 2;
  const innerH = chartHeight - padY * 2;

  const safeBaseBalance = Number.isFinite(activeInitialBalance)
    ? activeInitialBalance
    : 0;
  const balances = curve
    .map((p) => p.balance)
    .filter((b) => Number.isFinite(b));
  const minVal =
    balances.length > 0 ? Math.min(...balances, safeBaseBalance) : safeBaseBalance;
  const maxVal =
    balances.length > 0 ? Math.max(...balances, safeBaseBalance) : safeBaseBalance;
  const span = maxVal - minVal || 1;
  const yMin = minVal - span * 0.12;
  const yMax = maxVal + span * 0.12;
  const yRange = yMax - yMin || 1;

  const coords = curve.map((pt, i) => {
    const x =
      curve.length > 1
        ? padX + (i / (curve.length - 1)) * innerW
        : padX + innerW / 2;
    const safeBalance = Number.isFinite(pt.balance)
      ? pt.balance
      : safeBaseBalance;
    const y = padY + innerH - ((safeBalance - yMin) / yRange) * innerH;
    return { x, y, pt, i };
  });

  const polylineStr = coords.map((c) => `${c.x},${c.y}`).join(' ');
  const areaStr =
    coords.length > 1
      ? `${coords[0].x},${padY + innerH} ${polylineStr} ${coords[coords.length - 1].x},${padY + innerH}`
      : '';

  const baselineY =
    padY + innerH - ((safeBaseBalance - yMin) / yRange) * innerH;

  return (
    <div className="rounded-2xl overflow-hidden bg-white dark:bg-[#141418] border border-slate-200/90 dark:border-white/[0.08] shadow-xs dark:shadow-[0_8px_24px_rgba(0,0,0,0.32)]">
      <div className="px-4 py-3 border-b border-slate-200/80 dark:border-white/[0.06] flex flex-wrap items-center justify-between gap-4">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          {t.analyticsEquityCurve}
        </h2>

        {activePoint && (
          <div className="flex items-center gap-3 text-xs text-slate-600 dark:text-slate-400 tabular-nums">
            <span className="font-medium font-mono-num text-slate-800 dark:text-slate-200">
              {activePoint.symbol}
            </span>
            <span aria-hidden="true">·</span>
            <span>{activePoint.label}</span>
            <span aria-hidden="true">·</span>
            <span dir="ltr" className="font-mono-num text-slate-900 dark:text-slate-100">
              {formatUsd(activePoint.balance)}
            </span>
            {activePoint.index > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span
                  dir="ltr"
                  className={`font-mono-num font-medium ${
                    activePoint.pnl > 0
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : activePoint.pnl < 0
                        ? 'text-rose-700 dark:text-rose-400'
                        : 'text-slate-700 dark:text-zinc-300'
                  }`}
                >
                  {formatSignedUsd(activePoint.pnl)}
                </span>
              </>
            )}
          </div>
        )}
      </div>

      <div className="p-4">
        {curve.length <= 1 ? (
          <div className="py-10 text-center space-y-3">
            <div className="text-sm text-slate-500 dark:text-slate-400">
              {totalTrades === 0 ? t.analyticsEmptyDesc : t.analyticsNeedClosed}
            </div>
            {totalTrades === 0 && (
              <button
                type="button"
                onClick={onGoToCryptoSheet}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-slate-900 dark:text-[#E6C884] bg-amber-100/80 dark:bg-[#23232B] border border-amber-300/80 dark:border-[#E6C884]/35 hover:border-amber-400 dark:hover:border-[#E6C884]/60 rounded-full transition-colors cursor-pointer"
              >
                <Coins className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{goToActiveLabel}</span>
              </button>
            )}
          </div>
        ) : (
          <div dir="ltr" className="w-full overflow-x-auto">
            <svg
              viewBox={`0 0 ${chartWidth} ${chartHeight}`}
              className="w-full h-64 min-w-[540px]"
              role="img"
              aria-label={t.analyticsEquityCurve}
              onMouseLeave={() => setHoveredIdx(null)}
            >
              {[0, 0.25, 0.5, 0.75, 1].map((step) => {
                const y = padY + step * innerH;
                const val = yMax - step * yRange;
                return (
                  <g key={step}>
                    <line
                      x1={padX}
                      y1={y}
                      x2={chartWidth - padX}
                      y2={y}
                      stroke="currentColor"
                      className="text-slate-200 dark:text-[#24242A]"
                      strokeWidth="1"
                    />
                    <text
                      x={padX - 8}
                      y={y + 4}
                      textAnchor="end"
                      className="fill-slate-400 dark:fill-zinc-500 text-[10px] font-mono-num"
                    >
                      ${Math.round(val).toLocaleString('en-US')}
                    </text>
                  </g>
                );
              })}

              <line
                x1={padX}
                y1={baselineY}
                x2={chartWidth - padX}
                y2={baselineY}
                stroke="currentColor"
                className="text-slate-400 dark:text-zinc-600"
                strokeDasharray="4 4"
                strokeWidth="1"
              />

              {areaStr && (
                <polygon
                  points={areaStr}
                  className={
                    totalNetPnl >= 0
                      ? 'fill-violet-600/12 dark:fill-violet-500/15'
                      : 'fill-rose-600/10 dark:fill-rose-500/15'
                  }
                />
              )}

              <polyline
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                className={
                  totalNetPnl >= 0
                    ? 'text-violet-600 dark:text-violet-400'
                    : 'text-rose-600 dark:text-rose-400'
                }
                points={polylineStr}
              />

              {coords.map(({ x, y, i }) => {
                const isHovered = hoveredIdx === i;
                return (
                  <g key={i}>
                    {isHovered && (
                      <line
                        x1={x}
                        y1={padY}
                        x2={x}
                        y2={padY + innerH}
                        stroke="currentColor"
                        className="text-slate-300 dark:text-zinc-700"
                        strokeWidth="1"
                      />
                    )}
                    <circle
                      cx={x}
                      cy={y}
                      r={isHovered ? 5 : 3}
                      className={
                        totalNetPnl >= 0
                          ? 'fill-violet-600 dark:fill-violet-400'
                          : 'fill-rose-600 dark:fill-rose-400'
                      }
                    />
                    <rect
                      x={x - innerW / (coords.length * 2)}
                      y={padY}
                      width={Math.max(18, innerW / coords.length)}
                      height={innerH}
                      fill="transparent"
                      className="cursor-crosshair"
                      onMouseEnter={() => setHoveredIdx(i)}
                    />
                  </g>
                );
              })}
            </svg>
          </div>
        )}
      </div>
    </div>
  );
}

export function AnalyticsSheet({
  rowsByMode,
  excelMode,
  onChangeMode,
  initialBalanceByMode,
  lang,
  onGoToCryptoSheet,
}: AnalyticsSheetProps) {
  const t = CRYPTO_LABELS[lang];

  const activeInitialBalance = initialBalanceByMode[excelMode];
  const stats = useMemo<CryptoAnalyticsStats>(
    () =>
      computeCryptoAnalytics(
        rowsByMode[excelMode],
        activeInitialBalance,
        {
          baseLabel: t.analyticsBaseLabel,
          openPartialLabel: t.analyticsOpenPartialLabel,
          sideLong: t.sideLong,
          sideShort: t.sideShort,
        },
        lang
      ),
    [rowsByMode, excelMode, activeInitialBalance, t, lang]
  );

  const sectionMeta = useMemo(() => {
    const map: Record<
      ExcelMode,
      { id: ExcelMode; label: string; icon: typeof Table2 }
    > = {
      live: { id: 'live', label: t.modeLive, icon: Table2 },
      backtest: { id: 'backtest', label: t.modeBacktest, icon: FlaskConical },
      forward: { id: 'forward', label: t.modeForward, icon: PlayCircle },
      prop: { id: 'prop', label: t.modeProp, icon: Award },
    };
    return map[excelMode];
  }, [excelMode, t]);

  const modeTabs = (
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
                · {rowsByMode[sec.id].length}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );

  const ActiveSectionIcon = sectionMeta.icon;
  const goToActiveLabel =
    lang === 'fa'
      ? `بازگشت به ${sectionMeta.label}`
      : `Go to ${sectionMeta.label}`;
  const sectionOverviewTitle =
    lang === 'fa'
      ? `تحلیل عملکرد ${sectionMeta.label}`
      : `${sectionMeta.label} Analytics`;

  const activeSectionSummary = (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xs font-semibold text-slate-600 dark:text-zinc-400">
          {sectionOverviewTitle}
        </h2>
        <button
          type="button"
          onClick={onGoToCryptoSheet}
          className="inline-flex items-center gap-1.5 px-3 py-1 text-[11px] font-semibold text-slate-700 dark:text-[#E6C884] bg-white dark:bg-[#17171B] border border-slate-200/90 dark:border-white/[0.08] hover:border-slate-300 dark:hover:border-white/[0.16] rounded-full transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <Coins className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>{goToActiveLabel}</span>
        </button>
      </div>

      <div className="rounded-2xl p-4 border bg-white dark:bg-[#16161C] border-amber-400/70 dark:border-[#E6C884]/45 shadow-xs dark:shadow-[0_8px_24px_rgba(0,0,0,0.32)] space-y-3">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-slate-100">
            <ActiveSectionIcon
              className="w-4 h-4 shrink-0 text-amber-600 dark:text-[#E6C884]"
              aria-hidden="true"
            />
            <span>{sectionMeta.label}</span>
          </span>
          <span className="px-2.5 py-0.5 text-[10px] font-semibold bg-slate-900 dark:bg-[#23232B] text-[#EBD090] dark:text-[#E6C884] rounded-full">
            {t.analyticsSelectedBadge}
          </span>
        </div>

        <div className="flex items-baseline justify-between gap-3">
          <span
            dir="ltr"
            className={`text-lg font-bold font-mono-num ${
              stats.totalNetPnl > 0
                ? 'text-emerald-700 dark:text-emerald-400'
                : stats.totalNetPnl < 0
                  ? 'text-rose-700 dark:text-rose-400'
                  : 'text-slate-800 dark:text-slate-200'
            }`}
          >
            {formatSignedUsd(stats.totalNetPnl)}
          </span>
          <span dir="ltr" className="text-xs font-mono-num text-slate-500 dark:text-zinc-400">
            {stats.returnOnAccountPct >= 0 ? '+' : ''}
            {stats.returnOnAccountPct.toFixed(1)}%
          </span>
        </div>

        <div className="grid grid-cols-2 gap-1.5 text-[11px]">
          <div className="rounded-xl border border-slate-200/80 dark:border-white/[0.07] bg-slate-50/75 dark:bg-[#101014] px-2.5 py-1.5 flex items-center justify-between gap-1.5">
            <span className="text-slate-500 dark:text-zinc-400 truncate">{t.capitalShort}</span>
            <span dir="ltr" className="font-mono-num font-semibold text-slate-700 dark:text-zinc-300 shrink-0">
              {formatUsd(activeInitialBalance)}
            </span>
          </div>
          <div className="rounded-xl border border-slate-200/80 dark:border-white/[0.07] bg-slate-50/75 dark:bg-[#101014] px-2.5 py-1.5 flex items-center justify-between gap-1.5">
            <span className="text-slate-500 dark:text-zinc-400 truncate">{t.balanceShort}</span>
            <span dir="ltr" className="font-mono-num font-semibold text-slate-900 dark:text-zinc-100 shrink-0">
              {formatUsd(stats.currentBalance)}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-1.5 text-[11px]">
          <div className="rounded-xl border border-slate-200/80 dark:border-white/[0.07] bg-slate-50/75 dark:bg-[#101014] px-2 py-1.5 flex items-center justify-between gap-1">
            <span className="text-slate-500 dark:text-zinc-400 truncate">{t.analyticsCount}</span>
            <span dir="ltr" className="font-mono-num font-semibold text-slate-900 dark:text-slate-100 shrink-0">
              {stats.totalTrades}
            </span>
          </div>
          <div className="rounded-xl border border-slate-200/80 dark:border-white/[0.07] bg-slate-50/75 dark:bg-[#101014] px-2 py-1.5 flex items-center justify-between gap-1">
            <span className="text-slate-500 dark:text-zinc-400 truncate">{t.analyticsWinRate}</span>
            <span dir="ltr" className="font-mono-num font-semibold text-slate-900 dark:text-slate-100 shrink-0">
              {stats.winRate.toFixed(0)}%
            </span>
          </div>
          <div className="rounded-xl border border-slate-200/80 dark:border-white/[0.07] bg-slate-50/75 dark:bg-[#101014] px-2 py-1.5 flex items-center justify-between gap-1">
            <span className="text-slate-500 dark:text-zinc-400 truncate">{t.analyticsPFShort}</span>
            <span dir="ltr" className="font-mono-num font-semibold text-slate-900 dark:text-slate-100 shrink-0">
              {stats.profitFactor !== null ? stats.profitFactor.toFixed(2) : '—'}
            </span>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <div
      dir={lang === 'fa' ? 'rtl' : 'ltr'}
      className="flex-1 flex flex-col min-h-0 bg-[#F8FAFC] dark:bg-[#000000]"
    >
      {modeTabs}
      <div className="flex-1 overflow-y-auto p-4 md:p-6 max-w-7xl mx-auto w-full space-y-5">
      {activeSectionSummary}
      {/* Outlined 6-card KPI grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {/* 1. Positions (#) */}
        <div className="rounded-2xl bg-white dark:bg-[#141418] border border-slate-200/90 dark:border-white/[0.08] p-4 space-y-2 shadow-xs dark:shadow-[0_6px_20px_rgba(0,0,0,0.28)]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {t.kpiPositions}
            </span>
            <span
              dir="ltr"
              className="text-xl font-bold font-mono-num text-slate-900 dark:text-slate-100"
            >
              {stats.totalTrades}
            </span>
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5 tabular-nums pt-1 border-t border-slate-100 dark:border-white/[0.06]">
            <span>
              {stats.wins} {t.analyticsWinsWord}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {stats.losses} {t.analyticsLossesWord}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {stats.openTrades} {t.analyticsOpenWord}
            </span>
          </div>
        </div>

        {/* 2. Win Rate & Profit Factor */}
        <div className="rounded-2xl bg-white dark:bg-[#141418] border border-slate-200/90 dark:border-white/[0.08] p-4 space-y-2 shadow-xs dark:shadow-[0_6px_20px_rgba(0,0,0,0.28)]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {t.kpiWinRate}
            </span>
            <span
              dir="ltr"
              className="text-xl font-bold font-mono-num text-slate-900 dark:text-slate-100"
            >
              {stats.winRate.toFixed(1)}%
            </span>
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center justify-between gap-1.5 tabular-nums pt-1 border-t border-slate-100 dark:border-white/[0.06]">
            <span>{t.analyticsProfitFactor}</span>
            <span dir="ltr" className="font-mono-num font-semibold text-slate-700 dark:text-slate-300">
              {stats.profitFactor !== null ? stats.profitFactor.toFixed(2) : '—'}
            </span>
          </div>
        </div>

        {/* 3. Margin / Fees */}
        <div className="rounded-2xl bg-white dark:bg-[#141418] border border-slate-200/90 dark:border-white/[0.08] p-4 space-y-2 shadow-xs dark:shadow-[0_6px_20px_rgba(0,0,0,0.28)]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {t.kpiMarginFees}
            </span>
            <span
              dir="ltr"
              className="text-xl font-bold font-mono-num text-slate-900 dark:text-slate-100"
            >
              {formatUsd(stats.totalMargin)}
            </span>
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center justify-between gap-1.5 tabular-nums pt-1 border-t border-slate-100 dark:border-white/[0.06]">
            <span>{t.analyticsTotalFees}</span>
            <span dir="ltr" className="font-mono-num font-semibold text-slate-700 dark:text-slate-300">
              {formatUsd(stats.totalFees)}
            </span>
          </div>
        </div>

        {/* 4. Net PnL */}
        <div className="rounded-2xl bg-white dark:bg-[#141418] border border-slate-200/90 dark:border-white/[0.08] p-4 space-y-2 shadow-xs dark:shadow-[0_6px_20px_rgba(0,0,0,0.28)]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {t.kpiNetPnl}
            </span>
            <span
              dir="ltr"
              className={`text-xl font-bold font-mono-num ${
                stats.totalNetPnl > 0
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : stats.totalNetPnl < 0
                    ? 'text-rose-700 dark:text-rose-400'
                    : 'text-slate-900 dark:text-slate-100'
              }`}
            >
              {formatSignedUsd(stats.totalNetPnl)}
            </span>
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center justify-between gap-1.5 tabular-nums pt-1 border-t border-slate-100 dark:border-white/[0.06]">
            <span>
              {stats.closedTrades} {t.analyticsCount}
            </span>
            <span
              dir="ltr"
              className={
                stats.returnOnAccountPct >= 0
                  ? 'text-emerald-700 dark:text-emerald-400 font-semibold font-mono-num'
                  : 'text-rose-700 dark:text-rose-400 font-semibold font-mono-num'
              }
            >
              {stats.returnOnAccountPct >= 0 ? '+' : ''}
              {stats.returnOnAccountPct.toFixed(2)}%
            </span>
          </div>
        </div>

        {/* 5. Account Balance */}
        <div className="rounded-2xl bg-white dark:bg-[#141418] border border-slate-200/90 dark:border-white/[0.08] p-4 space-y-2 shadow-xs dark:shadow-[0_6px_20px_rgba(0,0,0,0.28)]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {t.analyticsCurrentBalance}
            </span>
            <span
              dir="ltr"
              className="text-xl font-bold font-mono-num text-slate-900 dark:text-slate-100"
            >
              {formatUsd(stats.currentBalance)}
            </span>
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center justify-between gap-1.5 tabular-nums pt-1 border-t border-slate-100 dark:border-white/[0.06]">
            <span>{t.analyticsBaseLabel}</span>
            <span dir="ltr" className="font-mono-num font-semibold text-slate-700 dark:text-slate-300">
              {formatUsd(activeInitialBalance)}
            </span>
          </div>
        </div>

        {/* 6. Max Drawdown & Avg R:R */}
        <div className="rounded-2xl bg-white dark:bg-[#141418] border border-slate-200/90 dark:border-white/[0.08] p-4 space-y-2 shadow-xs dark:shadow-[0_6px_20px_rgba(0,0,0,0.28)]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {t.analyticsMaxDrawdown}
            </span>
            <span
              dir="ltr"
              className="text-xl font-bold font-mono-num text-rose-700 dark:text-rose-400"
            >
              -{stats.maxDrawdownPct.toFixed(2)}%
            </span>
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center justify-between gap-1.5 tabular-nums pt-1 border-t border-slate-100 dark:border-white/[0.06]">
            <span dir="ltr" className="font-mono-num">-{formatUsd(stats.maxDrawdownUsd)}</span>
            <span>
              {t.analyticsAvgRR}{' '}
              <span dir="ltr" className="font-mono-num font-semibold text-slate-700 dark:text-slate-300">
                {stats.avgPlannedRR !== null ? `1:${stats.avgPlannedRR.toFixed(2)}` : '—'}
              </span>
            </span>
          </div>
        </div>
      </div>

      {/* Equity Curve */}
      <EquityCurveCard
        key={excelMode}
        curve={stats.equityCurve}
        totalTrades={stats.totalTrades}
        totalNetPnl={stats.totalNetPnl}
        activeInitialBalance={activeInitialBalance}
        goToActiveLabel={goToActiveLabel}
        onGoToCryptoSheet={onGoToCryptoSheet}
        t={t}
      />

      {/* Breakdown tables */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-2xl overflow-hidden bg-white dark:bg-[#141418] border border-slate-200/90 dark:border-white/[0.08] shadow-xs dark:shadow-[0_8px_24px_rgba(0,0,0,0.32)]">
          <div className="px-4 py-3 border-b border-slate-200/80 dark:border-white/[0.06] text-sm font-semibold text-slate-900 dark:text-slate-100">
            {t.analyticsByCoin}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="bg-slate-50 dark:bg-[#101014] border-b border-slate-200/80 dark:border-white/[0.06] text-slate-600 dark:text-slate-400">
                  <th className="py-2.5 px-4 text-start font-medium">{t.analyticsCoin}</th>
                  <th className="py-2.5 px-3 text-end font-medium">{t.analyticsCount}</th>
                  <th className="py-2.5 px-3 text-end font-medium">{t.analyticsWinRate}</th>
                  <th className="py-2.5 px-4 text-end font-medium">{t.analyticsPnl}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/80 dark:divide-white/[0.06]">
                {stats.byCoin.length === 0 ? (
                  <tr>
                    <td
                      colSpan={4}
                      className="py-6 text-center text-slate-500 dark:text-slate-400"
                    >
                      {t.analyticsNoClosed}
                    </td>
                  </tr>
                ) : (
                  stats.byCoin.map((item) => (
                    <tr
                      key={item.name}
                      className="hover:bg-slate-50/70 dark:hover:bg-[#1A1A22]"
                    >
                      <td dir="ltr" className="py-2.5 px-4 font-mono-num font-medium text-start text-slate-900 dark:text-slate-100">
                        {item.name}
                      </td>
                      <td dir="ltr" className="py-2.5 px-3 text-end font-mono-num text-slate-600 dark:text-slate-400">
                        {item.count}
                      </td>
                      <td dir="ltr" className="py-2.5 px-3 text-end font-mono-num text-slate-600 dark:text-slate-400">
                        {item.winRate.toFixed(0)}%
                      </td>
                      <td
                        dir="ltr"
                        className={`py-2.5 px-4 text-end font-mono-num font-semibold ${
                          item.netPnl >= 0
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-rose-700 dark:text-rose-400'
                        }`}
                      >
                        {formatSignedUsd(item.netPnl)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="space-y-4">
          <div className="rounded-2xl overflow-hidden bg-white dark:bg-[#141418] border border-slate-200/90 dark:border-white/[0.08] shadow-xs dark:shadow-[0_8px_24px_rgba(0,0,0,0.32)]">
            <div className="px-4 py-3 border-b border-slate-200/80 dark:border-white/[0.06] text-sm font-semibold text-slate-900 dark:text-slate-100">
              {t.analyticsBySideExchange}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-50 dark:bg-[#101014] border-b border-slate-200/80 dark:border-white/[0.06] text-slate-600 dark:text-slate-400">
                    <th className="py-2.5 px-4 text-start font-medium">{t.analyticsCategory}</th>
                    <th className="py-2.5 px-3 text-end font-medium">{t.analyticsCount}</th>
                    <th className="py-2.5 px-3 text-end font-medium">{t.analyticsWinRate}</th>
                    <th className="py-2.5 px-4 text-end font-medium">{t.analyticsPnl}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/80 dark:divide-white/[0.06]">
                  {stats.bySide.length === 0 && stats.byExchange.length === 0 ? (
                    <tr>
                      <td
                        colSpan={4}
                        className="py-6 text-center text-slate-500 dark:text-slate-400"
                      >
                        {t.analyticsNoClosed}
                      </td>
                    </tr>
                  ) : (
                    [
                      ...stats.bySide.map((item) => ({ ...item, rowKey: `side-${item.name}` })),
                      ...stats.byExchange.map((item) => ({ ...item, rowKey: `ex-${item.name}` })),
                    ].map((item) => (
                      <tr
                        key={item.rowKey}
                        className="hover:bg-slate-50/70 dark:hover:bg-[#1A1A22]"
                      >
                        <td className="py-2.5 px-4 font-medium text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                          {item.name === t.sideLong && (
                            <ArrowUpRight className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                          )}
                          {item.name === t.sideShort && (
                            <ArrowDownRight className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" aria-hidden="true" />
                          )}
                          <span>{item.name}</span>
                        </td>
                        <td dir="ltr" className="py-2.5 px-3 text-end font-mono-num text-slate-600 dark:text-slate-400">
                          {item.count}
                        </td>
                        <td dir="ltr" className="py-2.5 px-3 text-end font-mono-num text-slate-600 dark:text-slate-400">
                          {item.winRate.toFixed(0)}%
                        </td>
                        <td
                          dir="ltr"
                          className={`py-2.5 px-4 text-end font-mono-num font-semibold ${
                            item.netPnl >= 0
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-rose-700 dark:text-rose-400'
                          }`}
                        >
                          {formatSignedUsd(item.netPnl)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="rounded-2xl bg-white dark:bg-[#141418] border border-slate-200/90 dark:border-white/[0.08] p-3 grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs shadow-xs dark:shadow-[0_8px_24px_rgba(0,0,0,0.32)]">
            <div className="rounded-xl border border-slate-200/80 dark:border-white/[0.07] bg-slate-50/75 dark:bg-[#101014] px-3 py-2 flex items-center justify-between gap-2">
              <span className="text-slate-600 dark:text-slate-400">{t.analyticsAvgWin}</span>
              <span dir="ltr" className="font-mono-num font-semibold text-emerald-700 dark:text-emerald-400">
                +{formatUsd(stats.avgWin)}
              </span>
            </div>
            <div className="rounded-xl border border-slate-200/80 dark:border-white/[0.07] bg-slate-50/75 dark:bg-[#101014] px-3 py-2 flex items-center justify-between gap-2">
              <span className="text-slate-600 dark:text-slate-400">{t.analyticsAvgLoss}</span>
              <span dir="ltr" className="font-mono-num font-semibold text-rose-700 dark:text-rose-400">
                -{formatUsd(stats.avgLoss)}
              </span>
            </div>
            <div className="rounded-xl border border-slate-200/80 dark:border-white/[0.07] bg-slate-50/75 dark:bg-[#101014] px-3 py-2 flex items-center justify-between gap-2">
              <span className="text-slate-600 dark:text-slate-400">{t.analyticsBestTrade}</span>
              <span className="font-mono-num text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                <span>{stats.bestTrade?.symbol ?? '—'}</span>
                <span dir="ltr" className="text-emerald-700 dark:text-emerald-400 font-semibold">
                  {stats.bestTrade ? formatSignedUsd(stats.bestTrade.pnl) : ''}
                </span>
              </span>
            </div>
            <div className="rounded-xl border border-slate-200/80 dark:border-white/[0.07] bg-slate-50/75 dark:bg-[#101014] px-3 py-2 flex items-center justify-between gap-2">
              <span className="text-slate-600 dark:text-slate-400">{t.analyticsWorstTrade}</span>
              <span className="font-mono-num text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                <span>{stats.worstTrade?.symbol ?? '—'}</span>
                <span dir="ltr" className="text-rose-700 dark:text-rose-400 font-semibold">
                  {stats.worstTrade ? formatSignedUsd(stats.worstTrade.pnl) : ''}
                </span>
              </span>
            </div>
            <div className="rounded-xl border border-slate-200/80 dark:border-white/[0.07] bg-slate-50/75 dark:bg-[#101014] px-3 py-2 flex items-center justify-between gap-2">
              <span className="text-slate-600 dark:text-slate-400">{t.analyticsTotalMargin}</span>
              <span dir="ltr" className="font-mono-num font-semibold text-slate-800 dark:text-slate-200">
                {formatUsd(stats.totalMargin)}
              </span>
            </div>
            <div className="rounded-xl border border-slate-200/80 dark:border-white/[0.07] bg-slate-50/75 dark:bg-[#101014] px-3 py-2 flex items-center justify-between gap-2">
              <span className="text-slate-600 dark:text-slate-400">{t.analyticsTotalFees}</span>
              <span dir="ltr" className="font-mono-num font-semibold text-slate-800 dark:text-slate-200">
                {formatUsd(stats.totalFees)}
              </span>
            </div>
          </div>
        </div>
      </div>
      </div>
    </div>
  );
}
