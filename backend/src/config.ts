import dotenv from 'dotenv';
import path from 'path';

dotenv.config();

export const config = {
  port: Number(process.env.PORT || 4000),
  geminiApiKey: process.env.GEMINI_API_KEY || '',
  geminiModel: process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite',
  priceRefreshIntervalMs: Number(process.env.PRICE_REFRESH_INTERVAL_MS || 15000),
  cryptoCacheTtlMs: Number(process.env.CRYPTO_CACHE_TTL_MS || 15000),
  stockCacheTtlMs: Number(process.env.STOCK_CACHE_TTL_MS || 30000),
  forexCacheTtlMs: Number(process.env.FOREX_CACHE_TTL_MS || 30000),
  staleCacheTtlMs: Number(process.env.STALE_CACHE_TTL_MS || 300000),
  newsCacheTtlMs: Number(process.env.NEWS_CACHE_TTL_MS || 300000),
  dbPath: process.env.DB_PATH
    ? path.resolve(process.env.DB_PATH)
    : path.resolve(process.cwd(), 'data', 'portfolio.sqlite'),
  // Security & OAuth configuration
  allowedOrigins: (process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
  googleClientId: process.env.GOOGLE_CLIENT_ID || '',
  googleClientSecret: process.env.GOOGLE_CLIENT_SECRET || '',
  appleClientId: process.env.APPLE_CLIENT_ID || '',
  publicBaseUrl: (process.env.PUBLIC_BASE_URL || process.env.RENDER_EXTERNAL_URL || '').replace(/\/$/, ''),
};
