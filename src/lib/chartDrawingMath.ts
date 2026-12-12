import type {
  CandleBar,
  ChartDrawingPoint,
  ChartInterval,
} from '../../shared/types';
import { getIntervalSeconds } from './format';

export interface ScreenPoint {
  x: number;
  y: number;
}

export const FIB_LEVELS: Array<{
  ratio: number;
  label: string;
  color: string;
}> = [
  { ratio: 0, label: '0', color: '#787B86' },
  { ratio: 0.236, label: '0.236', color: '#F43F5E' },
  { ratio: 0.382, label: '0.382', color: '#F59E0B' },
  { ratio: 0.5, label: '0.5', color: '#10B981' },
  { ratio: 0.618, label: '0.618', color: '#2962FF' },
  { ratio: 0.786, label: '0.786', color: '#06B6D4' },
  { ratio: 1, label: '1', color: '#787B86' },
];

export const DRAWING_COLORS = [
  '#2962FF',
  '#F59E0B',
  '#089981',
  '#F23645',
  '#A855F7',
  '#94A3B8',
] as const;

function getApproxBarStepSec(
  bars: CandleBar[],
  interval: ChartInterval,
): number {
  if (bars.length >= 2) {
    const diffs: number[] = [];
    const start = Math.max(1, bars.length - 8);
    for (let i = start; i < bars.length; i += 1) {
      const d = bars[i].time - bars[i - 1].time;
      if (d > 0) diffs.push(d);
    }
    if (diffs.length > 0) {
      diffs.sort((a, b) => a - b);
      return diffs[Math.floor(diffs.length / 2)];
    }
  }
  return getIntervalSeconds(interval);
}

/**
 * Convert a Unix timestamp (seconds) into a fractional bar logical index so
 * drawings align cleanly across pan, zoom, future offset, and multi-timeframe views.
 */
export function timeToLogicalIndex(
  bars: CandleBar[],
  timeSec: number,
  interval: ChartInterval,
): number | null {
  if (bars.length === 0 || !Number.isFinite(timeSec)) return null;
  const stepSec = getApproxBarStepSec(bars, interval);
  if (timeSec <= bars[0].time) {
    return (timeSec - bars[0].time) / stepSec;
  }
  const lastIdx = bars.length - 1;
  if (timeSec >= bars[lastIdx].time) {
    return lastIdx + (timeSec - bars[lastIdx].time) / stepSec;
  }

  let lo = 0;
  let hi = lastIdx;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const tMid = bars[mid].time;
    if (tMid === timeSec) return mid;
    if (tMid < timeSec) lo = mid + 1;
    else hi = mid - 1;
  }
  const leftIdx = Math.max(0, hi);
  const rightIdx = Math.min(lastIdx, lo);
  const leftTime = bars[leftIdx].time;
  const rightTime = bars[rightIdx].time;
  const span = rightTime - leftTime;
  if (span <= 0) return leftIdx;
  return leftIdx + (timeSec - leftTime) / span;
}

/**
 * Convert a fractional logical bar index back to a Unix timestamp in seconds.
 */
export function logicalIndexToTime(
  bars: CandleBar[],
  logical: number,
  interval: ChartInterval,
): number | null {
  if (bars.length === 0 || !Number.isFinite(logical)) return null;
  const stepSec = getApproxBarStepSec(bars, interval);
  if (logical <= 0) {
    return Math.round(bars[0].time + logical * stepSec);
  }
  const lastIdx = bars.length - 1;
  if (logical >= lastIdx) {
    return Math.round(bars[lastIdx].time + (logical - lastIdx) * stepSec);
  }
  const leftIdx = Math.floor(logical);
  const rightIdx = Math.min(lastIdx, leftIdx + 1);
  const frac = logical - leftIdx;
  return Math.round(
    bars[leftIdx].time + (bars[rightIdx].time - bars[leftIdx].time) * frac,
  );
}

/**
 * Snap cursor coordinates to nearest candle timestamp & closest OHLC value (Magnet mode).
 */
export function snapToCandleOhlc(
  bars: CandleBar[],
  rawTime: number,
  rawPrice: number,
  interval: ChartInterval,
): ChartDrawingPoint {
  if (bars.length === 0) {
    return { time: rawTime, price: rawPrice };
  }
  const logical = timeToLogicalIndex(bars, rawTime, interval);
  if (logical === null) {
    return { time: rawTime, price: rawPrice };
  }
  const nearestIdx = Math.max(
    0,
    Math.min(bars.length - 1, Math.round(logical)),
  );
  const bar = bars[nearestIdx];
  // Only snap time onto candle if within 2 bars of real data
  if (Math.abs(logical - nearestIdx) > 2) {
    return { time: rawTime, price: rawPrice };
  }
  const candidates = [bar.high, bar.low, bar.open, bar.close];
  let bestPrice = candidates[0];
  let bestDist = Math.abs(Math.log(bestPrice) - Math.log(Math.max(1e-12, rawPrice)));
  for (let i = 1; i < candidates.length; i += 1) {
    const c = candidates[i];
    const dist = Math.abs(Math.log(c) - Math.log(Math.max(1e-12, rawPrice)));
    if (dist < bestDist) {
      bestDist = dist;
      bestPrice = c;
    }
  }
  return {
    time: bar.time,
    price: bestPrice,
  };
}

/**
 * Clip a 2-point line, ray, or extended line cleanly inside a [0..width] x [0..height] box.
 */
export function clipLineToBox(
  p1: ScreenPoint,
  p2: ScreenPoint,
  width: number,
  height: number,
  mode: 'segment' | 'ray' | 'extended',
): [ScreenPoint, ScreenPoint] | null {
  if (mode === 'segment') {
    return [p1, p2];
  }
  const dx = p2.x - p1.x;
  const dy = p2.y - p1.y;
  const len = Math.hypot(dx, dy);
  if (len < 0.5) return [p1, p2];

  const diag = Math.hypot(width, height) + 200;
  const ux = dx / len;
  const uy = dy / len;

  const start: ScreenPoint =
    mode === 'extended'
      ? { x: p1.x - ux * diag, y: p1.y - uy * diag }
      : p1;
  const end: ScreenPoint = { x: p1.x + ux * diag, y: p1.y + uy * diag };
  return [start, end];
}

/**
 * Given base edge (p1->p2) and offset anchor p3, return shifted parallel rail + polygon.
 */
export function buildParallelChannel(
  p1: ScreenPoint,
  p2: ScreenPoint,
  p3: ScreenPoint,
): {
  base: [ScreenPoint, ScreenPoint];
  parallel: [ScreenPoint, ScreenPoint];
  mid: [ScreenPoint, ScreenPoint];
  polygon: string;
} {
  // Perpendicular offset from base line through p3 (projected onto normal)
  const dx = p2.x - p1.x;
  const dy = p2.y - p1.y;
  const lenSq = dx * dx + dy * dy;
  let offX = 0;
  let offY = p3.y - p1.y;
  if (lenSq > 1e-6) {
    const t = ((p3.x - p1.x) * dx + (p3.y - p1.y) * dy) / lenSq;
    const projX = p1.x + t * dx;
    const projY = p1.y + t * dy;
    offX = p3.x - projX;
    offY = p3.y - projY;
  }
  const q1 = { x: p1.x + offX, y: p1.y + offY };
  const q2 = { x: p2.x + offX, y: p2.y + offY };
  const m1 = { x: (p1.x + q1.x) / 2, y: (p1.y + q1.y) / 2 };
  const m2 = { x: (p2.x + q2.x) / 2, y: (p2.y + q2.y) / 2 };
  const polygon = `${p1.x.toFixed(1)},${p1.y.toFixed(1)} ${p2.x.toFixed(1)},${p2.y.toFixed(1)} ${q2.x.toFixed(1)},${q2.y.toFixed(1)} ${q1.x.toFixed(1)},${q1.y.toFixed(1)}`;
  return {
    base: [p1, p2],
    parallel: [q1, q2],
    mid: [m1, m2],
    polygon,
  };
}
