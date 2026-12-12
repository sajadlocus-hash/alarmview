import type { CandleBar, MaType, PriceSourceType } from './types.ts';

/**
 * Extract price source matching TradingView's built-in source selector
 * (close, open, high, low, hl2, hlc3, ohlc4).
 */
export function extractBarSource(
  bar: Pick<CandleBar, 'open' | 'high' | 'low' | 'close'>,
  source: PriceSourceType = 'close',
): number {
  switch (source) {
    case 'open':
      return bar.open;
    case 'high':
      return bar.high;
    case 'low':
      return bar.low;
    case 'hl2':
      return (bar.high + bar.low) / 2;
    case 'hlc3':
      return (bar.high + bar.low + bar.close) / 3;
    case 'ohlc4':
      return (bar.open + bar.high + bar.low + bar.close) / 4;
    case 'close':
    default:
      return bar.close;
  }
}

export function computeSmaFromValues(
  values: ReadonlyArray<number | null>,
  period: number,
): Array<number | null> {
  const len = values.length;
  const result = new Array<number | null>(len).fill(null);
  if (period <= 0 || len === 0) return result;

  // Compute over contiguous valid values matching TradingView ta.sma(src, len)
  let windowSum = 0;
  let validRun = 0;
  for (let i = 0; i < len; i += 1) {
    const v = values[i];
    if (v === null || !Number.isFinite(v)) {
      windowSum = 0;
      validRun = 0;
      continue;
    }
    windowSum += v;
    validRun += 1;
    if (validRun > period) {
      const drop = values[i - period];
      if (drop !== null && Number.isFinite(drop)) {
        windowSum -= drop;
      }
      validRun = period;
    }
    if (validRun === period) {
      result[i] = windowSum / period;
    }
  }
  return result;
}

export function computeEmaFromValues(
  values: ReadonlyArray<number | null>,
  period: number,
): Array<number | null> {
  const len = values.length;
  const result = new Array<number | null>(len).fill(null);
  if (period <= 0 || len === 0) return result;

  const alpha = 2 / (period + 1);
  let validRun = 0;
  let sum = 0;
  let ema: number | null = null;

  for (let i = 0; i < len; i += 1) {
    const v = values[i];
    if (v === null || !Number.isFinite(v)) {
      validRun = 0;
      sum = 0;
      ema = null;
      continue;
    }
    if (ema === null) {
      sum += v;
      validRun += 1;
      if (validRun === period) {
        ema = sum / period;
        result[i] = ema;
      }
    } else {
      ema = alpha * v + (1 - alpha) * ema;
      result[i] = ema;
    }
  }
  return result;
}

export function computeRmaFromValues(
  values: ReadonlyArray<number | null>,
  period: number,
): Array<number | null> {
  const len = values.length;
  const result = new Array<number | null>(len).fill(null);
  if (period <= 0 || len === 0) return result;

  const alpha = 1 / period;
  let validRun = 0;
  let sum = 0;
  let rma: number | null = null;

  for (let i = 0; i < len; i += 1) {
    const v = values[i];
    if (v === null || !Number.isFinite(v)) {
      validRun = 0;
      sum = 0;
      rma = null;
      continue;
    }
    if (rma === null) {
      sum += v;
      validRun += 1;
      if (validRun === period) {
        rma = sum / period;
        result[i] = rma;
      }
    } else {
      rma = alpha * v + (1 - alpha) * rma;
      result[i] = rma;
    }
  }
  return result;
}

export function computeWmaFromValues(
  values: ReadonlyArray<number | null>,
  period: number,
): Array<number | null> {
  const len = values.length;
  const result = new Array<number | null>(len).fill(null);
  if (period <= 0 || len === 0) return result;

  const denom = (period * (period + 1)) / 2;
  for (let i = period - 1; i < len; i += 1) {
    let weightedSum = 0;
    let valid = true;
    for (let j = 0; j < period; j += 1) {
      const v = values[i - j];
      if (v === null || !Number.isFinite(v)) {
        valid = false;
        break;
      }
      weightedSum += v * (period - j);
    }
    if (valid) {
      result[i] = weightedSum / denom;
    }
  }
  return result;
}

export function computeMaSeries(
  values: ReadonlyArray<number | null>,
  type: MaType,
  period: number,
): Array<number | null> {
  switch (type) {
    case 'EMA':
      return computeEmaFromValues(values, period);
    case 'WMA':
      return computeWmaFromValues(values, period);
    case 'RMA':
      return computeRmaFromValues(values, period);
    case 'SMA':
    default:
      return computeSmaFromValues(values, period);
  }
}

export function computeMovingAverageForBars(
  bars: ReadonlyArray<Pick<CandleBar, 'open' | 'high' | 'low' | 'close'>>,
  options: {
    type?: MaType;
    length?: number;
    source?: PriceSourceType;
    offset?: number;
  } = {},
): Array<number | null> {
  const type = options.type ?? 'SMA';
  const length = Math.max(1, Math.min(500, Math.round(options.length ?? 7)));
  const source = options.source ?? 'close';
  const offset = Math.max(-50, Math.min(50, Math.round(options.offset ?? 0)));

  const srcValues = bars.map((b) => extractBarSource(b, source));
  const raw = computeMaSeries(srcValues, type, length);
  if (offset === 0) return raw;

  const shifted = new Array<number | null>(raw.length).fill(null);
  for (let i = 0; i < raw.length; i += 1) {
    const dest = i + offset;
    if (dest >= 0 && dest < raw.length) {
      shifted[dest] = raw[i];
    }
  }
  return shifted;
}

/**
 * Simple Moving Average matching TradingView `ta.sma(close, period)`.
 * Returns `null` for the initial `period - 1` warm-up bars where fewer than `period` closes exist.
 */
export function computeSmaSeries(
  bars: ReadonlyArray<Pick<CandleBar, 'close'>>,
  period = 7,
): Array<number | null> {
  const len = bars.length;
  const result = new Array<number | null>(len).fill(null);
  if (period <= 0 || len < period) return result;

  let rollingSum = 0;
  for (let i = 0; i < len; i += 1) {
    const close = bars[i].close;
    rollingSum += close;
    if (i >= period) {
      rollingSum -= bars[i - period].close;
    }
    if (i >= period - 1) {
      result[i] = rollingSum / period;
    }
  }
  return result;
}

/**
 * Relative Strength Index matching TradingView `ta.rsi(source, period)` using Wilder's RMA.
 */
export function computeRsiSeries(
  bars: ReadonlyArray<Pick<CandleBar, 'close'>>,
  period = 14,
): Array<number | null> {
  const len = bars.length;
  const result = new Array<number | null>(len).fill(null);
  if (period <= 0 || len <= period) return result;

  let sumGain = 0;
  let sumLoss = 0;
  for (let i = 1; i <= period; i += 1) {
    const delta = bars[i].close - bars[i - 1].close;
    if (delta > 0) sumGain += delta;
    else if (delta < 0) sumLoss += -delta;
  }

  let avgGain = sumGain / period;
  let avgLoss = sumLoss / period;

  const toRsi = (g: number, l: number): number => {
    if (g === 0 && l === 0) return 50;
    if (l === 0) return 100;
    if (g === 0) return 0;
    const rs = g / l;
    return 100 - 100 / (1 + rs);
  };

  result[period] = toRsi(avgGain, avgLoss);

  const alpha = 1 / period;
  for (let i = period + 1; i < len; i += 1) {
    const delta = bars[i].close - bars[i - 1].close;
    const gain = delta > 0 ? delta : 0;
    const loss = delta < 0 ? -delta : 0;
    avgGain = alpha * gain + (1 - alpha) * avgGain;
    avgLoss = alpha * loss + (1 - alpha) * avgLoss;
    result[i] = toRsi(avgGain, avgLoss);
  }

  return result;
}

/**
 * TradingView built-in RSI with configurable source, length, and RSI-based Moving Average smoothing line.
 */
export function computeTradingViewRsi(
  bars: ReadonlyArray<Pick<CandleBar, 'open' | 'high' | 'low' | 'close'>>,
  options: {
    length?: number;
    source?: PriceSourceType;
    maType?: MaType | 'none';
    maLength?: number;
  } = {},
): { rsi: Array<number | null>; rsiMa: Array<number | null> } {
  const length = Math.max(1, Math.min(200, Math.round(options.length ?? 14)));
  const source = options.source ?? 'close';
  const maType = options.maType ?? 'SMA';
  const maLength = Math.max(
    1,
    Math.min(100, Math.round(options.maLength ?? 14)),
  );

  const len = bars.length;
  const rsi = new Array<number | null>(len).fill(null);
  if (len <= length) {
    return { rsi, rsiMa: new Array<number | null>(len).fill(null) };
  }

  const src = bars.map((b) => extractBarSource(b, source));
  let sumGain = 0;
  let sumLoss = 0;
  for (let i = 1; i <= length; i += 1) {
    const delta = src[i] - src[i - 1];
    if (delta > 0) sumGain += delta;
    else if (delta < 0) sumLoss += -delta;
  }

  let avgGain = sumGain / length;
  let avgLoss = sumLoss / length;

  const toRsi = (g: number, l: number): number => {
    if (g === 0 && l === 0) return 50;
    if (l === 0) return 100;
    if (g === 0) return 0;
    const rs = g / l;
    return 100 - 100 / (1 + rs);
  };

  rsi[length] = toRsi(avgGain, avgLoss);
  const alpha = 1 / length;
  for (let i = length + 1; i < len; i += 1) {
    const delta = src[i] - src[i - 1];
    const gain = delta > 0 ? delta : 0;
    const loss = delta < 0 ? -delta : 0;
    avgGain = alpha * gain + (1 - alpha) * avgGain;
    avgLoss = alpha * loss + (1 - alpha) * avgLoss;
    rsi[i] = toRsi(avgGain, avgLoss);
  }

  const rsiMa =
    maType === 'none'
      ? new Array<number | null>(len).fill(null)
      : computeMaSeries(rsi, maType, maLength);

  return { rsi, rsiMa };
}

export function getLatestIndicatorValues(
  bars: ReadonlyArray<Pick<CandleBar, 'close'>>,
  smaPeriod = 7,
  rsiPeriod = 14,
): { sma7: number | null; rsi14: number | null } {
  if (bars.length === 0) {
    return { sma7: null, rsi14: null };
  }
  const smaSeries = computeSmaSeries(bars, smaPeriod);
  const rsiSeries = computeRsiSeries(bars, rsiPeriod);
  return {
    sma7: smaSeries[smaSeries.length - 1] ?? null,
    rsi14: rsiSeries[rsiSeries.length - 1] ?? null,
  };
}

export interface RsiLiveState {
  period: number;
  prevClose: number;
  prevAvgGain: number;
  prevAvgLoss: number;
}

/**
 * Computes Wilder's RMA state up to the penultimate bar (bars[0..len-2]) so the active
 * live candle (bars[len-1]) can be evaluated in O(1) on every price tick with zero drift.
 */
export function computeRsiLiveState(
  bars: ReadonlyArray<Pick<CandleBar, 'close'>>,
  period = 14,
): RsiLiveState | null {
  const len = bars.length;
  // Need at least period + 2 bars so bar[len - 2] already has initialized Wilder RMA
  if (period <= 0 || len < period + 2) return null;

  let sumGain = 0;
  let sumLoss = 0;
  for (let i = 1; i <= period; i += 1) {
    const delta = bars[i].close - bars[i - 1].close;
    if (delta > 0) sumGain += delta;
    else if (delta < 0) sumLoss += -delta;
  }

  let avgGain = sumGain / period;
  let avgLoss = sumLoss / period;
  const alpha = 1 / period;

  const stopIdx = len - 1; // process up to len - 2 inclusive
  for (let i = period + 1; i < stopIdx; i += 1) {
    const delta = bars[i].close - bars[i - 1].close;
    const gain = delta > 0 ? delta : 0;
    const loss = delta < 0 ? -delta : 0;
    avgGain = alpha * gain + (1 - alpha) * avgGain;
    avgLoss = alpha * loss + (1 - alpha) * avgLoss;
  }

  return {
    period,
    prevClose: bars[stopIdx - 1].close,
    prevAvgGain: avgGain,
    prevAvgLoss: avgLoss,
  };
}

export function evaluateRsiFromLiveState(
  state: RsiLiveState,
  liveClose: number,
): number {
  const delta = liveClose - state.prevClose;
  const gain = delta > 0 ? delta : 0;
  const loss = delta < 0 ? -delta : 0;
  const alpha = 1 / state.period;
  const avgGain = alpha * gain + (1 - alpha) * state.prevAvgGain;
  const avgLoss = alpha * loss + (1 - alpha) * state.prevAvgLoss;
  if (avgGain === 0 && avgLoss === 0) return 50;
  if (avgLoss === 0) return 100;
  if (avgGain === 0) return 0;
  const rs = avgGain / avgLoss;
  return 100 - 100 / (1 + rs);
}

