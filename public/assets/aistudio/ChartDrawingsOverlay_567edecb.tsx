import React from 'react';
import type { ISeriesApi } from 'lightweight-charts';
import type { Lang } from '../i18n/translations';
import { FIB_LEVELS } from '../utils/indicators';

export interface ChartDrawingPoint {
  time: number;
  price: number;
}

export type SavedChartDrawing =
  | { id: string; kind: 'line'; p1: ChartDrawingPoint; p2: ChartDrawingPoint }
  | { id: string; kind: 'ruler'; p1: ChartDrawingPoint; p2: ChartDrawingPoint }
  | { id: string; kind: 'rect'; p1: ChartDrawingPoint; p2: ChartDrawingPoint }
  | { id: string; kind: 'fib'; p1: ChartDrawingPoint; p2: ChartDrawingPoint }
  | { id: string; kind: 'hline'; price: number };

interface ChartDrawingsOverlayProps {
  lang: Lang;
  series: ISeriesApi<'Candlestick'> | null;
  timeToX: (unixTime: number) => number | null;
  chartWidth: number;
  chartHeight: number;
  rightGutterPx?: number;
  barIntervalSec: number;
  drawings: SavedChartDrawing[];
  activeTool: string;
  pendingPoint: ChartDrawingPoint | null;
  hoverPoint: ChartDrawingPoint | null;
  formatPrice: (price: number) => string;
  onDeleteDrawing: (id: string) => void;
  extraSvg?: React.ReactNode;
}

export const ChartDrawingsOverlay: React.FC<ChartDrawingsOverlayProps> = ({
  lang,
  series,
  timeToX,
  chartWidth,
  chartHeight,
  rightGutterPx = 80,
  barIntervalSec,
  drawings,
  activeTool,
  pendingPoint,
  hoverPoint,
  formatPrice,
  onDeleteDrawing,
  extraSvg,
}) => {
  const plotRight = Math.max(160, chartWidth - rightGutterPx);

  const coordOf = (pt: ChartDrawingPoint): { x: number; y: number } | null => {
    if (!series) return null;
    const x = timeToX(pt.time);
    const y = series.priceToCoordinate(pt.price);
    if (x === null || y === null || !Number.isFinite(x) || !Number.isFinite(y)) return null;
    return { x, y };
  };

  const twoPointItems: Array<{
    id: string;
    kind: 'line' | 'ruler' | 'rect' | 'fib';
    p1: ChartDrawingPoint;
    p2: ChartDrawingPoint;
    preview?: boolean;
  }> = [];

  for (const d of drawings) {
    if (d.kind !== 'hline') {
      twoPointItems.push({ id: d.id, kind: d.kind, p1: d.p1, p2: d.p2 });
    }
  }
  if (
    (activeTool === 'line' ||
      activeTool === 'ruler' ||
      activeTool === 'rect' ||
      activeTool === 'fib') &&
    pendingPoint &&
    hoverPoint
  ) {
    twoPointItems.push({
      id: `preview-${activeTool}`,
      kind: activeTool,
      p1: pendingPoint,
      p2: hoverPoint,
      preview: true,
    });
  }

  return (
    <>
      <svg
        className="pointer-events-none absolute inset-0 z-10"
        width={chartWidth}
        height={chartHeight}
      >
        {/* Horizontal Lines */}
        {drawings
          .filter((d): d is Extract<SavedChartDrawing, { kind: 'hline' }> => d.kind === 'hline')
          .map((d) => {
            const y = series?.priceToCoordinate(d.price);
            if (y === null || y === undefined || !Number.isFinite(y)) return null;
            return (
              <g key={d.id}>
                <line
                  x1={0}
                  y1={y}
                  x2={plotRight}
                  y2={y}
                  stroke="#38bdf8"
                  strokeWidth={1.5}
                  strokeDasharray="5,4"
                />
                <rect x={4} y={y - 10} width={88} height={18} rx={3} fill="#0284c7" />
                <text x={10} y={y + 3} fill="#ffffff" fontSize={10} fontWeight="700">
                  ${formatPrice(d.price)}
                </text>
              </g>
            );
          })}

        {/* Trendlines */}
        {twoPointItems
          .filter((it) => it.kind === 'line')
          .map((it) => {
            const c1 = coordOf(it.p1);
            const c2 = coordOf(it.p2);
            if (!c1 || !c2) return null;
            return (
              <g key={it.id}>
                <line
                  x1={c1.x}
                  y1={c1.y}
                  x2={c2.x}
                  y2={c2.y}
                  stroke="#f59e0b"
                  strokeWidth={it.preview ? 1.6 : 2}
                  strokeDasharray={it.preview ? '4,3' : undefined}
                />
                <circle cx={c1.x} cy={c1.y} r={3.5} fill="#f59e0b" />
                <circle cx={c2.x} cy={c2.y} r={3.5} fill="#f59e0b" />
              </g>
            );
          })}

        {/* Supply/Demand Zone Rectangles */}
        {twoPointItems
          .filter((it) => it.kind === 'rect')
          .map((it) => {
            const c1 = coordOf(it.p1);
            const c2 = coordOf(it.p2);
            if (!c1 || !c2) return null;
            const rx = Math.min(c1.x, c2.x);
            const ry = Math.min(c1.y, c2.y);
            const rw = Math.max(4, Math.abs(c2.x - c1.x));
            const rh = Math.max(4, Math.abs(c2.y - c1.y));
            return (
              <g key={it.id}>
                <rect
                  x={rx}
                  y={ry}
                  width={rw}
                  height={rh}
                  fill="#0ea5e9"
                  fillOpacity={0.14}
                  stroke="#38bdf8"
                  strokeWidth={1.5}
                  strokeDasharray={it.preview ? '4,3' : undefined}
                />
                <circle cx={c1.x} cy={c1.y} r={3} fill="#38bdf8" />
                <circle cx={c2.x} cy={c2.y} r={3} fill="#38bdf8" />
              </g>
            );
          })}

        {/* Fibonacci Retracements */}
        {twoPointItems
          .filter((it) => it.kind === 'fib')
          .map((it) => {
            if (!series) return null;
            const c1 = coordOf(it.p1);
            const c2 = coordOf(it.p2);
            if (!c1 || !c2) return null;
            const leftX = Math.min(c1.x, c2.x);
            const rightX = Math.max(leftX + 90, Math.max(c1.x, c2.x));
            const priceDiff = it.p2.price - it.p1.price;

            return (
              <g key={it.id}>
                <line
                  x1={c1.x}
                  y1={c1.y}
                  x2={c2.x}
                  y2={c2.y}
                  stroke="#94a3b8"
                  strokeWidth={1}
                  strokeDasharray="3,3"
                />
                {FIB_LEVELS.map((lvl, idx) => {
                  const lvlPrice = it.p2.price - priceDiff * lvl.ratio;
                  const y = series.priceToCoordinate(lvlPrice);
                  if (y === null || !Number.isFinite(y)) return null;
                  const prevLvl = idx > 0 ? FIB_LEVELS[idx - 1] : null;
                  const prevY = prevLvl
                    ? series.priceToCoordinate(it.p2.price - priceDiff * prevLvl.ratio)
                    : null;

                  return (
                    <React.Fragment key={`${it.id}-${lvl.ratio}`}>
                      {prevY !== null && Number.isFinite(prevY) && (
                        <rect
                          x={leftX}
                          y={Math.min(y, prevY)}
                          width={Math.min(plotRight - leftX, rightX - leftX)}
                          height={Math.max(1, Math.abs(y - prevY))}
                          fill={lvl.color}
                          fillOpacity={0.07}
                        />
                      )}
                      <line
                        x1={leftX}
                        y1={y}
                        x2={Math.min(plotRight, rightX)}
                        y2={y}
                        stroke={lvl.color}
                        strokeWidth={lvl.ratio === 0.5 || lvl.ratio === 0.618 ? 1.6 : 1.1}
                        strokeDasharray={it.preview ? '3,3' : undefined}
                      />
                      <text
                        x={leftX + 4}
                        y={y - 3}
                        fill={lvl.color}
                        fontSize={10}
                        fontWeight="700"
                      >
                        {lvl.ratio} (${formatPrice(lvlPrice)})
                      </text>
                    </React.Fragment>
                  );
                })}
              </g>
            );
          })}

        {/* Rulers */}
        {twoPointItems
          .filter((it) => it.kind === 'ruler')
          .map((it) => {
            const c1 = coordOf(it.p1);
            const c2 = coordOf(it.p2);
            if (!c1 || !c2) return null;
            const rx = Math.min(c1.x, c2.x);
            const ry = Math.min(c1.y, c2.y);
            const rw = Math.max(2, Math.abs(c2.x - c1.x));
            const rh = Math.max(2, Math.abs(c2.y - c1.y));
            const diff = it.p2.price - it.p1.price;
            const pct = it.p1.price > 0 ? (diff / it.p1.price) * 100 : 0;
            const bars = Math.max(
              0,
              Math.round(Math.abs(it.p2.time - it.p1.time) / Math.max(1, barIntervalSec))
            );
            const up = diff >= 0;
            const col = up ? '#10b981' : '#f43f5e';
            const label = `${up ? '+' : '-'}$${formatPrice(Math.abs(diff))} (${pct >= 0 ? '+' : ''}${pct.toFixed(2)}%) · ${bars}b`;
            return (
              <g key={it.id}>
                <rect
                  x={rx}
                  y={ry}
                  width={rw}
                  height={rh}
                  fill={col}
                  fillOpacity={0.14}
                  stroke={col}
                  strokeWidth={1.2}
                  strokeDasharray={it.preview ? '4,3' : undefined}
                />
                <rect
                  x={rx + rw / 2 - 96}
                  y={ry + rh / 2 - 11}
                  width={192}
                  height={22}
                  rx={4}
                  fill="#141414"
                  stroke={col}
                  strokeWidth={1}
                />
                <text
                  x={rx + rw / 2}
                  y={ry + rh / 2 + 4}
                  textAnchor="middle"
                  fill="#f8fafc"
                  fontSize={10.5}
                  fontWeight="700"
                >
                  {label}
                </text>
              </g>
            );
          })}

        {extraSvg}
      </svg>

      {/* Individual Delete Buttons for Saved Drawings */}
      <div
        className="pointer-events-none absolute inset-0 z-20 overflow-hidden"
        style={{ right: `${rightGutterPx}px` }}
      >
        {drawings.map((d) => {
          if (d.kind === 'hline') {
            const y = series?.priceToCoordinate(d.price);
            if (y === null || y === undefined || !Number.isFinite(y)) return null;
            return (
              <button
                key={`del-${d.id}`}
                type="button"
                title={lang === 'fa' ? 'حذف خط افقی' : 'Delete horizontal line'}
                onClick={(e) => {
                  e.stopPropagation();
                  onDeleteDrawing(d.id);
                }}
                style={{ top: `${y - 10}px`, left: '94px' }}
                className="pointer-events-auto absolute h-[18px] px-1.5 rounded-sm bg-sky-700/90 hover:bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center shadow"
              >
                ×
              </button>
            );
          }

          const c1 = coordOf(d.p1);
          const c2 = coordOf(d.p2);
          if (!c1 || !c2) return null;

          if (d.kind === 'line') {
            const mx = (c1.x + c2.x) / 2;
            const my = (c1.y + c2.y) / 2;
            return (
              <button
                key={`del-${d.id}`}
                type="button"
                title={lang === 'fa' ? 'حذف خط روند' : 'Delete trendline'}
                onClick={(e) => {
                  e.stopPropagation();
                  onDeleteDrawing(d.id);
                }}
                style={{ top: `${my - 9}px`, left: `${mx - 9}px` }}
                className="pointer-events-auto absolute w-[18px] h-[18px] rounded-sm bg-amber-600/90 hover:bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center shadow opacity-80 hover:opacity-100"
              >
                ×
              </button>
            );
          }

          if (d.kind === 'rect') {
            const rx = Math.max(c1.x, c2.x);
            const ry = Math.min(c1.y, c2.y);
            return (
              <button
                key={`del-${d.id}`}
                type="button"
                title={lang === 'fa' ? 'حذف باکس' : 'Delete zone box'}
                onClick={(e) => {
                  e.stopPropagation();
                  onDeleteDrawing(d.id);
                }}
                style={{ top: `${ry - 9}px`, left: `${rx - 9}px` }}
                className="pointer-events-auto absolute w-[18px] h-[18px] rounded-sm bg-sky-700/90 hover:bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center shadow opacity-85 hover:opacity-100"
              >
                ×
              </button>
            );
          }

          if (d.kind === 'fib') {
            const leftX = Math.min(c1.x, c2.x);
            const topY = Math.min(c1.y, c2.y);
            return (
              <button
                key={`del-${d.id}`}
                type="button"
                title={lang === 'fa' ? 'حذف فیبوناچی' : 'Delete Fibonacci'}
                onClick={(e) => {
                  e.stopPropagation();
                  onDeleteDrawing(d.id);
                }}
                style={{ top: `${topY - 12}px`, left: `${Math.max(4, leftX - 20)}px` }}
                className="pointer-events-auto absolute w-[18px] h-[18px] rounded-sm bg-zinc-800/90 hover:bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center shadow"
              >
                ×
              </button>
            );
          }

          // ruler
          const rx = Math.min(c1.x, c2.x);
          const ry = Math.min(c1.y, c2.y);
          const rw = Math.max(2, Math.abs(c2.x - c1.x));
          const rh = Math.max(2, Math.abs(c2.y - c1.y));
          return (
            <button
              key={`del-${d.id}`}
              type="button"
              title={lang === 'fa' ? 'حذف خط‌کش' : 'Delete ruler'}
              onClick={(e) => {
                e.stopPropagation();
                onDeleteDrawing(d.id);
              }}
              style={{ top: `${ry + rh / 2 - 11}px`, left: `${rx + rw / 2 + 98}px` }}
              className="pointer-events-auto absolute w-[18px] h-[22px] rounded-sm bg-zinc-800/90 hover:bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center shadow"
            >
              ×
            </button>
          );
        })}
      </div>
    </>
  );
};
