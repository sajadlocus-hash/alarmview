import fs from 'node:fs';
import path from 'node:path';
import type {
  CandleBar,
  ChartInterval,
  MarketTicker,
  WatchlistAsset,
} from '../shared/types.ts';
import { getSharedMarketSnapshot } from './lcwControlCenter.ts';

const COINGECKO_IDS: Record<string, string> = {
  SUI: 'sui',
  BTC: 'bitcoin',
  ETH: 'ethereum',
  SOL: 'solana',
  TON: 'the-open-network',
  BNB: 'binancecoin',
  XRP: 'ripple',
  DOGE: 'dogecoin',
  ADA: 'cardano',
  AVAX: 'avalanche-2',
  LINK: 'chainlink',
  NEAR: 'near',
  ARB: 'arbitrum',
  PEPE: 'pepe',
  TRX: 'tron',
  DOT: 'polkadot',
  LTC: 'litecoin',
  MATIC: 'matic-network',
  POL: 'polygon-ecosystem-token',
  UNI: 'uniswap',
  APT: 'aptos',
  OP: 'optimism',
  INJ: 'injective-protocol',
  FET: 'fetch-ai',
  SHIB: 'shiba-inu',
  WIF: 'dogwifcoin',
  BONK: 'bonk',
  AAVE: 'aave',
  ATOM: 'cosmos',
  TIA: 'celestia',
  SEI: 'sei-network',
};

interface CachedTickerEntry {
  expiresAt: number;
  ticker: MarketTicker;
}

interface CachedKlines {
  expiresAt: number;
  bars: CandleBar[];
  source: string;
}

const tickerCache = new Map<string, CachedTickerEntry>();
const klineCache = new Map<string, CachedKlines>();
const klinePending = new Map<string, Promise<{ bars: CandleBar[]; source: string }>>();
const tickerPending = new Map<string, Promise<MarketTicker[]>>();
const MAX_KLINE_CACHE_ENTRIES = 250;
const MAX_ICON_MEM_CACHE_ENTRIES = 200;
const MAX_ICON_MISS_ENTRIES = 500;
const TICKER_TTL_MS = 2000;
const EXCHANGE_COOLDOWN_MS = 45_000;
const MISSING_SYMBOL_TTL_MS = 2 * 60_000;
const MAX_MISSING_SYMBOL_ENTRIES = 500;
const exchangeCooldownUntil = new Map<string, number>();
const missingSymbolUntil = new Map<string, number>();
let binanceSymbolsBlockedUntil = 0;

function isExchangeCooled(name: string, now = Date.now()): boolean {
  const until = exchangeCooldownUntil.get(name);
  return until !== undefined && now < until;
}

function markExchangeSuccess(name: string): void {
  exchangeCooldownUntil.delete(name);
}

function shouldCoolExchangeError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  if (err.name === 'AbortError') return true;
  const msg = err.message;
  return (
    msg.includes('HTTP 403') ||
    msg.includes('HTTP 429') ||
    msg.includes('HTTP 451') ||
    msg.includes('HTTP 5') ||
    msg.includes('fetch failed') ||
    msg.includes('ECONN') ||
    msg.includes('ETIMEDOUT')
  );
}

function markExchangeFailure(name: string, err?: unknown): void {
  if (!err || shouldCoolExchangeError(err)) {
    exchangeCooldownUntil.set(name, Date.now() + EXCHANGE_COOLDOWN_MS);
  }
}

function markSymbolMissing(symbol: string): void {
  const now = Date.now();
  if (missingSymbolUntil.size >= MAX_MISSING_SYMBOL_ENTRIES) {
    for (const [k, exp] of missingSymbolUntil.entries()) {
      if (now >= exp) missingSymbolUntil.delete(k);
    }
    while (missingSymbolUntil.size >= MAX_MISSING_SYMBOL_ENTRIES) {
      const oldest = missingSymbolUntil.keys().next().value;
      if (!oldest) break;
      missingSymbolUntil.delete(oldest);
    }
  }
  missingSymbolUntil.set(symbol, now + MISSING_SYMBOL_TTL_MS);
}

function pruneKlineCache(now: number): void {
  if (klineCache.size <= MAX_KLINE_CACHE_ENTRIES) return;
  for (const [k, v] of klineCache.entries()) {
    if (now >= v.expiresAt) klineCache.delete(k);
  }
  while (klineCache.size > MAX_KLINE_CACHE_ENTRIES) {
    const oldest = klineCache.keys().next().value;
    if (!oldest) break;
    klineCache.delete(oldest);
  }
}

function setCoinIconMemCache(key: string, asset: CoinIconAsset): void {
  if (coinIconMemCache.size >= MAX_ICON_MEM_CACHE_ENTRIES && !coinIconMemCache.has(key)) {
    const oldest = coinIconMemCache.keys().next().value;
    if (oldest) coinIconMemCache.delete(oldest);
  }
  coinIconMemCache.set(key, asset);
}

function setCoinIconMiss(key: string, untilMs: number): void {
  const now = Date.now();
  if (coinIconMissUntil.size >= MAX_ICON_MISS_ENTRIES) {
    for (const [k, exp] of coinIconMissUntil.entries()) {
      if (now >= exp) coinIconMissUntil.delete(k);
    }
    while (coinIconMissUntil.size >= MAX_ICON_MISS_ENTRIES) {
      const oldest = coinIconMissUntil.keys().next().value;
      if (!oldest) break;
      coinIconMissUntil.delete(oldest);
    }
  }
  coinIconMissUntil.set(key, untilMs);
}

async function fetchJsonWithTimeout<T>(
  url: string,
  timeoutMs = 4500,
  outerSignal?: AbortSignal,
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const onOuterAbort = () => controller.abort();
  if (outerSignal) {
    if (outerSignal.aborted) controller.abort();
    else outerSignal.addEventListener('abort', onOuterAbort, { once: true });
  }
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        'User-Agent': 'AlarmView/1.0',
      },
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} from ${new URL(url).hostname}`);
    }
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
    if (outerSignal) {
      outerSignal.removeEventListener('abort', onOuterAbort);
    }
  }
}

function toOkxInstId(symbol: string): string {
  if (symbol.endsWith('USDT') && symbol.length > 4) {
    return `${symbol.slice(0, -4)}-USDT`;
  }
  if (symbol.endsWith('BTC') && symbol.length > 3) {
    return `${symbol.slice(0, -3)}-BTC`;
  }
  return `${symbol}-USDT`;
}

let binanceSymbolsCache: { expiresAt: number; symbols: Set<string> } | null =
  null;

async function getBinanceSpotSymbols(): Promise<Set<string> | null> {
  const now = Date.now();
  if (binanceSymbolsCache && now < binanceSymbolsCache.expiresAt) {
    return binanceSymbolsCache.symbols;
  }
  if (now < binanceSymbolsBlockedUntil) {
    return binanceSymbolsCache?.symbols ?? null;
  }
  try {
    const rows = await fetchJsonWithTimeout<Array<{ symbol: string }>>(
      'https://api.binance.com/api/v3/ticker/price',
      3500,
    );
    const set = new Set<string>();
    for (const r of rows) {
      if (r.symbol && r.symbol.endsWith('USDT')) set.add(r.symbol);
    }
    if (set.size > 0) {
      binanceSymbolsBlockedUntil = 0;
      binanceSymbolsCache = { expiresAt: now + 30 * 60_000, symbols: set };
      return set;
    }
  } catch (err) {
    if (shouldCoolExchangeError(err)) {
      binanceSymbolsBlockedUntil = Date.now() + 60_000;
    }
  }
  return binanceSymbolsCache?.symbols ?? null;
}

async function fetchFromBinanceTickers(
  assets: WatchlistAsset[],
): Promise<Map<string, MarketTicker>> {
  const knownBinance = await getBinanceSpotSymbols();
  const targetAssets = knownBinance
    ? assets.filter((a) => knownBinance.has(a.symbol))
    : assets;
  if (targetAssets.length === 0) {
    throw new Error('No Binance-supported symbols in batch');
  }

  const symbolsParam = encodeURIComponent(
    JSON.stringify(targetAssets.map((a) => a.symbol)),
  );
  const rows = await fetchJsonWithTimeout<
    Array<{
      symbol: string;
      lastPrice: string;
      priceChangePercent: string;
      highPrice: string;
      lowPrice: string;
      quoteVolume: string;
    }>
  >(`https://api.binance.com/api/v3/ticker/24hr?symbols=${symbolsParam}`);

  const map = new Map<string, MarketTicker>();
  const now = new Date().toISOString();
  const assetBySymbol = new Map(targetAssets.map((a) => [a.symbol, a]));

  for (const row of rows) {
    const meta = assetBySymbol.get(row.symbol);
    if (!meta) continue;
    const price = Number(row.lastPrice);
    if (!Number.isFinite(price) || price <= 0) continue;
    map.set(row.symbol, {
      symbol: meta.symbol,
      baseAsset: meta.baseAsset,
      nameFa: meta.nameFa,
      nameEn: meta.nameEn,
      price,
      change24h: Number(row.priceChangePercent) || 0,
      high24h: Number(row.highPrice) || price,
      low24h: Number(row.lowPrice) || price,
      volume24h: Number(row.quoteVolume) || 0,
      source: 'Binance',
      updatedAt: now,
    });
  }
  if (map.size === 0) throw new Error('Binance returned empty ticker set');
  return map;
}

async function fetchFromOkxTickers(
  assets: WatchlistAsset[],
): Promise<Map<string, MarketTicker>> {
  const result = new Map<string, MarketTicker>();
  const now = new Date().toISOString();

  if (assets.length <= 5) {
    await Promise.all(
      assets.map(async (meta) => {
        try {
          const payload = await fetchJsonWithTimeout<{
            code: string;
            data?: Array<{
              instId: string;
              last: string;
              open24h: string;
              high24h: string;
              low24h: string;
              volCcy24h: string;
            }>;
          }>(
            `https://www.okx.com/api/v5/market/ticker?instId=${encodeURIComponent(toOkxInstId(meta.symbol))}`,
          );
          const row = payload.data?.[0];
          if (!row) return;
          const price = Number(row.last);
          const open24h = Number(row.open24h);
          if (!Number.isFinite(price) || price <= 0) return;
          const change24h =
            Number.isFinite(open24h) && open24h > 0
              ? ((price - open24h) / open24h) * 100
              : 0;
          result.set(meta.symbol, {
            symbol: meta.symbol,
            baseAsset: meta.baseAsset,
            nameFa: meta.nameFa,
            nameEn: meta.nameEn,
            price,
            change24h,
            high24h: Number(row.high24h) || price,
            low24h: Number(row.low24h) || price,
            volume24h: Number(row.volCcy24h) || 0,
            source: 'OKX',
            updatedAt: now,
          });
        } catch {
          // Ignore single-symbol error and let caller try fallbacks
        }
      }),
    );
    if (result.size === 0) throw new Error('OKX returned empty ticker set');
    return result;
  }

  const payload = await fetchJsonWithTimeout<{
    code: string;
    data: Array<{
      instId: string;
      last: string;
      open24h: string;
      high24h: string;
      low24h: string;
      volCcy24h: string;
    }>;
  }>('https://www.okx.com/api/v5/market/tickers?instType=SPOT');

  const okxMap = new Map(payload.data.map((d) => [d.instId, d]));

  for (const meta of assets) {
    const row = okxMap.get(toOkxInstId(meta.symbol));
    if (!row) continue;
    const price = Number(row.last);
    const open24h = Number(row.open24h);
    if (!Number.isFinite(price) || price <= 0) continue;
    const change24h =
      Number.isFinite(open24h) && open24h > 0
        ? ((price - open24h) / open24h) * 100
        : 0;
    result.set(meta.symbol, {
      symbol: meta.symbol,
      baseAsset: meta.baseAsset,
      nameFa: meta.nameFa,
      nameEn: meta.nameEn,
      price,
      change24h,
      high24h: Number(row.high24h) || price,
      low24h: Number(row.low24h) || price,
      volume24h: Number(row.volCcy24h) || 0,
      source: 'OKX',
      updatedAt: now,
    });
  }
  if (result.size === 0) throw new Error('OKX returned empty ticker set');
  return result;
}

async function fetchFromBybitTickers(
  assets: WatchlistAsset[],
): Promise<Map<string, MarketTicker>> {
  const result = new Map<string, MarketTicker>();
  const now = new Date().toISOString();

  if (assets.length <= 5) {
    await Promise.all(
      assets.map(async (meta) => {
        try {
          const payload = await fetchJsonWithTimeout<{
            retCode: number;
            result?: {
              list?: Array<{
                symbol: string;
                lastPrice: string;
                price24hPcnt: string;
                highPrice24h: string;
                lowPrice24h: string;
                turnover24h: string;
              }>;
            };
          }>(
            `https://api.bybit.com/v5/market/tickers?category=spot&symbol=${encodeURIComponent(meta.symbol)}`,
          );
          const row = payload.result?.list?.[0];
          if (!row) return;
          const price = Number(row.lastPrice);
          if (!Number.isFinite(price) || price <= 0) return;
          result.set(meta.symbol, {
            symbol: meta.symbol,
            baseAsset: meta.baseAsset,
            nameFa: meta.nameFa,
            nameEn: meta.nameEn,
            price,
            change24h: (Number(row.price24hPcnt) || 0) * 100,
            high24h: Number(row.highPrice24h) || price,
            low24h: Number(row.lowPrice24h) || price,
            volume24h: Number(row.turnover24h) || 0,
            source: 'Bybit',
            updatedAt: now,
          });
        } catch {
          // Ignore single-symbol error and let caller try fallbacks
        }
      }),
    );
    if (result.size === 0) throw new Error('Bybit returned empty ticker set');
    return result;
  }

  const payload = await fetchJsonWithTimeout<{
    retCode: number;
    result: {
      list: Array<{
        symbol: string;
        lastPrice: string;
        price24hPcnt: string;
        highPrice24h: string;
        lowPrice24h: string;
        turnover24h: string;
      }>;
    };
  }>('https://api.bybit.com/v5/market/tickers?category=spot');

  const bybitMap = new Map(payload.result.list.map((d) => [d.symbol, d]));

  for (const meta of assets) {
    const row = bybitMap.get(meta.symbol);
    if (!row) continue;
    const price = Number(row.lastPrice);
    if (!Number.isFinite(price) || price <= 0) continue;
    result.set(meta.symbol, {
      symbol: meta.symbol,
      baseAsset: meta.baseAsset,
      nameFa: meta.nameFa,
      nameEn: meta.nameEn,
      price,
      change24h: (Number(row.price24hPcnt) || 0) * 100,
      high24h: Number(row.highPrice24h) || price,
      low24h: Number(row.lowPrice24h) || price,
      volume24h: Number(row.turnover24h) || 0,
      source: 'Bybit',
      updatedAt: now,
    });
  }
  if (result.size === 0) throw new Error('Bybit returned empty ticker set');
  return result;
}

async function fetchFromCoinGeckoTickers(
  assets: WatchlistAsset[],
): Promise<Map<string, MarketTicker>> {
  const ids = assets
    .map((a) => COINGECKO_IDS[a.baseAsset])
    .filter((id): id is string => Boolean(id));
  if (ids.length === 0) throw new Error('No CoinGecko mappings available');

  const payload = await fetchJsonWithTimeout<
    Record<
      string,
      { usd?: number; usd_24h_change?: number; usd_24h_vol?: number }
    >
  >(
    `https://api.coingecko.com/api/v3/simple/price?ids=${encodeURIComponent(ids.join(','))}&vs_currencies=usd&include_24hr_change=true&include_24hr_vol=true`,
  );

  const result = new Map<string, MarketTicker>();
  const now = new Date().toISOString();

  for (const meta of assets) {
    const cgId = COINGECKO_IDS[meta.baseAsset];
    const row = cgId ? payload[cgId] : undefined;
    if (!row || typeof row.usd !== 'number' || row.usd <= 0) continue;
    result.set(meta.symbol, {
      symbol: meta.symbol,
      baseAsset: meta.baseAsset,
      nameFa: meta.nameFa,
      nameEn: meta.nameEn,
      price: row.usd,
      change24h: row.usd_24h_change ?? 0,
      high24h: row.usd,
      low24h: row.usd,
      volume24h: row.usd_24h_vol ?? 0,
      source: 'CoinGecko',
      updatedAt: now,
    });
  }
  if (result.size === 0) throw new Error('CoinGecko returned empty ticker set');
  return result;
}

async function fetchFromMexcTickers(
  assets: WatchlistAsset[],
): Promise<Map<string, MarketTicker>> {
  const result = new Map<string, MarketTicker>();
  const now = new Date().toISOString();

  const mapRow = (
    meta: WatchlistAsset,
    row: {
      symbol?: string;
      lastPrice?: string;
      priceChangePercent?: string;
      prevClosePrice?: string;
      highPrice?: string;
      lowPrice?: string;
      quoteVolume?: string;
    },
  ) => {
    const price = Number(row.lastPrice);
    if (!Number.isFinite(price) || price <= 0) return;
    const prevClose = Number(row.prevClosePrice);
    const pctNum = Number(row.priceChangePercent);
    const change24h =
      Number.isFinite(prevClose) && prevClose > 0
        ? ((price - prevClose) / prevClose) * 100
        : Number.isFinite(pctNum)
          ? pctNum * 100
          : 0;
    result.set(meta.symbol, {
      symbol: meta.symbol,
      baseAsset: meta.baseAsset,
      nameFa: meta.nameFa,
      nameEn: meta.nameEn,
      price,
      change24h,
      high24h: Number(row.highPrice) || price,
      low24h: Number(row.lowPrice) || price,
      volume24h: Number(row.quoteVolume) || 0,
      source: 'MEXC',
      updatedAt: now,
    });
  };

  if (assets.length <= 5) {
    await Promise.allSettled(
      assets.map(async (meta) => {
        const row = await fetchJsonWithTimeout<{
          symbol?: string;
          lastPrice?: string;
          priceChangePercent?: string;
          prevClosePrice?: string;
          highPrice?: string;
          lowPrice?: string;
          quoteVolume?: string;
        }>(
          `https://api.mexc.com/api/v3/ticker/24hr?symbol=${encodeURIComponent(meta.symbol)}`,
          3500,
        );
        mapRow(meta, row);
      }),
    );
  } else {
    const rows = await fetchJsonWithTimeout<
      Array<{
        symbol?: string;
        lastPrice?: string;
        priceChangePercent?: string;
        prevClosePrice?: string;
        highPrice?: string;
        lowPrice?: string;
        quoteVolume?: string;
      }>
    >('https://api.mexc.com/api/v3/ticker/24hr', 5000);
    const bySymbol = new Map(rows.map((r) => [r.symbol, r]));
    for (const meta of assets) {
      const row = bySymbol.get(meta.symbol);
      if (row) mapRow(meta, row);
    }
  }

  if (result.size === 0) throw new Error('MEXC returned empty ticker set');
  return result;
}

async function fetchFromBitgetTickers(
  assets: WatchlistAsset[],
): Promise<Map<string, MarketTicker>> {
  const result = new Map<string, MarketTicker>();
  const now = new Date().toISOString();

  const mapRow = (
    meta: WatchlistAsset,
    row: {
      symbol?: string;
      lastPr?: string;
      open?: string;
      change24h?: string;
      high24h?: string;
      low24h?: string;
      usdtVolume?: string;
      quoteVolume?: string;
    },
  ) => {
    const price = Number(row.lastPr);
    if (!Number.isFinite(price) || price <= 0) return;
    const open = Number(row.open);
    const ratio = Number(row.change24h);
    const change24h =
      Number.isFinite(ratio)
        ? ratio * 100
        : Number.isFinite(open) && open > 0
          ? ((price - open) / open) * 100
          : 0;
    result.set(meta.symbol, {
      symbol: meta.symbol,
      baseAsset: meta.baseAsset,
      nameFa: meta.nameFa,
      nameEn: meta.nameEn,
      price,
      change24h,
      high24h: Number(row.high24h) || price,
      low24h: Number(row.low24h) || price,
      volume24h: Number(row.usdtVolume ?? row.quoteVolume) || 0,
      source: 'Bitget',
      updatedAt: now,
    });
  };

  if (assets.length <= 5) {
    await Promise.allSettled(
      assets.map(async (meta) => {
        const payload = await fetchJsonWithTimeout<{
          data?: Array<{
            symbol?: string;
            lastPr?: string;
            open?: string;
            change24h?: string;
            high24h?: string;
            low24h?: string;
            usdtVolume?: string;
            quoteVolume?: string;
          }>;
        }>(
          `https://api.bitget.com/api/v2/spot/market/tickers?symbol=${encodeURIComponent(meta.symbol)}`,
          3500,
        );
        const row = payload.data?.[0];
        if (row) mapRow(meta, row);
      }),
    );
  } else {
    const payload = await fetchJsonWithTimeout<{
      data?: Array<{
        symbol?: string;
        lastPr?: string;
        open?: string;
        change24h?: string;
        high24h?: string;
        low24h?: string;
        usdtVolume?: string;
        quoteVolume?: string;
      }>;
    }>('https://api.bitget.com/api/v2/spot/market/tickers', 5000);
    const bySymbol = new Map((payload.data ?? []).map((r) => [r.symbol, r]));
    for (const meta of assets) {
      const row = bySymbol.get(meta.symbol);
      if (row) mapRow(meta, row);
    }
  }

  if (result.size === 0) throw new Error('Bitget returned empty ticker set');
  return result;
}

async function fetchFromKuCoinTickers(
  assets: WatchlistAsset[],
): Promise<Map<string, MarketTicker>> {
  const result = new Map<string, MarketTicker>();
  const now = new Date().toISOString();

  if (assets.length <= 5) {
    await Promise.allSettled(
      assets.map(async (meta) => {
        const inst = toOkxInstId(meta.symbol);
        const payload = await fetchJsonWithTimeout<{
          data?: {
            last?: string;
            changeRate?: string;
            high?: string;
            low?: string;
            volValue?: string;
          };
        }>(
          `https://api.kucoin.com/api/v1/market/stats?symbol=${encodeURIComponent(inst)}`,
          3500,
        );
        const row = payload.data;
        const price = Number(row?.last);
        if (!row || !Number.isFinite(price) || price <= 0) return;
        result.set(meta.symbol, {
          symbol: meta.symbol,
          baseAsset: meta.baseAsset,
          nameFa: meta.nameFa,
          nameEn: meta.nameEn,
          price,
          change24h: (Number(row.changeRate) || 0) * 100,
          high24h: Number(row.high) || price,
          low24h: Number(row.low) || price,
          volume24h: Number(row.volValue) || 0,
          source: 'KuCoin',
          updatedAt: now,
        });
      }),
    );
  } else {
    const payload = await fetchJsonWithTimeout<{
      data?: {
        ticker?: Array<{
          symbol?: string;
          last?: string;
          changeRate?: string;
          high?: string;
          low?: string;
          volValue?: string;
        }>;
      };
    }>('https://api.kucoin.com/api/v1/market/allTickers', 5000);
    const bySymbol = new Map(
      (payload.data?.ticker ?? []).map((r) => [r.symbol, r]),
    );
    for (const meta of assets) {
      const row = bySymbol.get(toOkxInstId(meta.symbol));
      const price = Number(row?.last);
      if (!row || !Number.isFinite(price) || price <= 0) continue;
      result.set(meta.symbol, {
        symbol: meta.symbol,
        baseAsset: meta.baseAsset,
        nameFa: meta.nameFa,
        nameEn: meta.nameEn,
        price,
        change24h: (Number(row.changeRate) || 0) * 100,
        high24h: Number(row.high) || price,
        low24h: Number(row.low) || price,
        volume24h: Number(row.volValue) || 0,
        source: 'KuCoin',
        updatedAt: now,
      });
    }
  }

  if (result.size === 0) throw new Error('KuCoin returned empty ticker set');
  return result;
}

async function fetchFromBybitLinearTickers(
  assets: WatchlistAsset[],
): Promise<Map<string, MarketTicker>> {
  const result = new Map<string, MarketTicker>();
  const now = new Date().toISOString();

  const mapRow = (
    meta: WatchlistAsset,
    row: {
      symbol?: string;
      lastPrice?: string;
      price24hPcnt?: string;
      highPrice24h?: string;
      lowPrice24h?: string;
      turnover24h?: string;
    },
  ) => {
    const price = Number(row.lastPrice);
    if (!Number.isFinite(price) || price <= 0) return;
    result.set(meta.symbol, {
      symbol: meta.symbol,
      baseAsset: meta.baseAsset,
      nameFa: meta.nameFa,
      nameEn: meta.nameEn,
      price,
      change24h: (Number(row.price24hPcnt) || 0) * 100,
      high24h: Number(row.highPrice24h) || price,
      low24h: Number(row.lowPrice24h) || price,
      volume24h: Number(row.turnover24h) || 0,
      source: 'Bybit Perp',
      updatedAt: now,
    });
  };

  if (assets.length <= 5) {
    await Promise.allSettled(
      assets.map(async (meta) => {
        const payload = await fetchJsonWithTimeout<{
          result?: {
            list?: Array<{
              symbol?: string;
              lastPrice?: string;
              price24hPcnt?: string;
              highPrice24h?: string;
              lowPrice24h?: string;
              turnover24h?: string;
            }>;
          };
        }>(
          `https://api.bybit.com/v5/market/tickers?category=linear&symbol=${encodeURIComponent(meta.symbol)}`,
          3500,
        );
        const row = payload.result?.list?.[0];
        if (row) mapRow(meta, row);
      }),
    );
  } else {
    const payload = await fetchJsonWithTimeout<{
      result?: {
        list?: Array<{
          symbol?: string;
          lastPrice?: string;
          price24hPcnt?: string;
          highPrice24h?: string;
          lowPrice24h?: string;
          turnover24h?: string;
        }>;
      };
    }>('https://api.bybit.com/v5/market/tickers?category=linear', 5000);
    const bySymbol = new Map(
      (payload.result?.list ?? []).map((d) => [d.symbol, d]),
    );
    for (const meta of assets) {
      const row = bySymbol.get(meta.symbol);
      if (row) mapRow(meta, row);
    }
  }

  if (result.size === 0) {
    throw new Error('Bybit linear returned empty ticker set');
  }
  return result;
}

async function fetchFromGateTickers(
  assets: WatchlistAsset[],
): Promise<Map<string, MarketTicker>> {
  const result = new Map<string, MarketTicker>();
  const now = new Date().toISOString();

  const toGatePair = (symbol: string) =>
    symbol.endsWith('USDT') && symbol.length > 4
      ? `${symbol.slice(0, -4)}_USDT`
      : `${symbol}_USDT`;

  if (assets.length <= 5) {
    await Promise.allSettled(
      assets.map(async (meta) => {
        const pair = toGatePair(meta.symbol);
        const rows = await fetchJsonWithTimeout<
          Array<{
            currency_pair?: string;
            last?: string;
            change_percentage?: string;
            high_24h?: string;
            low_24h?: string;
            quote_volume?: string;
          }>
        >(
          `https://api.gateio.ws/api/v4/spot/tickers?currency_pair=${encodeURIComponent(pair)}`,
          4000,
        );
        const row = rows?.[0];
        const price = Number(row?.last);
        if (!row || !Number.isFinite(price) || price <= 0) return;
        result.set(meta.symbol, {
          symbol: meta.symbol,
          baseAsset: meta.baseAsset,
          nameFa: meta.nameFa,
          nameEn: meta.nameEn,
          price,
          change24h: Number(row.change_percentage) || 0,
          high24h: Number(row.high_24h) || price,
          low24h: Number(row.low_24h) || price,
          volume24h: Number(row.quote_volume) || 0,
          source: 'Gate.io',
          updatedAt: now,
        });
      }),
    );
  } else {
    const rows = await fetchJsonWithTimeout<
      Array<{
        currency_pair?: string;
        last?: string;
        change_percentage?: string;
        high_24h?: string;
        low_24h?: string;
        quote_volume?: string;
      }>
    >('https://api.gateio.ws/api/v4/spot/tickers', 5500);
    const byPair = new Map(rows.map((r) => [r.currency_pair, r]));
    for (const meta of assets) {
      const row = byPair.get(toGatePair(meta.symbol));
      const price = Number(row?.last);
      if (!row || !Number.isFinite(price) || price <= 0) continue;
      result.set(meta.symbol, {
        symbol: meta.symbol,
        baseAsset: meta.baseAsset,
        nameFa: meta.nameFa,
        nameEn: meta.nameEn,
        price,
        change24h: Number(row.change_percentage) || 0,
        high24h: Number(row.high_24h) || price,
        low24h: Number(row.low_24h) || price,
        volume24h: Number(row.quote_volume) || 0,
        source: 'Gate.io',
        updatedAt: now,
      });
    }
  }

  if (result.size === 0) throw new Error('Gate.io returned empty ticker set');
  return result;
}

async function fetchFromLcwTickers(
  assets: WatchlistAsset[],
): Promise<Map<string, MarketTicker>> {
  const result = new Map<string, MarketTicker>();
  const now = new Date().toISOString();
  const shared = getSharedMarketSnapshot();
  const sharedCoins = shared.coinsUSD?.coins ?? [];
  const byCode = new Map(
    sharedCoins.map((c) => [c.code.replace(/^_+/, '').toUpperCase(), c]),
  );

  const missing: WatchlistAsset[] = [];
  for (const meta of assets) {
    const match = byCode.get(meta.baseAsset.toUpperCase());
    if (match && typeof match.rate === 'number' && match.rate > 0) {
      result.set(meta.symbol, {
        symbol: meta.symbol,
        baseAsset: meta.baseAsset,
        nameFa: meta.nameFa,
        nameEn: meta.nameEn,
        price: match.rate,
        change24h: match.delta?.day ?? 0,
        high24h: match.rate,
        low24h: match.rate,
        volume24h: match.volume ?? 0,
        source: 'LiveCoinWatch',
        updatedAt: now,
      });
    } else {
      missing.push(meta);
    }
  }

  if (missing.length > 0 && missing.length <= 5) {
    try {
      const { getLcwCoinSingle } = await import('./livecoinwatch.ts');
      await Promise.allSettled(
        missing.map(async (meta) => {
          const detail = await getLcwCoinSingle(meta.baseAsset, 'USD', false);
          if (typeof detail.rate === 'number' && detail.rate > 0) {
            result.set(meta.symbol, {
              symbol: meta.symbol,
              baseAsset: meta.baseAsset,
              nameFa: meta.nameFa,
              nameEn: meta.nameEn,
              price: detail.rate,
              change24h: detail.delta?.day ?? 0,
              high24h: detail.rate,
              low24h: detail.rate,
              volume24h: detail.volume ?? 0,
              source: 'LiveCoinWatch',
              updatedAt: now,
            });
          }
        }),
      );
    } catch {
      // Ignore LiveCoinWatch fallback errors
    }
  }

  if (result.size === 0) throw new Error('LiveCoinWatch returned empty set');
  return result;
}

type NamedTickerProvider = {
  name: string;
  fn: (assets: WatchlistAsset[]) => Promise<Map<string, MarketTicker>>;
};

const TIER1_PROVIDERS: NamedTickerProvider[] = [
  { name: 'Binance', fn: fetchFromBinanceTickers },
  { name: 'OKX', fn: fetchFromOkxTickers },
  { name: 'Bybit', fn: fetchFromBybitTickers },
];

const TIER2_PROVIDERS: NamedTickerProvider[] = [
  { name: 'MEXC', fn: fetchFromMexcTickers },
  { name: 'Bitget', fn: fetchFromBitgetTickers },
  { name: 'KuCoin', fn: fetchFromKuCoinTickers },
  { name: 'BybitPerp', fn: fetchFromBybitLinearTickers },
  { name: 'Gate', fn: fetchFromGateTickers },
];

const TIER3_PROVIDERS: NamedTickerProvider[] = [
  { name: 'CoinGecko', fn: fetchFromCoinGeckoTickers },
  { name: 'LCW', fn: fetchFromLcwTickers },
];

export async function getLiveTickers(
  assets: WatchlistAsset[],
  forceRefresh = false,
): Promise<MarketTicker[]> {
  const now = Date.now();
  const staleAssets = (
    forceRefresh
      ? [...assets]
      : assets.filter((a) => {
          const entry = tickerCache.get(a.symbol);
          if (entry && now < entry.expiresAt) return false;
          const missingExp = missingSymbolUntil.get(a.symbol);
          if (missingExp && now < missingExp) return false;
          return true;
        })
  );

  if (staleAssets.length === 0) {
    return assets
      .map((a) => tickerCache.get(a.symbol)?.ticker)
      .filter((t): t is MarketTicker => Boolean(t));
  }

  const dedupeKey = `${forceRefresh ? '1' : '0'}:${staleAssets
    .map((a) => a.symbol)
    .sort()
    .join(',')}`;
  const inFlight = tickerPending.get(dedupeKey);
  if (inFlight) {
    await inFlight;
    return assets
      .map((a) => tickerCache.get(a.symbol)?.ticker)
      .filter((t): t is MarketTicker => Boolean(t));
  }

  const task = (async (): Promise<MarketTicker[]> => {
    const resolvedSymbols = new Set<string>();
    const absorbPartial = (partial: Map<string, MarketTicker>) => {
      if (partial.size === 0) return;
      const expiresAt = Date.now() + TICKER_TTL_MS;
      for (const [sym, ticker] of partial.entries()) {
        missingSymbolUntil.delete(sym);
        tickerCache.set(sym, { ticker, expiresAt });
        resolvedSymbols.add(sym);
      }
    };
    const getRemaining = () =>
      staleAssets.filter((a) => !resolvedSymbols.has(a.symbol));

    // Tier 1: Hedged primary race (starts healthiest exchange immediately, hedges others after 400ms or failure)
    const nowT1 = Date.now();
    const healthyT1 = TIER1_PROVIDERS.filter((p) => !isExchangeCooled(p.name, nowT1));
    const activeT1 = healthyT1.length > 0 ? healthyT1 : TIER1_PROVIDERS;
    const runProvider = async (p: NamedTickerProvider, subset: WatchlistAsset[]) => {
      if (subset.length === 0) return;
      try {
        const partial = await p.fn(subset);
        markExchangeSuccess(p.name);
        absorbPartial(partial);
      } catch (err) {
        markExchangeFailure(p.name, err);
      }
    };

    const primaryT1 = activeT1[0];
    const backupT1 = activeT1.slice(1);
    let primarySettled = false;
    const primaryPromise = runProvider(primaryT1, staleAssets).finally(() => {
      primarySettled = true;
    });

    if (backupT1.length > 0) {
      let hedgeTimer: ReturnType<typeof setTimeout> | null = null;
      await Promise.race([
        primaryPromise,
        new Promise<void>((resolve) => {
          hedgeTimer = setTimeout(resolve, 400);
        }),
      ]);
      if (hedgeTimer) clearTimeout(hedgeTimer);

      const remAfterHedgeWait = getRemaining();
      if (remAfterHedgeWait.length > 0) {
        await Promise.allSettled([
          ...(!primarySettled ? [primaryPromise] : []),
          ...backupT1.map((p) => runProvider(p, remAfterHedgeWait)),
        ]);
      } else if (!primarySettled) {
        await primaryPromise;
      }
    } else {
      await primaryPromise;
    }

    // Tier 2: Launch all healthy secondary exchanges concurrently in one parallel wave
    const remT2 = getRemaining();
    if (remT2.length > 0) {
      const nowT2 = Date.now();
      const healthyT2 = TIER2_PROVIDERS.filter((p) => !isExchangeCooled(p.name, nowT2));
      const activeT2 = healthyT2.length > 0 ? healthyT2 : TIER2_PROVIDERS;
      await Promise.allSettled(activeT2.map((p) => runProvider(p, remT2)));
    }

    // Tier 3: Aggregator / LiveCoinWatch fallback sequentially only for unresolved symbols
    for (const p of TIER3_PROVIDERS) {
      const remT3 = getRemaining();
      if (remT3.length === 0) break;
      await runProvider(p, remT3);
    }

    // Cache unresolved symbols briefly so dead coins do not stall every 2.5s tick
    for (const rem of getRemaining()) {
      markSymbolMissing(rem.symbol);
    }

    return assets
      .map((a) => tickerCache.get(a.symbol)?.ticker)
      .filter((t): t is MarketTicker => Boolean(t));
  })().finally(() => {
    tickerPending.delete(dedupeKey);
  });

  tickerPending.set(dedupeKey, task);
  return task;
}

function mapOkxInterval(interval: ChartInterval): string {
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

function mapBybitInterval(interval: ChartInterval): string {
  switch (interval) {
    case '1m':
      return '1';
    case '5m':
      return '5';
    case '15m':
      return '15';
    case '30m':
      return '30';
    case '1h':
      return '60';
    case '4h':
      return '240';
    case '1d':
      return 'D';
    case '1w':
      return 'W';
    case '1M':
      return 'M';
  }
}

function normalizeCandleBars(raw: CandleBar[]): CandleBar[] {
  const deduped = new Map<number, CandleBar>();
  for (const bar of raw) {
    if (
      !Number.isFinite(bar.time) ||
      bar.time <= 0 ||
      !Number.isFinite(bar.open) ||
      !Number.isFinite(bar.high) ||
      !Number.isFinite(bar.low) ||
      !Number.isFinite(bar.close) ||
      bar.open <= 0 ||
      bar.high <= 0 ||
      bar.low <= 0 ||
      bar.close <= 0
    ) {
      continue;
    }
    const cleanHigh = Math.max(bar.high, bar.open, bar.close, bar.low);
    const cleanLow = Math.min(bar.low, bar.open, bar.close, bar.high);
    deduped.set(Math.floor(bar.time), {
      time: Math.floor(bar.time),
      open: bar.open,
      high: cleanHigh,
      low: cleanLow,
      close: bar.close,
      volume: Number.isFinite(bar.volume) && bar.volume >= 0 ? bar.volume : 0,
    });
  }
  return Array.from(deduped.values()).sort((a, b) => a.time - b.time);
}

async function fetchBinanceKlines(
  symbol: string,
  interval: ChartInterval,
  limit: number,
  signal?: AbortSignal,
  beforeSec?: number,
): Promise<CandleBar[]> {
  const binanceLimit = Math.max(1, Math.min(1000, Math.round(limit)));
  const endParam =
    beforeSec && Number.isFinite(beforeSec) && beforeSec > 0
      ? `&endTime=${Math.floor(beforeSec * 1000) - 1}`
      : '';
  const rows = await fetchJsonWithTimeout<
    Array<[number, string, string, string, string, string]>
  >(
    `https://api.binance.com/api/v3/klines?symbol=${encodeURIComponent(symbol)}&interval=${interval}&limit=${binanceLimit}${endParam}`,
    5500,
    signal,
  );
  const bars = normalizeCandleBars(
    rows.map((r) => ({
      time: Math.floor(r[0] / 1000),
      open: Number(r[1]),
      high: Number(r[2]),
      low: Number(r[3]),
      close: Number(r[4]),
      volume: Number(r[5]),
    })),
  );
  return beforeSec ? bars.filter((b) => b.time < beforeSec) : bars;
}

async function fetchOkxKlines(
  symbol: string,
  interval: ChartInterval,
  limit: number,
  signal?: AbortSignal,
  beforeSec?: number,
): Promise<CandleBar[]> {
  const instId = toOkxInstId(symbol);
  const bar = mapOkxInterval(interval);
  const okxLimit = Math.max(1, Math.min(300, Math.round(limit)));
  const endpoint =
    beforeSec && Number.isFinite(beforeSec) && beforeSec > 0
      ? `https://www.okx.com/api/v5/market/history-candles?instId=${encodeURIComponent(instId)}&bar=${bar}&limit=${okxLimit}&after=${Math.floor(beforeSec * 1000)}`
      : `https://www.okx.com/api/v5/market/candles?instId=${encodeURIComponent(instId)}&bar=${bar}&limit=${okxLimit}`;
  const payload = await fetchJsonWithTimeout<{
    data: Array<[string, string, string, string, string, string]>;
  }>(endpoint, 5500, signal);
  const bars = normalizeCandleBars(
    (payload.data || []).map((r) => ({
      time: Math.floor(Number(r[0]) / 1000),
      open: Number(r[1]),
      high: Number(r[2]),
      low: Number(r[3]),
      close: Number(r[4]),
      volume: Number(r[5]),
    })),
  );
  return beforeSec ? bars.filter((b) => b.time < beforeSec) : bars;
}

async function fetchBybitKlines(
  symbol: string,
  interval: ChartInterval,
  limit: number,
  signal?: AbortSignal,
  beforeSec?: number,
): Promise<CandleBar[]> {
  const bybitInt = mapBybitInterval(interval);
  const bybitLimit = Math.max(1, Math.min(1000, Math.round(limit)));
  const endParam =
    beforeSec && Number.isFinite(beforeSec) && beforeSec > 0
      ? `&end=${Math.floor(beforeSec * 1000) - 1}`
      : '';
  const payload = await fetchJsonWithTimeout<{
    result: {
      list: Array<[string, string, string, string, string, string]>;
    };
  }>(
    `https://api.bybit.com/v5/market/kline?category=spot&symbol=${encodeURIComponent(symbol)}&interval=${bybitInt}&limit=${bybitLimit}${endParam}`,
    5500,
    signal,
  );
  const bars = normalizeCandleBars(
    (payload.result?.list || []).map((r) => ({
      time: Math.floor(Number(r[0]) / 1000),
      open: Number(r[1]),
      high: Number(r[2]),
      low: Number(r[3]),
      close: Number(r[4]),
      volume: Number(r[5]),
    })),
  );
  return beforeSec ? bars.filter((b) => b.time < beforeSec) : bars;
}

function mapMexcInterval(interval: ChartInterval): string {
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
      return '60m';
    case '4h':
      return '4h';
    case '1d':
      return '1d';
    case '1w':
      return '1W';
    case '1M':
      return '1M';
  }
}

async function fetchMexcKlines(
  symbol: string,
  interval: ChartInterval,
  limit: number,
  signal?: AbortSignal,
  beforeSec?: number,
): Promise<CandleBar[]> {
  const mexcInt = mapMexcInterval(interval);
  const mexcLimit = Math.max(1, Math.min(1000, Math.round(limit)));
  const endParam =
    beforeSec && Number.isFinite(beforeSec) && beforeSec > 0
      ? `&endTime=${Math.floor(beforeSec * 1000) - 1}`
      : '';
  const rows = await fetchJsonWithTimeout<
    Array<[number, string, string, string, string, string]>
  >(
    `https://api.mexc.com/api/v3/klines?symbol=${encodeURIComponent(symbol)}&interval=${mexcInt}&limit=${mexcLimit}${endParam}`,
    5500,
    signal,
  );
  if (!Array.isArray(rows) || rows.length === 0) {
    throw new Error('MEXC returned empty klines');
  }
  const bars = normalizeCandleBars(
    rows.map((r) => ({
      time: Math.floor(Number(r[0]) / 1000),
      open: Number(r[1]),
      high: Number(r[2]),
      low: Number(r[3]),
      close: Number(r[4]),
      volume: Number(r[5]),
    })),
  );
  return beforeSec ? bars.filter((b) => b.time < beforeSec) : bars;
}

function mapGateInterval(interval: ChartInterval): string {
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
      return '1h';
    case '4h':
      return '4h';
    case '1d':
      return '1d';
    case '1w':
      return '7d';
    case '1M':
      return '30d';
  }
}

async function fetchGateKlines(
  symbol: string,
  interval: ChartInterval,
  limit: number,
  signal?: AbortSignal,
  beforeSec?: number,
): Promise<CandleBar[]> {
  const pair = symbol.endsWith('USDT') && symbol.length > 4
    ? `${symbol.slice(0, -4)}_USDT`
    : symbol.endsWith('BTC') && symbol.length > 3
      ? `${symbol.slice(0, -3)}_BTC`
      : `${symbol}_USDT`;
  const gateInt = mapGateInterval(interval);
  const gateLimit = Math.max(20, Math.min(1000, Math.round(limit)));
  const toParam =
    beforeSec && Number.isFinite(beforeSec) && beforeSec > 0
      ? `&to=${Math.floor(beforeSec) - 1}`
      : '';
  const rows = await fetchJsonWithTimeout<
    Array<[string, string, string, string, string, string, string?, string?]>
  >(
    `https://api.gateio.ws/api/v4/spot/candlesticks?currency_pair=${encodeURIComponent(pair)}&interval=${gateInt}&limit=${gateLimit}${toParam}`,
    5500,
    signal,
  );
  if (!Array.isArray(rows) || rows.length === 0) {
    throw new Error('Gate.io returned empty klines');
  }
  const bars = normalizeCandleBars(
    rows.map((r) => ({
      time: Math.floor(Number(r[0])),
      open: Number(r[5]),
      high: Number(r[3]),
      low: Number(r[4]),
      close: Number(r[2]),
      volume: Number(r[6] ?? r[1]) || 0,
    })),
  );
  return beforeSec ? bars.filter((b) => b.time < beforeSec) : bars;
}

function mapKuCoinInterval(interval: ChartInterval): string {
  switch (interval) {
    case '1m':
      return '1min';
    case '5m':
      return '5min';
    case '15m':
      return '15min';
    case '30m':
      return '30min';
    case '1h':
      return '1hour';
    case '4h':
      return '4hour';
    case '1d':
      return '1day';
    case '1w':
      return '1week';
    case '1M':
      return '1month';
  }
}

async function fetchKuCoinKlines(
  symbol: string,
  interval: ChartInterval,
  signal?: AbortSignal,
  beforeSec?: number,
): Promise<CandleBar[]> {
  const kcSym = symbol.endsWith('USDT') && symbol.length > 4
    ? `${symbol.slice(0, -4)}-USDT`
    : symbol.endsWith('BTC') && symbol.length > 3
      ? `${symbol.slice(0, -3)}-BTC`
      : `${symbol}-USDT`;
  const kcInt = mapKuCoinInterval(interval);
  const endParam =
    beforeSec && Number.isFinite(beforeSec) && beforeSec > 0
      ? `&endAt=${Math.floor(beforeSec) - 1}`
      : '';
  const payload = await fetchJsonWithTimeout<{
    code?: string;
    data?: Array<[string, string, string, string, string, string, string]>;
  }>(
    `https://api.kucoin.com/api/v1/market/candles?type=${encodeURIComponent(kcInt)}&symbol=${encodeURIComponent(kcSym)}${endParam}`,
    5500,
    signal,
  );
  const rows = payload?.data;
  if (!Array.isArray(rows) || rows.length === 0) {
    throw new Error('KuCoin returned empty klines');
  }
  const bars = normalizeCandleBars(
    rows.map((r) => ({
      time: Math.floor(Number(r[0])),
      open: Number(r[1]),
      close: Number(r[2]),
      high: Number(r[3]),
      low: Number(r[4]),
      volume: Number(r[5]) || 0,
    })),
  );
  return beforeSec ? bars.filter((b) => b.time < beforeSec) : bars;
}

function mapIntervalToLcwTimeframe(
  interval: ChartInterval,
): '5m' | '15m' | '1h' | '4h' | '1d' | '7d' | '30d' {
  switch (interval) {
    case '1m':
    case '5m':
      return '5m';
    case '15m':
    case '30m':
      return '15m';
    case '1h':
      return '1h';
    case '4h':
      return '4h';
    case '1d':
      return '1d';
    case '1w':
      return '7d';
    case '1M':
      return '30d';
  }
}

function intervalToStepSeconds(interval: ChartInterval): number {
  switch (interval) {
    case '1m':
      return 60;
    case '5m':
      return 300;
    case '15m':
      return 900;
    case '30m':
      return 1800;
    case '1h':
      return 3600;
    case '4h':
      return 14400;
    case '1d':
      return 86400;
    case '1w':
      return 604800;
    case '1M':
      return 2592000;
  }
}

async function fetchLcwFallbackKlines(
  symbol: string,
  interval: ChartInterval,
  forceRefresh: boolean,
): Promise<{ bars: CandleBar[]; source: string } | null> {
  const isBtcQuote = symbol.endsWith('BTC') && symbol.length > 3 && symbol !== 'BTCUSDT';
  const baseCode = symbol.endsWith('USDT')
    ? symbol.slice(0, -4)
    : isBtcQuote
      ? symbol.slice(0, -3)
      : symbol;
  if (!baseCode) return null;

  try {
    const { getLcwCoinHistory } = await import('./livecoinwatch.ts');
    const lcwRes = await getLcwCoinHistory({
      code: baseCode,
      timeframe: mapIntervalToLcwTimeframe(interval),
      currency: isBtcQuote ? 'BTC' : 'USD',
      force: forceRefresh,
      skipExchangeOhlcv: true,
    });
    const sorted = [...(lcwRes.history || [])]
      .filter((p) => Number.isFinite(p.date) && Number.isFinite(p.rate) && p.rate > 0)
      .sort((a, b) => a.date - b.date);
    if (sorted.length < 2) return null;

    const bucketSec = intervalToStepSeconds(interval);
    const grouped = new Map<number, typeof sorted>();
    for (const pt of sorted) {
      const bucket = Math.floor(Math.floor(pt.date / 1000) / bucketSec) * bucketSec;
      const arr = grouped.get(bucket);
      if (arr) arr.push(pt);
      else grouped.set(bucket, [pt]);
    }

    const rawBars: CandleBar[] = [];
    if (grouped.size >= 14 && grouped.size < sorted.length) {
      const entries = Array.from(grouped.entries()).sort((a, b) => a[0] - b[0]);
      let prevClose: number | null = null;
      for (const [time, pts] of entries) {
        const open = prevClose ?? pts[0].rate;
        const close = pts[pts.length - 1].rate;
        let high = Math.max(open, close);
        let low = Math.min(open, close);
        let vol = 0;
        for (const p of pts) {
          if (p.rate > high) high = p.rate;
          if (p.rate < low) low = p.rate;
          if (typeof p.volume === 'number' && Number.isFinite(p.volume) && p.volume > vol) {
            vol = p.volume;
          }
        }
        rawBars.push({ time, open, high, low, close, volume: vol });
        prevClose = close;
      }
    } else {
      let prevClose: number | null = null;
      for (const pt of sorted) {
        const time = Math.floor(pt.date / 1000);
        const open = prevClose ?? pt.rate;
        const close = pt.rate;
        rawBars.push({
          time,
          open,
          high: Math.max(open, close),
          low: Math.min(open, close),
          close,
          volume: typeof pt.volume === 'number' && Number.isFinite(pt.volume) ? pt.volume : 0,
        });
        prevClose = close;
      }
    }

    const bars = normalizeCandleBars(rawBars);
    if (bars.length < 2) return null;
    return { bars, source: lcwRes.source || 'LiveCoinWatch' };
  } catch {
    return null;
  }
}

export async function getKlines(
  symbol: string,
  interval: ChartInterval,
  limit = 160,
  forceRefresh = false,
  beforeSec?: number,
): Promise<{ bars: CandleBar[]; source: string }> {
  const safeBefore =
    beforeSec && Number.isFinite(beforeSec) && beforeSec > 0
      ? Math.floor(beforeSec)
      : undefined;
  const cacheKey = `${symbol}:${interval}:${limit}:${safeBefore ?? 'latest'}`;
  const cached = klineCache.get(cacheKey);
  const now = Date.now();

  if (!forceRefresh && cached && now < cached.expiresAt) {
    return { bars: cached.bars, source: cached.source };
  }

  const pendingKey = `${cacheKey}:${forceRefresh ? '1' : '0'}`;
  const inFlight = klinePending.get(pendingKey);
  if (inFlight) return inFlight;

  const task = (async (): Promise<{ bars: CandleBar[]; source: string }> => {
    const allSources: Array<{
      name: string;
      fn: (signal: AbortSignal) => Promise<CandleBar[]>;
    }> = [
      {
        name: 'Binance',
        fn: (sig) => fetchBinanceKlines(symbol, interval, limit, sig, safeBefore),
      },
      {
        name: 'OKX',
        fn: (sig) => fetchOkxKlines(symbol, interval, limit, sig, safeBefore),
      },
      {
        name: 'Bybit',
        fn: (sig) => fetchBybitKlines(symbol, interval, limit, sig, safeBefore),
      },
      {
        name: 'MEXC',
        fn: (sig) => fetchMexcKlines(symbol, interval, limit, sig, safeBefore),
      },
    ];

    const healthy = allSources.filter((s) => !isExchangeCooled(s.name, now));
    const sources = healthy.length > 0 ? healthy : allSources;

    // Hedged race: starts healthiest exchange immediately; after 450ms (or error) launches remaining exchanges
    const winner = await new Promise<{ bars: CandleBar[]; source: string } | null>(
      (resolve) => {
        const masterController = new AbortController();
        let settled = false;
        let launchedBackups = false;
        let inFlightCount = 1;
        let hedgeTimer: ReturnType<typeof setTimeout> | null = null;

        const finish = (result: { bars: CandleBar[]; source: string } | null) => {
          if (settled) return;
          settled = true;
          if (hedgeTimer) {
            clearTimeout(hedgeTimer);
            hedgeTimer = null;
          }
          masterController.abort();
          resolve(result);
        };

        const launchSource = (s: (typeof sources)[number]) => {
          s.fn(masterController.signal)
            .then((bars) => {
              if (bars.length > 0) {
                markExchangeSuccess(s.name);
                finish({ bars, source: s.name });
                return;
              }
              throw new Error(`${s.name} returned empty klines`);
            })
            .catch((err) => {
              if (!masterController.signal.aborted) {
                markExchangeFailure(s.name, err);
              }
            })
            .finally(() => {
              inFlightCount -= 1;
              if (!settled && !launchedBackups) {
                startBackups();
              } else if (!settled && inFlightCount <= 0) {
                finish(null);
              }
            });
        };

        const startBackups = () => {
          if (settled || launchedBackups) return;
          launchedBackups = true;
          if (hedgeTimer) {
            clearTimeout(hedgeTimer);
            hedgeTimer = null;
          }
          const backups = sources.slice(1);
          if (backups.length === 0) {
            if (inFlightCount <= 0) finish(null);
            return;
          }
          inFlightCount += backups.length;
          for (const b of backups) {
            launchSource(b);
          }
        };

        hedgeTimer = setTimeout(startBackups, 450);
        launchSource(sources[0]);
      },
    );

    let resolved = winner;

    // Secondary exchange fallback (Gate.io & KuCoin spot candles) for mid/micro-cap tokens
    if (!resolved || resolved.bars.length === 0) {
      const secondaryController = new AbortController();
      const [gateRes, kuCoinRes] = await Promise.allSettled([
        fetchGateKlines(symbol, interval, limit, secondaryController.signal, safeBefore),
        fetchKuCoinKlines(symbol, interval, secondaryController.signal, safeBefore),
      ]);
      if (gateRes.status === 'fulfilled' && gateRes.value.length > 0) {
        resolved = { bars: gateRes.value, source: 'Gate.io' };
      } else if (kuCoinRes.status === 'fulfilled' && kuCoinRes.value.length > 0) {
        resolved = { bars: kuCoinRes.value, source: 'KuCoin' };
      }
    }

    // Final aggregator fallback via LiveCoinWatch history (latest window only)
    if (!safeBefore && (!resolved || resolved.bars.length === 0)) {
      resolved = await fetchLcwFallbackKlines(symbol, interval, forceRefresh);
    }

    if (resolved && resolved.bars.length > 0) {
      const ttlMs = safeBefore
        ? 10 * 60_000
        : interval === '1m' || interval === '5m'
          ? 3000
          : 8000;
      const finishNow = Date.now();
      klineCache.set(cacheKey, {
        expiresAt: finishNow + ttlMs,
        bars: resolved.bars,
        source: resolved.source,
      });
      pruneKlineCache(finishNow);
      return resolved;
    }

    // When paginating back past exchange listing date, cleanly return empty page instead of 502 error
    if (safeBefore) {
      return { bars: [], source: 'history-end' };
    }

    if (cached) {
      return { bars: cached.bars, source: cached.source };
    }

    throw new Error('Unable to fetch historical candles from market exchanges');
  })().finally(() => {
    klinePending.delete(pendingKey);
  });

  klinePending.set(pendingKey, task);
  return task;
}

export interface ExchangeOhlcvBar extends CandleBar {
  quoteVolume: number;
}

/**
 * Fetches real exchange OHLCV candlesticks (Binance -> OKX -> Bybit -> MEXC)
 * matching TradingView candle feeds for both USDT and BTC pairs.
 * For altcoins without a direct spot BTC pair, accurately derives real OHLCV
 * candles by dividing COIN/USDT candles against aligned BTC/USDT candles.
 */
export async function getExchangeOhlcvForCoin(
  rawCode: string,
  interval: ChartInterval,
  currency: 'USD' | 'BTC',
  limit = 200,
  forceRefresh = false,
): Promise<{ bars: ExchangeOhlcvBar[]; source: string } | null> {
  const cleanBase = rawCode
    .replace(/^_+/, '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
  if (!cleanBase || cleanBase.length > 20) return null;

  if (currency === 'USD') {
    if (cleanBase === 'USDT' || cleanBase === 'USD') return null;
    try {
      const res = await getKlines(`${cleanBase}USDT`, interval, limit, forceRefresh);
      if (res.bars.length < 2) return null;
      return {
        source: `${res.source} (TradingView OHLCV)`,
        bars: res.bars.map((b) => ({
          ...b,
          quoteVolume: Number.isFinite(b.volume * b.close) ? b.volume * b.close : 0,
        })),
      };
    } catch {
      return null;
    }
  }

  // BTC quote currency
  if (cleanBase === 'BTC') return null;

  // 1) Try native direct COIN/BTC spot pair first (e.g. ETHBTC, SOLBTC, LINKBTC)
  try {
    const direct = await getKlines(`${cleanBase}BTC`, interval, limit, forceRefresh);
    if (direct.bars.length >= 2) {
      return {
        source: `${direct.source} BTC (TradingView OHLCV)`,
        bars: direct.bars.map((b) => ({
          ...b,
          quoteVolume: Number.isFinite(b.volume * b.close) ? b.volume * b.close : 0,
        })),
      };
    }
  } catch {
    // Fall through to synthetic COIN/USDT ÷ BTC/USDT derivation
  }

  // 2) Derive real OHLCV candles from aligned COIN/USDT and BTC/USDT exchange bars
  try {
    const [coinRes, btcRes] = await Promise.all([
      getKlines(`${cleanBase}USDT`, interval, limit, forceRefresh),
      getKlines('BTCUSDT', interval, limit, forceRefresh),
    ]);
    if (coinRes.bars.length < 2 || btcRes.bars.length < 2) return null;

    const btcMap = new Map<number, CandleBar>(btcRes.bars.map((b) => [b.time, b]));
    const derived: ExchangeOhlcvBar[] = [];

    for (const c of coinRes.bars) {
      const btc = btcMap.get(c.time);
      if (!btc || btc.open <= 0 || btc.close <= 0) continue;
      const btcMid = (btc.open + btc.close) / 2;
      if (btcMid <= 0) continue;

      const open = c.open / btc.open;
      const close = c.close / btc.close;
      const high = Math.max(open, close, c.high / btcMid);
      const low = Math.min(open, close, c.low / btcMid);
      const quoteVolume = (c.volume * c.close) / btc.close;

      if (
        Number.isFinite(open) &&
        Number.isFinite(high) &&
        Number.isFinite(low) &&
        Number.isFinite(close) &&
        open > 0 &&
        close > 0
      ) {
        derived.push({
          time: c.time,
          open,
          high,
          low,
          close,
          volume: c.volume,
          quoteVolume: Number.isFinite(quoteVolume) && quoteVolume >= 0 ? quoteVolume : 0,
        });
      }
    }

    if (derived.length < 2) return null;
    return {
      source: `${coinRes.source} BTC Pair (TradingView OHLCV)`,
      bars: derived,
    };
  } catch {
    return null;
  }
}

export async function verifyUsdtSymbol(
  rawSymbol: string,
): Promise<WatchlistAsset | null> {
  const clean = rawSymbol.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!clean || clean.length < 2 || clean.length > 15) return null;
  const baseAsset = clean.endsWith('USDT') ? clean.slice(0, -4) : clean;
  if (!baseAsset) return null;
  const symbol = `${baseAsset}USDT`;

  const candidate: WatchlistAsset = {
    symbol,
    baseAsset,
    nameFa: baseAsset,
    nameEn: baseAsset,
  };

  const tickers = await getLiveTickers([candidate], true);
  if (tickers.some((t) => t.symbol === symbol && t.price > 0)) {
    return candidate;
  }
  return null;
}

export interface CoinIconAsset {
  buffer: Buffer;
  contentType: string;
}

const ICONS_CACHE_DIR = path.resolve(process.cwd(), 'data', 'icons');
const coinIconMemCache = new Map<string, CoinIconAsset>();
const coinIconPending = new Map<string, Promise<CoinIconAsset | null>>();
const coinIconMissUntil = new Map<string, number>();

function detectRasterImageType(buf: Buffer): string | null {
  if (buf.length < 32) return null;
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47
  ) {
    return 'image/png';
  }
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }
  return null;
}

const ALLOWED_COIN_ICON_HOSTS = new Set<string>([
  'bin.bnbstatic.com',
  'assets.coincap.io',
  'coin-images.coingecko.com',
  'assets.coingecko.com',
]);
const MAX_COIN_ICON_BYTES = 2 * 1024 * 1024; // 2 MB

function isAllowedCoinIconUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    if (parsed.username || parsed.password) return false;
    return ALLOWED_COIN_ICON_HOSTS.has(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}

async function fetchImageBinary(
  url: string,
  timeoutMs = 5000,
): Promise<CoinIconAsset | null> {
  if (!isAllowedCoinIconUrl(url)) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      redirect: 'error',
      headers: {
        Accept: 'image/png,image/webp,image/jpeg,*/*',
        'User-Agent': 'AlarmView/1.0',
      },
    });
    if (!res.ok) return null;
    const contentLength = Number(res.headers.get('content-length') ?? '0');
    if (Number.isFinite(contentLength) && contentLength > MAX_COIN_ICON_BYTES) {
      return null;
    }
    const arr = await res.arrayBuffer();
    if (arr.byteLength === 0 || arr.byteLength > MAX_COIN_ICON_BYTES) {
      return null;
    }
    const buffer = Buffer.from(arr);
    const detected = detectRasterImageType(buffer);
    if (!detected) return null;
    return { buffer, contentType: detected };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function resolveCoinIconFromProviders(
  base: string,
): Promise<CoinIconAsset | null> {
  const lower = base.toLowerCase();
  const directUrls = [
    `https://bin.bnbstatic.com/static/assets/logos/${encodeURIComponent(base)}.png`,
    `https://assets.coincap.io/assets/icons/${encodeURIComponent(lower)}@2x.png`,
  ];

  for (const url of directUrls) {
    const img = await fetchImageBinary(url);
    if (img) return img;
  }

  // Fallback: CoinGecko search by ticker symbol for lesser-known / newly listed coins
  try {
    const knownId = COINGECKO_IDS[base];
    const searchData = await fetchJsonWithTimeout<{
      coins?: Array<{
        id?: string;
        symbol?: string;
        large?: string;
        thumb?: string;
      }>;
    }>(
      `https://api.coingecko.com/api/v3/search?query=${encodeURIComponent(knownId ?? base)}`,
      5000,
    );
    const match = searchData.coins?.find(
      (c) =>
        (knownId && c.id === knownId) ||
        (typeof c.symbol === 'string' && c.symbol.toUpperCase() === base),
    );
    const iconUrl = match?.large || match?.thumb;
    if (iconUrl) {
      const img = await fetchImageBinary(iconUrl);
      if (img) return img;
    }
  } catch {
    // Ignore CoinGecko rate limits or network timeouts
  }

  return null;
}

export async function getCoinIconAsset(
  rawBaseAsset: string,
): Promise<CoinIconAsset | null> {
  const clean = rawBaseAsset
    .toUpperCase()
    .replace(/USDT$/, '')
    .replace(/[^A-Z0-9]/g, '');
  if (!clean || clean === 'SYSTEM' || clean === 'TELEGRAM') {
    return null;
  }

  const mem = coinIconMemCache.get(clean);
  if (mem) return mem;

  const missUntil = coinIconMissUntil.get(clean);
  if (missUntil && Date.now() < missUntil) return null;

  const diskPng = path.join(ICONS_CACHE_DIR, `${clean}.png`);
  try {
    if (fs.existsSync(diskPng)) {
      const buf = fs.readFileSync(diskPng);
      const contentType = detectRasterImageType(buf);
      if (contentType) {
        const asset = { buffer: buf, contentType };
        setCoinIconMemCache(clean, asset);
        return asset;
      }
    }
  } catch {
    // Ignore cache read error
  }

  const existingPending = coinIconPending.get(clean);
  if (existingPending) return existingPending;

  const task = (async (): Promise<CoinIconAsset | null> => {
    const fetched = await resolveCoinIconFromProviders(clean);
    if (!fetched) {
      setCoinIconMiss(clean, Date.now() + 5 * 60 * 1000);
      return null;
    }
    setCoinIconMemCache(clean, fetched);
    if (fetched.contentType === 'image/png') {
      void fs.promises
        .mkdir(ICONS_CACHE_DIR, { recursive: true })
        .then(() => fs.promises.writeFile(diskPng, fetched.buffer))
        .catch(() => {});
    }
    return fetched;
  })().finally(() => {
    coinIconPending.delete(clean);
  });

  coinIconPending.set(clean, task);
  return task;
}

export async function preloadWatchlistIcons(
  baseAssets: string[],
): Promise<void> {
  const unique = Array.from(
    new Set(
      baseAssets
        .map((s) => s.toUpperCase().replace(/USDT$/, '').replace(/[^A-Z0-9]/g, ''))
        .filter(Boolean),
    ),
  );
  await Promise.allSettled(unique.map((base) => getCoinIconAsset(base)));
}

export async function searchUsdtSymbols(
  rawQuery: string,
  knownAssets: WatchlistAsset[] = [],
  limit = 40,
): Promise<WatchlistAsset[]> {
  const cleanQ = rawQuery.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  const bySymbol = new Map<string, WatchlistAsset>();

  for (const a of knownAssets) {
    bySymbol.set(a.symbol, a);
  }
  for (const [base, id] of Object.entries(COINGECKO_IDS)) {
    const sym = `${base}USDT`;
    if (!bySymbol.has(sym)) {
      const title = id.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
      bySymbol.set(sym, {
        symbol: sym,
        baseAsset: base,
        nameFa: title,
        nameEn: title,
      });
    }
  }

  const sharedSnapshot = getSharedMarketSnapshot();
  const sharedCoins = sharedSnapshot.coinsUSD?.coins ?? [];
  for (const coin of sharedCoins) {
    const cleanBase = coin.code
      .replace(/^_+/, '')
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '');
    if (!cleanBase || cleanBase === 'USDT' || cleanBase === 'USDC') continue;
    const sym = `${cleanBase}USDT`;
    if (!bySymbol.has(sym)) {
      const title =
        typeof coin.name === 'string' && coin.name.trim()
          ? coin.name.trim()
          : cleanBase;
      bySymbol.set(sym, {
        symbol: sym,
        baseAsset: cleanBase,
        nameFa: title,
        nameEn: title,
      });
    }
  }

  const binanceSet = await getBinanceSpotSymbols();
  if (binanceSet) {
    for (const sym of binanceSet) {
      if (!bySymbol.has(sym)) {
        const base = sym.endsWith('USDT') ? sym.slice(0, -4) : sym;
        if (base) {
          bySymbol.set(sym, {
            symbol: sym,
            baseAsset: base,
            nameFa: base,
            nameEn: base,
          });
        }
      }
    }
  }

  const all = Array.from(bySymbol.values());
  if (!cleanQ) {
    return all.slice(0, limit);
  }

  const scored: Array<{ score: number; asset: WatchlistAsset }> = [];
  for (const asset of all) {
    const baseUpper = asset.baseAsset.toUpperCase();
    const symUpper = asset.symbol.toUpperCase();
    const enUpper = asset.nameEn.toUpperCase();
    let score = 0;
    if (baseUpper === cleanQ || symUpper === cleanQ) score = 100;
    else if (baseUpper.startsWith(cleanQ)) score = 80;
    else if (symUpper.startsWith(cleanQ)) score = 70;
    else if (baseUpper.includes(cleanQ)) score = 50;
    else if (enUpper.includes(cleanQ) || asset.nameFa.includes(rawQuery.trim())) {
      score = 35;
    }
    if (score > 0) {
      scored.push({ score, asset });
    }
  }

  scored.sort(
    (a, b) =>
      b.score - a.score ||
      a.asset.baseAsset.length - b.asset.baseAsset.length ||
      a.asset.symbol.localeCompare(b.asset.symbol),
  );
  return scored.slice(0, limit).map((s) => s.asset);
}

