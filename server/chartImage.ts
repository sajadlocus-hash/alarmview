import fs from 'node:fs';
import path from 'node:path';
import { Resvg } from '@resvg/resvg-js';
import sharp from 'sharp';
import {
  computeRsiSeries,
  computeSmaSeries,
} from '../shared/indicators.ts';
import type {
  AppTheme,
  CandleBar,
  ChartInterval,
  MarketTicker,
  PriceAlarm,
} from '../shared/types.ts';
import {
  type CoinIconAsset,
  getCoinIconAsset,
  getKlines,
  getLiveTickers,
} from './market.ts';
import { getPreferences } from './store.ts';

const CANONICAL_TIMEFRAMES: ChartInterval[] = [
  '1m',
  '5m',
  '15m',
  '30m',
  '1h',
  '4h',
  '1d',
  '1w',
  '1M',
];
export const DEFAULT_ALERT_TIMEFRAMES: ChartInterval[] = [
  '15m',
  '1h',
  '4h',
  '1d',
];

const BUNDLED_FONT_NAMES = [
  'JetBrainsMono-Regular.ttf',
  'JetBrainsMono-Medium.ttf',
  'JetBrainsMono-SemiBold.ttf',
  'JetBrainsMono-Bold.ttf',
  'DejaVuSans.ttf',
  'DejaVuSans-Bold.ttf',
];

function resolveBundledFontFiles(): string[] {
  const candidateDirs = [
    path.resolve(import.meta.dirname ?? process.cwd(), 'fonts'),
    path.resolve(process.cwd(), 'server', 'fonts'),
    path.resolve(process.cwd(), 'fonts'),
  ];

  for (const dir of candidateDirs) {
    if (!fs.existsSync(dir)) continue;
    const matched = BUNDLED_FONT_NAMES.map((name) => path.join(dir, name)).filter(
      (filePath) => fs.existsSync(filePath),
    );
    if (matched.length > 0) {
      return matched;
    }
  }
  return [];
}

const FONT_FILES = resolveBundledFontFiles();
const FONT_FAMILY_STACK = 'JetBrains Mono, DejaVu Sans, sans-serif';
const UI_FONT_FAMILY_STACK = 'DejaVu Sans, JetBrains Mono, sans-serif';

function buildResvgOptions(width: number) {
  return {
    fitTo: { mode: 'width' as const, value: width },
    font: {
      fontFiles: FONT_FILES,
      loadSystemFonts: FONT_FILES.length === 0,
      defaultFontFamily: 'JetBrains Mono',
      monospaceFamily: 'JetBrains Mono',
      sansSerifFamily: 'DejaVu Sans',
    },
  };
}

export function normalizeChartTimeframes(
  input?: ChartInterval[],
  fallback: ChartInterval[] = DEFAULT_ALERT_TIMEFRAMES,
): ChartInterval[] {
  if (!Array.isArray(input) || input.length === 0) return [...fallback];
  const validSet = new Set<ChartInterval>(CANONICAL_TIMEFRAMES);
  const picked = new Set<ChartInterval>();
  for (const tf of input) {
    if (validSet.has(tf)) picked.add(tf);
  }
  const ordered = CANONICAL_TIMEFRAMES.filter((tf) => picked.has(tf));
  return ordered.length > 0 ? ordered : [...fallback];
}

function escapeXml(text: string | number | undefined | null): string {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function formatChartPrice(price: number): string {
  if (!Number.isFinite(price)) return '0';
  if (price >= 1000) return price.toFixed(2);
  if (price >= 1) return price.toFixed(4);
  if (price >= 0.01) return price.toFixed(5);
  return price.toFixed(8).replace(/0+$/, '').replace(/\.$/, '');
}

export function formatBaseVolume(vol: number): string {
  if (!Number.isFinite(vol) || vol <= 0) return '0';
  if (vol >= 1_000_000_000) return `${(vol / 1_000_000_000).toFixed(2)}B`;
  if (vol >= 1_000_000) return `${(vol / 1_000_000).toFixed(2)}M`;
  if (vol >= 1_000) return `${(vol / 1_000).toFixed(2)}K`;
  if (vol >= 1) return vol.toFixed(1);
  return vol.toFixed(3);
}

export function getIntervalSeconds(interval: ChartInterval): number {
  switch (interval) {
    case '1m':
      return 60;
    case '5m':
      return 5 * 60;
    case '15m':
      return 15 * 60;
    case '30m':
      return 30 * 60;
    case '1h':
      return 60 * 60;
    case '4h':
      return 4 * 60 * 60;
    case '1d':
      return 24 * 60 * 60;
    case '1w':
      return 7 * 24 * 60 * 60;
    case '1M':
      return 30 * 24 * 60 * 60;
  }
}

export function getTimeframeBadgeLabel(interval: ChartInterval): string {
  switch (interval) {
    case '1m':
      return '1m';
    case '5m':
      return '5m';
    case '15m':
      return '15m';
    case '30m':
      return '30m';
    case '1h':
      return '1H';
    case '4h':
      return '4H';
    case '1d':
      return '1D';
    case '1w':
      return '1W';
    case '1M':
      return '1M';
  }
}

function getCandleCountdownText(
  interval: ChartInterval,
  lastBarTimeSec?: number,
  nowMs = Date.now(),
): string {
  const nowSec = Math.floor(nowMs / 1000);
  let remaining: number;

  if (interval === '1M') {
    const refDate =
      lastBarTimeSec &&
      Number.isFinite(lastBarTimeSec) &&
      lastBarTimeSec <= nowSec
        ? new Date(lastBarTimeSec * 1000)
        : new Date(nowMs);
    let nextMonthSec = Math.floor(
      Date.UTC(refDate.getUTCFullYear(), refDate.getUTCMonth() + 1, 1) / 1000,
    );
    if (nextMonthSec <= nowSec) {
      const nowD = new Date(nowMs);
      nextMonthSec = Math.floor(
        Date.UTC(nowD.getUTCFullYear(), nowD.getUTCMonth() + 1, 1) / 1000,
      );
    }
    remaining = nextMonthSec - nowSec;
  } else {
    const step = getIntervalSeconds(interval);
    if (
      lastBarTimeSec &&
      Number.isFinite(lastBarTimeSec) &&
      lastBarTimeSec <= nowSec &&
      nowSec - lastBarTimeSec < step
    ) {
      remaining = lastBarTimeSec + step - nowSec;
    } else if (interval === '1w') {
      const mondayEpochOffset = 4 * 24 * 60 * 60;
      remaining = step - ((nowSec - mondayEpochOffset) % step);
    } else {
      remaining = step - (nowSec % step);
    }
  }

  const s = Math.max(0, Math.floor(remaining));
  const days = Math.floor(s / 86400);
  if (days >= 1) {
    const remHrs = Math.floor((s % 86400) / 3600);
    return `${days}d ${String(remHrs).padStart(2, '0')}h`;
  }
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  const mm = String(mins).padStart(2, '0');
  const ss = String(secs).padStart(2, '0');
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${mm}:${ss}`;
  }
  return `${mm}:${ss}`;
}

function formatDistancePct(target: number, current: number): string {
  if (!Number.isFinite(target) || !Number.isFinite(current) || current <= 0) {
    return '';
  }
  const pct = ((target - current) / current) * 100;
  const sign = pct >= 0 ? '+' : '';
  return `${sign}${pct.toFixed(2)}%`;
}

interface ChartPalette {
  bg: string;
  headerBg: string;
  subHeaderBg: string;
  pillBg: string;
  border: string;
  divider: string;
  gridLine: string;
  tickLine: string;
  titleText: string;
  priceText: string;
  mutedText: string;
  axisText: string;
  brandText: string;
  tagBg: string;
  tagText: string;
  pinnedText: string;
  prevBg: string;
  prevText: string;
}

function buildPalette(theme: AppTheme): ChartPalette {
  const isLight = theme === 'light';
  return {
    bg: isLight ? '#FFFFFF' : '#000000',
    headerBg: isLight ? '#F8FAFC' : '#080A0F',
    subHeaderBg: isLight ? '#F1F5F9' : '#06080C',
    pillBg: isLight ? '#E2E8F0' : '#121621',
    border: isLight ? '#E2E8F0' : '#1B202C',
    divider: isLight ? '#E2E8F0' : '#181D27',
    gridLine: isLight ? '#F1F5F9' : '#0F131B',
    tickLine: isLight ? '#CBD5E1' : '#262C3B',
    titleText: isLight ? '#09090B' : '#FFFFFF',
    priceText: isLight ? '#0F172A' : '#F4F4F5',
    mutedText: isLight ? '#64748B' : '#7E889B',
    axisText: isLight ? '#475569' : '#9CA3AF',
    brandText: isLight ? '#2563EB' : '#60A5FA',
    tagBg: isLight ? '#FFFFFF' : '#090B10',
    tagText: isLight ? '#0F172A' : '#F4F4F5',
    pinnedText: isLight ? '#09090B' : '#FAFAFA',
    prevBg: isLight ? '#F1F5F9' : '#11151E',
    prevText: isLight ? '#475569' : '#9CA3AF',
  };
}

function resolveOverlapY(
  items: Array<{ id: string; rawY: number; halfH: number }>,
  gap: number,
  minBound: number,
  maxBound: number,
): Map<string, number> {
  const sorted = [...items].sort((a, b) => a.rawY - b.rawY);
  const result = new Map<string, number>();
  let prevBottom = minBound - gap;
  for (const item of sorted) {
    const minCenter = prevBottom + gap + item.halfH;
    const placed = Math.max(item.rawY, minCenter);
    result.set(item.id, placed);
    prevBottom = placed + item.halfH;
  }
  let nextTop = maxBound + gap;
  for (let i = sorted.length - 1; i >= 0; i--) {
    const item = sorted[i];
    const cur = result.get(item.id) ?? maxBound - item.halfH;
    const maxCenter = nextTop - gap - item.halfH;
    const clamped = Math.max(
      minBound + item.halfH,
      Math.min(cur, maxCenter),
    );
    result.set(item.id, clamped);
    nextTop = clamped - item.halfH;
  }
  return result;
}

function renderPaneContent(params: {
  paneId: string;
  x: number;
  y: number;
  width: number;
  height: number;
  hasSubHeader: boolean;
  showOhlcBar?: boolean;
  interval: ChartInterval;
  bars: CandleBar[];
  sma7Values?: Array<number | null>;
  rsiValues?: Array<number | null>;
  showSma7?: boolean;
  showRsi?: boolean;
  baseAsset: string;
  currentPrice: number;
  visibleAlarms: PriceAlarm[];
  highlightAlarmId?: string;
  showTriggerMarker?: boolean;
  isCandleClose?: boolean;
  closedCandleTimeSec?: number;
  previousPrice?: number;
  palette: ChartPalette;
  compact: boolean;
}): string {
  const {
    paneId,
    x,
    y,
    width,
    height,
    hasSubHeader,
    showOhlcBar,
    interval,
    bars,
    sma7Values,
    rsiValues,
    showSma7,
    showRsi,
    baseAsset,
    currentPrice,
    visibleAlarms,
    highlightAlarmId,
    showTriggerMarker,
    isCandleClose,
    closedCandleTimeSec,
    previousPrice,
    palette,
    compact,
  } = params;

  if (bars.length === 0) {
    return `<g><rect x="${x}" y="${y}" width="${width}" height="${height}" fill="${palette.bg}" stroke="${palette.border}" stroke-width="1" /><text x="${x + width / 2}" y="${y + height / 2}" text-anchor="middle" fill="${palette.mutedText}" font-family="${FONT_FAMILY_STACK}" font-size="13">${escapeXml(getTimeframeBadgeLabel(interval))} unavailable</text></g>`;
  }

  const lastBar = bars[bars.length - 1];
  const isLastCandleBull = lastBar.close >= lastBar.open;
  const latestVol = Number.isFinite(lastBar.volume) ? lastBar.volume : 0;
  const countdownText = getCandleCountdownText(interval, lastBar.time);
  const hasSma7 = Boolean(showSma7 && sma7Values && sma7Values.some((v) => v !== null));
  const hasRsi = Boolean(showRsi && rsiValues && rsiValues.some((v) => v !== null));

  const subHeaderH = hasSubHeader ? 34 : 0;
  const padLeft = compact ? 12 : 20;
  const axisWidth = compact ? 108 : 138;
  const padTopExtra = compact
    ? hasSma7
      ? 34
      : 22
    : showOhlcBar
      ? hasSma7
        ? 64
        : 46
      : 32;
  const padBottom = compact ? 28 : 42;

  const plotX = x + padLeft;
  const plotRight = x + width - axisWidth;
  const plotWidth = Math.max(80, plotRight - plotX);

  const candleTop = y + subHeaderH + padTopExtra;
  const totalPlotH = Math.max(
    hasRsi ? 210 : 124,
    y + height - padBottom - candleTop,
  );
  const candleHeight = Math.round(
    totalPlotH * (hasRsi ? (compact ? 0.46 : 0.49) : 0.72),
  );
  const candleBottom = candleTop + candleHeight;
  const dividerY = candleBottom + (compact ? 6 : 10);

  let volTop: number;
  let volBottom: number;
  let volHeight: number;
  let rsiDividerY = 0;
  let rsiTop = 0;
  let rsiBottom = 0;
  let rsiHeight = 0;

  if (hasRsi) {
    const rsiBandTotal = Math.max(
      compact ? 66 : 112,
      Math.round(totalPlotH * (compact ? 0.25 : 0.24)),
    );
    rsiDividerY = y + height - padBottom - rsiBandTotal;
    volTop = dividerY + (compact ? 20 : 25);
    volBottom = Math.max(volTop + (compact ? 32 : 76), rsiDividerY - (compact ? 6 : 8));
    if (volBottom > rsiDividerY - (compact ? 4 : 6)) {
      volBottom = rsiDividerY - (compact ? 4 : 6);
    }
    volHeight = Math.max(24, volBottom - volTop);
    rsiTop = rsiDividerY + (compact ? 17 : 22);
    rsiBottom = y + height - padBottom - (compact ? 5 : 7);
    rsiHeight = Math.max(40, rsiBottom - rsiTop);
  } else {
    volTop = dividerY + (compact ? 20 : 25);
    volBottom = y + height - padBottom - 3;
    volHeight = Math.max(30, volBottom - volTop);
  }

  let candleMin = Infinity;
  let candleMax = -Infinity;
  let maxVol = 0;

  for (let i = 0; i < bars.length; i++) {
    const b = bars[i];
    if (b.low < candleMin) candleMin = b.low;
    if (b.high > candleMax) candleMax = b.high;
    if (b.volume > maxVol) maxVol = b.volume;
    if (hasSma7 && sma7Values) {
      const smaVal = sma7Values[i];
      if (smaVal !== null && Number.isFinite(smaVal)) {
        if (smaVal < candleMin) candleMin = smaVal;
        if (smaVal > candleMax) candleMax = smaVal;
      }
    }
  }

  if (currentPrice < candleMin) candleMin = currentPrice;
  if (currentPrice > candleMax) candleMax = currentPrice;

  const safeLog = (p: number): number => Math.log(Math.max(1e-12, p));
  const candleMinLog = safeLog(candleMin);
  const candleMaxLog = safeLog(candleMax);
  const baseLogSpan =
    candleMaxLog - candleMinLog > 1e-6
      ? candleMaxLog - candleMinLog
      : 0.02;

  let minPrice = Math.max(1e-12, candleMin);
  let maxPrice = Math.max(minPrice * 1.0001, candleMax);

  const sortedForScale = [...visibleAlarms].sort((a, b) => {
    if (a.id === highlightAlarmId) return -1;
    if (b.id === highlightAlarmId) return 1;
    const distA =
      a.targetPrice > candleMax
        ? safeLog(a.targetPrice) - candleMaxLog
        : a.targetPrice < candleMin
          ? candleMinLog - safeLog(a.targetPrice)
          : 0;
    const distB =
      b.targetPrice > candleMax
        ? safeLog(b.targetPrice) - candleMaxLog
        : b.targetPrice < candleMin
          ? candleMinLog - safeLog(b.targetPrice)
          : 0;
    return distA - distB;
  });

  const minCandleOccupancy = compact ? 0.24 : 0.22;
  for (const a of sortedForScale) {
    if (!(a.targetPrice > 0)) continue;
    const nextMin = Math.min(minPrice, a.targetPrice);
    const nextMax = Math.max(maxPrice, a.targetPrice);
    const nextLogSpan = safeLog(nextMax) - safeLog(nextMin);
    const isHighlight = a.id === highlightAlarmId;
    const occupancyLimit = isHighlight ? 0.16 : minCandleOccupancy;
    if (nextLogSpan <= 1e-9 || baseLogSpan / nextLogSpan >= occupancyLimit) {
      minPrice = nextMin;
      maxPrice = nextMax;
    }
  }

  if (previousPrice && Number.isFinite(previousPrice) && previousPrice > 0) {
    const nextMin = Math.min(minPrice, previousPrice);
    const nextMax = Math.max(maxPrice, previousPrice);
    const nextLogSpan = safeLog(nextMax) - safeLog(nextMin);
    if (nextLogSpan <= 1e-9 || baseLogSpan / nextLogSpan >= minCandleOccupancy) {
      minPrice = nextMin;
      maxPrice = nextMax;
    }
  }

  // Logarithmic + Automatic price scaling (matching TradingView LOG + AUTO)
  const rawMinLog = safeLog(minPrice);
  const rawMaxLog = safeLog(maxPrice);
  const rawLogSpan = rawMaxLog - rawMinLog;
  const logSpan = rawLogSpan > 1e-6 ? rawLogSpan : 0.04;
  const paddedMinLog = rawMinLog - logSpan * 0.12;
  const paddedMaxLog = rawMaxLog + logSpan * 0.12;
  const paddedMin = Math.exp(paddedMinLog);
  const paddedMax = Math.exp(paddedMaxLog);
  const totalLogSpan = Math.max(1e-9, paddedMaxLog - paddedMinLog);

  const priceToY = (p: number): number =>
    candleTop + ((paddedMaxLog - safeLog(p)) / totalLogSpan) * candleHeight;

  const inRangeAlarms = visibleAlarms.filter(
    (a) => a.targetPrice >= paddedMin && a.targetPrice <= paddedMax,
  );
  const aboveRangeAlarms = visibleAlarms
    .filter((a) => a.targetPrice > paddedMax)
    .sort((a, b) => a.targetPrice - b.targetPrice);
  const belowRangeAlarms = visibleAlarms
    .filter((a) => a.targetPrice < paddedMin)
    .sort((a, b) => b.targetPrice - a.targetPrice);

  const badgeW = axisWidth - 10;
  const currHalfH = compact ? 15.5 : 19;
  const alarmHalfH = compact ? 10 : 12;

  const rightBadgeY = resolveOverlapY(
    [
      { id: '__current__', rawY: priceToY(currentPrice), halfH: currHalfH },
      ...inRangeAlarms.map((a) => ({
        id: a.id,
        rawY: priceToY(a.targetPrice),
        halfH: alarmHalfH,
      })),
    ],
    3,
    candleTop + 4,
    candleBottom - 4,
  );

  const leftTagY = resolveOverlapY(
    inRangeAlarms.map((a) => ({
      id: a.id,
      rawY: priceToY(a.targetPrice),
      halfH: compact ? 10 : 11,
    })),
    4,
    candleTop + 6,
    candleBottom - 6,
  );

  // Collect all occupied Y ranges on the right axis so static ticks never collide with colored badges
  const occupiedRightIntervals: Array<[number, number]> = [];
  const currBadgeCenter = rightBadgeY.get('__current__') ?? priceToY(currentPrice);
  occupiedRightIntervals.push([
    currBadgeCenter - currHalfH - 4,
    currBadgeCenter + currHalfH + 4,
  ]);
  for (const alarm of inRangeAlarms) {
    const c = rightBadgeY.get(alarm.id) ?? priceToY(alarm.targetPrice);
    occupiedRightIntervals.push([c - alarmHalfH - 3, c + alarmHalfH + 3]);
  }
  const isTickClearOfBadges = (ty: number): boolean =>
    occupiedRightIntervals.every(([top, bot]) => ty < top || ty > bot);

  const parts: string[] = [];
  const clipId = `clip-${paneId}`;

  parts.push(
    `<defs>` +
      `<clipPath id="${clipId}"><rect x="${x}" y="${y}" width="${width}" height="${height}" /></clipPath>` +
    `</defs>`,
    `<g clip-path="url(#${clipId})">`,
    `<rect x="${x}" y="${y}" width="${width}" height="${height}" fill="${palette.bg}" />`,
  );

  // Panel sub-header (used in multi-timeframe layout)
  const isClosedSnapshot = Boolean(
    isCandleClose && closedCandleTimeSec !== undefined,
  );
  if (hasSubHeader) {
    const tfBadgeColor = showTriggerMarker ? '#F59E0B' : '#2962FF';
    const tfLabel = getTimeframeBadgeLabel(interval);
    parts.push(
      `<rect x="${x}" y="${y}" width="${width}" height="${subHeaderH}" fill="${palette.subHeaderBg}" />`,
      `<line x1="${x}" y1="${y + subHeaderH}" x2="${x + width}" y2="${y + subHeaderH}" stroke="${palette.border}" stroke-width="1" />`,
      `<rect x="${x + 10}" y="${y + 6}" width="42" height="22" rx="4" fill="${tfBadgeColor}" />`,
      `<text x="${x + 31}" y="${y + 21}" text-anchor="middle" fill="#FFFFFF" font-family="${FONT_FAMILY_STACK}" font-size="11.5" font-weight="700">${escapeXml(tfLabel)}</text>`,
      ...(isClosedSnapshot
        ? [
            `<text x="${x + 62}" y="${y + 21}" fill="${palette.mutedText}" font-family="${FONT_FAMILY_STACK}" font-size="11">VOL <tspan fill="${isLastCandleBull ? '#089981' : '#F23645'}" font-weight="600">${escapeXml(formatBaseVolume(latestVol))}</tspan></text>`,
          ]
        : [
            `<text x="${x + 62}" y="${y + 21}" fill="${palette.mutedText}" font-family="${FONT_FAMILY_STACK}" font-size="11">CLOSE <tspan fill="${palette.priceText}" font-weight="600">${escapeXml(countdownText)}</tspan></text>`,
            `<text x="${x + 178}" y="${y + 21}" fill="${palette.mutedText}" font-family="${FONT_FAMILY_STACK}" font-size="11">VOL <tspan fill="${isLastCandleBull ? '#089981' : '#F23645'}" font-weight="600">${escapeXml(formatBaseVolume(latestVol))}</tspan></text>`,
          ]),
      `<text x="${x + width - 12}" y="${y + 21}" text-anchor="end" fill="${isLastCandleBull ? '#089981' : '#F23645'}" font-family="${FONT_FAMILY_STACK}" font-size="12" font-weight="700">$${escapeXml(formatChartPrice(lastBar.close))}</text>`,
    );
  }

  // OHLC bar for single-pane full chart
  if (showOhlcBar && !hasSubHeader) {
    const oStr = formatChartPrice(lastBar.open);
    const hStr = formatChartPrice(lastBar.high);
    const lStr = formatChartPrice(lastBar.low);
    const cStr = formatChartPrice(lastBar.close);
    const vStr = formatBaseVolume(latestVol);
    const chgPct =
      lastBar.open > 0
        ? ((lastBar.close - lastBar.open) / lastBar.open) * 100
        : 0;
    const chgStr = `${chgPct >= 0 ? '+' : ''}${chgPct.toFixed(2)}%`;
    const ohlcContent = `O ${oStr}   H ${hStr}   L ${lStr}   C ${cStr} (${chgStr})   Vol ${vStr}`;
    const pillW = Math.min(plotWidth - 20, Math.max(360, ohlcContent.length * 7.2 + 28));
    parts.push(
      `<rect x="${plotX}" y="${y + 8}" width="${pillW.toFixed(0)}" height="24" rx="5" fill="${palette.subHeaderBg}" stroke="${palette.border}" stroke-width="1" />`,
      `<text x="${plotX + 10}" y="${y + 24}" fill="${palette.mutedText}" font-family="${FONT_FAMILY_STACK}" font-size="11">` +
        `O <tspan fill="${palette.priceText}" font-weight="600">${escapeXml(oStr)}</tspan>  ` +
        `H <tspan fill="#089981" font-weight="600">${escapeXml(hStr)}</tspan>  ` +
        `L <tspan fill="#F23645" font-weight="600">${escapeXml(lStr)}</tspan>  ` +
        `C <tspan fill="${isLastCandleBull ? '#089981' : '#F23645'}" font-weight="700">${escapeXml(cStr)} (${escapeXml(chgStr)})</tspan>  ` +
        `Vol <tspan fill="#38BDF8" font-weight="600">${escapeXml(vStr)}</tspan>` +
        `</text>`,
    );
  }

  // Subtle logarithmic horizontal gridlines + right-axis price ticks (skipping labels behind badges)
  const gridRows = compact ? 4 : 5;
  for (let i = 0; i <= gridRows; i++) {
    const ratio = i / gridRows;
    const ty = candleTop + ratio * candleHeight;
    const pVal = Math.exp(paddedMaxLog - ratio * totalLogSpan);
    parts.push(
      `<line x1="${x}" y1="${ty.toFixed(1)}" x2="${plotRight}" y2="${ty.toFixed(1)}" stroke="${palette.gridLine}" stroke-width="1" stroke-dasharray="2 4" />`,
    );
    if (isTickClearOfBadges(ty)) {
      parts.push(
        `<line x1="${plotRight}" y1="${ty.toFixed(1)}" x2="${plotRight + 5}" y2="${ty.toFixed(1)}" stroke="${palette.tickLine}" stroke-width="1" />`,
        `<text x="${plotRight + 9}" y="${(ty + 4).toFixed(1)}" fill="${palette.axisText}" font-family="${FONT_FAMILY_STACK}" font-size="${compact ? 10 : 11.5}">${escapeXml(formatChartPrice(pVal))}</text>`,
      );
    }
  }

  // Bottom time ticks + vertical faint gridlines + right-offset forward space
  const futureBars = Math.max(
    compact ? 5 : 7,
    Math.min(16, Math.round(bars.length * 0.09)),
  );
  const totalSlots = bars.length + futureBars;
  const stepX = plotWidth / totalSlots;
  const candleW = Math.max(
    compact ? 2.2 : 2.6,
    Math.min(compact ? 13 : 14, stepX * 0.68),
  );
  const intervalSec = getIntervalSeconds(interval);
  const timeStride = Math.max(
    2,
    Math.round(totalSlots / (compact ? 5.5 : 9)),
  );
  for (let i = 0; i < totalSlots; i += timeStride) {
    const tx = plotX + i * stepX + stepX / 2;
    if (tx < plotX + 26 || tx > plotRight - 28) continue;
    const tickTimeSec =
      i < bars.length
        ? bars[i].time
        : lastBar.time + (i - (bars.length - 1)) * intervalSec;
    const d = new Date(tickTimeSec * 1000);
    const label =
      interval === '1M'
        ? `${String(d.getUTCFullYear()).slice(-2)}/${d.getUTCMonth() + 1}`
        : interval === '1d' || interval === '1w'
          ? `${d.getUTCMonth() + 1}/${d.getUTCDate()}`
          : `${d.getUTCDate()} ${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
    parts.push(
      `<line x1="${tx.toFixed(1)}" y1="${y + subHeaderH}" x2="${tx.toFixed(1)}" y2="${y + height - padBottom}" stroke="${palette.gridLine}" stroke-width="1" stroke-dasharray="2 4" />`,
      `<line x1="${tx.toFixed(1)}" y1="${y + height - padBottom}" x2="${tx.toFixed(1)}" y2="${y + height - padBottom + 4}" stroke="${palette.tickLine}" stroke-width="1" />`,
      `<text x="${tx.toFixed(1)}" y="${y + height - (compact ? 9 : 14)}" text-anchor="middle" fill="${palette.mutedText}" font-family="${FONT_FAMILY_STACK}" font-size="${compact ? 9.5 : 11}">${escapeXml(label)}</text>`,
    );
  }

  // Highlight closed candle when a candle-close alarm fires
  if (isCandleClose && closedCandleTimeSec) {
    const closedIdx = bars.findIndex((b) => b.time === closedCandleTimeSec);
    if (closedIdx >= 0) {
      const closedBar = bars[closedIdx];
      const closedCx = plotX + closedIdx * stepX + stepX / 2;
      const closedColor = closedBar.close >= closedBar.open ? '#089981' : '#F23645';
      parts.push(
        `<rect x="${(closedCx - candleW * 0.9).toFixed(1)}" y="${candleTop}" width="${(candleW * 1.8).toFixed(1)}" height="${candleHeight}" fill="${closedBar.close >= closedBar.open ? 'rgba(8,153,129,0.10)' : 'rgba(242,54,69,0.10)'}" />`,
        `<line x1="${closedCx.toFixed(1)}" y1="${candleTop}" x2="${closedCx.toFixed(1)}" y2="${candleBottom}" stroke="${closedColor}" stroke-width="1.1" stroke-dasharray="3 3" opacity="0.85" />`,
      );
    }
  }

  // Structural borders drawn over gridlines
  parts.push(
    `<line x1="${x}" y1="${dividerY}" x2="${x + width}" y2="${dividerY}" stroke="${palette.divider}" stroke-width="1" />`,
    `<line x1="${plotRight}" y1="${y + subHeaderH}" x2="${plotRight}" y2="${y + height}" stroke="${palette.border}" stroke-width="1" />`,
    `<line x1="${x}" y1="${y + height - padBottom}" x2="${plotRight}" y2="${y + height - padBottom}" stroke="${palette.border}" stroke-width="1" />`,
  );

  // Volume sub-chart (with clean dedicated top label gutter so tallest bar never overlaps text)
  const volLabelText = `VOL (${baseAsset}) ${formatBaseVolume(latestVol)}`;
  const volBadgeW = Math.min(plotWidth - 20, Math.max(compact ? 116 : 138, volLabelText.length * (compact ? 6.2 : 6.9) + 16));
  parts.push(
    `<rect x="${plotX}" y="${dividerY + (compact ? 2 : 3)}" width="${volBadgeW.toFixed(0)}" height="${compact ? 14 : 17}" rx="3" fill="${palette.subHeaderBg}" stroke="${palette.border}" stroke-width="0.8" />`,
    `<text x="${plotX + 6}" y="${dividerY + (compact ? 12.5 : 15)}" fill="${palette.mutedText}" font-family="${FONT_FAMILY_STACK}" font-size="${compact ? 9.5 : 10.5}" font-weight="600">VOL (${escapeXml(baseAsset)}) <tspan fill="${isLastCandleBull ? '#089981' : '#F23645'}" font-weight="700">${escapeXml(formatBaseVolume(latestVol))}</tspan></text>`,
    `<line x1="${x}" y1="${volBottom.toFixed(1)}" x2="${plotRight}" y2="${volBottom.toFixed(1)}" stroke="${palette.divider}" stroke-width="0.8" opacity="0.7" />`,
  );

  if (maxVol > 0) {
    const usableVolH = Math.max(18, volHeight - 2);
    const positiveVols = bars
      .map((b) => b.volume)
      .filter((v) => Number.isFinite(v) && v > 0)
      .sort((a, b) => a - b);
    const p95Vol =
      positiveVols.length > 0
        ? positiveVols[Math.min(positiveVols.length - 1, Math.floor(positiveVols.length * 0.95))]
        : maxVol;
    // Prevent one extreme outlier volume spike from crushing all other volume bars flat
    const effectiveMaxVol =
      p95Vol > 0 && maxVol > p95Vol * 2.4 ? p95Vol * 2.4 : maxVol;

    parts.push(
      `<text x="${plotRight + 9}" y="${(volTop + 7).toFixed(1)}" fill="${palette.mutedText}" font-family="${FONT_FAMILY_STACK}" font-size="${compact ? 9.5 : 10.5}">${escapeXml(formatBaseVolume(maxVol))}</text>`,
    );
    for (let i = 0; i < bars.length; i++) {
      const b = bars[i];
      const bx = plotX + i * stepX + (stepX - candleW) / 2;
      const ratio = Math.max(0, Math.min(1, b.volume / effectiveMaxVol));
      const vh = Math.max(2.5, Math.min(usableVolH, ratio * usableVolH));
      const vy = volBottom - vh;
      const isLast = i === bars.length - 1;
      const isSpike = b.volume > effectiveMaxVol;
      const alpha = isLast || isSpike ? '0.96' : '0.78';
      const fill =
        b.close >= b.open
          ? `rgba(8,153,129,${alpha})`
          : `rgba(242,54,69,${alpha})`;
      parts.push(
        `<rect x="${bx.toFixed(1)}" y="${vy.toFixed(1)}" width="${candleW.toFixed(1)}" height="${vh.toFixed(1)}" fill="${fill}" rx="0.6" />`,
      );
    }
  }

  // Candlesticks
  for (let i = 0; i < bars.length; i++) {
    const b = bars[i];
    const cx = plotX + i * stepX + stepX / 2;
    const yHigh = priceToY(b.high);
    const yLow = priceToY(b.low);
    const yOpen = priceToY(b.open);
    const yClose = priceToY(b.close);
    const color = b.close >= b.open ? '#089981' : '#F23645';
    const bodyTop = Math.min(yOpen, yClose);
    const bodyH = Math.max(1.8, Math.abs(yOpen - yClose));

    parts.push(
      `<line x1="${cx.toFixed(1)}" y1="${yHigh.toFixed(1)}" x2="${cx.toFixed(1)}" y2="${yLow.toFixed(1)}" stroke="${color}" stroke-width="${compact ? 1.2 : 1.5}" />`,
      `<rect x="${(cx - candleW / 2).toFixed(1)}" y="${bodyTop.toFixed(1)}" width="${candleW.toFixed(1)}" height="${bodyH.toFixed(1)}" fill="${color}" rx="0.5" />`,
    );
  }

  // Optional TradingView SMA(7) overlay curve + crisp legend pill
  if (hasSma7 && sma7Values) {
    let pathD = '';
    let lastSmaVal: number | null = null;
    let lastSmaX = 0;
    let lastSmaY = 0;
    for (let i = 0; i < bars.length; i++) {
      const val = sma7Values[i];
      if (val === null || !Number.isFinite(val)) continue;
      const sx = plotX + i * stepX + stepX / 2;
      const sy = priceToY(val);
      pathD += pathD === '' ? `M ${sx.toFixed(1)} ${sy.toFixed(1)}` : ` L ${sx.toFixed(1)} ${sy.toFixed(1)}`;
      lastSmaVal = val;
      lastSmaX = sx;
      lastSmaY = sy;
    }
    if (pathD) {
      parts.push(
        `<path d="${pathD}" fill="none" stroke="#F59E0B" stroke-width="${compact ? 1.5 : 2}" stroke-linecap="round" stroke-linejoin="round" />`,
        `<circle cx="${lastSmaX.toFixed(1)}" cy="${lastSmaY.toFixed(1)}" r="${compact ? 2.2 : 2.8}" fill="#F59E0B" />`,
      );
    }
    if (lastSmaVal !== null) {
      const smaY = hasSubHeader ? y + subHeaderH + 4 : y + (showOhlcBar ? 38 : 8);
      const smaStr = `SMA(7) $${formatChartPrice(lastSmaVal)}`;
      const smaPillW = Math.min(plotWidth - 16, Math.max(118, smaStr.length * (compact ? 6.5 : 7.2) + 18));
      parts.push(
        `<rect x="${plotX}" y="${smaY}" width="${smaPillW.toFixed(0)}" height="${compact ? 18 : 20}" rx="4" fill="${palette.subHeaderBg}" stroke="rgba(245,158,11,0.45)" stroke-width="0.9" />`,
        `<text x="${plotX + 8}" y="${smaY + (compact ? 12.5 : 14)}" fill="#F59E0B" font-family="${FONT_FAMILY_STACK}" font-size="${compact ? 10 : 11}" font-weight="700">${escapeXml(smaStr)}</text>`,
      );
    }
  }

  // Optional TradingView RSI(14) bottom sub-pane (Wilder's RMA: continuous purple line + 30..70 soft purple band)
  if (hasRsi && rsiValues) {
    const validRsis = rsiValues.filter((v): v is number => v !== null && Number.isFinite(v));
    const minObs = validRsis.length > 0 ? Math.min(...validRsis) : 30;
    const maxObs = validRsis.length > 0 ? Math.max(...validRsis) : 70;
    const rsiMinScale = Math.max(0, Math.min(20, Math.floor(minObs - 6)));
    const rsiMaxScale = Math.min(100, Math.max(80, Math.ceil(maxObs + 6)));
    const rsiSpan = Math.max(10, rsiMaxScale - rsiMinScale);
    const rsiToY = (r: number): number =>
      rsiTop + ((rsiMaxScale - r) / rsiSpan) * rsiHeight;

    const y70 = rsiToY(70);
    const y50 = rsiToY(50);
    const y30 = rsiToY(30);

    const rsiPts: Array<{ x: number; y: number; r: number }> = [];
    for (let i = 0; i < bars.length; i++) {
      const r = rsiValues[i];
      if (r === null || !Number.isFinite(r)) continue;
      rsiPts.push({
        x: plotX + i * stepX + stepX / 2,
        y: rsiToY(r),
        r,
      });
    }

    const lastPtPreview = rsiPts[rsiPts.length - 1];
    const rsiPillHPreview = compact ? 16 : 19;
    const clampedRsiYPreview = lastPtPreview
      ? Math.max(
          rsiTop + rsiPillHPreview / 2,
          Math.min(rsiBottom - rsiPillHPreview / 2, lastPtPreview.y),
        )
      : null;
    const minLabelGap = compact ? 12 : 14;
    const show70Label =
      clampedRsiYPreview === null || Math.abs(clampedRsiYPreview - y70) >= minLabelGap;
    const show50Label =
      clampedRsiYPreview === null || Math.abs(clampedRsiYPreview - y50) >= minLabelGap;
    const show30Label =
      clampedRsiYPreview === null || Math.abs(clampedRsiYPreview - y30) >= minLabelGap;

    // Sub-pane divider + TradingView 30..70 soft purple band + neutral dashed 70/50/30 threshold lines
    parts.push(
      `<line x1="${x}" y1="${rsiDividerY}" x2="${x + width}" y2="${rsiDividerY}" stroke="${palette.divider}" stroke-width="1" />`,
      `<rect x="${x}" y="${Math.min(y70, y30).toFixed(1)}" width="${(plotRight - x).toFixed(1)}" height="${Math.abs(y30 - y70).toFixed(1)}" fill="rgba(126,87,194,0.11)" />`,
      `<line x1="${x}" y1="${y70.toFixed(1)}" x2="${plotRight}" y2="${y70.toFixed(1)}" stroke="rgba(120,123,134,0.55)" stroke-width="1" stroke-dasharray="4 4" />`,
      `<line x1="${x}" y1="${y50.toFixed(1)}" x2="${plotRight}" y2="${y50.toFixed(1)}" stroke="rgba(120,123,134,0.35)" stroke-width="1" stroke-dasharray="4 4" />`,
      `<line x1="${x}" y1="${y30.toFixed(1)}" x2="${plotRight}" y2="${y30.toFixed(1)}" stroke="rgba(120,123,134,0.55)" stroke-width="1" stroke-dasharray="4 4" />`,
      ...(show70Label
        ? [
            `<text x="${plotRight + 8}" y="${(y70 + 3).toFixed(1)}" fill="${palette.axisText}" font-family="${FONT_FAMILY_STACK}" font-size="${compact ? 8.5 : 9.5}" font-weight="500">70.00</text>`,
          ]
        : []),
      ...(show50Label && !compact
        ? [
            `<text x="${plotRight + 8}" y="${(y50 + 3).toFixed(1)}" fill="${palette.axisText}" font-family="${FONT_FAMILY_STACK}" font-size="9.5" font-weight="500">50.00</text>`,
          ]
        : []),
      ...(show30Label
        ? [
            `<text x="${plotRight + 8}" y="${(y30 + 3).toFixed(1)}" fill="${palette.axisText}" font-family="${FONT_FAMILY_STACK}" font-size="${compact ? 8.5 : 9.5}" font-weight="500">30.00</text>`,
          ]
        : []),
    );

    if (rsiPts.length >= 2) {
      // Single continuous TradingView purple (#7E57C2) RSI curve without green/red zone shading
      const strokeWidth = compact ? 1.5 : 1.85;
      const fullLineD = rsiPts
        .map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`)
        .join(' ');
      parts.push(
        `<path d="${fullLineD}" fill="none" stroke="#7E57C2" stroke-width="${strokeWidth}" stroke-linecap="round" stroke-linejoin="round" />`,
      );
    }

    const lastPt = rsiPts[rsiPts.length - 1];
    if (lastPt) {
      const lastRsiVal = lastPt.r;
      const rsiPurple = '#7E57C2';
      const rsiPillH = compact ? 16 : 19;
      const clampedRsiY = Math.max(
        rsiTop + rsiPillH / 2,
        Math.min(rsiBottom - rsiPillH / 2, lastPt.y),
      );
      const rsiTagStr = `RSI 14 close ${lastRsiVal.toFixed(2)}`;
      const rsiTagW = Math.max(compact ? 112 : 126, rsiTagStr.length * (compact ? 5.8 : 6.4) + 14);
      parts.push(
        `<circle cx="${lastPt.x.toFixed(1)}" cy="${lastPt.y.toFixed(1)}" r="${compact ? 2.2 : 2.6}" fill="${rsiPurple}" />`,
        `<rect x="${plotX}" y="${rsiDividerY + (compact ? 2 : 3)}" width="${rsiTagW.toFixed(0)}" height="${compact ? 14 : 16}" rx="3" fill="${palette.subHeaderBg}" stroke="${palette.border}" stroke-width="0.8" />`,
        `<text x="${plotX + 6}" y="${rsiDividerY + (compact ? 12 : 14.5)}" fill="${palette.priceText}" font-family="${FONT_FAMILY_STACK}" font-size="${compact ? 9.5 : 10.5}" font-weight="600">RSI <tspan fill="${palette.mutedText}" font-weight="500">14 close </tspan><tspan fill="#9575CD" font-weight="700">${lastRsiVal.toFixed(2)}</tspan></text>`,
        `<rect x="${plotRight + 5}" y="${(clampedRsiY - rsiPillH / 2).toFixed(1)}" width="${badgeW}" height="${rsiPillH}" rx="4" fill="${rsiPurple}" />`,
        `<text x="${plotRight + 5 + badgeW / 2}" y="${(clampedRsiY + (compact ? 3 : 3.8)).toFixed(1)}" text-anchor="middle" fill="#FFFFFF" font-family="${FONT_FAMILY_STACK}" font-size="${compact ? 9.5 : 10.5}" font-weight="700">${lastRsiVal.toFixed(2)}</text>`,
      );
    }
  }

  // Optional previous target price reference line
  if (
    previousPrice &&
    Number.isFinite(previousPrice) &&
    previousPrice >= paddedMin &&
    previousPrice <= paddedMax
  ) {
    const prevY = priceToY(previousPrice);
    const prevStr = formatChartPrice(previousPrice);
    const prevText = `PREV $${prevStr}`;
    const prevBoxW = Math.max(108, prevText.length * 7 + 18);
    parts.push(
      `<line x1="${plotX}" y1="${prevY.toFixed(1)}" x2="${plotRight}" y2="${prevY.toFixed(1)}" stroke="${palette.mutedText}" stroke-width="1.2" stroke-dasharray="4 4" />`,
      `<rect x="${plotX + 6}" y="${(prevY - 10).toFixed(1)}" width="${prevBoxW.toFixed(0)}" height="20" rx="4" fill="${palette.prevBg}" stroke="${palette.border}" stroke-width="1" />`,
      `<text x="${plotX + 14}" y="${(prevY + 4).toFixed(1)}" fill="${palette.prevText}" font-family="${FONT_FAMILY_STACK}" font-size="10.5">${escapeXml(prevText)}</text>`,
    );
  }

  // Live price dashed line + right-axis price & countdown pill
  const currY = priceToY(currentPrice);
  const currBadgeY = currBadgeCenter;
  const currColor = isLastCandleBull ? '#089981' : '#F23645';

  parts.push(
    `<line x1="${plotX}" y1="${currY.toFixed(1)}" x2="${plotRight}" y2="${currY.toFixed(1)}" stroke="${currColor}" stroke-width="1.4" stroke-dasharray="3 3" />`,
    `<rect x="${plotRight + 5}" y="${(currBadgeY - currHalfH).toFixed(1)}" width="${badgeW}" height="${currHalfH * 2}" rx="4" fill="${currColor}" />`,
    ...(isClosedSnapshot
      ? [
          `<text x="${plotRight + 5 + badgeW / 2}" y="${(currBadgeY + (compact ? 3.5 : 4.2)).toFixed(1)}" text-anchor="middle" fill="#FFFFFF" font-family="${FONT_FAMILY_STACK}" font-size="${compact ? 10 : 11.5}" font-weight="700">$${escapeXml(formatChartPrice(currentPrice))}</text>`,
        ]
      : [
          `<text x="${plotRight + 5 + badgeW / 2}" y="${(currBadgeY - (compact ? 2 : 3)).toFixed(1)}" text-anchor="middle" fill="#FFFFFF" font-family="${FONT_FAMILY_STACK}" font-size="${compact ? 10 : 11.5}" font-weight="700">$${escapeXml(formatChartPrice(currentPrice))}</text>`,
          `<text x="${plotRight + 5 + badgeW / 2}" y="${(currBadgeY + (compact ? 10.5 : 12.5)).toFixed(1)}" text-anchor="middle" fill="#FFFFFF" font-family="${FONT_FAMILY_STACK}" font-size="${compact ? 9 : 10}" font-weight="600" opacity="0.92">${escapeXml(countdownText)}</text>`,
        ]),
  );

  // In-range alarm horizontal lines + badges
  for (const alarm of inRangeAlarms) {
    const ay = priceToY(alarm.targetPrice);
    const badgeY = rightBadgeY.get(alarm.id) ?? ay;
    const tagY = leftTagY.get(alarm.id) ?? ay;
    const isHighlighted = alarm.id === highlightAlarmId;
    const isTriggeredVisual =
      alarm.status === 'triggered' ||
      (Boolean(showTriggerMarker) && isHighlighted);
    const lineColor = isTriggeredVisual
      ? '#F59E0B'
      : alarm.condition === 'below'
        ? '#F23645'
        : '#2962FF';

    const targetStr = formatChartPrice(alarm.targetPrice);
    const dist = formatDistancePct(alarm.targetPrice, currentPrice);
    const closeTfLabel =
      alarm.triggerMode === 'candle_close' && alarm.confirmTimeframe
        ? getTimeframeBadgeLabel(alarm.confirmTimeframe)
        : null;
    const prefix = isTriggeredVisual
      ? closeTfLabel
        ? `✓ ${closeTfLabel} CLOSE`
        : '✓ HIT'
      : closeTfLabel
        ? `${closeTfLabel} CLOSE`
        : 'ALARM';
    const tagText = isTriggeredVisual
      ? `${prefix} $${targetStr}`
      : !compact && dist
        ? `${prefix} $${targetStr} (${dist})`
        : `${prefix} $${targetStr}`;
    const fontSz = compact ? 10 : 11;
    const tagH = compact ? 20 : 22;
    const charW = compact ? 6.2 : 6.9;
    const tagW = Math.min(
      plotWidth - 16,
      Math.max(compact ? 116 : 150, 22 + tagText.length * charW),
    );

    parts.push(
      `<line x1="${plotX}" y1="${ay.toFixed(1)}" x2="${plotRight}" y2="${ay.toFixed(1)}" stroke="${lineColor}" stroke-width="${isHighlighted ? 2.2 : 1.5}" stroke-dasharray="${isTriggeredVisual ? '5 4' : '7 5'}" />`,
      `<rect x="${plotRight + 5}" y="${(badgeY - alarmHalfH).toFixed(1)}" width="${badgeW}" height="${alarmHalfH * 2}" rx="4" fill="${lineColor}" />`,
      `<text x="${plotRight + 5 + badgeW / 2}" y="${(badgeY + 3.5).toFixed(1)}" text-anchor="middle" fill="#FFFFFF" font-family="${FONT_FAMILY_STACK}" font-size="${compact ? 10 : 11}" font-weight="700">${isTriggeredVisual ? '✓ ' : ''}$${escapeXml(targetStr)}</text>`,
      `<rect x="${plotX + 6}" y="${(tagY - tagH / 2).toFixed(1)}" width="${tagW.toFixed(0)}" height="${tagH}" rx="4" fill="${palette.tagBg}" stroke="${lineColor}" stroke-width="1.2" />`,
      `<text x="${plotX + 14}" y="${(tagY + 3.8).toFixed(1)}" fill="${isTriggeredVisual ? '#FBBF24' : palette.tagText}" font-family="${FONT_FAMILY_STACK}" font-size="${fontSz}" font-weight="600">${escapeXml(tagText)}</text>`,
    );
  }

  // Trigger marker placed at far right of chart near price axis (unobstructed view of candles)
  if (showTriggerMarker) {
    const minRightClearX = plotX + bars.length * stepX + 8;
    const desiredRightX = plotRight - (compact ? 12 : 16);
    const hitX = Math.min(
      plotRight - (compact ? 10 : 12),
      Math.max(minRightClearX, desiredRightX),
    );
    const clampedLiveY = Math.max(
      candleTop + 12,
      Math.min(candleBottom - 12, currY),
    );
    const highlightedAlarm = highlightAlarmId
      ? visibleAlarms.find((a) => a.id === highlightAlarmId)
      : undefined;
    const targetInRange =
      highlightedAlarm &&
      highlightedAlarm.targetPrice >= paddedMin &&
      highlightedAlarm.targetPrice <= paddedMax;
    const targetY = targetInRange
      ? Math.max(
          candleTop + 12,
          Math.min(candleBottom - 12, priceToY(highlightedAlarm.targetPrice)),
        )
      : clampedLiveY;

    if (targetInRange && Math.abs(targetY - clampedLiveY) > 6) {
      parts.push(
        `<line x1="${hitX.toFixed(1)}" y1="${targetY.toFixed(1)}" x2="${hitX.toFixed(1)}" y2="${clampedLiveY.toFixed(1)}" stroke="#F59E0B" stroke-width="1.5" stroke-dasharray="3 3" />`,
        `<circle cx="${hitX.toFixed(1)}" cy="${clampedLiveY.toFixed(1)}" r="${compact ? 3.5 : 4.5}" fill="#F59E0B" stroke="#FFFFFF" stroke-width="1.3" />`,
      );
    }

    parts.push(
      `<circle cx="${hitX.toFixed(1)}" cy="${targetY.toFixed(1)}" r="${compact ? 11 : 14}" fill="rgba(245,158,11,0.22)" stroke="#F59E0B" stroke-width="1.4" />`,
      `<circle cx="${hitX.toFixed(1)}" cy="${targetY.toFixed(1)}" r="${compact ? 5.5 : 7}" fill="${palette.bg}" stroke="#F59E0B" stroke-width="2.4" />`,
      `<circle cx="${hitX.toFixed(1)}" cy="${targetY.toFixed(1)}" r="${compact ? 2.8 : 3.5}" fill="#FBBF24" />`,
    );
  }

  // Out-of-range pinned alarm chips
  const renderPinnedBadges = (
    list: PriceAlarm[],
    direction: 'up' | 'down',
  ): void => {
    if (list.length === 0) return;
    const arrow = direction === 'up' ? '▲' : '▼';
    const yBase =
      direction === 'up'
        ? y + subHeaderH + (showOhlcBar && !hasSubHeader ? 38 : 6)
        : candleBottom - 26;
    let cursorX = plotX + 6;

    for (const alarm of list.slice(0, compact ? 2 : 4)) {
      const isHighlighted = alarm.id === highlightAlarmId;
      const isTriggeredVisual =
        alarm.status === 'triggered' ||
        (Boolean(showTriggerMarker) && isHighlighted);
      const lineColor = isTriggeredVisual
        ? '#F59E0B'
        : alarm.condition === 'below'
          ? '#F23645'
          : '#2962FF';
      const targetStr = formatChartPrice(alarm.targetPrice);
      const closeTfLabel =
        alarm.triggerMode === 'candle_close' && alarm.confirmTimeframe
          ? getTimeframeBadgeLabel(alarm.confirmTimeframe)
          : null;
      const text = closeTfLabel
        ? `${arrow} ${closeTfLabel} $${targetStr}`
        : `${arrow} $${targetStr}`;
      const boxW = Math.max(112, 22 + text.length * 6.8);
      if (cursorX + boxW > plotRight - 6) break;

      parts.push(
        `<rect x="${cursorX.toFixed(1)}" y="${yBase.toFixed(1)}" width="${boxW.toFixed(1)}" height="22" rx="4" fill="${palette.tagBg}" stroke="${lineColor}" stroke-width="1.3" />`,
        `<text x="${(cursorX + 10).toFixed(1)}" y="${(yBase + 15).toFixed(1)}" fill="${palette.pinnedText}" font-family="${FONT_FAMILY_STACK}" font-size="10.5" font-weight="700">${escapeXml(text)}</text>`,
      );
      cursorX += boxW + 6;
    }
  };

  renderPinnedBadges(aboveRangeAlarms, 'up');
  renderPinnedBadges(belowRangeAlarms, 'down');

  // Crisp frame divider around panel + LOG · AUTO indicator pill
  const logPillH = compact ? 16 : 20;
  const logPillY = y + height - (compact ? 21 : 27);
  parts.push(
    `<rect x="${plotRight + 6}" y="${logPillY}" width="${(badgeW - 2).toFixed(0)}" height="${logPillH}" rx="4" fill="rgba(41,98,255,0.14)" stroke="rgba(41,98,255,0.45)" stroke-width="0.9" />`,
    `<text x="${plotRight + 5 + badgeW / 2}" y="${logPillY + (compact ? 11.5 : 13.8)}" text-anchor="middle" fill="${palette.brandText}" font-family="${FONT_FAMILY_STACK}" font-size="${compact ? 8.8 : 9.8}" font-weight="700">LOG · AUTO</text>`,
    `<rect x="${x}" y="${y}" width="${width}" height="${height}" fill="none" stroke="${palette.border}" stroke-width="1" />`,
    '</g>',
  );

  return parts.join('');
}

export async function renderAlarmChartPng(options: {
  symbol: string;
  baseAsset?: string;
  alarms: PriceAlarm[];
  highlightAlarmId?: string;
  showTriggerMarker?: boolean;
  isCandleClose?: boolean;
  closedBar?: CandleBar;
  closedCandleTimeSec?: number;
  forceRefresh?: boolean;
  timeframes?: ChartInterval[];
  previousPrice?: number;
  currentPriceOverride?: number;
  theme?: AppTheme;
  showSma7?: boolean;
  showRsi?: boolean;
}): Promise<Buffer | null> {
  try {
    const resolvedBaseAsset = (
      options.baseAsset?.trim() ||
      options.symbol.replace(/(USDT|FDUSD|USDC|BUSD)$/i, '') ||
      options.symbol
    ).toUpperCase();
    const requestedTfs = normalizeChartTimeframes(options.timeframes, ['1h']);
    const getVisibleBarLimit = (tf: ChartInterval): number => {
      if (requestedTfs.length === 1) {
        if (tf === '1M') return 36;
        if (tf === '1w') return 52;
        if (tf === '1d') return 60;
        return 64;
      }
      if (requestedTfs.length <= 4) {
        if (tf === '1M') return 30;
        if (tf === '1w') return 42;
        return 52;
      }
      if (tf === '1M') return 28;
      if (tf === '1w') return 36;
      return 46;
    };
    const showSma7 = Boolean(options.showSma7);
    const showRsi = Boolean(options.showRsi);
    // Fetch 500 historical bars (OKX clamps cleanly to 300) for exact TradingView Wilder RSI convergence across all visible bars
    const fetchBarLimit = 500;
    const forceFresh = Boolean(options.forceRefresh);

    const [rawKlineResults, tickers, coinIcon] = await Promise.all([
      Promise.all(
        requestedTfs.map((tf) =>
          getKlines(options.symbol, tf, fetchBarLimit, forceFresh)
            .then((res) => ({ tf, bars: res.bars }))
            .catch(() => ({ tf, bars: [] as CandleBar[] })),
        ),
      ),
      getLiveTickers(
        [
          {
            symbol: options.symbol,
            baseAsset: resolvedBaseAsset,
            nameFa: resolvedBaseAsset,
            nameEn: resolvedBaseAsset,
          },
        ],
        forceFresh || !options.currentPriceOverride,
      ),
      getCoinIconAsset(resolvedBaseAsset).catch(
        () => null as CoinIconAsset | null,
      ),
    ]);

    const firstValid = rawKlineResults.find((r) => r.bars.length > 0);
    if (!firstValid) return null;

    const ticker: MarketTicker | undefined = tickers[0];
    const fallbackClose =
      firstValid.bars[firstValid.bars.length - 1]?.close ?? 0;
    const currentPrice =
      options.currentPriceOverride ?? ticker?.price ?? fallbackClose;

    const closedTargetTime = options.closedBar?.time ?? options.closedCandleTimeSec;
    const isClosedSnapshot = Boolean(
      options.isCandleClose && closedTargetTime !== undefined,
    );

    const klineResults = rawKlineResults.map((item) => {
      if (item.bars.length === 0) {
        return {
          tf: item.tf,
          bars: [] as CandleBar[],
          sma7Values: [] as Array<number | null>,
          rsiValues: [] as Array<number | null>,
        };
      }

      let baseBars = item.bars;
      if (isClosedSnapshot && closedTargetTime !== undefined) {
        const exactIdx = item.bars.findIndex((b) => b.time === closedTargetTime);
        if (exactIdx !== -1) {
          const matched = item.bars[exactIdx];
          const finalized: CandleBar = options.closedBar
            ? {
                ...matched,
                open: options.closedBar.open,
                high: Math.max(matched.high, options.closedBar.high),
                low: Math.min(matched.low, options.closedBar.low),
                close: options.closedBar.close,
                volume: Math.max(matched.volume, options.closedBar.volume),
              }
            : matched;
          baseBars = [...item.bars.slice(0, exactIdx), finalized];
        } else {
          const older = item.bars.filter((b) => b.time < closedTargetTime);
          baseBars = options.closedBar
            ? [...older, options.closedBar]
            : older.length > 0
              ? older
              : item.bars;
        }
      }

      const lastIdx = baseBars.length - 1;
      const last = baseBars[lastIdx];
      const shouldSyncLastBar = currentPrice > 0 && !isClosedSnapshot;
      const syncedBars = shouldSyncLastBar
        ? [
            ...baseBars.slice(0, lastIdx),
            {
              ...last,
              close: currentPrice,
              high: Math.max(last.high, currentPrice),
              low: Math.min(last.low, currentPrice),
            },
          ]
        : baseBars;

      const fullSma7 = showSma7 ? computeSmaSeries(syncedBars, 7) : [];
      const fullRsi = showRsi ? computeRsiSeries(syncedBars, 14) : [];
      const tfVisibleLimit = getVisibleBarLimit(item.tf);
      const sliceStart = Math.max(0, syncedBars.length - tfVisibleLimit);

      return {
        tf: item.tf,
        bars: syncedBars.slice(sliceStart),
        sma7Values: showSma7 ? fullSma7.slice(sliceStart) : [],
        rsiValues: showRsi ? fullRsi.slice(sliceStart) : [],
      };
    });

    // When a specific alarm is highlighted (triggered/set/moved/focused), render ONLY that single alarm
    // so charts stay clean and uncluttered across all timeframes.
    const visibleAlarmsMap = new Map<string, PriceAlarm>();
    if (options.highlightAlarmId) {
      const targetAlarm = options.alarms.find(
        (a) =>
          a.id === options.highlightAlarmId &&
          a.triggerMode !== 'candle_close' &&
          a.targetPrice > 0,
      );
      if (targetAlarm) {
        visibleAlarmsMap.set(targetAlarm.id, targetAlarm);
      }
    } else {
      for (const a of options.alarms) {
        if (a.triggerMode === 'candle_close' || !(a.targetPrice > 0)) continue;
        if (a.status === 'active') {
          visibleAlarmsMap.set(a.id, a);
        }
      }
    }
    const visibleAlarms = Array.from(visibleAlarmsMap.values());
    const highlightedAlarm = options.highlightAlarmId
      ? visibleAlarms.find((a) => a.id === options.highlightAlarmId)
      : undefined;

    const theme: AppTheme = options.theme ?? getPreferences().theme;
    const palette = buildPalette(theme);

    const change24h = ticker?.change24h;
    const has24hChange =
      typeof change24h === 'number' && Number.isFinite(change24h);
    const changeColor = (change24h ?? 0) >= 0 ? '#089981' : '#F23645';
    const changeBg =
      (change24h ?? 0) >= 0
        ? 'rgba(8,153,129,0.16)'
        : 'rgba(242,54,69,0.16)';
    const changeText = has24hChange
      ? `${change24h! >= 0 ? '+' : ''}${change24h!.toFixed(2)}%`
      : '';

    const coinDataUri = coinIcon
      ? `data:${coinIcon.contentType};base64,${coinIcon.buffer.toString('base64')}`
      : '';

    // --- Single Timeframe Layout ---
    if (requestedTfs.length === 1) {
      const tf = requestedTfs[0];
      const bars = klineResults[0].bars;
      const lastBar = bars[bars.length - 1];
      const isLastCandleBull = lastBar.close >= lastBar.open;
      const latestVol = Number.isFinite(lastBar.volume) ? lastBar.volume : 0;
      const countdownText = getCandleCountdownText(tf, lastBar.time);

      const width = 1200;
      const height = showRsi ? 840 : 720;
      const headerHeight = 68;

      const pairText = `${resolvedBaseAsset}/USDT`;
      const tfLabel = getTimeframeBadgeLabel(tf);
      const priceText = `$${formatChartPrice(currentPrice)}`;

      let curX = coinDataUri ? 70 : 24;
      const pairX = curX;
      curX += pairText.length * 13.5 + 14;

      const tfBadgeW = Math.max(36, tfLabel.length * 9 + 16);
      const tfBadgeX = curX;
      curX += tfBadgeW + 14;

      const priceX = curX;
      curX += priceText.length * 12.8 + 12;

      const chgBadgeW = has24hChange ? Math.max(66, changeText.length * 8 + 18) : 0;
      const chgBadgeX = curX;
      if (has24hChange) curX += chgBadgeW + 18;

      const dividerX = curX - 4;
      const closeStatX = curX + 8;
      const volStr = `${formatBaseVolume(latestVol)} ${resolvedBaseAsset}`;
      const volStatX = isClosedSnapshot
        ? closeStatX
        : closeStatX + (`CLOSE ${countdownText}`).length * 7.6 + 20;

      const headerElems: string[] = [
        `<rect x="0" y="0" width="${width}" height="${headerHeight}" fill="${palette.headerBg}" />`,
        `<line x1="0" y1="${headerHeight}" x2="${width}" y2="${headerHeight}" stroke="${palette.border}" stroke-width="1" />`,
      ];

      if (coinDataUri) {
        headerElems.push(
          `<circle cx="42" cy="34" r="18" fill="rgba(56,189,248,0.12)" stroke="${palette.border}" stroke-width="1.2" />`,
          `<image href="${coinDataUri}" x="26" y="18" width="32" height="32" clip-path="url(#hdr-coin-clip)" preserveAspectRatio="xMidYMid slice" />`,
          `<circle cx="42" cy="34" r="16" fill="none" stroke="rgba(255,255,255,0.28)" stroke-width="1" />`,
        );
      }

      headerElems.push(
        `<text x="${pairX.toFixed(0)}" y="41" fill="${palette.titleText}" font-family="${FONT_FAMILY_STACK}" font-size="21" font-weight="700">${escapeXml(pairText)}</text>`,
        `<rect x="${tfBadgeX.toFixed(0)}" y="22" width="${tfBadgeW.toFixed(0)}" height="24" rx="5" fill="${palette.pillBg}" stroke="${palette.border}" stroke-width="1" />`,
        `<text x="${(tfBadgeX + tfBadgeW / 2).toFixed(0)}" y="38" text-anchor="middle" fill="${palette.brandText}" font-family="${FONT_FAMILY_STACK}" font-size="12" font-weight="700">${escapeXml(tfLabel)}</text>`,
        `<text x="${priceX.toFixed(0)}" y="41" fill="${palette.priceText}" font-family="${FONT_FAMILY_STACK}" font-size="21" font-weight="700">${escapeXml(priceText)}</text>`,
      );

      if (has24hChange) {
        headerElems.push(
          `<rect x="${chgBadgeX.toFixed(0)}" y="22" width="${chgBadgeW.toFixed(0)}" height="24" rx="5" fill="${changeBg}" stroke="${changeColor}" stroke-width="1" />`,
          `<text x="${(chgBadgeX + chgBadgeW / 2).toFixed(0)}" y="38" text-anchor="middle" fill="${changeColor}" font-family="${FONT_FAMILY_STACK}" font-size="12" font-weight="700">${escapeXml(changeText)}</text>`,
        );
      }

      headerElems.push(
        `<line x1="${dividerX.toFixed(0)}" y1="20" x2="${dividerX.toFixed(0)}" y2="48" stroke="${palette.border}" stroke-width="1" />`,
      );

      if (!isClosedSnapshot) {
        headerElems.push(
          `<text x="${closeStatX.toFixed(0)}" y="39" fill="${palette.mutedText}" font-family="${FONT_FAMILY_STACK}" font-size="12.5">CLOSE <tspan fill="${palette.priceText}" font-weight="700">${escapeXml(countdownText)}</tspan></text>`,
        );
      }

      if (volStatX < 920) {
        headerElems.push(
          `<text x="${volStatX.toFixed(0)}" y="39" fill="${palette.mutedText}" font-family="${FONT_FAMILY_STACK}" font-size="12.5">VOL <tspan fill="${isLastCandleBull ? '#089981' : '#F23645'}" font-weight="700">${escapeXml(volStr)}</tspan></text>`,
        );
      }

      headerElems.push(
        `<text x="${width - 24}" y="40" text-anchor="end" fill="${palette.brandText}" font-family="${UI_FONT_FAMILY_STACK}" font-size="15" font-weight="700">AlarmView</text>`,
      );

      const svgParts = [
        `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
        `<defs><clipPath id="hdr-coin-clip"><circle cx="42" cy="34" r="16" /></clipPath></defs>`,
        `<rect width="${width}" height="${height}" fill="${palette.bg}" />`,
        renderPaneContent({
          paneId: `single-${tf}`,
          x: 0,
          y: headerHeight,
          width,
          height: height - headerHeight,
          hasSubHeader: false,
          showOhlcBar: true,
          interval: tf,
          bars,
          sma7Values: klineResults[0].sma7Values,
          rsiValues: klineResults[0].rsiValues,
          showSma7,
          showRsi,
          baseAsset: resolvedBaseAsset,
          currentPrice,
          visibleAlarms,
          highlightAlarmId: options.highlightAlarmId,
          showTriggerMarker: options.showTriggerMarker,
          isCandleClose: options.isCandleClose,
          closedCandleTimeSec: options.closedCandleTimeSec,
          previousPrice: options.previousPrice,
          palette,
          compact: false,
        }),
        ...headerElems,
        '</svg>',
      ];

      const resvg = new Resvg(svgParts.join(''), buildResvgOptions(width));
      return resvg.render().asPng();
    }

    // --- Multi-Timeframe Composite Grid Layout (1 combined image) ---
    const panelCount = klineResults.length;
    const width =
      panelCount === 8
        ? 1720
        : panelCount >= 7
          ? 1640
          : panelCount === 6
            ? 1560
            : panelCount === 5
              ? 1500
              : 1440;
    const headerHeight = 64;
    const baseHeight = panelCount === 2 ? 660 : panelCount >= 9 ? 1180 : 980;
    const height = showRsi
      ? baseHeight + (panelCount === 2 ? 120 : panelCount >= 9 ? 180 : 140)
      : baseHeight;
    const bodyHeight = height - headerHeight;

    interface PaneSlot {
      x: number;
      y: number;
      w: number;
      h: number;
    }
    const slots: PaneSlot[] = [];

    if (panelCount === 2) {
      const halfW = Math.floor(width / 2);
      slots.push(
        { x: 0, y: headerHeight, w: halfW, h: bodyHeight },
        { x: halfW, y: headerHeight, w: width - halfW, h: bodyHeight },
      );
    } else if (panelCount === 3) {
      const halfW = Math.floor(width / 2);
      const topH = Math.floor(bodyHeight / 2);
      slots.push(
        { x: 0, y: headerHeight, w: halfW, h: topH },
        { x: halfW, y: headerHeight, w: width - halfW, h: topH },
        { x: 0, y: headerHeight + topH, w: width, h: bodyHeight - topH },
      );
    } else if (panelCount === 4) {
      const halfW = Math.floor(width / 2);
      const halfH = Math.floor(bodyHeight / 2);
      slots.push(
        { x: 0, y: headerHeight, w: halfW, h: halfH },
        { x: halfW, y: headerHeight, w: width - halfW, h: halfH },
        { x: 0, y: headerHeight + halfH, w: halfW, h: bodyHeight - halfH },
        {
          x: halfW,
          y: headerHeight + halfH,
          w: width - halfW,
          h: bodyHeight - halfH,
        },
      );
    } else if (panelCount === 5) {
      const topH = Math.floor(bodyHeight / 2);
      const botH = bodyHeight - topH;
      const halfW = Math.floor(width / 2);
      const thirdW = Math.floor(width / 3);
      slots.push(
        { x: 0, y: headerHeight, w: halfW, h: topH },
        { x: halfW, y: headerHeight, w: width - halfW, h: topH },
        { x: 0, y: headerHeight + topH, w: thirdW, h: botH },
        { x: thirdW, y: headerHeight + topH, w: thirdW, h: botH },
        { x: thirdW * 2, y: headerHeight + topH, w: width - thirdW * 2, h: botH },
      );
    } else if (panelCount === 6) {
      const topH = Math.floor(bodyHeight / 2);
      const botH = bodyHeight - topH;
      const thirdW = Math.floor(width / 3);
      slots.push(
        { x: 0, y: headerHeight, w: thirdW, h: topH },
        { x: thirdW, y: headerHeight, w: thirdW, h: topH },
        { x: thirdW * 2, y: headerHeight, w: width - thirdW * 2, h: topH },
        { x: 0, y: headerHeight + topH, w: thirdW, h: botH },
        { x: thirdW, y: headerHeight + topH, w: thirdW, h: botH },
        { x: thirdW * 2, y: headerHeight + topH, w: width - thirdW * 2, h: botH },
      );
    } else if (panelCount === 7) {
      const topH = Math.floor(bodyHeight / 2);
      const botH = bodyHeight - topH;
      const thirdW = Math.floor(width / 3);
      const quarterW = Math.floor(width / 4);
      slots.push(
        { x: 0, y: headerHeight, w: thirdW, h: topH },
        { x: thirdW, y: headerHeight, w: thirdW, h: topH },
        { x: thirdW * 2, y: headerHeight, w: width - thirdW * 2, h: topH },
        { x: 0, y: headerHeight + topH, w: quarterW, h: botH },
        { x: quarterW, y: headerHeight + topH, w: quarterW, h: botH },
        { x: quarterW * 2, y: headerHeight + topH, w: quarterW, h: botH },
        { x: quarterW * 3, y: headerHeight + topH, w: width - quarterW * 3, h: botH },
      );
    } else if (panelCount === 8) {
      const topH = Math.floor(bodyHeight / 2);
      const botH = bodyHeight - topH;
      const quarterW = Math.floor(width / 4);
      for (let r = 0; r < 2; r++) {
        const ry = headerHeight + r * topH;
        const rh = r === 0 ? topH : botH;
        for (let c = 0; c < 4; c++) {
          slots.push({
            x: c * quarterW,
            y: ry,
            w: c === 3 ? width - quarterW * 3 : quarterW,
            h: rh,
          });
        }
      }
    } else {
      const rowH = Math.floor(bodyHeight / 3);
      const thirdW = Math.floor(width / 3);
      for (let r = 0; r < 3; r++) {
        const ry = headerHeight + r * rowH;
        const rh = r === 2 ? bodyHeight - rowH * 2 : rowH;
        for (let c = 0; c < 3; c++) {
          slots.push({
            x: c * thirdW,
            y: ry,
            w: c === 2 ? width - thirdW * 2 : thirdW,
            h: rh,
          });
        }
      }
    }

    const pairText = `${resolvedBaseAsset}/USDT`;
    const priceText = `$${formatChartPrice(currentPrice)}`;
    const tfSummary = requestedTfs
      .map((tf) => getTimeframeBadgeLabel(tf))
      .join(' · ');
    const targetBadgeText = highlightedAlarm
      ? `${options.showTriggerMarker ? '✓ HIT' : 'TARGET'} $${formatChartPrice(highlightedAlarm.targetPrice)}`
      : '';

    let curX = coinDataUri ? 66 : 22;
    const pairX = curX;
    curX += pairText.length * 13.5 + 16;

    const priceX = curX;
    curX += priceText.length * 12.8 + 12;

    const chgBadgeW = has24hChange ? Math.max(66, changeText.length * 8 + 18) : 0;
    const chgBadgeX = curX;
    if (has24hChange) curX += chgBadgeW + 18;

    const tfSummaryX = curX;

    const svgParts: string[] = [
      `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
      `<defs><clipPath id="multi-coin-clip"><circle cx="40" cy="32" r="15" /></clipPath></defs>`,
      `<rect width="${width}" height="${height}" fill="${palette.bg}" />`,
      `<rect x="0" y="0" width="${width}" height="${headerHeight}" fill="${palette.headerBg}" />`,
      `<line x1="0" y1="${headerHeight}" x2="${width}" y2="${headerHeight}" stroke="${palette.border}" stroke-width="1" />`,
      ...(coinDataUri
        ? [
            `<circle cx="40" cy="32" r="17" fill="rgba(56,189,248,0.12)" stroke="${palette.border}" stroke-width="1.2" />`,
            `<image href="${coinDataUri}" x="25" y="17" width="30" height="30" clip-path="url(#multi-coin-clip)" preserveAspectRatio="xMidYMid slice" />`,
            `<circle cx="40" cy="32" r="15" fill="none" stroke="rgba(255,255,255,0.28)" stroke-width="1" />`,
          ]
        : []),
      `<text x="${pairX.toFixed(0)}" y="40" fill="${palette.titleText}" font-family="${FONT_FAMILY_STACK}" font-size="21" font-weight="700">${escapeXml(pairText)}</text>`,
      `<text x="${priceX.toFixed(0)}" y="40" fill="${palette.priceText}" font-family="${FONT_FAMILY_STACK}" font-size="20.5" font-weight="700">${escapeXml(priceText)}</text>`,
      ...(has24hChange
        ? [
            `<rect x="${chgBadgeX.toFixed(0)}" y="20" width="${chgBadgeW.toFixed(0)}" height="24" rx="5" fill="${changeBg}" stroke="${changeColor}" stroke-width="1" />`,
            `<text x="${(chgBadgeX + chgBadgeW / 2).toFixed(0)}" y="36" text-anchor="middle" fill="${changeColor}" font-family="${FONT_FAMILY_STACK}" font-size="12" font-weight="700">${escapeXml(changeText)}</text>`,
          ]
        : []),
      `<text x="${tfSummaryX.toFixed(0)}" y="39" fill="${palette.brandText}" font-family="${FONT_FAMILY_STACK}" font-size="13.5" font-weight="600">${escapeXml(tfSummary)}</text>`,
    ];

    if (targetBadgeText) {
      const targetBoxW = Math.max(190, 28 + targetBadgeText.length * 8.2);
      const targetBoxX = width - 134 - targetBoxW;
      svgParts.push(
        `<rect x="${targetBoxX.toFixed(0)}" y="18" width="${targetBoxW.toFixed(0)}" height="28" rx="5" fill="${options.showTriggerMarker ? 'rgba(245,158,11,0.16)' : 'rgba(41,98,255,0.16)'}" stroke="${options.showTriggerMarker ? '#F59E0B' : '#2962FF'}" stroke-width="1.2" />`,
        `<text x="${(targetBoxX + targetBoxW / 2).toFixed(0)}" y="36" text-anchor="middle" fill="${options.showTriggerMarker ? '#FBBF24' : '#60A5FA'}" font-family="${FONT_FAMILY_STACK}" font-size="12.5" font-weight="700">${escapeXml(targetBadgeText)}</text>`,
      );
    }

    svgParts.push(
      `<text x="${width - 24}" y="39" text-anchor="end" fill="${palette.brandText}" font-family="${UI_FONT_FAMILY_STACK}" font-size="15" font-weight="700">AlarmView</text>`,
    );

    klineResults.forEach((res, idx) => {
      const slot = slots[idx];
      if (!slot) return;
      svgParts.push(
        renderPaneContent({
          paneId: `multi-${idx}-${res.tf}`,
          x: slot.x,
          y: slot.y,
          width: slot.w,
          height: slot.h,
          hasSubHeader: true,
          showOhlcBar: false,
          interval: res.tf,
          bars: res.bars,
          sma7Values: res.sma7Values,
          rsiValues: res.rsiValues,
          showSma7,
          showRsi,
          baseAsset: resolvedBaseAsset,
          currentPrice,
          visibleAlarms,
          highlightAlarmId: options.highlightAlarmId,
          showTriggerMarker: options.showTriggerMarker,
          isCandleClose: options.isCandleClose,
          closedCandleTimeSec: options.closedCandleTimeSec,
          previousPrice: options.previousPrice,
          palette,
          compact: true,
        }),
      );
    });

    svgParts.push('</svg>');
    const resvg = new Resvg(svgParts.join(''), buildResvgOptions(width));
    return resvg.render().asPng();
  } catch (err) {
    console.error('Chart PNG render error:', err);
    return null;
  }
}

export async function stampScenarioPlanBadge(opts: {
  buffer: Buffer;
  mimeType: string;
  planKey: string;
}): Promise<{ buffer: Buffer; mimeType: string; fileName: string } | null> {
  try {
    const { data: rawBuffer, info } = await sharp(opts.buffer)
      .rotate()
      .resize({ width: 1280, withoutEnlargement: true })
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });

    const width = info.width;
    const height = info.height;
    if (!width || !height) return null;

    const cleanKey = (opts.planKey || 'A').trim().toUpperCase().slice(0, 2) || 'A';
    const palette = [
      { fill: 'rgba(6, 78, 59, 0.94)', stroke: '#34D399', dot: '#6EE7B7' },
      { fill: 'rgba(120, 53, 15, 0.94)', stroke: '#FBBF24', dot: '#FDE047' },
      { fill: 'rgba(12, 74, 110, 0.94)', stroke: '#38BDF8', dot: '#7DD3FC' },
      { fill: 'rgba(76, 29, 149, 0.94)', stroke: '#A78BFA', dot: '#DDD6FE' },
      { fill: 'rgba(136, 19, 55, 0.94)', stroke: '#FB7185', dot: '#FECDD3' },
      { fill: 'rgba(19, 78, 74, 0.94)', stroke: '#2DD4BF', dot: '#99F6E4' },
    ];
    const keyIdx = Math.max(0, cleanKey.charCodeAt(0) - 65) % palette.length;
    const colors = palette[keyIdx] ?? palette[0];
    const badge = { ...colors, label: `SCENARIO ${cleanKey}` };

    const rawBadgeH = Math.max(30, Math.min(64, Math.round(Math.min(width, height) * 0.072)));
    const maxAllowedW = Math.max(100, width - 20);
    const badgeW = Math.min(maxAllowedW, Math.round(rawBadgeH * 4.95));
    const badgeH = Math.min(Math.max(24, height - 20), Math.round(badgeW / 4.95));
    const pad = 6;
    const svgW = badgeW + pad * 2;
    const svgH = badgeH + pad * 2;

    const rx = Math.round(badgeH / 2);
    const strokeW = Math.max(2, Math.round(badgeH * 0.055));
    const dotR = Math.max(4, Math.round(badgeH * 0.14));
    const dotCx = pad + Math.round(badgeH * 0.54);
    const dotCy = pad + Math.round(badgeH / 2);
    const fontSize = Math.max(12, Math.round(badgeH * 0.44));
    const textX = dotCx + dotR + Math.round(badgeH * 0.22);
    const textY = pad + Math.round(badgeH * 0.66);

    const badgeSvg = [
      `<svg xmlns="http://www.w3.org/2000/svg" width="${svgW}" height="${svgH}" viewBox="0 0 ${svgW} ${svgH}">`,
      `<rect x="${pad + 2}" y="${pad + 3}" width="${badgeW}" height="${badgeH}" rx="${rx}" fill="rgba(0,0,0,0.55)" />`,
      `<rect x="${pad}" y="${pad}" width="${badgeW}" height="${badgeH}" rx="${rx}" fill="${badge.fill}" stroke="${badge.stroke}" stroke-width="${strokeW}" />`,
      `<circle cx="${dotCx}" cy="${dotCy}" r="${dotR}" fill="${badge.dot}" />`,
      `<text x="${textX}" y="${textY}" fill="#FFFFFF" font-family="${FONT_FAMILY_STACK}" font-size="${fontSize}" font-weight="700" letter-spacing="0.8">${badge.label}</text>`,
      `</svg>`,
    ].join('');

    const badgePng = new Resvg(badgeSvg, {
      ...buildResvgOptions(svgW),
      background: 'transparent',
    })
      .render()
      .asPng();

    const left = Math.max(0, Math.round((width - svgW) / 2));
    const top = Math.max(4, Math.round(height * 0.016));

    const outBuffer = await sharp(rawBuffer, {
      raw: {
        width,
        height,
        channels: info.channels,
      },
    })
      .composite([{ input: badgePng, top, left }])
      .flatten({ background: '#0b101b' })
      .jpeg({ quality: 88 })
      .toBuffer();

    return {
      buffer: outBuffer,
      mimeType: 'image/jpeg',
      fileName: `plan-${cleanKey.toLowerCase()}.jpg`,
    };
  } catch (err) {
    console.error('Failed to stamp scenario plan badge:', err);
    return null;
  }
}
