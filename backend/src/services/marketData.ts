import { config } from '../config.js';
import { AssetCategory, CurrencyCode, PriceQuote } from '../types/index.js';
import { SwrCache, telemetry } from './cache.js';

export const priceCache = new SwrCache<PriceQuote>(1500);

interface FxRates {
  USD_TRY: number;
  EUR_TRY: number;
  GBP_TRY: number;
  CHF_TRY: number;
  EUR_USD: number;
  updatedAt: string;
}

const fxCache = new SwrCache<FxRates>(10);

const CRYPTO_BINANCE_MAP: Record<string, string> = {
  BTC: 'BTCUSDT',
  ETH: 'ETHUSDT',
  SOL: 'SOLUSDT',
  BNB: 'BNBUSDT',
  XRP: 'XRPUSDT',
  AVAX: 'AVAXUSDT',
  ADA: 'ADAUSDT',
  DOGE: 'DOGEUSDT',
  DOT: 'DOTUSDT',
  LINK: 'LINKUSDT',
  MATIC: 'POLUSDT',
  POL: 'POLUSDT',
  LTC: 'LTCUSDT',
  ARB: 'ARBUSDT',
  OP: 'OPUSDT',
  SUI: 'SUIUSDT',
  TON: 'TONUSDT',
  TRX: 'TRXUSDT',
  NEAR: 'NEARUSDT',
  ATOM: 'ATOMUSDT',
};

const KNOWN_FOREX_SYMBOLS = new Set(['USD', 'EUR', 'GBP', 'CHF', 'JPY', 'CAD', 'AUD']);

const COMPUTED_COMMODITIES = new Set([
  'XAU_GRAM',
  'XAU_CEYREK',
  'XAU_YARIM',
  'XAU_CUMHURIYET',
  'XAG_GRAM',
]);

const COMMODITY_YAHOO_MAP: Record<string, { yahoo: string; currency: CurrencyCode }> = {
  XAU: { yahoo: 'GC=F', currency: 'USD' },
  GOLD: { yahoo: 'GC=F', currency: 'USD' },
  XAG: { yahoo: 'SI=F', currency: 'USD' },
  SILVER: { yahoo: 'SI=F', currency: 'USD' },
  BRENT: { yahoo: 'BZ=F', currency: 'USD' },
  OIL: { yahoo: 'CL=F', currency: 'USD' },
};

// Emergency fallback baseline if upstream network is completely unreachable
const FALLBACK_PRICES: Record<string, { price: number; currency: CurrencyCode }> = {
  USD: { price: 36.5, currency: 'TRY' },
  EUR: { price: 39.6, currency: 'TRY' },
  GBP: { price: 46.5, currency: 'TRY' },
  CHF: { price: 41.2, currency: 'TRY' },
  BTC: { price: 96000, currency: 'USD' },
  ETH: { price: 3250, currency: 'USD' },
  SOL: { price: 195, currency: 'USD' },
  AAPL: { price: 235, currency: 'USD' },
  NVDA: { price: 142, currency: 'USD' },
  MSFT: { price: 435, currency: 'USD' },
  THYAO_IS: { price: 315, currency: 'TRY' },
  'THYAO.IS': { price: 315, currency: 'TRY' },
  'ASELS.IS': { price: 88, currency: 'TRY' },
  'GARAN.IS': { price: 132, currency: 'TRY' },
  XAU: { price: 2780, currency: 'USD' },
  XAG: { price: 32.5, currency: 'USD' },
};

const FETCH_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  Accept: 'application/json',
};

async function fetchJsonWithTimeout<T>(url: string, timeoutMs = 7000): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers: FETCH_HEADERS,
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} from ${url}`);
    }
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Fetch live FX rates in ONE batched call via Open ER-API (with Yahoo Finance fallback)
 */
export async function getLiveFxRates(): Promise<FxRates> {
  return fxCache.getOrFetch(
    'FX_RATES',
    async () => {
      try {
        const data = await fetchJsonWithTimeout<{
          rates: Record<string, number>;
          time_last_update_utc?: string;
        }>('https://open.er-api.com/v6/latest/USD', 6000);

        const tryRate = data.rates?.TRY;
        const eurRate = data.rates?.EUR;
        const gbpRate = data.rates?.GBP;
        const chfRate = data.rates?.CHF;

        if (tryRate && eurRate) {
          return {
            USD_TRY: tryRate,
            EUR_TRY: tryRate / eurRate,
            GBP_TRY: gbpRate ? tryRate / gbpRate : tryRate * 1.27,
            CHF_TRY: chfRate ? tryRate / chfRate : tryRate * 1.12,
            EUR_USD: 1 / eurRate,
            updatedAt: new Date().toISOString(),
          };
        }
      } catch {
        // Fallback to Yahoo Finance USDTRY=X and EURTRY=X
        try {
          const [usdTry, eurTry] = await Promise.all([
            fetchYahooQuote('USDTRY=X', 'TRY'),
            fetchYahooQuote('EURTRY=X', 'TRY'),
          ]);
          if (usdTry && eurTry) {
            return {
              USD_TRY: usdTry.price,
              EUR_TRY: eurTry.price,
              GBP_TRY: usdTry.price * 1.27,
              CHF_TRY: usdTry.price * 1.12,
              EUR_USD: eurTry.price / usdTry.price,
              updatedAt: new Date().toISOString(),
            };
          }
        } catch {
          // Use emergency fallback
        }
      }

      return {
        USD_TRY: 36.5,
        EUR_TRY: 39.6,
        GBP_TRY: 46.5,
        CHF_TRY: 41.2,
        EUR_USD: 1.085,
        updatedAt: new Date().toISOString(),
      };
    },
    config.forexCacheTtlMs,
    config.staleCacheTtlMs
  );
}

export function convertCurrency(
  amount: number,
  from: CurrencyCode,
  to: CurrencyCode,
  fx: FxRates
): number {
  if (from === to) return amount;
  // Convert to TRY first
  let inTry = amount;
  if (from === 'USD') inTry = amount * fx.USD_TRY;
  else if (from === 'EUR') inTry = amount * fx.EUR_TRY;

  if (to === 'TRY') return inTry;
  if (to === 'USD') return inTry / fx.USD_TRY;
  if (to === 'EUR') return inTry / fx.EUR_TRY;
  return inTry;
}

/**
 * Batch fetch ALL requested crypto tickers from Binance in ONE HTTP call
 */
async function fetchBinanceBatch(symbols: string[]): Promise<Map<string, PriceQuote>> {
  const result = new Map<string, PriceQuote>();
  if (symbols.length === 0) return result;

  const pairToSymbol = new Map<string, string>();
  const pairs: string[] = [];

  for (const sym of symbols) {
    const clean = sym.toUpperCase().replace(/-USD$/, '');
    const pair = CRYPTO_BINANCE_MAP[clean] || `${clean}USDT`;
    pairToSymbol.set(pair, clean);
    pairs.push(pair);
  }

  try {
    const encoded = encodeURIComponent(JSON.stringify(pairs));
    const url = `https://api.binance.com/api/v3/ticker/24hr?symbols=${encoded}`;
    const rows = await fetchJsonWithTimeout<
      Array<{
        symbol: string;
        lastPrice: string;
        priceChange: string;
        priceChangePercent: string;
        highPrice: string;
        lowPrice: string;
      }>
    >(url, 6000);

    const now = new Date().toISOString();
    for (const row of rows) {
      const sym = pairToSymbol.get(row.symbol);
      if (!sym) continue;
      const quote: PriceQuote = {
        symbol: sym,
        price: Number(row.lastPrice),
        currency: 'USD',
        change24h: Number(row.priceChange),
        changePercent24h: Number(row.priceChangePercent),
        high24h: Number(row.highPrice),
        low24h: Number(row.lowPrice),
        source: 'binance',
        updatedAt: now,
      };
      result.set(sym, quote);
      priceCache.set(sym, quote, config.cryptoCacheTtlMs, config.staleCacheTtlMs);
    }
  } catch {
    // Fallback: fetch individual pairs via Yahoo Finance (e.g. BTC-USD)
    await Promise.all(
      symbols.map(async (sym) => {
        const clean = sym.toUpperCase().replace(/-USD$/, '');
        const q = await fetchYahooQuote(`${clean}-USD`, 'USD', clean);
        if (q) {
          result.set(clean, q);
          priceCache.set(clean, q, config.cryptoCacheTtlMs, config.staleCacheTtlMs);
        }
      })
    );
  }

  return result;
}

/**
 * Fetch a single symbol quote from Yahoo Finance v8 chart API (reliable, no API key needed)
 */
async function fetchYahooQuote(
  yahooSymbol: string,
  preferredCurrency?: CurrencyCode,
  outputSymbol?: string
): Promise<PriceQuote | null> {
  try {
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(yahooSymbol)}?interval=1d&range=5d`;
    const data = await fetchJsonWithTimeout<{
      chart?: {
        result?: Array<{
          meta?: {
            regularMarketPrice?: number;
            chartPreviousClose?: number;
            previousClose?: number;
            regularMarketDayHigh?: number;
            regularMarketDayLow?: number;
            currency?: string;
          };
        }>;
      };
    }>(url, 6500);

    const meta = data?.chart?.result?.[0]?.meta;
    if (!meta || typeof meta.regularMarketPrice !== 'number') return null;

    const price = meta.regularMarketPrice;
    const prevClose = meta.previousClose ?? meta.chartPreviousClose ?? price;
    const change24h = price - prevClose;
    const changePercent24h = prevClose > 0 ? (change24h / prevClose) * 100 : 0;

    let currency: CurrencyCode = preferredCurrency || 'USD';
    if (!preferredCurrency) {
      if (meta.currency === 'TRY' || yahooSymbol.endsWith('.IS')) currency = 'TRY';
      else if (meta.currency === 'EUR') currency = 'EUR';
      else currency = 'USD';
    }

    return {
      symbol: outputSymbol || yahooSymbol,
      price,
      currency,
      change24h,
      changePercent24h,
      high24h: meta.regularMarketDayHigh,
      low24h: meta.regularMarketDayLow,
      source: 'yahoo',
      updatedAt: new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

/**
 * Execute async tasks with bounded concurrency (prevents rate limiting / socket exhaustion)
 */
async function runWithConcurrency<T>(
  items: T[],
  concurrency: number,
  worker: (item: T) => Promise<void>
): Promise<void> {
  const queue = [...items];
  const workers = Array.from({ length: Math.min(concurrency, queue.length) }, async () => {
    while (queue.length > 0) {
      const next = queue.shift();
      if (next !== undefined) {
        await worker(next);
      }
    }
  });
  await Promise.all(workers);
}

export interface BatchQuoteRequest {
  symbol: string;
  category: AssetCategory;
  currency?: CurrencyCode;
  manualPrice?: number;
}

/**
 * HIGH-PERFORMANCE BATCH PRICE ENGINE
 * - Serves fresh cached items in O(1)
 * - Serves stale items immediately and schedules background revalidation (SWR)
 * - Groups misses by provider:
 *   1) Crypto -> Single Binance batch HTTP call
 *   2) Forex -> Single Open ER-API call
 *   3) Commodities (Gram/Çeyrek Altın) -> Computed live from XAU/USD (GC=F) * USD/TRY
 *   4) Stocks/ETFs -> Bounded-concurrency Yahoo Finance batch (max 5 parallel)
 *   5) Real Estate / Vehicles / Manual -> Instant manual valuation
 */
export async function getBatchQuotes(
  requests: BatchQuoteRequest[],
  options: { forceRefresh?: boolean } = {}
): Promise<Map<string, PriceQuote>> {
  const startTime = Date.now();
  const result = new Map<string, PriceQuote>();
  const fx = await getLiveFxRates();

  const cryptoMisses = new Set<string>();
  const forexMisses = new Set<string>();
  const yahooMisses = new Map<string, { yahoo: string; currency?: CurrencyCode }>();
  const computedMisses = new Set<string>();

  for (const req of requests) {
    const sym = req.symbol.toUpperCase();

    // Physical / manual assets
    if (
      req.category === 'real_estate' ||
      req.category === 'vehicle' ||
      req.category === 'cash_other'
    ) {
      result.set(sym, {
        symbol: sym,
        price: req.manualPrice ?? 0,
        currency: req.currency ?? 'TRY',
        change24h: 0,
        changePercent24h: 0,
        source: 'manual',
        updatedAt: new Date().toISOString(),
      });
      continue;
    }

    // Check cache unless forceRefresh
    if (!options.forceRefresh) {
      const cached = priceCache.get(sym);
      if (cached) {
        result.set(sym, { ...cached.value, stale: !cached.isFresh });
        if (cached.isFresh) continue;
        // If stale, we still queue background revalidation below
      }
    }

    // Classify by provider
    if (req.category === 'crypto' || CRYPTO_BINANCE_MAP[sym]) {
      cryptoMisses.add(sym);
    } else if (COMPUTED_COMMODITIES.has(sym)) {
      computedMisses.add(sym);
      // Ensure XAU or XAG is fetched too
      const baseMetal = sym.startsWith('XAG') ? 'XAG' : 'XAU';
      if (options.forceRefresh || !priceCache.get(baseMetal)?.isFresh) {
        yahooMisses.set(baseMetal, COMMODITY_YAHOO_MAP[baseMetal]);
      }
    } else if (COMMODITY_YAHOO_MAP[sym]) {
      yahooMisses.set(sym, COMMODITY_YAHOO_MAP[sym]);
    } else if (req.category === 'forex' || KNOWN_FOREX_SYMBOLS.has(sym)) {
      forexMisses.add(sym);
    } else {
      yahooMisses.set(sym, { yahoo: sym, currency: req.currency });
    }
  }

  const hasNetworkWork =
    cryptoMisses.size > 0 || forexMisses.size > 0 || yahooMisses.size > 0 || computedMisses.size > 0;

  if (hasNetworkWork) {
    const tasks: Promise<void>[] = [];

    // 1. Binance Crypto Batch (1 HTTP call for all coins!)
    if (cryptoMisses.size > 0) {
      tasks.push(
        fetchBinanceBatch(Array.from(cryptoMisses)).then((map) => {
          for (const [k, v] of map.entries()) result.set(k, v);
        })
      );
    }

    // 2. Forex Quotes (from batched FX rates + Yahoo daily change)
    if (forexMisses.size > 0) {
      tasks.push(
        (async () => {
          const now = new Date().toISOString();
          await runWithConcurrency(Array.from(forexMisses), 4, async (sym) => {
            const yahooPair = `${sym}TRY=X`;
            const yahooQuote = await fetchYahooQuote(yahooPair, 'TRY', sym);
            if (yahooQuote) {
              priceCache.set(sym, yahooQuote, config.forexCacheTtlMs, config.staleCacheTtlMs);
              result.set(sym, yahooQuote);
              return;
            }
            const rateMap: Record<string, number> = {
              USD: fx.USD_TRY,
              EUR: fx.EUR_TRY,
              GBP: fx.GBP_TRY,
              CHF: fx.CHF_TRY,
            };
            const price = rateMap[sym] ?? fx.USD_TRY;
            const quote: PriceQuote = {
              symbol: sym,
              price,
              currency: 'TRY',
              change24h: 0,
              changePercent24h: 0,
              source: 'fx_api',
              updatedAt: now,
            };
            priceCache.set(sym, quote, config.forexCacheTtlMs, config.staleCacheTtlMs);
            result.set(sym, quote);
          });
        })()
      );
    }

    // 3. Yahoo Finance Stocks & Commodities (bounded concurrency = 5)
    if (yahooMisses.size > 0) {
      tasks.push(
        runWithConcurrency(Array.from(yahooMisses.entries()), 5, async ([sym, meta]) => {
          const q = await fetchYahooQuote(meta.yahoo, meta.currency, sym);
          if (q) {
            priceCache.set(sym, q, config.stockCacheTtlMs, config.staleCacheTtlMs);
            result.set(sym, q);
          }
        })
      );
    }

    await Promise.all(tasks);

    // 4. Computed Turkish Gold & Silver (Gram, Çeyrek, Yarım, Cumhuriyet)
    if (computedMisses.size > 0) {
      const xauQuote =
        result.get('XAU') ||
        priceCache.get('XAU')?.value || {
          symbol: 'XAU',
          price: FALLBACK_PRICES.XAU.price,
          currency: 'USD' as CurrencyCode,
          change24h: 0,
          changePercent24h: 0,
          source: 'fallback' as const,
          updatedAt: new Date().toISOString(),
        };
      const xagQuote =
        result.get('XAG') ||
        priceCache.get('XAG')?.value || {
          symbol: 'XAG',
          price: FALLBACK_PRICES.XAG.price,
          currency: 'USD' as CurrencyCode,
          change24h: 0,
          changePercent24h: 0,
          source: 'fallback' as const,
          updatedAt: new Date().toISOString(),
        };

      const TROY_OUNCE_GRAMS = 31.1034768;
      const gramGoldTry = (xauQuote.price / TROY_OUNCE_GRAMS) * fx.USD_TRY;
      const gramSilverTry = (xagQuote.price / TROY_OUNCE_GRAMS) * fx.USD_TRY;
      const now = new Date().toISOString();

      const multipliers: Record<string, { base: number; pct: number }> = {
        XAU_GRAM: { base: gramGoldTry, pct: xauQuote.changePercent24h },
        XAU_CEYREK: { base: gramGoldTry * 1.635, pct: xauQuote.changePercent24h },
        XAU_YARIM: { base: gramGoldTry * 3.27, pct: xauQuote.changePercent24h },
        XAU_CUMHURIYET: { base: gramGoldTry * 6.62, pct: xauQuote.changePercent24h },
        XAG_GRAM: { base: gramSilverTry, pct: xagQuote.changePercent24h },
      };

      for (const sym of computedMisses) {
        const calc = multipliers[sym];
        if (!calc) continue;
        const change24h = calc.base * (calc.pct / 100);
        const quote: PriceQuote = {
          symbol: sym,
          price: Number(calc.base.toFixed(2)),
          currency: 'TRY',
          change24h: Number(change24h.toFixed(2)),
          changePercent24h: Number(calc.pct.toFixed(2)),
          source: 'computed',
          updatedAt: now,
        };
        priceCache.set(sym, quote, config.stockCacheTtlMs, config.staleCacheTtlMs);
        result.set(sym, quote);
      }
    }

    telemetry.recordBatch(Date.now() - startTime);
  }

  // Ensure every requested symbol has a quote (graceful fallback if upstream failed)
  for (const req of requests) {
    const sym = req.symbol.toUpperCase();
    if (!result.has(sym)) {
      const fb = FALLBACK_PRICES[sym];
      result.set(sym, {
        symbol: sym,
        price: fb?.price ?? req.manualPrice ?? 100,
        currency: fb?.currency ?? req.currency ?? 'USD',
        change24h: 0,
        changePercent24h: 0,
        source: 'fallback',
        updatedAt: new Date().toISOString(),
        stale: true,
      });
    }
  }

  return result;
}

export interface SearchSymbolResult {
  symbol: string;
  name: string;
  category: AssetCategory;
  currency: CurrencyCode;
  exchange?: string;
}

const POPULAR_CATALOG: SearchSymbolResult[] = [
  // Turkish Gold & Commodities
  { symbol: 'XAU_GRAM', name: 'Gram Altın (24 Ayar)', category: 'gold_commodity', currency: 'TRY', exchange: 'Canlı Hesaplama' },
  { symbol: 'XAU_CEYREK', name: 'Çeyrek Altın', category: 'gold_commodity', currency: 'TRY', exchange: 'Canlı Hesaplama' },
  { symbol: 'XAU_YARIM', name: 'Yarım Altın', category: 'gold_commodity', currency: 'TRY', exchange: 'Canlı Hesaplama' },
  { symbol: 'XAU_CUMHURIYET', name: 'Cumhuriyet Altını', category: 'gold_commodity', currency: 'TRY', exchange: 'Canlı Hesaplama' },
  { symbol: 'XAU', name: 'Ons Altın (XAU/USD)', category: 'gold_commodity', currency: 'USD', exchange: 'COMEX' },
  { symbol: 'XAG_GRAM', name: 'Gram Gümüş', category: 'gold_commodity', currency: 'TRY', exchange: 'Canlı Hesaplama' },
  { symbol: 'BRENT', name: 'Brent Petrol', category: 'gold_commodity', currency: 'USD', exchange: 'ICE' },
  // Forex
  { symbol: 'USD', name: 'Amerikan Doları (USD)', category: 'forex', currency: 'TRY', exchange: 'Döviz' },
  { symbol: 'EUR', name: 'Euro (EUR)', category: 'forex', currency: 'TRY', exchange: 'Döviz' },
  { symbol: 'GBP', name: 'İngiliz Sterlini (GBP)', category: 'forex', currency: 'TRY', exchange: 'Döviz' },
  { symbol: 'CHF', name: 'İsviçre Frangı (CHF)', category: 'forex', currency: 'TRY', exchange: 'Döviz' },
  // Crypto
  { symbol: 'BTC', name: 'Bitcoin', category: 'crypto', currency: 'USD', exchange: 'Binance' },
  { symbol: 'ETH', name: 'Ethereum', category: 'crypto', currency: 'USD', exchange: 'Binance' },
  { symbol: 'SOL', name: 'Solana', category: 'crypto', currency: 'USD', exchange: 'Binance' },
  { symbol: 'BNB', name: 'BNB', category: 'crypto', currency: 'USD', exchange: 'Binance' },
  { symbol: 'XRP', name: 'Ripple (XRP)', category: 'crypto', currency: 'USD', exchange: 'Binance' },
  { symbol: 'AVAX', name: 'Avalanche', category: 'crypto', currency: 'USD', exchange: 'Binance' },
  { symbol: 'DOGE', name: 'Dogecoin', category: 'crypto', currency: 'USD', exchange: 'Binance' },
  { symbol: 'SUI', name: 'Sui', category: 'crypto', currency: 'USD', exchange: 'Binance' },
  // BIST Stocks
  { symbol: 'THYAO.IS', name: 'Türk Hava Yolları', category: 'stock', currency: 'TRY', exchange: 'BIST' },
  { symbol: 'ASELS.IS', name: 'Aselsan Elektronik', category: 'stock', currency: 'TRY', exchange: 'BIST' },
  { symbol: 'GARAN.IS', name: 'Garanti BBVA', category: 'stock', currency: 'TRY', exchange: 'BIST' },
  { symbol: 'TUPRS.IS', name: 'Tüpraş', category: 'stock', currency: 'TRY', exchange: 'BIST' },
  { symbol: 'BIMAS.IS', name: 'BİM Birleşik Mağazalar', category: 'stock', currency: 'TRY', exchange: 'BIST' },
  { symbol: 'KCHOL.IS', name: 'Koç Holding', category: 'stock', currency: 'TRY', exchange: 'BIST' },
  { symbol: 'SISE.IS', name: 'Şişecam', category: 'stock', currency: 'TRY', exchange: 'BIST' },
  { symbol: 'EREGL.IS', name: 'Erdemir', category: 'stock', currency: 'TRY', exchange: 'BIST' },
  // US Stocks
  { symbol: 'AAPL', name: 'Apple Inc.', category: 'stock', currency: 'USD', exchange: 'NASDAQ' },
  { symbol: 'NVDA', name: 'NVIDIA Corporation', category: 'stock', currency: 'USD', exchange: 'NASDAQ' },
  { symbol: 'MSFT', name: 'Microsoft Corporation', category: 'stock', currency: 'USD', exchange: 'NASDAQ' },
  { symbol: 'TSLA', name: 'Tesla, Inc.', category: 'stock', currency: 'USD', exchange: 'NASDAQ' },
  { symbol: 'AMZN', name: 'Amazon.com, Inc.', category: 'stock', currency: 'USD', exchange: 'NASDAQ' },
  { symbol: 'GOOGL', name: 'Alphabet Inc.', category: 'stock', currency: 'USD', exchange: 'NASDAQ' },
  { symbol: 'META', name: 'Meta Platforms, Inc.', category: 'stock', currency: 'USD', exchange: 'NASDAQ' },
  { symbol: 'SPY', name: 'SPDR S&P 500 ETF', category: 'stock', currency: 'USD', exchange: 'NYSE' },
];

export async function searchSymbols(query: string, category?: AssetCategory): Promise<SearchSymbolResult[]> {
  const q = query.trim().toLowerCase();
  const localMatches = POPULAR_CATALOG.filter((item) => {
    if (category && item.category !== category) return false;
    if (!q) return true;
    return item.symbol.toLowerCase().includes(q) || item.name.toLowerCase().includes(q);
  });

  if (q.length < 2 || category === 'real_estate' || category === 'vehicle' || category === 'cash_other') {
    return localMatches.slice(0, 15);
  }

  // Augment with live Yahoo Finance search for any global or BIST ticker
  try {
    const url = `https://query1.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(query)}&quotesCount=10&newsCount=0`;
    const data = await fetchJsonWithTimeout<{
      quotes?: Array<{
        symbol?: string;
        shortname?: string;
        longname?: string;
        quoteType?: string;
        exchDisp?: string;
      }>;
    }>(url, 4000);

    const seen = new Set(localMatches.map((m) => m.symbol));
    const remote: SearchSymbolResult[] = [];

    for (const item of data.quotes || []) {
      if (!item.symbol || seen.has(item.symbol)) continue;
      let cat: AssetCategory = 'stock';
      if (item.quoteType === 'CRYPTOCURRENCY') cat = 'crypto';
      else if (item.quoteType === 'CURRENCY') cat = 'forex';
      else if (item.quoteType === 'FUTURE') cat = 'gold_commodity';
      else if (item.quoteType !== 'EQUITY' && item.quoteType !== 'ETF') continue;

      if (category && cat !== category) continue;

      const sym = cat === 'crypto' ? item.symbol.replace(/-USD$/, '') : item.symbol;
      if (seen.has(sym)) continue;
      seen.add(sym);

      remote.push({
        symbol: sym,
        name: item.shortname || item.longname || sym,
        category: cat,
        currency: sym.endsWith('.IS') ? 'TRY' : 'USD',
        exchange: item.exchDisp || 'Global',
      });
    }

    return [...localMatches, ...remote].slice(0, 15);
  } catch {
    return localMatches.slice(0, 15);
  }
}

/**
 * Fetch real historical close prices from Yahoo Finance for a symbol over a range
 */
export async function fetchSymbolHistory(
  symbol: string,
  category: AssetCategory,
  range: '1d' | '5d' | '1mo' | '1y' | '5y',
  interval: '15m' | '1h' | '1d' | '1wk' | '1mo'
): Promise<Array<{ timestamp: number; close: number }>> {
  const sym = symbol.toUpperCase();
  let yahooSym = sym;

  if (category === 'crypto') yahooSym = `${sym}-USD`;
  else if (sym === 'XAU_GRAM' || sym === 'XAU_CEYREK' || sym === 'XAU_YARIM' || sym === 'XAU_CUMHURIYET' || sym === 'XAU') {
    yahooSym = 'GC=F';
  } else if (sym === 'XAG_GRAM' || sym === 'XAG') {
    yahooSym = 'SI=F';
  } else if (KNOWN_FOREX_SYMBOLS.has(sym)) {
    yahooSym = `${sym}TRY=X`;
  } else if (category === 'real_estate' || category === 'vehicle' || category === 'cash_other') {
    return [];
  }

  const cacheKey = `HIST:${yahooSym}:${range}:${interval}`;
  const cached = historyCache.get(cacheKey);
  if (cached?.isFresh) return cached.value;

  try {
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(yahooSym)}?range=${range}&interval=${interval}`;
    const data = await fetchJsonWithTimeout<{
      chart?: {
        result?: Array<{
          timestamp?: number[];
          indicators?: { quote?: Array<{ close?: Array<number | null> }> };
        }>;
      };
    }>(url, 6000);

    const res = data.chart?.result?.[0];
    const timestamps = res?.timestamp || [];
    const closes = res?.indicators?.quote?.[0]?.close || [];
    const points: Array<{ timestamp: number; close: number }> = [];

    for (let i = 0; i < timestamps.length; i++) {
      const c = closes[i];
      if (typeof c === 'number' && !Number.isNaN(c)) {
        points.push({ timestamp: timestamps[i] * 1000, close: c });
      }
    }

    if (points.length > 0) {
      historyCache.set(cacheKey, points, 120_000, 600_000);
    }
    return points;
  } catch {
    return cached?.value || [];
  }
}

const historyCache = new SwrCache<Array<{ timestamp: number; close: number }>>(300);
