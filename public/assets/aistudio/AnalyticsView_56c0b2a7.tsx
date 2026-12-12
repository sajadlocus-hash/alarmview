import React, { useMemo, useState } from 'react';
import { ComputedTrade, DashboardStats } from '../types/trading';
import { formatCurrency, formatJalaliDate } from '../utils/calculations';
import { formatMistakeLabel, Lang, TEXT } from '../i18n/translations';

interface AnalyticsViewProps {
  trades: ComputedTrade[];
  stats: DashboardStats;
  useJalali: boolean;
  lang: Lang;
}

export const AnalyticsView: React.FC<AnalyticsViewProps> = ({ trades, stats, useJalali, lang }) => {
  const t = TEXT[lang];
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
  const [chartMode, setChartMode] = useState<'equity' | 'drawdown'>('equity');

  const points = useMemo(() => {
    const startPoint = {
      idx: 0,
      label: t.analytics.startLabel,
      symbol: t.analytics.initCapLabel,
      date: trades[0]?.date || '',
      equity: stats.initialCapital,
      netPnl: 0,
      drawdownPercent: 0,
    };
    const rest = trades.map((tr, i) => ({
      idx: i + 1,
      label: `#${i + 1}`,
      symbol: tr.symbol,
      date: tr.date,
      equity: tr.equityAfter,
      netPnl: tr.netPnl,
      drawdownPercent: tr.drawdownPercent,
    }));
    return [startPoint, ...rest];
  }, [trades, stats.initialCapital, t.analytics.startLabel, t.analytics.initCapLabel]);

  const svgWidth = 880;
  const svgHeight = 270;
  const padL = 68;
  const padR = 24;
  const padT = 20;
  const padB = 34;
  const plotW = svgWidth - padL - padR;
  const plotH = svgHeight - padT - padB;

  const { minVal, maxVal, pathD, areaD, coords } = useMemo(() => {
    if (points.length === 0) {
      return { minVal: 0, maxVal: 100, pathD: '', areaD: '', coords: [] };
    }
    const vals = points.map((p) => (chartMode === 'equity' ? p.equity : -p.drawdownPercent));
    let min = Math.min(...vals);
    let max = Math.max(...vals);
    if (chartMode === 'drawdown') {
      max = 0;
      min = Math.min(min, -1);
    } else if (min === max) {
      min = min * 0.98;
      max = max * 1.02;
    } else {
      const padding = (max - min) * 0.12;
      min -= padding;
      max += padding;
    }

    const mapped = points.map((p, i) => {
      const x =
        points.length === 1
          ? padL + plotW / 2
          : padL + (i / (points.length - 1)) * plotW;
      const val = chartMode === 'equity' ? p.equity : -p.drawdownPercent;
      const y = padT + (1 - (val - min) / (max - min)) * plotH;
      return { ...p, x, y, val };
    });

    const line = mapped
      .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`)
      .join(' ');
    const baseY = chartMode === 'equity' ? padT + plotH : padT;
    const area =
      mapped.length > 0
        ? `${line} L ${mapped[mapped.length - 1].x.toFixed(1)} ${baseY} L ${mapped[0].x.toFixed(1)} ${baseY} Z`
        : '';

    return { minVal: min, maxVal: max, pathD: line, areaD: area, coords: mapped };
  }, [points, chartMode, plotW, plotH]);

  const activePoint =
    hoverIndex !== null && coords[hoverIndex] ? coords[hoverIndex] : coords[coords.length - 1];

  const yTicks = useMemo(() => {
    const steps = 4;
    const arr = [];
    for (let i = 0; i <= steps; i++) {
      const ratio = i / steps;
      const val = maxVal - ratio * (maxVal - minVal);
      const y = padT + ratio * plotH;
      arr.push({ val, y });
    }
    return arr;
  }, [minVal, maxVal, plotH]);

  const maxAbsSymbolPnl = Math.max(1, ...stats.bySymbol.map((s) => Math.abs(s.netPnl)));

  return (
    <div className="space-y-6">
      {/* Equity & Drawdown Chart */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5">
        <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {chartMode === 'equity' ? t.analytics.equityCurve : t.analytics.drawdownCurve}
            </h2>
            {activePoint && (
              <div className="flex flex-wrap items-center gap-3 mt-1 text-xs text-slate-500 dark:text-slate-400">
                <span className="font-semibold text-slate-800 dark:text-slate-200">
                  {activePoint.symbol} ({activePoint.label})
                </span>
                {activePoint.date && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-num">
                      {useJalali ? formatJalaliDate(activePoint.date) : activePoint.date}
                    </span>
                  </>
                )}
                <span aria-hidden="true">·</span>
                <span className="font-mono-num text-slate-700 dark:text-slate-300" dir="ltr">
                  Equity: {formatCurrency(activePoint.equity)}
                </span>
                {activePoint.idx > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span
                      className={`font-mono-num font-semibold ${
                        activePoint.netPnl >= 0
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-rose-600 dark:text-rose-400'
                      }`}
                      dir="ltr"
                    >
                      {formatCurrency(activePoint.netPnl, true)}
                    </span>
                  </>
                )}
              </div>
            )}
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-md">
            <button
              type="button"
              onClick={() => setChartMode('equity')}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                chartMode === 'equity'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {t.analytics.equityBtn}
            </button>
            <button
              type="button"
              onClick={() => setChartMode('drawdown')}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                chartMode === 'drawdown'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {t.analytics.ddBtn}
            </button>
          </div>
        </div>

        <div className="w-full overflow-x-auto" dir="ltr">
          <svg viewBox={`0 0 ${svgWidth} ${svgHeight}`} className="w-full min-w-[600px] h-64 select-none">
            <defs>
              <linearGradient id="equityGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#0284c7" stopOpacity="0.22" />
                <stop offset="100%" stopColor="#0284c7" stopOpacity="0.01" />
              </linearGradient>
              <linearGradient id="ddGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#dc2626" stopOpacity="0.03" />
                <stop offset="100%" stopColor="#dc2626" stopOpacity="0.24" />
              </linearGradient>
            </defs>

            {yTicks.map((tk, i) => (
              <g key={i}>
                <line
                  x1={padL}
                  y1={tk.y}
                  x2={svgWidth - padR}
                  y2={tk.y}
                  stroke="currentColor"
                  className="text-slate-200 dark:text-slate-800"
                  strokeDasharray="3 3"
                />
                <text
                  x={padL - 8}
                  y={tk.y + 4}
                  textAnchor="end"
                  className="fill-slate-400 text-[10px] font-mono-num"
                >
                  {chartMode === 'equity'
                    ? `$${Math.round(tk.val).toLocaleString('en-US')}`
                    : `${tk.val.toFixed(1)}%`}
                </text>
              </g>
            ))}

            {chartMode === 'equity' && stats.initialCapital >= minVal && stats.initialCapital <= maxVal && (
              <line
                x1={padL}
                y1={padT + (1 - (stats.initialCapital - minVal) / (maxVal - minVal)) * plotH}
                x2={svgWidth - padR}
                y2={padT + (1 - (stats.initialCapital - minVal) / (maxVal - minVal)) * plotH}
                stroke="#94a3b8"
                strokeWidth="1"
                strokeDasharray="4 4"
              />
            )}

            {areaD && <path d={areaD} fill={chartMode === 'equity' ? 'url(#equityGrad)' : 'url(#ddGrad)'} />}
            {pathD && (
              <path
                d={pathD}
                fill="none"
                stroke={chartMode === 'equity' ? '#0284c7' : '#dc2626'}
                strokeWidth="2.25"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}

            {activePoint && (
              <line
                x1={activePoint.x}
                y1={padT}
                x2={activePoint.x}
                y2={padT + plotH}
                stroke="currentColor"
                className="text-slate-300 dark:text-slate-700"
                strokeWidth="1"
              />
            )}

            {coords.map((pt, i) => {
              const isHovered = activePoint?.idx === pt.idx;
              return (
                <g key={pt.idx}>
                  <circle
                    cx={pt.x}
                    cy={pt.y}
                    r={isHovered ? 5 : 3}
                    fill={
                      chartMode === 'drawdown'
                        ? '#dc2626'
                        : pt.netPnl > 0
                        ? '#16a34a'
                        : pt.netPnl < 0
                        ? '#dc2626'
                        : '#0284c7'
                    }
                    stroke="#ffffff"
                    strokeWidth="1.5"
                  />
                  <rect
                    x={pt.x - plotW / Math.max(coords.length * 2, 4)}
                    y={padT}
                    width={plotW / Math.max(coords.length, 2)}
                    height={plotH}
                    fill="transparent"
                    className="cursor-crosshair"
                    onMouseEnter={() => setHoverIndex(i)}
                    onMouseLeave={() => setHoverIndex(null)}
                  />
                </g>
              );
            })}
          </svg>
        </div>
      </div>

      {/* Two-Column Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              {t.analytics.bySymbol}
            </h3>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              {t.analytics.symbolsCount(stats.bySymbol.length)}
            </span>
          </div>

          {stats.bySymbol.length === 0 ? (
            <p className="text-xs text-slate-500 py-8 text-center">{t.analytics.noData}</p>
          ) : (
            <div className="space-y-3">
              {stats.bySymbol.map((item) => {
                const widthPct = Math.max(4, (Math.abs(item.netPnl) / maxAbsSymbolPnl) * 100);
                const isPos = item.netPnl >= 0;
                return (
                  <div key={item.label} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <div className="flex items-center gap-2">
                        <span className="font-mono-num font-bold text-slate-800 dark:text-slate-200">
                          {item.label}
                        </span>
                        <span className="text-slate-400">·</span>
                        <span className="text-slate-500 dark:text-slate-400">
                          {t.analytics.tradesWinRate(item.trades, item.winRate)}
                        </span>
                      </div>
                      <span
                        dir="ltr"
                        className={`font-mono-num font-semibold ${
                          isPos
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-rose-700 dark:text-rose-400'
                        }`}
                      >
                        {formatCurrency(item.netPnl, true)}
                      </span>
                    </div>
                    <div className="w-full h-2 bg-slate-100 dark:bg-slate-800 rounded overflow-hidden">
                      <div
                        className={`h-full rounded ${isPos ? 'bg-emerald-500' : 'bg-rose-500'}`}
                        style={{ width: `${widthPct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              {t.analytics.bySetup}
            </h3>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              {t.analytics.sortedByPnl}
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs text-start border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                  <th className="py-2 font-medium">{t.analytics.setupCol}</th>
                  <th className="py-2 font-medium text-center">{t.analytics.countCol}</th>
                  <th className="py-2 font-medium text-center">{t.analytics.wrCol}</th>
                  <th className="py-2 font-medium text-end">{t.analytics.avgRCol}</th>
                  <th className="py-2 font-medium text-end">{t.analytics.netPnlCol}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {stats.bySetup.map((st) => {
                  const setupLabel =
                    st.label === 'بدون ستاپ'
                      ? t.analytics.noSetupFallback
                      : st.label === 'نامشخص'
                      ? t.analytics.unspecifiedFallback
                      : st.label;
                  return (
                  <tr key={st.label} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="py-2.5 font-medium text-slate-800 dark:text-slate-200">{setupLabel}</td>
                    <td className="py-2.5 text-center font-mono-num text-slate-600 dark:text-slate-400">
                      {st.trades}
                    </td>
                    <td className="py-2.5 text-center font-mono-num text-slate-700 dark:text-slate-300">
                      {st.winRate}%
                    </td>
                    <td
                      dir="ltr"
                      className={`py-2.5 text-end font-mono-num ${
                        st.avgR >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {st.avgR > 0 ? `+${st.avgR}R` : `${st.avgR}R`}
                    </td>
                    <td
                      dir="ltr"
                      className={`py-2.5 text-end font-mono-num font-semibold ${
                        st.netPnl >= 0
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-rose-700 dark:text-rose-400'
                      }`}
                    >
                      {formatCurrency(st.netPnl, true)}
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Three-Column Audit */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5">
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 mb-3">
            {t.analytics.longVsShort}
          </h3>
          <div className="space-y-3">
            {stats.byDirection.map((d) => {
              const displayLabel = d.label.includes('لانگ') ? t.analytics.longLabel : t.analytics.shortLabel;
              return (
                <div
                  key={d.label}
                  className="flex items-center justify-between py-2 border-b last:border-b-0 border-slate-100 dark:border-slate-800 text-xs"
                >
                  <div>
                    <div className="font-semibold text-slate-800 dark:text-slate-200">{displayLabel}</div>
                    <div className="text-slate-500 dark:text-slate-400 mt-0.5">
                      {t.analytics.tradesWinRate(d.trades, d.winRate)}
                    </div>
                  </div>
                  <div
                    dir="ltr"
                    className={`font-mono-num font-bold ${
                      d.netPnl >= 0
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-rose-700 dark:text-rose-400'
                    }`}
                  >
                    {formatCurrency(d.netPnl, true)}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5">
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 mb-3">
            {t.analytics.byTimeframe}
          </h3>
          <div className="space-y-2.5">
            {stats.byTimeframe.map((s) => (
              <div
                key={s.label}
                className="flex items-center justify-between py-1.5 border-b last:border-b-0 border-slate-100 dark:border-slate-800 text-xs"
              >
                <div>
                  <span className="font-mono-num font-semibold text-slate-800 dark:text-slate-200">{s.label}</span>
                  <span className="text-slate-400 mx-1.5">·</span>
                  <span className="text-slate-500 dark:text-slate-400">
                    {t.analytics.tradesWinRate(s.trades, s.winRate)}
                  </span>
                </div>
                <span
                  dir="ltr"
                  className={`font-mono-num font-semibold ${
                    s.netPnl >= 0
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-rose-700 dark:text-rose-400'
                  }`}
                >
                  {formatCurrency(s.netPnl, true)}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5">
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 mb-3">
            {t.analytics.mistakeCost}
          </h3>
          {stats.byMistake.length === 0 ? (
            <p className="text-xs text-emerald-700 dark:text-emerald-400 py-4">
              {t.analytics.noMistakes}
            </p>
          ) : (
            <div className="space-y-2.5">
              {stats.byMistake.map((m) => (
                <div
                  key={m.label}
                  className="flex items-center justify-between py-1.5 border-b last:border-b-0 border-slate-100 dark:border-slate-800 text-xs"
                >
                  <div>
                    <div className="font-medium text-amber-700 dark:text-amber-400">
                      {formatMistakeLabel(m.label, lang)}
                    </div>
                    <div className="text-slate-500 dark:text-slate-400">
                      {t.analytics.repeats(m.trades)}
                    </div>
                  </div>
                  <span
                    dir="ltr"
                    className={`font-mono-num font-semibold ${
                      m.netPnl >= 0
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-rose-700 dark:text-rose-400'
                    }`}
                  >
                    {formatCurrency(m.netPnl, true)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
