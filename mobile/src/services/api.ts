import { Platform } from 'react-native';
import Constants from 'expo-constants';
import {
  AIBriefing,
  AssetCategory,
  CurrencyCode,
  NewsArticle,
  PaginatedAssetsResponse,
  PortfolioAnalytics,
  PriceAlert,
  SearchSymbolResult,
  TelemetryStats,
  TimeRange,
  WatchlistItem,
  WealthGoal,
} from '../types';

function resolveBackendBaseUrl(): string {
  const envUrl = process.env.EXPO_PUBLIC_API_URL;
  if (envUrl) return envUrl.replace(/\/$/, '');

  if (Platform.OS === 'web') {
    if (typeof window !== 'undefined' && window.location?.origin) {
      const { hostname, port, origin } = window.location;
      const isLocal = hostname === 'localhost' || hostname === '127.0.0.1';
      // When served from cloud (Render/Railway/Fly) or directly from backend :4000, use same origin
      if (!isLocal || port === '4000') {
        return origin.replace(/\/$/, '');
      }
      return `http://${hostname}:4000`;
    }
    return 'http://localhost:4000';
  }

  // On real iOS/Android devices via Expo Go, extract LAN host IP from Expo dev server
  const hostUri =
    Constants.expoConfig?.hostUri ||
    (Constants as unknown as { manifest2?: { extra?: { expoGo?: { debuggerHost?: string } } } })
      .manifest2?.extra?.expoGo?.debuggerHost;

  if (hostUri) {
    const host = hostUri.split(':')[0];
    if (host && host !== 'localhost' && host !== '127.0.0.1') {
      return `http://${host}:4000`;
    }
  }

  if (Platform.OS === 'android') {
    return 'http://10.0.2.2:4000';
  }
  return 'http://localhost:4000';
}

export const API_BASE_URL = resolveBackendBaseUrl();
export const WS_BASE_URL = API_BASE_URL.replace(/^http/, 'ws') + '/ws/prices';

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers || {}),
    },
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || `Sunucu hatası (${res.status})`);
  }
  return res.json() as Promise<T>;
}

export const api = {
  getAssets(params: {
    currency: CurrencyCode;
    page?: number;
    limit?: number;
    category?: AssetCategory | 'all';
    search?: string;
    sort?: string;
    refresh?: boolean;
  }) {
    const qs = new URLSearchParams({
      currency: params.currency,
      page: String(params.page ?? 1),
      limit: String(params.limit ?? 12),
      sort: params.sort ?? 'value_desc',
    });
    if (params.category && params.category !== 'all') qs.set('category', params.category);
    if (params.search) qs.set('search', params.search);
    if (params.refresh) qs.set('refresh', '1');
    return request<PaginatedAssetsResponse>(`/api/assets?${qs.toString()}`);
  },

  createAsset(payload: {
    symbol?: string;
    name: string;
    category: AssetCategory;
    quantity: number;
    avgCost: number;
    currency: CurrencyCode;
    manualPrice?: number;
    purchaseDate?: string;
    notes?: string;
    locationOrMeta?: string;
  }) {
    return request('/api/assets', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateAsset(id: string, payload: Record<string, unknown>) {
    return request(`/api/assets/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  deleteAsset(id: string) {
    return request(`/api/assets/${id}`, { method: 'DELETE' });
  },

  searchSymbols(q: string, category?: AssetCategory) {
    const qs = new URLSearchParams({ q });
    if (category) qs.set('category', category);
    return request<{ results: SearchSymbolResult[] }>(`/api/prices/search?${qs.toString()}`);
  },

  getFxRates() {
    return request<{
      fx: { USD_TRY: number; EUR_TRY: number; GBP_TRY: number; CHF_TRY: number; EUR_USD: number; updatedAt: string };
      gold: { gramTry: number; ceyrekTry: number; onsUsd: number };
    }>('/api/prices/fx');
  },

  getTelemetry() {
    return request<TelemetryStats>('/api/prices/telemetry');
  },

  getAIBriefing(currency: CurrencyCode, refresh = false) {
    return request<AIBriefing>(`/api/news/briefing?currency=${currency}${refresh ? '&refresh=1' : ''}`);
  },

  getNews(params: { page?: number; limit?: number; category?: AssetCategory | 'all'; onlyMine?: boolean; refresh?: boolean }) {
    const qs = new URLSearchParams({
      page: String(params.page ?? 1),
      limit: String(params.limit ?? 10),
    });
    if (params.category && params.category !== 'all') qs.set('category', params.category);
    if (params.onlyMine) qs.set('onlyMine', '1');
    if (params.refresh) qs.set('refresh', '1');
    return request<{
      items: NewsArticle[];
      pagination: { page: number; limit: number; total: number; totalPages: number; hasMore: boolean };
    }>(`/api/news?${qs.toString()}`);
  },

  getAnalytics(range: TimeRange, currency: CurrencyCode) {
    return request<PortfolioAnalytics>(`/api/analytics?range=${range}&currency=${currency}`);
  },

  // Tools
  getAlerts() {
    return request<{ items: PriceAlert[] }>('/api/tools/alerts');
  },

  createAlert(payload: {
    symbol: string;
    assetName: string;
    condition: 'above' | 'below';
    targetPrice: number;
    currency: CurrencyCode;
  }) {
    return request<PriceAlert>('/api/tools/alerts', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  deleteAlert(id: string) {
    return request(`/api/tools/alerts/${id}`, { method: 'DELETE' });
  },

  getGoals(currency: CurrencyCode) {
    return request<{ items: WealthGoal[] }>(`/api/tools/goals?currency=${currency}`);
  },

  createGoal(payload: {
    title: string;
    targetAmount: number;
    currentAmount: number;
    currency: CurrencyCode;
    deadline: string;
    category: string;
    linkedToPortfolio: boolean;
  }) {
    return request<WealthGoal>('/api/tools/goals', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  deleteGoal(id: string) {
    return request(`/api/tools/goals/${id}`, { method: 'DELETE' });
  },

  getSettings() {
    return request<{ baseCurrency: CurrencyCode; geminiApiKeyConfigured: boolean; refreshIntervalMs: number }>(
      '/api/tools/settings'
    );
  },

  updateSettings(payload: { baseCurrency?: CurrencyCode; geminiApiKey?: string }) {
    return request<{ ok: boolean; baseCurrency: CurrencyCode; geminiApiKeyConfigured: boolean }>(
      '/api/tools/settings',
      {
        method: 'PUT',
        body: JSON.stringify(payload),
      }
    );
  },

  // Live Watchlist
  getWatchlist(params?: { category?: AssetCategory | 'all'; search?: string; refresh?: boolean }) {
    const qs = new URLSearchParams();
    if (params?.category && params.category !== 'all') qs.set('category', params.category);
    if (params?.search) qs.set('search', params.search);
    if (params?.refresh) qs.set('refresh', '1');
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return request<{ count: number; timestamp: string; items: WatchlistItem[] }>(`/api/watchlist${suffix}`);
  },

  addToWatchlist(payload: {
    symbol: string;
    name: string;
    category: AssetCategory;
    currency: CurrencyCode;
    exchange?: string;
  }) {
    return request<WatchlistItem>('/api/watchlist', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  removeFromWatchlist(id: string) {
    return request<{ ok: boolean; id: string }>(`/api/watchlist/${id}`, {
      method: 'DELETE',
    });
  },
};
