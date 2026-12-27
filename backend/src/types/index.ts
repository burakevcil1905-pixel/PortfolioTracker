export type AssetCategory =
  | 'stock'
  | 'crypto'
  | 'gold_commodity'
  | 'forex'
  | 'real_estate'
  | 'vehicle'
  | 'cash_other';

export type CurrencyCode = 'TRY' | 'USD' | 'EUR';

export type PriceSource =
  | 'binance'
  | 'yahoo'
  | 'fx_api'
  | 'computed'
  | 'manual'
  | 'fallback';

export interface Asset {
  id: string;
  symbol: string;            // e.g. AAPL, THYAO.IS, BTC, XAU_GRAM, USD, RE_IST_01, CAR_BMW_01
  name: string;              // e.g. Apple Inc., Bitcoin, Gram Altın, Kadıköy 3+1 Daire, BMW 320i
  category: AssetCategory;
  quantity: number;          // shares, coins, grams, units (1 for a house/car)
  avgCost: number;           // purchase price per unit in `currency`
  currency: CurrencyCode;    // native quote currency (USD, TRY, EUR)
  manualPrice?: number;      // used for real_estate, vehicle, cash_other (or override)
  purchaseDate: string;      // ISO date string YYYY-MM-DD
  notes?: string;
  locationOrMeta?: string;   // e.g. "İstanbul / Kadıköy", "2023 Model • 24.000 km", "NASDAQ"
  createdAt: string;
  updatedAt: string;
}

export interface PriceQuote {
  symbol: string;
  price: number;             // in quote currency
  currency: CurrencyCode;
  change24h: number;         // absolute change in quote currency
  changePercent24h: number;  // percentage change e.g. 2.45
  high24h?: number;
  low24h?: number;
  source: PriceSource;
  updatedAt: string;
  stale?: boolean;
}

export interface EnrichedAsset extends Asset {
  currentPrice: number;          // in asset native currency
  priceChange24h: number;        // in asset native currency
  priceChangePercent24h: number; // %
  priceSource: PriceSource;
  priceUpdatedAt: string;
  // Converted to requested display currency:
  displayCurrency: CurrencyCode;
  unitPriceDisplay: number;
  totalValueDisplay: number;
  totalCostDisplay: number;
  profitLossDisplay: number;
  profitLossPercent: number;
  dailyChangeDisplay: number;
  weightPercent: number;
}

export interface PaginatedResponse<T> {
  items: T[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
    hasMore: boolean;
  };
}

export interface NewsArticle {
  id: string;
  title: string;
  summary: string;
  aiInsight: string;
  source: string;
  url: string;
  publishedAt: string;
  relatedSymbols: string[];
  relatedCategories: AssetCategory[];
  sentiment: 'positive' | 'negative' | 'neutral';
  impactScore: number; // 1-10 relevance to user's holdings
}

export interface AIBriefing {
  generatedAt: string;
  engine: 'gemini' | 'smart_nlp';
  headline: string;
  marketMood: 'bullish' | 'bearish' | 'mixed' | 'calm';
  moodLabel: string;
  executiveSummary: string;
  keyTakeaways: Array<{
    title: string;
    detail: string;
    sentiment: 'positive' | 'negative' | 'neutral';
    affectedSymbols: string[];
  }>;
  watchedHoldingsCount: number;
  articlesAnalyzed: number;
  topArticles: NewsArticle[];
}

export type TimeRange = '1D' | '1W' | '1M' | '1Y' | 'ALL';

export interface PerformancePoint {
  timestamp: string;
  label: string;
  value: number;
  costBasis: number;
  profitLoss: number;
  returnPercent: number;
}

export interface CategoryAllocation {
  category: AssetCategory;
  label: string;
  value: number;
  cost: number;
  profitLoss: number;
  profitLossPercent: number;
  weightPercent: number;
  assetCount: number;
  color: string;
}

export interface PortfolioAnalytics {
  currency: CurrencyCode;
  range: TimeRange;
  totalValue: number;
  totalCost: number;
  totalProfitLoss: number;
  totalProfitLossPercent: number;
  periodChange: number;
  periodChangePercent: number;
  dailyChange: number;
  dailyChangePercent: number;
  diversificationScore: number; // 0-100
  bestPerformer: EnrichedAsset | null;
  worstPerformer: EnrichedAsset | null;
  series: PerformancePoint[];
  allocations: CategoryAllocation[];
  assetPnL: Array<{
    id: string;
    symbol: string;
    name: string;
    category: AssetCategory;
    value: number;
    profitLoss: number;
    profitLossPercent: number;
    dailyChangePercent: number;
  }>;
}

export interface PriceAlert {
  id: string;
  symbol: string;
  assetName: string;
  condition: 'above' | 'below';
  targetPrice: number;
  currency: CurrencyCode;
  active: boolean;
  triggered: boolean;
  triggeredAt?: string;
  createdAt: string;
}

export interface WealthGoal {
  id: string;
  title: string;
  targetAmount: number;
  currentAmount: number;
  currency: CurrencyCode;
  deadline: string;
  category: string;
  linkedToPortfolio: boolean;
  createdAt: string;
}

export interface UserPublic {
  id: string;
  email: string;
  name: string;
  authProvider: 'local' | 'google' | 'apple';
  createdAt: string;
}

export interface SecurityAuditLog {
  id: string;
  event: string;
  ipMasked: string;
  userAgent: string;
  createdAt: string;
}

export interface WatchlistItem {
  id: string;
  symbol: string;
  name: string;
  category: AssetCategory;
  currency: CurrencyCode;
  exchange?: string;
  createdAt: string;
}

export interface EnrichedWatchlistItem extends WatchlistItem {
  price: number;
  change24h: number;
  changePercent24h: number;
  high24h?: number;
  low24h?: number;
  source: PriceSource;
  updatedAt: string;
}

export interface AppSettings {
  baseCurrency: CurrencyCode;
  geminiApiKeyConfigured: boolean;
  refreshIntervalMs: number;
}

export interface TelemetryStats {
  cacheHits: number;
  cacheMisses: number;
  cacheHitRate: number;
  staleServed: number;
  coalescedRequests: number;
  batchCallsExecuted: number;
  avgBatchLatencyMs: number;
  activeWsClients: number;
  cachedSymbolsCount: number;
  lastBroadcastAt: string | null;
  uptimeSeconds: number;
}
