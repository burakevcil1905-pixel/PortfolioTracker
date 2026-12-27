import { Platform } from 'react-native';
import Constants from 'expo-constants';
import {
  ActiveSession,
  AIBriefing,
  AssetCategory,
  AuthProviders,
  AuthSession,
  CurrencyCode,
  NewsArticle,
  PaginatedAssetsResponse,
  PortfolioAnalytics,
  PriceAlert,
  SearchSymbolResult,
  SecurityAuditLog,
  TelemetryStats,
  TimeRange,
  UserPublic,
  WatchlistItem,
  WealthGoal,
} from '../types';
import { tokenStorage } from './storage';

function resolveBackendBaseUrl(): string {
  const envUrl = process.env.EXPO_PUBLIC_API_URL;
  if (envUrl) return envUrl.replace(/\/$/, '');

  if (Platform.OS === 'web') {
    if (typeof window !== 'undefined' && window.location?.origin) {
      const { hostname, port, origin } = window.location;
      const isLocal = hostname === 'localhost' || hostname === '127.0.0.1';
      if (!isLocal || port === '4000') {
        return origin.replace(/\/$/, '');
      }
      return `http://${hostname}:4000`;
    }
    return 'http://localhost:4000';
  }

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

// Runtime auth token state + single-flight refresh lock
let currentAccessToken: string | null = null;
let currentRefreshToken: string | null = null;
let refreshInflight: Promise<boolean> | null = null;
let onSessionInvalidated: (() => void) | null = null;
let onTokenRefreshed: ((newAccessToken: string) => void) | null = null;

export function setAuthRuntimeTokens(accessToken: string | null, refreshToken: string | null) {
  currentAccessToken = accessToken;
  currentRefreshToken = refreshToken;
}

export function registerAuthHandlers(handlers: {
  onInvalidated: () => void;
  onRefreshed: (newAccessToken: string) => void;
}) {
  onSessionInvalidated = handlers.onInvalidated;
  onTokenRefreshed = handlers.onRefreshed;
}

async function trySilentRefresh(): Promise<boolean> {
  if (!currentRefreshToken) return false;
  if (refreshInflight) return refreshInflight;

  refreshInflight = (async () => {
    try {
      const res = await fetch(`${API_BASE_URL}/api/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken: currentRefreshToken }),
      });
      if (!res.ok) {
        currentAccessToken = null;
        currentRefreshToken = null;
        await tokenStorage.clearTokens();
        onSessionInvalidated?.();
        return false;
      }
      const data = (await res.json()) as AuthSession;
      currentAccessToken = data.accessToken;
      currentRefreshToken = data.refreshToken;
      await tokenStorage.setTokens(data.accessToken, data.refreshToken);
      onTokenRefreshed?.(data.accessToken);
      return true;
    } catch {
      return false;
    } finally {
      refreshInflight = null;
    }
  })();

  return refreshInflight;
}

async function request<T>(
  path: string,
  init?: RequestInit,
  options: { skipAuth?: boolean; isRetry?: boolean } = {}
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((init?.headers as Record<string, string>) || {}),
  };

  if (!options.skipAuth && currentAccessToken) {
    headers.Authorization = `Bearer ${currentAccessToken}`;
  }

  const res = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers,
  });

  // Transparent single-flight silent refresh on 401
  if (res.status === 401 && !options.skipAuth && !options.isRetry && currentRefreshToken) {
    const refreshed = await trySilentRefresh();
    if (refreshed) {
      return request<T>(path, init, { ...options, isRetry: true });
    }
  }

  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || `Sunucu hatası (${res.status})`);
  }
  return res.json() as Promise<T>;
}

export const api = {
  // --- AUTH ---
  getAuthProviders() {
    return request<AuthProviders>('/api/auth/providers', undefined, { skipAuth: true });
  },

  register(payload: { name: string; email: string; password: string; seedDemoPortfolio?: boolean }) {
    return request<AuthSession>(
      '/api/auth/register',
      { method: 'POST', body: JSON.stringify(payload) },
      { skipAuth: true }
    );
  },

  login(payload: { email: string; password: string }) {
    return request<AuthSession>(
      '/api/auth/login',
      { method: 'POST', body: JSON.stringify(payload) },
      { skipAuth: true }
    );
  },

  oauthGoogle(idToken: string) {
    return request<AuthSession>(
      '/api/auth/oauth/google',
      { method: 'POST', body: JSON.stringify({ idToken }) },
      { skipAuth: true }
    );
  },

  oauthApple(identityToken: string, fullName?: string) {
    return request<AuthSession>(
      '/api/auth/oauth/apple',
      { method: 'POST', body: JSON.stringify({ identityToken, fullName }) },
      { skipAuth: true }
    );
  },

  logout(refreshToken: string | null) {
    return request<{ ok: boolean }>(
      '/api/auth/logout',
      { method: 'POST', body: JSON.stringify({ refreshToken }) },
      { skipAuth: true }
    );
  },

  logoutAll() {
    return request<{ ok: boolean }>('/api/auth/logout-all', { method: 'POST' });
  },

  async getSessions() {
    const stored = await tokenStorage.getTokens();
    return request<{ items: ActiveSession[] }>('/api/auth/sessions', {
      method: 'POST',
      body: JSON.stringify({ currentRefreshToken: stored.refreshToken }),
    });
  },

  revokeSession(id: string) {
    return request<{ ok: boolean }>(`/api/auth/sessions/${id}`, { method: 'DELETE' });
  },

  async logoutOthers() {
    const stored = await tokenStorage.getTokens();
    return request<{ ok: boolean; revokedCount: number }>('/api/auth/logout-others', {
      method: 'POST',
      body: JSON.stringify({ currentRefreshToken: stored.refreshToken }),
    });
  },

  getMe() {
    return request<{ user: UserPublic; auditLogs: SecurityAuditLog[] }>('/api/auth/me');
  },

  changePassword(currentPassword: string, newPassword: string) {
    return request<AuthSession>('/api/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({ currentPassword, newPassword }),
    });
  },

  // --- ASSETS ---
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
