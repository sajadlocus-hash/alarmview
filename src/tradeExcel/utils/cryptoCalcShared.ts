import { CryptoTradeRow } from '../types/cryptoTrade';
import { EquityPoint, ExcelMode } from '../types/trade';
import { AppLang } from './cryptoI18n';
import { ENGLISH_MONTHS, PERSIAN_MONTHS } from './cryptoOptions';
import { formatDecimal } from './tradeCalculations';

export interface CryptoPartialStats {
  originalSize: number | null;
  closedPct: number;
  remainingPct: number;
  closedSize: number | null;
  remainingSize: number | null;
  remainingMargin: number | null;
  partialPnl: number | null;
  sliceCount: number;
}

export function computeCryptoPositionSize(row: CryptoTradeRow): number | null {
  if (
    row.margin === null ||
    row.leverage === null ||
    !Number.isFinite(row.margin) ||
    !Number.isFinite(row.leverage) ||
    row.margin <= 0 ||
    row.leverage <= 0
  ) {
    return null;
  }
  return row.margin * row.leverage;
}

export function computeCryptoPartialStats(
  row: CryptoTradeRow
): CryptoPartialStats {
  const originalSize = computeCryptoPositionSize(row);
  const partials = (row.partialCloses ?? []).filter(
    (p) => Number.isFinite(p.percent) && p.percent > 0
  );

  const rawClosedPct = partials.reduce((sum, p) => sum + p.percent, 0);
  const closedPct = Math.min(100, Math.max(0, rawClosedPct));
  const remainingPct = Math.max(0, 100 - closedPct);

  const closedSize =
    originalSize !== null ? (originalSize * closedPct) / 100 : null;
  const remainingSize =
    originalSize !== null ? (originalSize * remainingPct) / 100 : null;
  const remainingMargin =
    row.margin !== null && Number.isFinite(row.margin)
      ? (row.margin * remainingPct) / 100
      : null;

  let partialPnl: number | null = null;
  if (
    partials.length > 0 &&
    originalSize !== null &&
    row.entryPrice !== null &&
    row.entryPrice > 0 &&
    (row.side === 'Long' || row.side === 'Short')
  ) {
    const dir = row.side === 'Long' ? 1 : -1;
    let sum = 0;
    let hasValidPrice = false;
    let remainingBudgetPct = 100;
    for (const slice of partials) {
      if (remainingBudgetPct <= 0) break;
      const effectivePct = Math.min(slice.percent, remainingBudgetPct);
      remainingBudgetPct -= effectivePct;
      if (slice.price !== null && Number.isFinite(slice.price)) {
        const sliceSize = (originalSize * effectivePct) / 100;
        const gross =
          dir * ((slice.price - row.entryPrice) / row.entryPrice) * sliceSize;
        const fee = slice.fee && Number.isFinite(slice.fee) ? slice.fee : 0;
        sum += gross - fee;
        hasValidPrice = true;
      }
    }
    if (hasValidPrice) {
      partialPnl = sum;
    }
  }

  return {
    originalSize,
    closedPct,
    remainingPct,
    closedSize,
    remainingSize,
    remainingMargin,
    partialPnl,
    sliceCount: partials.length,
  };
}

export function computeCryptoNetPnl(row: CryptoTradeRow): number | null {
  const stats = computeCryptoPartialStats(row);
  const originalSize = stats.originalSize;
  const fee = row.fee !== null && Number.isFinite(row.fee) ? row.fee : 0;

  if (
    originalSize === null ||
    row.entryPrice === null ||
    row.entryPrice <= 0 ||
    (row.side !== 'Long' && row.side !== 'Short')
  ) {
    return null;
  }

  const dir = row.side === 'Long' ? 1 : -1;
  let total = 0;
  let hasComponent = false;

  if (stats.partialPnl !== null) {
    total += stats.partialPnl;
    hasComponent = true;
  }

  if (
    row.exitPrice !== null &&
    Number.isFinite(row.exitPrice) &&
    stats.remainingPct > 0
  ) {
    const remSize = (originalSize * stats.remainingPct) / 100;
    const remGross =
      dir * ((row.exitPrice - row.entryPrice) / row.entryPrice) * remSize;
    total += remGross;
    hasComponent = true;
  }

  if (!hasComponent) return null;
  return total - fee;
}

export function computeCryptoRealizedPnl(row: CryptoTradeRow): number | null {
  if (row.manualPnl !== null && Number.isFinite(row.manualPnl)) {
    return row.manualPnl;
  }

  const stats = computeCryptoPartialStats(row);
  const fee = row.fee !== null && Number.isFinite(row.fee) ? row.fee : 0;

  if (row.exitPrice !== null && Number.isFinite(row.exitPrice)) {
    return computeCryptoNetPnl(row);
  }

  if (stats.partialPnl !== null) {
    return stats.partialPnl - fee;
  }

  return null;
}

export function getEffectiveCryptoStatus(
  row: CryptoTradeRow,
  realizedPnl?: number | null
): 'Open' | 'Win' | 'Loss' | 'BE' {
  if (
    row.status === 'Open' ||
    row.status === 'Win' ||
    row.status === 'Loss' ||
    row.status === 'BE'
  ) {
    return row.status;
  }
  const pnl =
    realizedPnl !== undefined ? realizedPnl : computeCryptoRealizedPnl(row);
  if (pnl === null) return 'Open';
  if (pnl > 0.0001) return 'Win';
  if (pnl < -0.0001) return 'Loss';
  return 'BE';
}

export function computeCryptoRR(row: CryptoTradeRow): number | null {
  if (
    row.entryPrice === null ||
    row.stopLoss === null ||
    row.takeProfit === null ||
    !Number.isFinite(row.entryPrice) ||
    !Number.isFinite(row.stopLoss) ||
    !Number.isFinite(row.takeProfit)
  ) {
    return null;
  }

  const risk = Math.abs(row.entryPrice - row.stopLoss);
  const reward = Math.abs(row.takeProfit - row.entryPrice);
  if (risk <= 0 || reward <= 0) return null;

  if (row.side === 'Long') {
    if (row.stopLoss >= row.entryPrice || row.takeProfit <= row.entryPrice) {
      return null;
    }
  } else if (row.side === 'Short') {
    if (row.stopLoss <= row.entryPrice || row.takeProfit >= row.entryPrice) {
      return null;
    }
  }

  return reward / risk;
}

export interface BreakdownStat {
  name: string;
  count: number;
  wins: number;
  losses: number;
  winRate: number;
  netPnl: number;
}

export interface CryptoAnalyticsStats {
  totalTrades: number;
  closedTrades: number;
  openTrades: number;
  wins: number;
  losses: number;
  winRate: number;
  profitFactor: number | null;
  totalMargin: number;
  totalFees: number;
  totalNetPnl: number;
  currentBalance: number;
  returnOnAccountPct: number;
  maxDrawdownUsd: number;
  maxDrawdownPct: number;
  avgPlannedRR: number | null;
  avgWin: number;
  avgLoss: number;
  bestTrade: { symbol: string; pnl: number } | null;
  worstTrade: { symbol: string; pnl: number } | null;
  equityCurve: EquityPoint[];
  byCoin: BreakdownStat[];
  bySide: BreakdownStat[];
  byExchange: BreakdownStat[];
}

export function computeCryptoAnalytics(
  rows: CryptoTradeRow[],
  initialBalance: number,
  labels: {
    baseLabel: string;
    openPartialLabel: string;
    sideLong: string;
    sideShort: string;
  },
  lang: AppLang = 'en'
): CryptoAnalyticsStats {
  const safeBase = Number.isFinite(initialBalance) ? initialBalance : 0;
  let closedTrades = 0;
  let openTrades = 0;
  let wins = 0;
  let losses = 0;
  let grossWins = 0;
  let grossLosses = 0;
  let totalMargin = 0;
  let totalFees = 0;
  let totalNetPnl = 0;
  let rrSum = 0;
  let rrCount = 0;

  let bestTrade: { symbol: string; pnl: number } | null = null;
  let worstTrade: { symbol: string; pnl: number } | null = null;

  const equityCurve: EquityPoint[] = [
    {
      index: 0,
      label: labels.baseLabel,
      symbol: 'BASE',
      pnl: 0,
      balance: safeBase,
    },
  ];

  let runningBalance = safeBase;
  let peakBalance = safeBase;
  let maxDrawdownUsd = 0;
  let maxDrawdownPct = 0;

  const coinMap = new Map<
    string,
    { count: number; wins: number; losses: number; netPnl: number }
  >();
  const sideMap = new Map<
    string,
    { count: number; wins: number; losses: number; netPnl: number }
  >();
  const exMap = new Map<
    string,
    { count: number; wins: number; losses: number; netPnl: number }
  >();

  const bump = (
    map: Map<
      string,
      { count: number; wins: number; losses: number; netPnl: number }
    >,
    key: string,
    pnl: number,
    isWin: boolean,
    isLoss: boolean
  ) => {
    const prev = map.get(key) ?? { count: 0, wins: 0, losses: 0, netPnl: 0 };
    prev.count += 1;
    if (isWin) prev.wins += 1;
    if (isLoss) prev.losses += 1;
    prev.netPnl += pnl;
    map.set(key, prev);
  };

  rows.forEach((row, idx) => {
    totalMargin += row.margin ?? 0;
    const partialSliceFees = (row.partialCloses ?? []).reduce(
      (acc, p) => acc + (p.fee && Number.isFinite(p.fee) ? p.fee : 0),
      0
    );
    totalFees += (row.fee ?? 0) + partialSliceFees;

    const rr = computeCryptoRR(row);
    if (rr !== null && Number.isFinite(rr)) {
      rrSum += rr;
      rrCount += 1;
    }

    const pnl = computeCryptoRealizedPnl(row);
    const effectiveStatus = getEffectiveCryptoStatus(row, pnl);
    const isOpen = effectiveStatus === 'Open';
    const symbol = row.coin?.trim() || `#${idx + 1}`;

    if (isOpen) {
      openTrades += 1;
      if (pnl !== null && Math.abs(pnl) > 0.00001) {
        totalNetPnl += pnl;
        runningBalance += pnl;
        equityCurve.push({
          index: equityCurve.length,
          label: labels.openPartialLabel,
          symbol,
          pnl,
          balance: runningBalance,
        });
        if (runningBalance > peakBalance) peakBalance = runningBalance;
        const dd = peakBalance - runningBalance;
        if (dd > maxDrawdownUsd) {
          maxDrawdownUsd = dd;
          maxDrawdownPct = peakBalance > 0 ? (dd / peakBalance) * 100 : 0;
        }
      }
      return;
    }

    closedTrades += 1;
    const effectivePnl = pnl ?? 0;
    totalNetPnl += effectivePnl;

    let isWin = false;
    let isLoss = false;
    if (pnl !== null) {
      if (pnl > 0.0001) {
        wins += 1;
        grossWins += pnl;
        isWin = true;
      } else if (pnl < -0.0001) {
        losses += 1;
        grossLosses += Math.abs(pnl);
        isLoss = true;
      }
    } else if (row.status === 'Win') {
      wins += 1;
      isWin = true;
    } else if (row.status === 'Loss') {
      losses += 1;
      isLoss = true;
    }

    if (bestTrade === null || effectivePnl > bestTrade.pnl) {
      bestTrade = { symbol, pnl: effectivePnl };
    }
    if (worstTrade === null || effectivePnl < worstTrade.pnl) {
      worstTrade = { symbol, pnl: effectivePnl };
    }

    runningBalance += effectivePnl;
    const dateLabel =
      row.day && row.month && row.month >= 1 && row.month <= 12
        ? lang === 'fa'
          ? `${row.day} ${PERSIAN_MONTHS[row.month - 1]}`
          : `${row.day} ${ENGLISH_MONTHS[row.month - 1].slice(0, 3)}`
        : `#${idx + 1}`;
    equityCurve.push({
      index: equityCurve.length,
      label: dateLabel,
      symbol,
      pnl: effectivePnl,
      balance: runningBalance,
    });

    if (runningBalance > peakBalance) {
      peakBalance = runningBalance;
    }
    const dd = peakBalance - runningBalance;
    if (dd > maxDrawdownUsd) {
      maxDrawdownUsd = dd;
      maxDrawdownPct = peakBalance > 0 ? (dd / peakBalance) * 100 : 0;
    }

    bump(coinMap, symbol, effectivePnl, isWin, isLoss);

    if (row.side === 'Long') {
      bump(sideMap, labels.sideLong, effectivePnl, isWin, isLoss);
    } else if (row.side === 'Short') {
      bump(sideMap, labels.sideShort, effectivePnl, isWin, isLoss);
    }

    const ex = row.exchange?.trim();
    if (ex) {
      bump(exMap, ex, effectivePnl, isWin, isLoss);
    }
  });

  const toList = (
    map: Map<
      string,
      { count: number; wins: number; losses: number; netPnl: number }
    >
  ): BreakdownStat[] =>
    Array.from(map.entries())
      .map(([name, st]) => {
        const dec = st.wins + st.losses;
        return {
          name,
          count: st.count,
          wins: st.wins,
          losses: st.losses,
          winRate: dec > 0 ? (st.wins / dec) * 100 : 0,
          netPnl: st.netPnl,
        };
      })
      .sort((a, b) => b.netPnl - a.netPnl);

  const decisive = wins + losses;
  const winRate = decisive > 0 ? (wins / decisive) * 100 : 0;
  const profitFactor =
    grossLosses > 0 ? grossWins / grossLosses : grossWins > 0 ? Infinity : null;
  const currentBalance = safeBase + totalNetPnl;
  const returnOnAccountPct = safeBase > 0 ? (totalNetPnl / safeBase) * 100 : 0;

  return {
    totalTrades: rows.length,
    closedTrades,
    openTrades,
    wins,
    losses,
    winRate,
    profitFactor:
      profitFactor !== null && Number.isFinite(profitFactor)
        ? profitFactor
        : null,
    totalMargin,
    totalFees,
    totalNetPnl,
    currentBalance,
    returnOnAccountPct,
    maxDrawdownUsd,
    maxDrawdownPct,
    avgPlannedRR: rrCount > 0 ? rrSum / rrCount : null,
    avgWin: wins > 0 ? grossWins / wins : 0,
    avgLoss: losses > 0 ? grossLosses / losses : 0,
    bestTrade,
    worstTrade,
    equityCurve,
    byCoin: toList(coinMap),
    bySide: toList(sideMap),
    byExchange: toList(exMap),
  };
}

export interface CardMetrics {
  exchangeTitle: string;
  modeLabel: string;
  sideLabel: string;
  isShort: boolean;
  isPositive: boolean;
  coinTitle: string;
  statusText: string;
  timestampStr: string;
  entryVal: string;
  exitOrTpLabel: string;
  exitOrTpVal: string;
  slVal: string;
  pnl: number | null;
  roePct: number | null;
  rr: number | null;
  originalSize: number | null;
  closedPct: number;
  remainingPct: number;
}

export function extractPnlCardMetrics(
  row: CryptoTradeRow,
  excelMode: ExcelMode,
  lang: AppLang = 'en'
): CardMetrics {
  const isFa = lang === 'fa';
  const partialStats = computeCryptoPartialStats(row);
  const pnl = computeCryptoRealizedPnl(row);
  const rr = computeCryptoRR(row);
  const roePct =
    pnl !== null && row.margin !== null && row.margin > 0
      ? (pnl / row.margin) * 100
      : null;

  const isShort = row.side === 'Short';
  const sideText = isFa
    ? row.side === 'Long'
      ? 'لانگ'
      : row.side === 'Short'
        ? 'شورت'
        : 'پوزیشن'
    : row.side === 'Long'
      ? 'LONG'
      : row.side === 'Short'
        ? 'SHORT'
        : 'POSITION';
  const levStr = row.leverage !== null ? ` ${row.leverage}X` : '';

  const monthName =
    row.month && row.month >= 1 && row.month <= 12
      ? isFa
        ? PERSIAN_MONTHS[row.month - 1]
        : ENGLISH_MONTHS[row.month - 1].slice(0, 3).toUpperCase()
      : '';
  const datePart = [
    row.day ? String(row.day).padStart(2, '0') : '',
    monthName,
    row.year ? String(row.year) : '',
  ]
    .filter(Boolean)
    .join(' ');
  const timePart =
    row.hour !== null && row.minute !== null
      ? `${String(row.hour).padStart(2, '0')}:${String(row.minute).padStart(2, '0')}`
      : '';

  const effectiveStatus = getEffectiveCryptoStatus(row, pnl);
  const isPositive =
    pnl !== null ? pnl >= 0 : effectiveStatus !== 'Loss';

  const statusText = isFa
    ? effectiveStatus === 'Win'
      ? 'سود'
      : effectiveStatus === 'Loss'
        ? 'ضرر'
        : effectiveStatus === 'BE'
          ? 'سربه‌سر'
          : 'باز'
    : effectiveStatus === 'Win'
      ? 'WIN'
      : effectiveStatus === 'Loss'
        ? 'LOSS'
        : effectiveStatus === 'BE'
          ? 'BREAKEVEN'
          : 'OPEN';

  return {
    exchangeTitle: (row.exchange?.trim() || (isFa ? 'اکسل ترید' : 'TRADE EXCEL')).toUpperCase(),
    modeLabel: isFa
      ? excelMode === 'live'
        ? 'اکسل ترید'
        : excelMode === 'backtest'
          ? 'بک‌تست'
          : excelMode === 'forward'
            ? 'فوروارد تست'
            : 'پراپ'
      : excelMode === 'live'
        ? 'TRADE EXCEL'
        : excelMode === 'backtest'
          ? 'BACKTEST'
          : excelMode === 'forward'
            ? 'FORWARD TEST'
            : 'PROP',
    sideLabel: `${sideText}${levStr}`,
    isShort,
    isPositive,
    coinTitle: (row.coin?.trim() || 'CRYPTO/USDT').toUpperCase(),
    statusText,
    timestampStr:
      [datePart, timePart].filter(Boolean).join(' · ') ||
      (isFa ? 'ورود تاییدشده' : 'VERIFIED ENTRY'),
    entryVal: formatDecimal(row.entryPrice, 5),
    exitOrTpLabel:
      row.exitPrice !== null
        ? isFa
          ? 'قیمت خروج'
          : 'EXIT PRICE'
        : isFa
          ? 'حد سود'
          : 'TAKE PROFIT',
    exitOrTpVal:
      row.exitPrice !== null
        ? formatDecimal(row.exitPrice, 5)
        : formatDecimal(row.takeProfit, 5),
    slVal: formatDecimal(row.stopLoss, 5),
    pnl,
    roePct,
    rr,
    originalSize: partialStats.originalSize,
    closedPct: partialStats.closedPct,
    remainingPct: partialStats.remainingPct,
  };
}
