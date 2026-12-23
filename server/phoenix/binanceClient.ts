import type { Candle, ExchangeSymbolRules } from '../../shared/types.ts';

const BINANCE_ENDPOINTS = [
  'https://data-api.binance.vision',
  'https://api.binance.com',
];

let activeEndpoint = BINANCE_ENDPOINTS[0];
const exchangeInfoCache = new Map<string, { rules: ExchangeSymbolRules; fetchedAt: number }>();
const EXCHANGE_INFO_TTL_MS = 30 * 60 * 1000;

export function getActiveBinanceEndpoint(): string {
  return activeEndpoint;
}

async function fetchJsonWithRetry<T>(path: string, timeoutMs = 8000): Promise<T> {
  let lastError: Error | null = null;

  for (const baseUrl of [activeEndpoint, ...BINANCE_ENDPOINTS.filter((e) => e !== activeEndpoint)]) {
    const url = `${baseUrl}${path}`;
    for (let attempt = 0; attempt < 2; attempt++) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const res = await fetch(url, {
          signal: controller.signal,
          headers: { Accept: 'application/json' },
        });
        clearTimeout(timer);

        if (res.status === 429) {
          const retryAfter = Number(res.headers.get('retry-after') || '2');
          const waitMs = Math.min(Math.max(retryAfter * 1000, 1000), 6000);
          await new Promise((r) => setTimeout(r, waitMs));
          lastError = new Error(`Binance rate limit (429) on ${baseUrl}`);
          continue;
        }

        if (!res.ok) {
          lastError = new Error(`Binance HTTP ${res.status} on ${baseUrl}${path}`);
          break;
        }

        activeEndpoint = baseUrl;
        return (await res.json()) as T;
      } catch (err) {
        clearTimeout(timer);
        lastError = err instanceof Error ? err : new Error(String(err));
        if (attempt === 0) {
          await new Promise((r) => setTimeout(r, 400));
        }
      }
    }
  }

  throw lastError ?? new Error('Unable to reach Binance Spot public endpoints');
}

export async function fetchBinanceServerTime(): Promise<{ serverTime: number; clockSkewMs: number }> {
  const localBefore = Date.now();
  const data = await fetchJsonWithRetry<{ serverTime: number }>('/api/v3/time', 5000);
  const localAfter = Date.now();
  const localMid = Math.round((localBefore + localAfter) / 2);
  return {
    serverTime: data.serverTime,
    clockSkewMs: localMid - data.serverTime,
  };
}

export async function fetchSpotKlines(symbol: string, interval = '30m', limit = 1000): Promise<Candle[]> {
  const cleanSymbol = symbol.trim().toUpperCase();
  const raw = await fetchJsonWithRetry<Array<Array<string | number>>>(
    `/api/v3/klines?symbol=${encodeURIComponent(cleanSymbol)}&interval=${encodeURIComponent(interval)}&limit=${limit}`,
    10000
  );

  return raw.map((row) => ({
    openTime: Number(row[0]),
    open: Number(row[1]),
    high: Number(row[2]),
    low: Number(row[3]),
    close: Number(row[4]),
    volume: Number(row[5]),
    closeTime: Number(row[6]),
    quoteVolume: Number(row[7]),
    trades: Number(row[8]),
  }));
}

export interface Ticker24hRaw {
  symbol: string;
  lastPrice: string;
  priceChangePercent: string;
  quoteVolume: string;
  bidPrice: string;
  askPrice: string;
}

export async function fetchSpot24hTickers(symbols: string[]): Promise<Ticker24hRaw[]> {
  const encoded = encodeURIComponent(JSON.stringify(symbols));
  return fetchJsonWithRetry<Ticker24hRaw[]>(`/api/v3/ticker/24hr?symbols=${encoded}`, 9000);
}

export async function fetchExchangeRules(symbol: string): Promise<ExchangeSymbolRules | null> {
  const cleanSymbol = symbol.trim().toUpperCase();
  const cached = exchangeInfoCache.get(cleanSymbol);
  if (cached && Date.now() - cached.fetchedAt < EXCHANGE_INFO_TTL_MS) {
    return cached.rules;
  }

  try {
    interface RawExchangeInfo {
      symbols?: Array<{
        symbol: string;
        status: string;
        baseAsset: string;
        quoteAsset: string;
        filters: Array<{
          filterType: string;
          minQty?: string;
          stepSize?: string;
          tickSize?: string;
          minNotional?: string;
          notional?: string;
        }>;
      }>;
    }

    const data = await fetchJsonWithRetry<RawExchangeInfo>(
      `/api/v3/exchangeInfo?symbol=${encodeURIComponent(cleanSymbol)}`,
      8000
    );

    const entry = data.symbols?.[0];
    if (!entry) return null;

    const lotFilter = entry.filters.find((f) => f.filterType === 'LOT_SIZE');
    const priceFilter = entry.filters.find((f) => f.filterType === 'PRICE_FILTER');
    const notionalFilter = entry.filters.find((f) => f.filterType === 'NOTIONAL' || f.filterType === 'MIN_NOTIONAL');

    const rules: ExchangeSymbolRules = {
      symbol: entry.symbol,
      status: entry.status,
      baseAsset: entry.baseAsset,
      quoteAsset: entry.quoteAsset,
      minQty: Number(lotFilter?.minQty ?? 0.0001),
      stepSize: Number(lotFilter?.stepSize ?? 0.0001),
      tickSize: Number(priceFilter?.tickSize ?? 0.01),
      minNotional: Number(notionalFilter?.minNotional ?? notionalFilter?.notional ?? 5),
    };

    exchangeInfoCache.set(cleanSymbol, { rules, fetchedAt: Date.now() });
    return rules;
  } catch {
    return null;
  }
}

export const DEFAULT_WATCHLIST_SYMBOLS: string[] = [
  'BTCUSDT',
  'ETHUSDT',
  'SOLUSDT',
  'BNBUSDT',
  'XRPUSDT',
  'ADAUSDT',
  'AVAXUSDT',
  'DOGEUSDT',
  'LINKUSDT',
  'DOTUSDT',
  'APTUSDT',
  'ARBUSDT',
  'OPUSDT',
  'NEARUSDT',
  'SUIUSDT',
  'ATOMUSDT',
  'LTCUSDT',
  'UNIUSDT',
  'TRXUSDT',
  'MATICUSDT',
  'FILUSDT',
  'INJUSDT',
  'FETUSDT',
  'RENDERUSDT',
  'AAVEUSDT',
  'TIAUSDT',
  'SEIUSDT',
  'ALGOUSDT',
  'XLMUSDT',
  'ETCUSDT',
];
