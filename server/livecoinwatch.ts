import type {
  ApiStatusInfo,
  AppCategory,
  ChartTimeframe,
  CoinDelta,
  CoinHistoryPoint,
  CoinItem,
  CoinSingleDetail,
  MarketOverview,
  QuoteCurrency,
  SpotChanges,
} from '../src/liveCoinWatch/shared/types.ts';
import {
  broadcastMarketUpdate,
  canServeBackgroundLcwRequest,
  ensureControlCenterInitialized,
  executeLcwRequest,
  getRuntimeControlState,
  getSharedMarketSnapshot,
  registerCentralMarketCollector,
  setSharedCoins,
  setSharedOverview,
} from './lcwControlCenter.ts';
import { getExchangeOhlcvForCoin } from './market.ts';

interface CacheEntry<T> {
  data: T;
  expiresAt: number;
}

const MAX_CACHE_ENTRIES = 400;

function setBoundedCache<T>(
  cache: Map<string, CacheEntry<T>>,
  key: string,
  entry: CacheEntry<T>,
  maxEntries = MAX_CACHE_ENTRIES,
): void {
  if (cache.size >= maxEntries && !cache.has(key)) {
    const now = Date.now();
    for (const [k, v] of cache) {
      if (v.expiresAt <= now) {
        cache.delete(k);
      }
    }
    while (cache.size >= maxEntries) {
      const oldestKey = cache.keys().next().value;
      if (oldestKey === undefined) break;
      cache.delete(oldestKey);
    }
  }
  cache.set(key, entry);
}

const historyCache = new Map<
  string,
  CacheEntry<{ history: CoinHistoryPoint[]; source: string; spotChanges?: SpotChanges }>
>();
const sparklineCache = new Map<string, CacheEntry<number[]>>();
const sparklineMissCache = new Map<string, number>();
const liquidityCache = new Map<string, CacheEntry<number | null>>();
const liquidityMissCache = new Map<string, number>();
const singleCoinCache = new Map<string, CacheEntry<CoinSingleDetail>>();
const newestCoinsCache: { expiresAt: number; raw: LcwRawListCoin[] } = {
  expiresAt: 0,
  raw: [],
};

interface LcwRawListCoin {
  code?: string;
  name?: string;
  rank?: number;
  age?: number;
  png32?: string;
  png64?: string;
  webp64?: string;
  color?: string;
  rate?: number;
  volume?: number;
  cap?: number;
  liquidity?: number;
  circulatingSupply?: number;
  totalSupply?: number;
  maxSupply?: number;
  allTimeHighUSD?: number;
  exchanges?: number;
  markets?: number;
  pairs?: number;
  categories?: string[];
  delta?: {
    hour?: number;
    day?: number;
    week?: number;
    month?: number;
    quarter?: number;
    year?: number;
  };
}

const STABLECOIN_CODES = new Set([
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

const ALLOWED_ICON_HOSTS = new Set([
  'lcw.nyc3.cdn.digitaloceanspaces.com',
  'www.livecoinwatch.com',
  'assets.coingecko.com',
  'coin-images.coingecko.com',
]);

const iconAssetCache = new Map<
  string,
  CacheEntry<{ buffer: Buffer; contentType: string }>
>();

const COIN_CATEGORY_MAP: Record<string, AppCategory> = {
  BTC: 'Layer 1',
  ETH: 'Layer 1',
  SOL: 'Layer 1',
  BNB: 'Layer 1',
  XRP: 'Layer 1',
  ADA: 'Layer 1',
  AVAX: 'Layer 1',
  SUI: 'Layer 1',
  TON: 'Layer 1',
  DOT: 'Layer 1',
  TRX: 'Layer 1',
  APT: 'Layer 1',
  ATOM: 'Layer 1',
  HBAR: 'Layer 1',
  SEI: 'Layer 1',
  KAS: 'Layer 1',
  LTC: 'Layer 1',
  BCH: 'Layer 1',
  XLM: 'Layer 1',
  ICP: 'Layer 1',
  ALGO: 'Layer 1',
  FTM: 'Layer 1',
  S: 'Layer 1',
  EGLD: 'Layer 1',
  FLOW: 'Layer 1',
  ETC: 'Layer 1',
  XTZ: 'Layer 1',
  XMR: 'Layer 1',
  ZEC: 'Layer 1',
  CRO: 'Layer 1',
  OKB: 'Layer 1',
  BGB: 'Layer 1',
  GT: 'Layer 1',
  ARB: 'Layer 2',
  OP: 'Layer 2',
  POL: 'Layer 2',
  MATIC: 'Layer 2',
  MNT: 'Layer 2',
  STRK: 'Layer 2',
  IMX: 'Layer 2',
  STX: 'Layer 2',
  METIS: 'Layer 2',
  ZK: 'Layer 2',
  BASE: 'Layer 2',
  UNI: 'DeFi',
  AAVE: 'DeFi',
  LINK: 'DeFi',
  MKR: 'DeFi',
  SKY: 'DeFi',
  LDO: 'DeFi',
  ENA: 'DeFi',
  JUP: 'DeFi',
  PENDLE: 'DeFi',
  CRV: 'DeFi',
  ONDO: 'DeFi',
  RUNE: 'DeFi',
  CAKE: 'DeFi',
  SNX: 'DeFi',
  COMP: 'DeFi',
  RAY: 'DeFi',
  DYDX: 'DeFi',
  HYPE: 'DeFi',
  MORPHO: 'DeFi',
  WLFI: 'DeFi',
  ASTER: 'DeFi',
  RENDER: 'AI',
  RNDR: 'AI',
  TAO: 'AI',
  FET: 'AI',
  NEAR: 'AI',
  WLD: 'AI',
  GRT: 'AI',
  INJ: 'AI',
  VIRTUAL: 'AI',
  AKT: 'AI',
  AR: 'AI',
  FIL: 'AI',
  THETA: 'AI',
  AIOZ: 'AI',
  DOGE: 'Meme',
  SHIB: 'Meme',
  PEPE: 'Meme',
  WIF: 'Meme',
  BONK: 'Meme',
  FLOKI: 'Meme',
  TRUMP: 'Meme',
  PENGU: 'Meme',
  SPX: 'Meme',
  FARTCOIN: 'Meme',
  PUMP: 'Meme',
  BRETT: 'Meme',
  POPCAT: 'Meme',
  MOG: 'Meme',
  NEIRO: 'Meme',
  TURBO: 'Meme',
};

export function sanitizeQuoteCurrency(raw: unknown): QuoteCurrency {
  const up = typeof raw === 'string' ? raw.trim().toUpperCase() : 'USD';
  return up === 'BTC' ? 'BTC' : 'USD';
}

export function sanitizeChartTimeframe(raw: unknown): ChartTimeframe {
  const low = typeof raw === 'string' ? raw.trim().toLowerCase() : '1h';
  if (
    low === '5m' ||
    low === '15m' ||
    low === '1h' ||
    low === '4h' ||
    low === '1d' ||
    low === '7d' ||
    low === '30d' ||
    low === '90d' ||
    low === '1y'
  ) {
    return low;
  }
  return '1h';
}

function sanitizeLcwCode(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
}

function stripLeadingUnderscores(code: string): string {
  return code.replace(/^_+/, '') || code;
}

function isStablecoinSymbol(
  code: string,
  name: string,
  categories?: string[],
  rate?: number | null,
): boolean {
  const rawUp = code.trim().toUpperCase();
  const up = stripLeadingUnderscores(rawUp);
  if (STABLECOIN_CODES.has(rawUp) || STABLECOIN_CODES.has(up)) return true;

  // LiveCoinWatch includes underscore-prefixed fiat stablecoins such as _____U ("U") and __STABLE ("Stable")
  const lowName = name.trim().toLowerCase();
  if (rawUp === '_____U' || (up === 'U' && (lowName === 'u' || (typeof rate === 'number' && rate > 0.95 && rate < 1.05)))) {
    return true;
  }
  if (up === 'STABLE' && (rawUp.startsWith('_') || lowName.includes('stable'))) {
    return true;
  }

  // Generic USD-pegged ticker patterns (e.g., AUSD, XUSD, USDH, USDF, USDCE, USD1)
  if (/^([A-Z]?USD[A-Z0-9]{0,4}|[A-Z0-9]{1,5}USD[0-9]?)$/.test(up) && up !== 'USD') {
    return true;
  }

  if (
    Array.isArray(categories) &&
    categories.some((c) => c.toLowerCase().includes('stable'))
  ) {
    return true;
  }
  if (
    lowName.includes('stablecoin') ||
    lowName.includes('usd coin') ||
    lowName.includes('tether') ||
    lowName.includes('trueusd') ||
    lowName.includes('paypal usd') ||
    lowName.includes('first digital usd') ||
    lowName.includes('gemini dollar') ||
    lowName.includes('pax dollar') ||
    lowName.includes('euro coin')
  ) {
    return true;
  }
  return (
    (lowName.includes('usd') || lowName.includes('dollar') || lowName.includes('euro')) &&
    (lowName.includes('tether') || lowName.includes('stable') || lowName.includes('pegged'))
  );
}

function mapCategory(
  code: string,
  name: string,
  isStable: boolean,
  categories?: string[],
): AppCategory {
  if (isStable) return 'Stablecoins';
  const preset = COIN_CATEGORY_MAP[stripLeadingUnderscores(code.toUpperCase())];
  if (preset) return preset;
  if (Array.isArray(categories)) {
    const joined = categories.join(' ').toLowerCase();
    if (joined.includes('stable')) return 'Stablecoins';
    if (joined.includes('meme')) return 'Meme';
    if (joined.includes('ai') || joined.includes('artificial')) return 'AI';
    if (joined.includes('layer 2') || joined.includes('layer2') || joined.includes('rollup')) {
      return 'Layer 2';
    }
    if (joined.includes('defi') || joined.includes('dex') || joined.includes('lending')) {
      return 'DeFi';
    }
    if (joined.includes('layer 1') || joined.includes('layer1') || joined.includes('smart')) {
      return 'Layer 1';
    }
  }
  const low = name.toLowerCase();
  if (low.includes('doge') || low.includes('pepe') || low.includes('shib') || low.includes('inu')) {
    return 'Meme';
  }
  return 'Other';
}

function normalizeFinite(val: unknown): number | null {
  return typeof val === 'number' && Number.isFinite(val) ? val : null;
}

function lcwDeltaToPct(ratio: unknown): number | null {
  if (typeof ratio !== 'number' || !Number.isFinite(ratio) || ratio <= 0) {
    return null;
  }
  return (ratio - 1) * 100;
}

function downsampleSparkline(values: number[], targetCount: number): number[] {
  const clean = values.filter((v) => typeof v === 'number' && Number.isFinite(v));
  if (clean.length <= targetCount) return clean;
  const out: number[] = [];
  const step = (clean.length - 1) / (targetCount - 1);
  for (let i = 0; i < targetCount; i += 1) {
    out.push(clean[Math.round(i * step)]);
  }
  return out;
}

function getCachedBtcUsdRate(): number {
  const shared = getSharedMarketSnapshot();
  const btc = shared.coinsUSD?.coins.find((c) => c.code === 'BTC');
  return btc?.rate && btc.rate > 0 ? btc.rate : 0;
}

function getCachedBtcUsdDelta(): CoinDelta | null {
  const shared = getSharedMarketSnapshot();
  const btc = shared.coinsUSD?.coins.find((c) => c.code === 'BTC');
  return btc?.delta ?? null;
}

function computeBtcPairDeltaPct(
  coinDeltaUsd: number | null,
  btcDeltaUsd: number | null,
): number | null {
  if (
    coinDeltaUsd === null ||
    btcDeltaUsd === null ||
    !Number.isFinite(coinDeltaUsd) ||
    !Number.isFinite(btcDeltaUsd)
  ) {
    return null;
  }
  const coinRatio = 1 + coinDeltaUsd / 100;
  const btcRatio = 1 + btcDeltaUsd / 100;
  if (!Number.isFinite(coinRatio) || !Number.isFinite(btcRatio) || coinRatio <= 0 || btcRatio <= 0.0001) {
    return null;
  }
  return (coinRatio / btcRatio - 1) * 100;
}

function computeCoinDeltaBtc(
  code: string,
  coinDeltaUsd: CoinDelta,
  btcDeltaUsd: CoinDelta | null,
): CoinDelta {
  if (code.toUpperCase() === 'BTC') {
    return { hour: 0, day: 0, week: 0, month: 0, quarter: 0, year: 0 };
  }
  if (!btcDeltaUsd) {
    return { ...coinDeltaUsd };
  }
  return {
    hour: computeBtcPairDeltaPct(coinDeltaUsd.hour, btcDeltaUsd.hour),
    day: computeBtcPairDeltaPct(coinDeltaUsd.day, btcDeltaUsd.day),
    week: computeBtcPairDeltaPct(coinDeltaUsd.week, btcDeltaUsd.week),
    month: computeBtcPairDeltaPct(coinDeltaUsd.month, btcDeltaUsd.month),
    quarter: computeBtcPairDeltaPct(coinDeltaUsd.quarter, btcDeltaUsd.quarter),
    year: computeBtcPairDeltaPct(coinDeltaUsd.year, btcDeltaUsd.year),
  };
}

function deriveBtcCoinsFromUsd(
  usdPayload: { coins: CoinItem[]; source: string; updatedAt: number },
): { coins: CoinItem[]; source: string; updatedAt: number } | null {
  const btc = usdPayload.coins.find((c) => c.code === 'BTC');
  const btcRate = btc?.rate && btc.rate > 0 ? btc.rate : 0;
  if (btcRate <= 0) return null;
  const btcDeltaUsd = btc?.delta ?? null;

  const coins: CoinItem[] = usdPayload.coins.map((c) => {
    const isBtc = c.code === 'BTC';
    const btcPairDelta = c.deltaBtc ?? computeCoinDeltaBtc(c.code, c.delta, btcDeltaUsd);
    return {
      ...c,
      rate: isBtc ? 1 : c.rate !== null ? c.rate / btcRate : null,
      volume: c.volume !== null ? c.volume / btcRate : null,
      volumeBtc: c.volume !== null ? c.volume / btcRate : null,
      cap: c.cap !== null ? c.cap / btcRate : null,
      liquidity: c.liquidity !== null ? c.liquidity / btcRate : null,
      delta: btcPairDelta,
      deltaBtc: btcPairDelta,
    };
  });

  return {
    coins,
    source: usdPayload.source,
    updatedAt: usdPayload.updatedAt,
  };
}

export async function getLcwApiStatus(
  telegramBotConfigured: boolean,
  telegramBotUsername: string | null,
  isAdmin = false,
): Promise<ApiStatusInfo> {
  await ensureControlCenterInitialized();
  const state = getRuntimeControlState();

  const cleanUsername = telegramBotUsername
    ? telegramBotUsername.replace(/^@+/, '').trim() || null
    : null;

  return {
    liveCoinWatchConfigured: state.hasConfiguredProfiles,
    creditsRemaining: state.creditsRemaining,
    dailyCreditsLimit: state.dailyCreditsLimit,
    telegramBotConfigured,
    telegramBotUsername: cleanUsername,
    syncRunning: state.syncRunning,
    refreshIntervalSeconds: state.refreshIntervalSeconds,
    activeProfileName: isAdmin ? state.activeProfileName : null,
    activeProfileStatus: state.activeProfileStatus,
    connectedClients: state.connectedClients,
    lastSyncAt: state.lastSyncAt,
    isAdmin,
  };
}

async function fetchOverviewFromLiveCoinWatch(): Promise<MarketOverview> {
  const { data: raw } = await executeLcwRequest<{
    cap?: number;
    volume?: number;
    liquidity?: number;
    btcDominance?: number;
  }>('/overview', { currency: 'USD' });

  const overview: MarketOverview = {
    cap: normalizeFinite(raw.cap),
    volume: normalizeFinite(raw.volume),
    liquidity: normalizeFinite(raw.liquidity),
    btcDominance: normalizeFinite(raw.btcDominance),
    source: 'LiveCoinWatch Official API',
    updatedAt: Date.now(),
  };

  setSharedOverview(overview);
  return overview;
}

function mapRawLcwCoin(
  item: LcwRawListCoin,
  fallbackRank: number,
  currency: QuoteCurrency,
  btcRate: number,
  btcDeltaUsd: CoinDelta | null,
): CoinItem {
  const code = String(item.code || '').toUpperCase();
  const name = item.name || code;
  const volume = normalizeFinite(item.volume);
  const liquidity = normalizeFinite(item.liquidity);
  const age =
    typeof item.age === 'number' && Number.isFinite(item.age) && item.age >= 0
      ? Math.floor(item.age)
      : null;
  const isNew = age !== null && age <= 90;
  const normalizedRate = normalizeFinite(item.rate);
  const isStable = isStablecoinSymbol(code, name, item.categories, normalizedRate);
  const mappedCategory = mapCategory(code, name, isStable, item.categories);
  const volumeBtc =
    currency === 'BTC'
      ? volume
      : volume !== null && btcRate > 0
        ? volume / btcRate
        : null;

  if (liquidity !== null) {
    setBoundedCache(liquidityCache, `${currency}:${code}`, {
      data: liquidity,
      expiresAt: Date.now() + 180_000,
    });
  }

  const usdDelta: CoinDelta = {
    hour: lcwDeltaToPct(item.delta?.hour),
    day: lcwDeltaToPct(item.delta?.day),
    week: lcwDeltaToPct(item.delta?.week),
    month: lcwDeltaToPct(item.delta?.month),
    quarter: lcwDeltaToPct(item.delta?.quarter),
    year: lcwDeltaToPct(item.delta?.year),
  };
  const deltaBtc = computeCoinDeltaBtc(code, usdDelta, btcDeltaUsd);

  return {
    code,
    name,
    rank: typeof item.rank === 'number' && item.rank > 0 ? item.rank : fallbackRank,
    age,
    isNew,
    png32: item.png32 || item.png64 || null,
    png64: item.png64 || item.webp64 || item.png32 || null,
    color: item.color || null,
    rate: normalizeFinite(item.rate),
    volume,
    volumeBtc,
    cap: normalizeFinite(item.cap),
    liquidity,
    allTimeHighUSD: normalizeFinite(item.allTimeHighUSD),
    circulatingSupply: normalizeFinite(item.circulatingSupply),
    totalSupply: normalizeFinite(item.totalSupply),
    maxSupply: normalizeFinite(item.maxSupply),
    exchanges: normalizeFinite(item.exchanges),
    markets: normalizeFinite(item.markets),
    pairs: normalizeFinite(item.pairs),
    mappedCategory,
    isStablecoin: isStable,
    delta: currency === 'BTC' ? deltaBtc : usdDelta,
    deltaBtc,
  };
}

const inFlightCoinsFetch = new Map<
  string,
  Promise<{ coins: CoinItem[]; source: string; updatedAt: number }>
>();

async function fetchCoinsFromLiveCoinWatchInternal(
  currency: QuoteCurrency,
  limit = 400,
): Promise<{ coins: CoinItem[]; source: string; updatedAt: number }> {
  const rankLimit = Math.max(10, Math.min(200, Math.floor(limit || 200)));

  // Fetch top-ranked coins then top-volume coins sequentially so we don't contend on LiveCoinWatch
  // upstream latency while still surfacing newly listed high-volume coins (e.g. >= 500 BTC 24h).
  let rankRaw: LcwRawListCoin[] = [];
  let rankError: unknown = null;
  try {
    const rankRes = await executeLcwRequest<LcwRawListCoin[]>('/coins/list', {
      currency,
      sort: 'rank',
      order: 'ascending',
      offset: 0,
      limit: rankLimit,
      meta: true,
    });
    if (Array.isArray(rankRes.data)) {
      rankRaw = rankRes.data;
    }
  } catch (err) {
    rankError = err;
  }

  let volRaw: LcwRawListCoin[] = [];
  let volError: unknown = null;
  try {
    const volRes = await executeLcwRequest<LcwRawListCoin[]>(
      '/coins/list',
      {
        currency,
        sort: 'volume',
        order: 'descending',
        offset: 0,
        limit: 200,
        meta: true,
      },
      { priority: rankRaw.length > 0 ? 'background' : 'critical' },
    );
    if (Array.isArray(volRes.data)) {
      volRaw = volRes.data;
    }
  } catch (err) {
    volError = err;
  }

  if (rankRaw.length === 0 && volRaw.length === 0) {
    throw rankError ?? volError ?? new Error('Unable to fetch LiveCoinWatch coins list.');
  }

  // Periodically refresh newest listings (every 5 min) so fresh coins are always discoverable
  let newestRaw: LcwRawListCoin[] = newestCoinsCache.raw;
  if (currency === 'USD' && Date.now() >= newestCoinsCache.expiresAt && canServeBackgroundLcwRequest()) {
    try {
      const { data } = await executeLcwRequest<LcwRawListCoin[]>(
        '/coins/list',
        {
          currency: 'USD',
          sort: 'age',
          order: 'ascending',
          offset: 0,
          limit: 100,
          meta: true,
        },
        { priority: 'background' },
      );
      if (Array.isArray(data) && data.length > 0) {
        newestCoinsCache.raw = data;
        newestCoinsCache.expiresAt = Date.now() + 5 * 60_000;
        newestRaw = data;
      }
    } catch {
      // Non-critical: reuse previous newest listings cache
    }
  }

  const combinedRaw: LcwRawListCoin[] = [];
  const seenCodes = new Set<string>();
  const appendUnique = (list: LcwRawListCoin[]) => {
    for (const item of list) {
      if (!item || typeof item.code !== 'string') continue;
      const code = item.code.trim().toUpperCase();
      if (!code || seenCodes.has(code)) continue;
      seenCodes.add(code);
      combinedRaw.push(item);
    }
  };

  appendUnique(rankRaw);
  appendUnique(volRaw);
  if (currency === 'USD') {
    appendUnique(newestRaw);
  }

  const btcItem = combinedRaw.find((r) => String(r?.code || '').toUpperCase() === 'BTC');
  const btcRate =
    typeof btcItem?.rate === 'number' && btcItem.rate > 0
      ? btcItem.rate
      : getCachedBtcUsdRate();
  const btcDeltaUsd: CoinDelta | null = btcItem?.delta
    ? {
        hour: lcwDeltaToPct(btcItem.delta.hour),
        day: lcwDeltaToPct(btcItem.delta.day),
        week: lcwDeltaToPct(btcItem.delta.week),
        month: lcwDeltaToPct(btcItem.delta.month),
        quarter: lcwDeltaToPct(btcItem.delta.quarter),
        year: lcwDeltaToPct(btcItem.delta.year),
      }
    : getCachedBtcUsdDelta();

  const coins: CoinItem[] = combinedRaw
    .map((item, idx) =>
      mapRawLcwCoin(item, idx + 1, currency, btcRate, btcDeltaUsd),
    )
    .filter((coin) => !coin.isStablecoin);

  const payload = {
    coins,
    source: 'LiveCoinWatch Official API',
    updatedAt: Date.now(),
  };

  setSharedCoins(currency, payload);
  if (currency === 'USD') {
    const derivedBtc = deriveBtcCoinsFromUsd(payload);
    if (derivedBtc) {
      setSharedCoins('BTC', derivedBtc);
    }
  }
  return payload;
}

async function fetchCoinsFromLiveCoinWatch(
  currency: QuoteCurrency,
  limit = 400,
): Promise<{ coins: CoinItem[]; source: string; updatedAt: number }> {
  const key = currency;
  const existing = inFlightCoinsFetch.get(key);
  if (existing) return existing;
  const promise = fetchCoinsFromLiveCoinWatchInternal(currency, limit).finally(() => {
    inFlightCoinsFetch.delete(key);
  });
  inFlightCoinsFetch.set(key, promise);
  return promise;
}

/**
 * Single centralized collector cycle invoked by the dynamic background scheduler.
 * Fetches LiveCoinWatch /overview then /coins/list (USD) sequentially and derives BTC quotes
 * for all connected users without multiplying API requests or causing concurrent upstream timeouts.
 */
async function collectSharedLiveCoinWatchCycle(_force: boolean): Promise<void> {
  try {
    await fetchOverviewFromLiveCoinWatch();
  } catch {
    // Continue to coins sync even if overview transiently fails
  }
  await fetchCoinsFromLiveCoinWatch('USD', 200);
}

export function startLcwSharedMarketCollector(): void {
  registerCentralMarketCollector(collectSharedLiveCoinWatchCycle);
}

export async function getLcwOverview(force = false): Promise<MarketOverview> {
  await ensureControlCenterInitialized();
  const shared = getSharedMarketSnapshot();
  const state = getRuntimeControlState();
  const maxAgeMs = Math.max(15_000, state.refreshIntervalSeconds * 1000 * 2);

  if (
    !force &&
    shared.overview &&
    Date.now() - shared.overview.updatedAt < maxAgeMs
  ) {
    return shared.overview;
  }

  try {
    const overview = await fetchOverviewFromLiveCoinWatch();
    broadcastMarketUpdate();
    return overview;
  } catch (err) {
    if (shared.overview) return shared.overview;
    throw err;
  }
}

export async function getLcwCoins(opts: {
  currency: QuoteCurrency;
  limit?: number;
  btcVolume?: boolean;
  force?: boolean;
}): Promise<{ coins: CoinItem[]; source: string; updatedAt: number }> {
  await ensureControlCenterInitialized();
  const currency = opts.currency;
  const clampedLimit = Math.max(10, Math.min(500, Math.floor(opts.limit || 400)));
  const shared = getSharedMarketSnapshot();
  const state = getRuntimeControlState();
  const maxAgeMs = Math.max(15_000, state.refreshIntervalSeconds * 1000 * 2);

  const onlyAltcoins = (list: CoinItem[]) =>
    list.filter(
      (c) =>
        !c.isStablecoin &&
        !isStablecoinSymbol(c.code, c.name, undefined, c.rate),
    );

  const cached = currency === 'BTC' ? shared.coinsBTC : shared.coinsUSD;
  if (!opts.force && cached && Date.now() - cached.updatedAt < maxAgeMs) {
    return {
      ...cached,
      coins: onlyAltcoins(cached.coins).slice(0, clampedLimit),
    };
  }

  try {
    // Always fetch USD centrally so both USD and BTC snapshots stay synchronized,
    // preserve newly listed coins, and compute accurate BTC-pair deltas across all timeframes.
    const fetched = await fetchCoinsFromLiveCoinWatch('USD', 200);
    broadcastMarketUpdate();
    const updatedShared = getSharedMarketSnapshot();
    const target =
      currency === 'BTC'
        ? (updatedShared.coinsBTC ?? deriveBtcCoinsFromUsd(fetched) ?? fetched)
        : fetched;
    return {
      ...target,
      coins: onlyAltcoins(target.coins).slice(0, clampedLimit),
    };
  } catch (err) {
    if (cached) {
      return {
        ...cached,
        coins: onlyAltcoins(cached.coins).slice(0, clampedLimit),
      };
    }
    throw err;
  }
}

export async function getLcwCoinSingle(
  rawCode: string,
  currency: QuoteCurrency,
  force = false,
): Promise<CoinSingleDetail> {
  await ensureControlCenterInitialized();
  const code = sanitizeLcwCode(rawCode);
  const cacheKey = `${currency}:${code}`;
  const cached = singleCoinCache.get(cacheKey);
  if (!force && cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  try {
    const { data: raw } = await executeLcwRequest<{
      name?: string;
      rank?: number;
      png32?: string;
      png64?: string;
      webp64?: string;
      color?: string;
      rate?: number;
      volume?: number;
      cap?: number;
      liquidity?: number;
      circulatingSupply?: number;
      totalSupply?: number;
      maxSupply?: number;
      allTimeHighUSD?: number;
      exchanges?: number;
      markets?: number;
      pairs?: number;
      categories?: string[];
      delta?: {
        hour?: number;
        day?: number;
        week?: number;
        month?: number;
        quarter?: number;
        year?: number;
      };
    }>('/coins/single', { currency, code, meta: true });

    const name = raw.name || code;
    const isStable = isStablecoinSymbol(code, name, raw.categories);
    const volume = normalizeFinite(raw.volume);
    const liquidity = normalizeFinite(raw.liquidity);
    const btcUsd =
      getCachedBtcUsdRate() ||
      (currency === 'USD' && code === 'BTC' && typeof raw.rate === 'number' ? raw.rate : 0);
    const volumeBtc =
      currency === 'BTC'
        ? volume
        : volume !== null && btcUsd > 0
          ? volume / btcUsd
          : null;

    // LiveCoinWatch /coins/single with currency='BTC' already returns BTC-denominated deltas.
    // Only convert via BTC's USD delta when the request currency is USD.
    const rawDelta: CoinDelta = {
      hour: lcwDeltaToPct(raw.delta?.hour),
      day: lcwDeltaToPct(raw.delta?.day),
      week: lcwDeltaToPct(raw.delta?.week),
      month: lcwDeltaToPct(raw.delta?.month),
      quarter: lcwDeltaToPct(raw.delta?.quarter),
      year: lcwDeltaToPct(raw.delta?.year),
    };
    const deltaBtc: CoinDelta =
      currency === 'BTC'
        ? code === 'BTC'
          ? { hour: 0, day: 0, week: 0, month: 0, quarter: 0, year: 0 }
          : rawDelta
        : computeCoinDeltaBtc(code, rawDelta, getCachedBtcUsdDelta());

    if (liquidity !== null) {
      const liqExp = Date.now() + 300_000;
      setBoundedCache(liquidityCache, `${currency}:${code}`, {
        data: liquidity,
        expiresAt: liqExp,
      });
      if (btcUsd > 0) {
        if (currency === 'USD') {
          setBoundedCache(liquidityCache, `BTC:${code}`, {
            data: liquidity / btcUsd,
            expiresAt: liqExp,
          });
        } else {
          setBoundedCache(liquidityCache, `USD:${code}`, {
            data: liquidity * btcUsd,
            expiresAt: liqExp,
          });
        }
      }
    }

    const detail: CoinSingleDetail = {
      code,
      name,
      rank: typeof raw.rank === 'number' ? raw.rank : 0,
      png32: raw.png32 || raw.png64 || null,
      png64: raw.png64 || raw.webp64 || raw.png32 || null,
      color: raw.color || null,
      rate: normalizeFinite(raw.rate),
      volume,
      volumeBtc,
      cap: normalizeFinite(raw.cap),
      liquidity,
      allTimeHighUSD: normalizeFinite(raw.allTimeHighUSD),
      circulatingSupply: normalizeFinite(raw.circulatingSupply),
      totalSupply: normalizeFinite(raw.totalSupply),
      maxSupply: normalizeFinite(raw.maxSupply),
      exchanges: normalizeFinite(raw.exchanges),
      markets: normalizeFinite(raw.markets),
      pairs: normalizeFinite(raw.pairs),
      mappedCategory: mapCategory(code, name, isStable, raw.categories),
      isStablecoin: isStable,
      dataProvider: 'LiveCoinWatch Official API',
      updatedAt: Date.now(),
      delta: currency === 'BTC' ? deltaBtc : rawDelta,
      deltaBtc,
    };

    setBoundedCache(singleCoinCache, cacheKey, {
      data: detail,
      expiresAt: Date.now() + 30_000,
    });
    return detail;
  } catch (err) {
    if (cached) return cached.data;
    const shared = getSharedMarketSnapshot();
    const list = currency === 'BTC' ? shared.coinsBTC : shared.coinsUSD;
    const match = list?.coins.find((c) => c.code.toUpperCase() === code);
    if (match) {
      return {
        ...match,
        dataProvider: 'LiveCoinWatch Official API',
        updatedAt: list?.updatedAt ?? Date.now(),
      };
    }
    throw err;
  }
}

function timeframeToWindowMs(tf: ChartTimeframe): number {
  switch (tf) {
    case '5m':
      return 6 * 60 * 60 * 1000;
    case '15m':
      return 24 * 60 * 60 * 1000;
    case '1h':
      return 7 * 24 * 60 * 60 * 1000;
    case '4h':
      return 30 * 24 * 60 * 60 * 1000;
    case '1d':
      return 180 * 24 * 60 * 60 * 1000;
    case '7d':
      return 7 * 24 * 60 * 60 * 1000;
    case '30d':
      return 30 * 24 * 60 * 60 * 1000;
    case '90d':
      return 90 * 24 * 60 * 60 * 1000;
    case '1y':
      return 365 * 24 * 60 * 60 * 1000;
  }
}

function computeSpotChangesFromLcwHistory(
  points: CoinHistoryPoint[],
  sharedCoin?: CoinItem | null,
): SpotChanges {
  const result: SpotChanges = {
    '1m': null,
    '5m': null,
    '15m': null,
    '30m': null,
    '1h': sharedCoin?.delta.hour ?? null,
    '4h': null,
    '1d': sharedCoin?.delta.day ?? null,
  };

  if (points.length < 2) return result;
  const latest = points[points.length - 1];
  if (!latest || !Number.isFinite(latest.rate) || latest.rate <= 0) return result;

  const findChangeForOffsetMs = (offsetMs: number): number | null => {
    const targetTime = latest.date - offsetMs;
    if (points[0].date > targetTime + offsetMs * 0.45) return null;
    let closest = points[0];
    let minDiff = Math.abs(points[0].date - targetTime);
    for (let i = 1; i < points.length - 1; i += 1) {
      const diff = Math.abs(points[i].date - targetTime);
      if (diff < minDiff) {
        minDiff = diff;
        closest = points[i];
      }
    }
    const maxAllowedDiff = Math.max(offsetMs * 0.45, 90_000);
    if (!closest || closest.rate <= 0 || minDiff > maxAllowedDiff) return null;
    return ((latest.rate - closest.rate) / closest.rate) * 100;
  };

  result['1m'] = findChangeForOffsetMs(60_000);
  result['5m'] = findChangeForOffsetMs(5 * 60_000);
  result['15m'] = findChangeForOffsetMs(15 * 60_000);
  result['30m'] = findChangeForOffsetMs(30 * 60_000);
  result['1h'] = findChangeForOffsetMs(60 * 60_000) ?? result['1h'];
  result['4h'] = findChangeForOffsetMs(4 * 60 * 60_000);
  result['1d'] = findChangeForOffsetMs(24 * 60 * 60_000) ?? result['1d'];
  return result;
}

export async function getLcwCoinHistory(params: {
  code: string;
  timeframe: ChartTimeframe;
  currency: QuoteCurrency;
  force?: boolean;
  skipExchangeOhlcv?: boolean;
}): Promise<{ history: CoinHistoryPoint[]; source: string; spotChanges?: SpotChanges }> {
  await ensureControlCenterInitialized();
  const code = sanitizeLcwCode(params.code);
  const { timeframe, currency, force, skipExchangeOhlcv } = params;
  const cacheKey = `${code}:${timeframe}:${currency}`;
  const cached = historyCache.get(cacheKey);
  if (!force && cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  // BTC priced in BTC is always 1.0 reference
  if (currency === 'BTC' && code === 'BTC') {
    const now = Date.now();
    const stepMs =
      timeframe === '5m'
        ? 5 * 60_000
        : timeframe === '15m'
          ? 15 * 60_000
          : timeframe === '1h' || timeframe === '7d'
            ? 60 * 60_000
            : timeframe === '4h' || timeframe === '30d'
              ? 4 * 60 * 60_000
              : timeframe === '90d'
                ? 12 * 60 * 60_000
                : 24 * 60 * 60_000;
    const history: CoinHistoryPoint[] = Array.from({ length: 48 }).map((_, i) => ({
      date: now - (47 - i) * stepMs,
      rate: 1,
      open: 1,
      high: 1,
      low: 1,
      close: 1,
      volume: 0,
    }));
    return {
      history,
      source: 'LiveCoinWatch Official API',
      spotChanges: {
        '1m': 0,
        '5m': 0,
        '15m': 0,
        '30m': 0,
        '1h': 0,
        '4h': 0,
        '1d': 0,
      },
    };
  }

  const shared = getSharedMarketSnapshot();
  const sharedList = currency === 'BTC' ? shared.coinsBTC : shared.coinsUSD;
  const sharedCoin =
    sharedList?.coins.find((c) => c.code.toUpperCase() === code) ?? null;

  // Prefer real exchange OHLCV candlesticks (Binance -> OKX -> Bybit -> MEXC)
  // matching TradingView candles with genuine open/high/low/close wicks & per-candle volume,
  // while LiveCoinWatch continues powering the screener, rankings, and 24h BTC volumes.
  if (
    !skipExchangeOhlcv &&
    (timeframe === '5m' ||
      timeframe === '15m' ||
      timeframe === '1h' ||
      timeframe === '4h' ||
      timeframe === '1d')
  ) {
    try {
      const ohlcv = await getExchangeOhlcvForCoin(
        code,
        timeframe,
        currency,
        200,
        Boolean(force),
      );
      if (ohlcv && ohlcv.bars.length >= 2) {
        const history: CoinHistoryPoint[] = ohlcv.bars.map((b) => ({
          date: b.time * 1000,
          rate: b.close,
          open: b.open,
          high: b.high,
          low: b.low,
          close: b.close,
          volume: b.quoteVolume,
        }));
        const spotChanges = computeSpotChangesFromLcwHistory(history, sharedCoin);
        const payload = {
          history,
          source: ohlcv.source,
          spotChanges,
        };
        setBoundedCache(historyCache, cacheKey, {
          data: payload,
          expiresAt: Date.now() + (timeframe === '5m' ? 8_000 : 18_000),
        });
        return payload;
      }
    } catch {
      // Gracefully fall back to LiveCoinWatch history for unlisted micro-cap tokens
    }
  }

  try {
    const end = Date.now();
    const start = end - timeframeToWindowMs(timeframe);
    const { data: raw } = await executeLcwRequest<{
      history?: Array<{
        date?: number;
        rate?: number;
        volume?: number;
        cap?: number;
        liquidity?: number;
      }>;
    }>('/coins/single/history', {
      currency,
      code,
      start,
      end,
      meta: false,
    });

    const history: CoinHistoryPoint[] = (raw.history || [])
      .filter((p) => typeof p.date === 'number' && typeof p.rate === 'number')
      .map((p) => ({
        date: p.date!,
        rate: p.rate!,
        volume: normalizeFinite(p.volume),
        cap: normalizeFinite(p.cap),
        liquidity: normalizeFinite(p.liquidity),
      }))
      .sort((a, b) => a.date - b.date);

    const spotChanges = computeSpotChangesFromLcwHistory(history, sharedCoin);
    const payload = {
      history,
      source: 'LiveCoinWatch Official API',
      spotChanges,
    };

    if (history.length >= 2) {
      setBoundedCache(historyCache, cacheKey, {
        data: payload,
        expiresAt: Date.now() + 45_000,
      });
    }
    return payload;
  } catch (err) {
    if (cached) return cached.data;
    throw err;
  }
}

export async function getLcwSparklinesBatch(
  codes: string[],
  currency: QuoteCurrency,
): Promise<Record<string, number[]>> {
  await ensureControlCenterInitialized();
  const result: Record<string, number[]> = {};
  const cleanCodes = Array.from(
    new Set(
      codes
        .filter((c) => typeof c === 'string')
        .map((c) => sanitizeLcwCode(c))
        .filter((c) => c.length > 0 && c.length <= 96),
    ),
  ).slice(0, 12);

  const now = Date.now();
  const missing: string[] = [];
  for (const code of cleanCodes) {
    const key = `${currency}:${code}`;
    const cached = sparklineCache.get(key);
    if (cached && cached.expiresAt > now) {
      result[code] = cached.data;
    } else if (currency === 'BTC' && code === 'BTC') {
      result[code] = Array.from({ length: 24 }, () => 1);
    } else {
      const missUntil = sparklineMissCache.get(key) ?? 0;
      if (now >= missUntil) {
        missing.push(code);
      }
    }
  }

  // Pace non-critical sparkline fetches (max 6 uncached coins, 3 at a time)
  // while preserving exact LiveCoinWatch coin codes (including leading underscores).
  if (missing.length > 0 && canServeBackgroundLcwRequest()) {
    const end = Date.now();
    const start = end - 7 * 24 * 60 * 60 * 1000;
    const toFetch = missing.slice(0, 6);

    for (let i = 0; i < toFetch.length; i += 3) {
      if (!canServeBackgroundLcwRequest()) break;
      const chunk = toFetch.slice(i, i + 3);
      await Promise.allSettled(
        chunk.map(async (code) => {
          const key = `${currency}:${code}`;
          try {
            const { data: raw } = await executeLcwRequest<{
              history?: Array<{ rate?: number }>;
            }>(
              '/coins/single/history',
              {
                currency,
                code,
                start,
                end,
                meta: false,
              },
              { priority: 'background' },
            );
            const pts = downsampleSparkline(
              (raw.history || [])
                .map((h) => h.rate)
                .filter((r): r is number => typeof r === 'number' && Number.isFinite(r)),
              28,
            );
            if (pts.length >= 2) {
              setBoundedCache(sparklineCache, key, {
                data: pts,
                expiresAt: Date.now() + 600_000,
              });
              result[code] = pts;
            } else {
              sparklineMissCache.set(key, Date.now() + 300_000);
            }
          } catch {
            // Gracefully defer when rate-limited or transiently unavailable
            sparklineMissCache.set(key, Date.now() + 45_000);
          }
        }),
      );
      if (i + 3 < toFetch.length) {
        await new Promise((r) => setTimeout(r, 140));
      }
    }
  }

  return result;
}

export async function getLcwLiquidityBatch(
  codes: string[],
  currency: QuoteCurrency,
): Promise<Record<string, number | null>> {
  await ensureControlCenterInitialized();
  const result: Record<string, number | null> = {};
  const cleanCodes = Array.from(
    new Set(
      codes
        .filter((c) => typeof c === 'string')
        .map((c) => sanitizeLcwCode(c))
        .filter((c) => c.length > 0 && c.length <= 96),
    ),
  ).slice(0, 15);

  const shared = getSharedMarketSnapshot();
  const sharedList = currency === 'BTC' ? shared.coinsBTC : shared.coinsUSD;
  const sharedByCode = new Map(
    (sharedList?.coins ?? []).map((c) => [c.code.toUpperCase(), c.liquidity]),
  );
  const btcUsd = getCachedBtcUsdRate();
  const otherCurrency: QuoteCurrency = currency === 'BTC' ? 'USD' : 'BTC';

  const now = Date.now();
  const missing: string[] = [];
  for (const code of cleanCodes) {
    const key = `${currency}:${code}`;
    const cached = liquidityCache.get(key);
    if (cached && cached.expiresAt > now) {
      result[code] = cached.data;
      continue;
    }

    // Derive from the opposite currency cache when available to save LiveCoinWatch credits
    const otherCached = liquidityCache.get(`${otherCurrency}:${code}`);
    if (otherCached && otherCached.expiresAt > now && btcUsd > 0) {
      const converted =
        otherCached.data === null
          ? null
          : currency === 'BTC'
            ? otherCached.data / btcUsd
            : otherCached.data * btcUsd;
      result[code] = converted;
      setBoundedCache(liquidityCache, key, {
        data: converted,
        expiresAt: otherCached.expiresAt,
      });
      continue;
    }

    // Only trust shared list liquidity when it is actually populated (non-null)
    const sharedVal = sharedByCode.get(code) ?? null;
    if (sharedVal !== null && Number.isFinite(sharedVal)) {
      result[code] = sharedVal;
      setBoundedCache(liquidityCache, key, {
        data: sharedVal,
        expiresAt: now + 300_000,
      });
      continue;
    }

    const missUntil = liquidityMissCache.get(key) ?? 0;
    if (now >= missUntil) {
      missing.push(code);
    }
  }

  if (missing.length > 0 && canServeBackgroundLcwRequest()) {
    const toFetch = missing.slice(0, 6);
    for (let i = 0; i < toFetch.length; i += 2) {
      if (!canServeBackgroundLcwRequest()) break;
      const pair = toFetch.slice(i, i + 2);
      await Promise.allSettled(
        pair.map(async (code) => {
          const key = `${currency}:${code}`;
          try {
            const { data: raw } = await executeLcwRequest<{ liquidity?: number }>(
              '/coins/single',
              {
                currency,
                code,
                meta: false,
              },
              { priority: 'background' },
            );
            const liq = normalizeFinite(raw.liquidity);
            const exp = Date.now() + 300_000;
            setBoundedCache(liquidityCache, key, {
              data: liq,
              expiresAt: exp,
            });
            if (btcUsd > 0) {
              setBoundedCache(liquidityCache, `${otherCurrency}:${code}`, {
                data:
                  liq === null
                    ? null
                    : currency === 'BTC'
                      ? liq * btcUsd
                      : liq / btcUsd,
                expiresAt: exp,
              });
            }
            result[code] = liq;
          } catch {
            liquidityMissCache.set(key, Date.now() + 60_000);
          }
        }),
      );
      if (i + 2 < toFetch.length) {
        await new Promise((r) => setTimeout(r, 120));
      }
    }
  }

  return result;
}

const FALLBACK_ICON_PALETTE = [
  '#4F46E5',
  '#0EA5E9',
  '#10B981',
  '#F59E0B',
  '#EC4899',
  '#8B5CF6',
  '#06B6D4',
  '#6366F1',
];

function escapeSvgText(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function pickMonogramColor(symbol: string, rawColor?: string | null): string {
  if (rawColor && /^#[0-9a-f]{3,8}$/i.test(rawColor.trim())) {
    return rawColor.trim();
  }
  let hash = 0;
  for (let i = 0; i < symbol.length; i += 1) {
    hash = (hash * 31 + symbol.charCodeAt(i)) >>> 0;
  }
  return FALLBACK_ICON_PALETTE[hash % FALLBACK_ICON_PALETTE.length];
}

function buildMonogramIconSvg(symbol: string, rawColor?: string | null): Buffer {
  const clean = symbol.replace(/[^A-Z0-9]/gi, '').toUpperCase().slice(0, 3) || '?';
  const bg = pickMonogramColor(clean, rawColor);
  const fontSize = clean.length >= 3 ? 20 : clean.length === 2 ? 23 : 26;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64"><rect width="64" height="64" rx="32" fill="${bg}"/><text x="32" y="34" text-anchor="middle" dominant-baseline="central" fill="#FFFFFF" font-family="system-ui, -apple-system, sans-serif" font-size="${fontSize}" font-weight="700" letter-spacing="-0.5">${escapeSvgText(clean)}</text></svg>`;
  return Buffer.from(svg, 'utf-8');
}

export async function fetchLcwCoinIconWithFallback(opts: {
  code: string;
  src?: string | null;
  color?: string | null;
}): Promise<{ buffer: Buffer; contentType: string }> {
  const cleanSym = stripLeadingUnderscores(sanitizeLcwCode(opts.code || '')) || '?';
  const rawSrc = typeof opts.src === 'string' ? opts.src.trim() : '';

  let validatedUrl: string | null = null;
  if (rawSrc) {
    try {
      const parsed = new URL(rawSrc);
      if (parsed.protocol === 'https:' && ALLOWED_ICON_HOSTS.has(parsed.hostname)) {
        validatedUrl = parsed.toString();
      }
    } catch {
      validatedUrl = null;
    }
  }

  const cacheKey = `${cleanSym}|${validatedUrl ?? ''}|${opts.color ?? ''}`;
  const cached = iconAssetCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  if (validatedUrl) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    try {
      const res = await fetch(validatedUrl, {
        signal: controller.signal,
        headers: {
          Accept: 'image/png,image/webp,image/svg+xml,image/*;q=0.8',
          'User-Agent': 'AlarmView/1.0',
        },
      });
      if (res.ok) {
        const contentType = (res.headers.get('content-type') || 'image/png').split(';')[0].trim();
        if (contentType.startsWith('image/')) {
          const arr = await res.arrayBuffer();
          const buffer = Buffer.from(arr);
          if (buffer.length > 64 && buffer.length < 2_000_000) {
            const entry = { buffer, contentType };
            setBoundedCache(
              iconAssetCache,
              cacheKey,
              { data: entry, expiresAt: Date.now() + 24 * 60 * 60_000 },
              500,
            );
            return entry;
          }
        }
      }
    } catch {
      // Fall back cleanly to crisp deterministic SVG monogram below
    } finally {
      clearTimeout(timer);
    }
  }

  const fallback = {
    buffer: buildMonogramIconSvg(cleanSym, opts.color),
    contentType: 'image/svg+xml',
  };
  setBoundedCache(
    iconAssetCache,
    cacheKey,
    { data: fallback, expiresAt: Date.now() + 60 * 60_000 },
    500,
  );
  return fallback;
}
