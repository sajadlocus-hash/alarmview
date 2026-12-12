import type {
  AppCategory,
  BtcVolumeFilterConfig,
  CoinDelta,
  CoinItem,
  FilterMetric,
  FilterRule,
  ListingAgeFilter,
  QuoteCurrency,
  SortKey,
  SortOrder,
  TrendFilterConfig,
  TrendPairScope,
  TrendTimeframe,
} from '../shared/types.ts';
import { cleanCoinSymbol } from './formatters.ts';

export interface FilterCoinsOptions {
  search: string;
  category: AppCategory;
  groupCoinCodes: string[] | null;
  watchlistOnly: boolean;
  favorites: string[];
  excludeStablecoins: boolean;
  rules: FilterRule[];
  btcVolumeFilter: BtcVolumeFilterConfig;
  listingAgeFilter?: ListingAgeFilter;
  trendFilter?: TrendFilterConfig;
  quoteCurrency?: QuoteCurrency;
}

const CLIENT_STABLECOIN_CODES = new Set([
  'USDT',
  'USDC',
  'DAI',
  'SDAI',
  'USDE',
  'SUSDE',
  'FDUSD',
  'TUSD',
  'USDD',
  'PYUSD',
  'FRAX',
  'SFRAX',
  'BUSD',
  'RLUSD',
  'USD1',
  'USDS',
  'SUSDS',
  'USDG',
  'USDP',
  'GUSD',
  'LUSD',
  'CRVUSD',
  'EURC',
  'EURT',
  'EURS',
  'EURI',
  'AEUR',
  'EURCV',
  'USDT0',
  'BSC-USD',
  'CUSD',
  'USD0',
  'USYC',
  'MIMATIC',
  'USDCE',
  'SYRUPUSDC',
  'SYRUPUSDT',
  'ZUSD',
  'SUSD',
  'DUSD',
  'HUSD',
  'USDX',
  'USDN',
  'USTC',
  'USDB',
  'MUSD',
  'USDM',
  'USDL',
  'USR',
  'GHO',
  'DOLA',
  'ALUSD',
  'OUSD',
  'MKUSD',
  'FEI',
  'MIM',
  'USDTB',
  'USDF',
  'USDY',
  'USDZ',
  'USDC0',
  'TGBP',
  'XSGD',
  'GYEN',
  'CNHT',
  'IDRT',
  'BRZ',
  'TRYB',
  'USDK',
  'USDJ',
  'BKRW',
  'VAI',
  'RUSD',
]);

export function isStablecoinCoin(
  coin: Pick<CoinItem, 'code' | 'name' | 'isStablecoin' | 'mappedCategory' | 'rate'>,
): boolean {
  if (coin.isStablecoin || coin.mappedCategory === 'Stablecoins') return true;
  const rawUp = coin.code.trim().toUpperCase();
  const up = rawUp.replace(/^_+/, '') || rawUp;
  if (CLIENT_STABLECOIN_CODES.has(rawUp) || CLIENT_STABLECOIN_CODES.has(up)) {
    return true;
  }
  const lowName = coin.name.trim().toLowerCase();
  if (
    rawUp === '_____U' ||
    (up === 'U' &&
      (lowName === 'u' ||
        (typeof coin.rate === 'number' && coin.rate > 0.95 && coin.rate < 1.05)))
  ) {
    return true;
  }
  if (up === 'STABLE' && (rawUp.startsWith('_') || lowName.includes('stable'))) {
    return true;
  }
  if (/^([A-Z]?USD[A-Z0-9]{0,4}|[A-Z0-9]{1,5}USD[0-9]?)$/.test(up) && up !== 'USD') {
    return true;
  }
  return (
    lowName.includes('stablecoin') ||
    lowName.includes('usd coin') ||
    lowName.includes('tether') ||
    lowName.includes('trueusd') ||
    lowName.includes('paypal usd') ||
    lowName.includes('first digital usd') ||
    lowName.includes('gemini dollar') ||
    lowName.includes('pax dollar') ||
    lowName.includes('euro coin')
  );
}

export function getCoinDeltaByTimeframe(
  coin: CoinItem,
  timeframe: TrendTimeframe,
  pairScope: TrendPairScope = 'quote',
  quoteCurrency: QuoteCurrency = 'USD',
): number | null {
  const source: CoinDelta =
    pairScope === 'btc' || quoteCurrency === 'BTC'
      ? (coin.deltaBtc ?? coin.delta)
      : coin.delta;
  switch (timeframe) {
    case '1h':
      return source.hour;
    case '24h':
      return source.day;
    case '7d':
      return source.week;
    case '30d':
      return source.month;
    case '90d':
      return source.quarter;
    case '1y':
      return source.year;
    default:
      return source.day;
  }
}

export function trendTimeframeToSortKey(timeframe: TrendTimeframe): SortKey {
  switch (timeframe) {
    case '1h':
      return 'delta1h';
    case '24h':
      return 'delta24h';
    case '7d':
      return 'delta7d';
    case '30d':
      return 'delta30d';
    case '90d':
      return 'delta90d';
    case '1y':
      return 'delta1y';
  }
}

function getMetricValue(
  coin: CoinItem,
  metric: FilterMetric,
  pairScope: TrendPairScope = 'quote',
  quoteCurrency: QuoteCurrency = 'USD',
): number | null {
  const deltaSrc: CoinDelta =
    pairScope === 'btc' || quoteCurrency === 'BTC'
      ? (coin.deltaBtc ?? coin.delta)
      : coin.delta;

  switch (metric) {
    case 'price':
      return coin.rate;
    case 'cap':
      return coin.cap;
    case 'volume':
      return coin.volume;
    case 'volumeBtc':
      return coin.volumeBtc;
    case 'liquidity':
      return coin.liquidity;
    case 'ath':
      return coin.allTimeHighUSD;
    case 'age':
      return coin.age ?? null;
    case 'delta1h':
      return deltaSrc.hour;
    case 'delta24h':
      return deltaSrc.day;
    case 'delta7d':
      return deltaSrc.week;
    case 'delta30d':
      return deltaSrc.month;
    case 'delta90d':
      return deltaSrc.quarter;
    case 'delta1y':
      return deltaSrc.year;
    default:
      return null;
  }
}

export function filterCoins(
  coins: CoinItem[],
  opts: FilterCoinsOptions,
): CoinItem[] {
  const q = opts.search.trim().toLowerCase();
  const favSet = opts.watchlistOnly
    ? new Set(opts.favorites.map((c) => c.toUpperCase()))
    : null;
  const groupSet = opts.groupCoinCodes
    ? new Set(opts.groupCoinCodes.map((c) => c.toUpperCase()))
    : null;

  const activeRules = opts.rules
    .map((r) => ({
      ...r,
      num: Number(r.value.trim()),
    }))
    .filter((r) => r.value.trim() !== '' && Number.isFinite(r.num));

  const btcEnabled =
    opts.btcVolumeFilter.enabled && opts.btcVolumeFilter.timeframe === '24h';
  const btcMin =
    btcEnabled && opts.btcVolumeFilter.min.trim() !== ''
      ? Number(opts.btcVolumeFilter.min.trim())
      : null;
  const btcMax =
    btcEnabled && opts.btcVolumeFilter.max.trim() !== ''
      ? Number(opts.btcVolumeFilter.max.trim())
      : null;

  const trend = opts.trendFilter;
  const pairScope = trend?.pairScope ?? 'quote';
  const quoteCurrency = opts.quoteCurrency ?? 'USD';

  return coins.filter((coin) => {
    const upper = coin.code.toUpperCase();

    // Permanently exclude all stablecoins from Market screener, search, and filters
    if (isStablecoinCoin(coin)) {
      return false;
    }

    if (favSet && !favSet.has(upper)) {
      return false;
    }

    if (groupSet) {
      if (!groupSet.has(upper)) return false;
    } else if (opts.category !== 'All' && coin.mappedCategory !== opts.category) {
      return false;
    }

    if (q) {
      const cleanSym = cleanCoinSymbol(coin.code).toLowerCase();
      const matchCode = coin.code.toLowerCase().includes(q) || cleanSym.includes(q);
      const matchName = coin.name.toLowerCase().includes(q);
      if (!matchCode && !matchName) return false;
    }

    for (const rule of activeRules) {
      const val = getMetricValue(coin, rule.metric, pairScope, quoteCurrency);
      if (val === null || !Number.isFinite(val)) return false;
      if (rule.condition === 'gte' && val < rule.num) return false;
      if (rule.condition === 'lte' && val > rule.num) return false;
    }

    if (btcMin !== null && Number.isFinite(btcMin)) {
      const bv = coin.volumeBtc;
      if (bv === null || !Number.isFinite(bv) || bv < btcMin) return false;
    }

    if (btcMax !== null && Number.isFinite(btcMax)) {
      const bv = coin.volumeBtc;
      if (bv === null || !Number.isFinite(bv) || bv > btcMax) return false;
    }

    const ageMode = opts.listingAgeFilter ?? 'all';
    if (ageMode === 'new90') {
      const age = coin.age;
      if (age === null || age === undefined || !Number.isFinite(age) || age > 90) {
        return false;
      }
    } else if (ageMode === 'new30') {
      const age = coin.age;
      if (age === null || age === undefined || !Number.isFinite(age) || age > 30) {
        return false;
      }
    }

    if (trend && trend.direction !== 'all') {
      // Exclude BTC itself when explicitly separating BTC-pair bullish/bearish movers (BTC/BTC is always 0%)
      if ((pairScope === 'btc' || quoteCurrency === 'BTC') && upper === 'BTC') {
        return false;
      }
      const deltaVal = getCoinDeltaByTimeframe(
        coin,
        trend.timeframe,
        pairScope,
        quoteCurrency,
      );
      if (deltaVal === null || !Number.isFinite(deltaVal)) return false;
      if (trend.direction === 'bullish' && deltaVal <= 0.005) return false;
      if (trend.direction === 'bearish' && deltaVal >= -0.005) return false;
    }

    return true;
  });
}

export function countTrendDirections(
  coins: CoinItem[],
  timeframe: TrendTimeframe,
  pairScope: TrendPairScope,
  quoteCurrency: QuoteCurrency,
): { bullish: number; bearish: number } {
  let bullish = 0;
  let bearish = 0;
  const isBtcPair = pairScope === 'btc' || quoteCurrency === 'BTC';
  for (const coin of coins) {
    if (isBtcPair && coin.code.toUpperCase() === 'BTC') continue;
    const val = getCoinDeltaByTimeframe(coin, timeframe, pairScope, quoteCurrency);
    if (val === null || !Number.isFinite(val)) continue;
    if (val > 0.005) bullish += 1;
    else if (val < -0.005) bearish += 1;
  }
  return { bullish, bearish };
}

function getSortValue(
  coin: CoinItem,
  key: SortKey,
  pairScope: TrendPairScope = 'quote',
  quoteCurrency: QuoteCurrency = 'USD',
): number | string | null {
  const deltaSrc: CoinDelta =
    pairScope === 'btc' || quoteCurrency === 'BTC'
      ? (coin.deltaBtc ?? coin.delta)
      : coin.delta;

  switch (key) {
    case 'rank':
      return coin.rank;
    case 'name':
      return coin.name.toLowerCase();
    case 'code':
      return cleanCoinSymbol(coin.code).toLowerCase();
    case 'rate':
      return coin.rate;
    case 'cap':
      return coin.cap;
    case 'volume':
      return coin.volume;
    case 'liquidity':
      return coin.liquidity;
    case 'allTimeHighUSD':
      return coin.allTimeHighUSD;
    case 'delta1h':
      return deltaSrc.hour;
    case 'delta24h':
      return deltaSrc.day;
    case 'delta7d':
      return deltaSrc.week;
    case 'delta30d':
      return deltaSrc.month;
    case 'delta90d':
      return deltaSrc.quarter;
    case 'delta1y':
      return deltaSrc.year;
    default:
      return coin.rank;
  }
}

export function sortCoins(
  coins: CoinItem[],
  sortKey: SortKey,
  sortOrder: SortOrder,
  pairScope: TrendPairScope = 'quote',
  quoteCurrency: QuoteCurrency = 'USD',
): CoinItem[] {
  const dir = sortOrder === 'asc' ? 1 : -1;
  return [...coins].sort((a, b) => {
    const va = getSortValue(a, sortKey, pairScope, quoteCurrency);
    const vb = getSortValue(b, sortKey, pairScope, quoteCurrency);

    if (va === null && vb === null) return a.rank - b.rank;
    if (va === null) return 1;
    if (vb === null) return -1;

    if (typeof va === 'string' && typeof vb === 'string') {
      const cmp = va.localeCompare(vb);
      return cmp !== 0 ? cmp * dir : a.rank - b.rank;
    }

    const diff = Number(va) - Number(vb);
    return diff !== 0 ? diff * dir : a.rank - b.rank;
  });
}
