export type AssetCategory =
  | 'stock'
  | 'crypto'
  | 'gold_commodity'
  | 'forex'
  | 'real_estate'
  | 'vehicle'
  | 'cash_other';

export type CurrencyCode = 'TRY' | 'USD' | 'EUR';
export type TimeRange = '1D' | '1W' | '1M' | '1Y' | 'ALL';

export interface PriceQuote {
  symbol: string;
  price: number;
  currency: CurrencyCode;
  change24h: number;
  changePercent24h: number;
  high24h?: number;
  low24h?: number;
  source: string;
  updatedAt: string;
  stale?: boolean;
}

export interface EnrichedAsset {
  id: string;
  symbol: string;
  name: string;
  category: AssetCategory;
  quantity: number;
  avgCost: number;
  currency: CurrencyCode;
  manualPrice?: number;
  purchaseDate: string;
  notes?: string;
  locationOrMeta?: string;
  createdAt: string;
  updatedAt: string;
  currentPrice: number;
  priceChange24h: number;
  priceChangePercent24h: number;
  priceSource: string;
  priceUpdatedAt: string;
  displayCurrency: CurrencyCode;
  unitPriceDisplay: number;
  totalValueDisplay: number;
  totalCostDisplay: number;
  profitLossDisplay: number;
  profitLossPercent: number;
  dailyChangeDisplay: number;
  weightPercent: number;
}

export interface AssetsSummary {
  currency: CurrencyCode;
  totalValue: number;
  totalCost: number;
  totalProfitLoss: number;
  totalProfitLossPercent: number;
  dailyChange: number;
  dailyChangePercent: number;
  assetCount: number;
}

export interface PaginatedAssetsResponse {
  summary: AssetsSummary;
  items: EnrichedAsset[];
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
  impactScore: number;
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
  diversificationScore: number;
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
  progressPercent: number;
  createdAt: string;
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

export interface SearchSymbolResult {
  symbol: string;
  name: string;
  category: AssetCategory;
  currency: CurrencyCode;
  exchange?: string;
}

export interface WatchlistItem {
  id: string;
  symbol: string;
  name: string;
  category: AssetCategory;
  currency: CurrencyCode;
  exchange?: string;
  price: number;
  change24h: number;
  changePercent24h: number;
  high24h?: number;
  low24h?: number;
  source: string;
  updatedAt: string;
  createdAt: string;
}

export interface UserPublic {
  id: string;
  email: string;
  name: string;
  authProvider: 'local' | 'google' | 'apple';
  createdAt: string;
}

export interface AuthSession {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  user: UserPublic;
}

export interface AuthProviders {
  google: boolean;
  googleWebFlow: boolean;
  apple: boolean;
  appleWebFlow: boolean;
}

export interface SecurityAuditLog {
  id: string;
  event: string;
  ipMasked: string;
  userAgent: string;
  createdAt: string;
}

export interface ActiveSession {
  id: string;
  device: string;
  ipMasked: string;
  createdAt: string;
  expiresAt: string;
  isCurrent: boolean;
}
