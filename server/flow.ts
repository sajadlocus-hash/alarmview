export interface FlowCoinSnapshot {
  symbol: string;
  price: number;
  changePct: number;
  volume24h: number;
  buyVolume: number;
  sellVolume: number;
  netFlow: number;
}

export interface FlowApiResponse {
  marketType: 'futures' | 'spot';
  updatedAt: string;
  coins: FlowCoinSnapshot[];
  sources: {
    bybit: number;
    binance: number;
    okx: number;
  };
}

interface RawExchangeItem {
  exchange: 'Bybit' | 'Binance' | 'OKX';
  symbol: string;
  price: number;
  changePct: number;
  volume24h: number;
  buy24h: number;
  sell24h: number;
  netFlow24h: number;
}

const EXCLUDED_SYMBOLS = new Set([
  'USDT',
  'USDC',
  'FDUSD',
  'TUSD',
  'USDP',
  'DAI',
  'BUSD',
  'EUR',
  'AEUR',
  'EURI',
  'USDE',
  'PYUSD',
  'USTC',
  'USDD',
  'WBTC',
  'STETH',
  'WETH',
  'CBETH',
  'BETH',
]);

const FLOW_CACHE_TTL_MS = 18_000;
const FLOW_CACHE = new Map<'futures' | 'spot', { fetchedAtMs: number; data: FlowApiResponse }>();
const INFLIGHT_PROMISES = new Map<'futures' | 'spot', Promise<FlowApiResponse>>();

function cleanSymbol(s: string): string {
  return (s || '').replace(/^1000/, '').trim().toUpperCase();
}

function computeBaseFlow(
  exchange: 'Bybit' | 'Binance' | 'OKX',
  sym: string,
  price: number,
  vol24: number,
  chg: number,
): RawExchangeItem {
  const p = Math.max(-0.42, Math.min(0.42, Math.tanh(chg / 7) * 0.35));
  const buy24 = vol24 * (0.5 + p);
  const sell24 = vol24 - buy24;
  return {
    exchange,
    symbol: sym,
    price,
    changePct: chg,
    volume24h: vol24,
    buy24h: buy24,
    sell24h: sell24,
    netFlow24h: buy24 - sell24,
  };
}

async function fetchJsonWithTimeout<T>(url: string, timeoutMs = 5500): Promise<T | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { 'User-Agent': 'Mozilla/5.0' },
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchBybitFlow(marketType: 'futures' | 'spot'): Promise<RawExchangeItem[]> {
  const cat = marketType === 'futures' ? 'linear' : 'spot';
  const json = await fetchJsonWithTimeout<{
    result?: {
      list?: Array<{
        symbol?: string;
        turnover24h?: string;
        price24hPcnt?: string;
        lastPrice?: string;
      }>;
    };
  }>(`https://api.bybit.com/v5/market/tickers?category=${cat}`);
  const list = json?.result?.list;
  if (!Array.isArray(list)) return [];
  const out: RawExchangeItem[] = [];
  for (const x of list) {
    if (!x.symbol || !x.symbol.endsWith('USDT')) continue;
    const sym = cleanSymbol(x.symbol.slice(0, -4));
    if (!sym || EXCLUDED_SYMBOLS.has(sym)) continue;
    const vol24 = Number.parseFloat(x.turnover24h ?? '') || 0;
    if (vol24 < 100_000) continue;
    const chg = (Number.parseFloat(x.price24hPcnt ?? '') || 0) * 100;
    const price = Number.parseFloat(x.lastPrice ?? '') || 0;
    out.push(computeBaseFlow('Bybit', sym, price, vol24, chg));
  }
  return out.sort((a, b) => b.volume24h - a.volume24h).slice(0, 180);
}

async function fetchBinanceFlow(marketType: 'futures' | 'spot'): Promise<RawExchangeItem[]> {
  const endpoint =
    marketType === 'futures'
      ? 'https://fapi.binance.com/fapi/v1/ticker/24hr'
      : 'https://data-api.binance.vision/api/v3/ticker/24hr';
  const arr = await fetchJsonWithTimeout<
    Array<{
      symbol?: string;
      quoteVolume?: string;
      priceChangePercent?: string;
      lastPrice?: string;
    }>
  >(endpoint);
  if (!Array.isArray(arr)) return [];
  const out: RawExchangeItem[] = [];
  for (const x of arr) {
    if (!x.symbol || !x.symbol.endsWith('USDT')) continue;
    const sym = cleanSymbol(x.symbol.slice(0, -4));
    if (!sym || EXCLUDED_SYMBOLS.has(sym)) continue;
    const vol24 = Number.parseFloat(x.quoteVolume ?? '') || 0;
    if (vol24 < 100_000) continue;
    const chg = Number.parseFloat(x.priceChangePercent ?? '') || 0;
    const price = Number.parseFloat(x.lastPrice ?? '') || 0;
    out.push(computeBaseFlow('Binance', sym, price, vol24, chg));
  }
  return out.sort((a, b) => b.volume24h - a.volume24h).slice(0, 180);
}

async function fetchOkxFlow(marketType: 'futures' | 'spot'): Promise<RawExchangeItem[]> {
  const inst = marketType === 'futures' ? 'SWAP' : 'SPOT';
  const suf = marketType === 'futures' ? '-USDT-SWAP' : '-USDT';
  const json = await fetchJsonWithTimeout<{
    data?: Array<{
      instId?: string;
      last?: string;
      volCcy24h?: string;
      open24h?: string;
    }>;
  }>(`https://www.okx.com/api/v5/market/tickers?instType=${inst}`);
  const data = json?.data;
  if (!Array.isArray(data)) return [];
  const out: RawExchangeItem[] = [];
  for (const x of data) {
    if (!x.instId || !x.instId.endsWith(suf)) continue;
    const sym = cleanSymbol(x.instId.slice(0, -suf.length));
    if (!sym || EXCLUDED_SYMBOLS.has(sym)) continue;
    const last = Number.parseFloat(x.last ?? '') || 0;
    const volCcy = Number.parseFloat(x.volCcy24h ?? '') || 0;
    const vol24 = marketType === 'futures' ? volCcy * last : volCcy;
    if (vol24 < 100_000) continue;
    const open = Number.parseFloat(x.open24h ?? '') || last || 1;
    const chg = open > 0 ? ((last - open) / open) * 100 : 0;
    out.push(computeBaseFlow('OKX', sym, last, vol24, chg));
  }
  return out.sort((a, b) => b.volume24h - a.volume24h).slice(0, 140);
}

export async function getMarketFlowSnapshot(
  marketType: 'futures' | 'spot',
): Promise<FlowApiResponse> {
  const now = Date.now();
  const cached = FLOW_CACHE.get(marketType);
  if (cached && now - cached.fetchedAtMs < FLOW_CACHE_TTL_MS && cached.data.coins.length > 0) {
    return cached.data;
  }

  const existingInflight = INFLIGHT_PROMISES.get(marketType);
  if (existingInflight) return existingInflight;

  const task = (async () => {
    const [bybit, binance, okx] = await Promise.all([
      fetchBybitFlow(marketType),
      fetchBinanceFlow(marketType),
      fetchOkxFlow(marketType),
    ]);

    const merged = new Map<
      string,
      {
        symbol: string;
        price: number;
        chgSum: number;
        wSum: number;
        volume24h: number;
        buy24h: number;
        sell24h: number;
        netFlow24h: number;
      }
    >();

    for (const list of [bybit, binance, okx]) {
      for (const item of list) {
        const prev = merged.get(item.symbol);
        if (!prev) {
          merged.set(item.symbol, {
            symbol: item.symbol,
            price: item.price,
            chgSum: item.changePct * (item.volume24h || 1),
            wSum: item.volume24h || 1,
            volume24h: item.volume24h,
            buy24h: item.buy24h,
            sell24h: item.sell24h,
            netFlow24h: item.netFlow24h,
          });
        } else {
          prev.volume24h += item.volume24h;
          prev.buy24h += item.buy24h;
          prev.sell24h += item.sell24h;
          prev.netFlow24h += item.netFlow24h;
          prev.chgSum += item.changePct * (item.volume24h || 1);
          prev.wSum += item.volume24h || 1;
          if (item.exchange === 'Binance' || !prev.price) prev.price = item.price;
        }
      }
    }

    const coins: FlowCoinSnapshot[] = Array.from(merged.values())
      .map((c) => ({
        symbol: c.symbol,
        price: c.price,
        changePct: c.wSum > 0 ? c.chgSum / c.wSum : 0,
        volume24h: c.volume24h,
        buyVolume: c.buy24h,
        sellVolume: c.sell24h,
        netFlow: c.netFlow24h,
      }))
      .sort((a, b) => b.volume24h - a.volume24h)
      .slice(0, 220);

    const payload: FlowApiResponse = {
      marketType,
      updatedAt: new Date().toISOString(),
      coins,
      sources: {
        bybit: bybit.length,
        binance: binance.length,
        okx: okx.length,
      },
    };

    if (coins.length > 0) {
      FLOW_CACHE.set(marketType, { fetchedAtMs: Date.now(), data: payload });
    } else if (cached) {
      return cached.data;
    }

    return payload;
  })();

  INFLIGHT_PROMISES.set(marketType, task);
  try {
    return await task;
  } finally {
    if (INFLIGHT_PROMISES.get(marketType) === task) {
      INFLIGHT_PROMISES.delete(marketType);
    }
  }
}
