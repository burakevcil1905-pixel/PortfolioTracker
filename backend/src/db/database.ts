import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { DatabaseSync } from 'node:sqlite';
import { config } from '../config.js';
import {
  Asset,
  AssetCategory,
  CurrencyCode,
  PriceAlert,
  SecurityAuditLog,
  UserPublic,
  WatchlistItem,
  WealthGoal,
} from '../types/index.js';
import { decryptSecret, encryptSecret } from '../security/crypto.js';

let db: DatabaseSync;

export interface UserRecord extends UserPublic {
  passwordHash: string | null;
  providerSub: string | null;
  failedAttempts: number;
  lockedUntil: string | null;
  updatedAt: string;
}

export interface RefreshTokenRecord {
  id: string;
  userId: string;
  tokenHash: string;
  familyId: string;
  revoked: boolean;
  expiresAt: string;
  createdAt: string;
}

export interface EngineAlertRecord extends PriceAlert {
  userId: string;
}

export function initDatabase(): DatabaseSync {
  if (db) return db;

  const dir = path.dirname(config.dbPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  db = new DatabaseSync(config.dbPath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');

  // Detect legacy v1 single-tenant schema (missing user_id on assets) and upgrade cleanly
  const assetCols = db.prepare(`PRAGMA table_info(assets)`).all() as Array<{ name: string }>;
  if (assetCols.length > 0 && !assetCols.some((c) => c.name === 'user_id')) {
    console.log('[DB] Upgrading legacy single-tenant schema to multi-tenant v2...');
    db.exec(`
      DROP TABLE IF EXISTS assets;
      DROP TABLE IF EXISTS price_alerts;
      DROP TABLE IF EXISTS wealth_goals;
      DROP TABLE IF EXISTS watchlist;
      DROP TABLE IF EXISTS settings;
    `);
  }

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE COLLATE NOCASE,
      name TEXT NOT NULL,
      password_hash TEXT,
      auth_provider TEXT NOT NULL DEFAULT 'local',
      provider_sub TEXT,
      failed_attempts INTEGER NOT NULL DEFAULT 0,
      locked_until TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE UNIQUE INDEX IF NOT EXISTS idx_users_provider_sub
      ON users(auth_provider, provider_sub)
      WHERE provider_sub IS NOT NULL;

    CREATE TABLE IF NOT EXISTS refresh_tokens (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      token_hash TEXT NOT NULL UNIQUE,
      family_id TEXT NOT NULL,
      revoked INTEGER NOT NULL DEFAULT 0,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL,
      ip_masked TEXT,
      user_agent TEXT,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_refresh_user ON refresh_tokens(user_id);
    CREATE INDEX IF NOT EXISTS idx_refresh_family ON refresh_tokens(family_id);

    CREATE TABLE IF NOT EXISTS security_audit_logs (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      event TEXT NOT NULL,
      ip_masked TEXT NOT NULL,
      user_agent TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_audit_user ON security_audit_logs(user_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS assets (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      symbol TEXT NOT NULL,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      quantity REAL NOT NULL,
      avg_cost REAL NOT NULL,
      currency TEXT NOT NULL,
      manual_price REAL,
      purchase_date TEXT NOT NULL,
      notes TEXT,
      location_or_meta TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_assets_user_cat ON assets(user_id, category);
    CREATE INDEX IF NOT EXISTS idx_assets_user_sym ON assets(user_id, symbol);

    CREATE TABLE IF NOT EXISTS price_alerts (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      symbol TEXT NOT NULL,
      asset_name TEXT NOT NULL,
      condition TEXT NOT NULL,
      target_price REAL NOT NULL,
      currency TEXT NOT NULL,
      active INTEGER NOT NULL DEFAULT 1,
      triggered INTEGER NOT NULL DEFAULT 0,
      triggered_at TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_alerts_user ON price_alerts(user_id);

    CREATE TABLE IF NOT EXISTS wealth_goals (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      title TEXT NOT NULL,
      target_amount REAL NOT NULL,
      current_amount REAL NOT NULL,
      currency TEXT NOT NULL,
      deadline TEXT NOT NULL,
      category TEXT NOT NULL,
      linked_to_portfolio INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_goals_user ON wealth_goals(user_id);

    CREATE TABLE IF NOT EXISTS watchlist (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      symbol TEXT NOT NULL,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      currency TEXT NOT NULL,
      exchange TEXT,
      created_at TEXT NOT NULL,
      UNIQUE(user_id, symbol),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_watchlist_user ON watchlist(user_id);

    CREATE TABLE IF NOT EXISTS user_settings (
      user_id TEXT NOT NULL,
      key TEXT NOT NULL,
      value TEXT NOT NULL,
      PRIMARY KEY (user_id, key),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );
  `);

  return db;
}

function rowToUser(row: Record<string, unknown>): UserRecord {
  return {
    id: String(row.id),
    email: String(row.email),
    name: String(row.name),
    authProvider: row.auth_provider as 'local' | 'google' | 'apple',
    passwordHash: row.password_hash != null ? String(row.password_hash) : null,
    providerSub: row.provider_sub != null ? String(row.provider_sub) : null,
    failedAttempts: Number(row.failed_attempts || 0),
    lockedUntil: row.locked_until != null ? String(row.locked_until) : null,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function rowToAsset(row: Record<string, unknown>): Asset {
  return {
    id: String(row.id),
    symbol: String(row.symbol),
    name: String(row.name),
    category: row.category as AssetCategory,
    quantity: Number(row.quantity),
    avgCost: Number(row.avg_cost),
    currency: row.currency as CurrencyCode,
    manualPrice: row.manual_price != null ? Number(row.manual_price) : undefined,
    purchaseDate: String(row.purchase_date),
    notes: row.notes != null ? String(row.notes) : undefined,
    locationOrMeta: row.location_or_meta != null ? String(row.location_or_meta) : undefined,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export const dbRepo = {
  // --- USERS & AUTH ---
  findUserByEmail(email: string): UserRecord | null {
    initDatabase();
    const row = db
      .prepare('SELECT * FROM users WHERE email = ? COLLATE NOCASE')
      .get(email.trim().toLowerCase()) as Record<string, unknown> | undefined;
    return row ? rowToUser(row) : null;
  },

  findUserById(id: string): UserRecord | null {
    initDatabase();
    const row = db.prepare('SELECT * FROM users WHERE id = ?').get(id) as Record<string, unknown> | undefined;
    return row ? rowToUser(row) : null;
  },

  findUserByProvider(provider: 'google' | 'apple', sub: string): UserRecord | null {
    initDatabase();
    const row = db
      .prepare('SELECT * FROM users WHERE auth_provider = ? AND provider_sub = ?')
      .get(provider, sub) as Record<string, unknown> | undefined;
    return row ? rowToUser(row) : null;
  },

  createUser(input: {
    email: string;
    name: string;
    passwordHash?: string | null;
    authProvider?: 'local' | 'google' | 'apple';
    providerSub?: string | null;
    seedDemoPortfolio?: boolean;
  }): UserRecord {
    initDatabase();
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const cleanEmail = input.email.trim().toLowerCase();

    db.prepare(`
      INSERT INTO users (id, email, name, password_hash, auth_provider, provider_sub, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      cleanEmail,
      input.name.trim(),
      input.passwordHash ?? null,
      input.authProvider || 'local',
      input.providerSub ?? null,
      now,
      now
    );

    // Always seed base currency & starter live watchlist for great onboarding
    this.setUserSetting(id, 'baseCurrency', 'TRY');
    this.seedDefaultWatchlist(id);
    if (input.seedDemoPortfolio) {
      this.seedStarterPortfolio(id);
    }

    return this.findUserById(id)!;
  },

  updateUserPassword(userId: string, newPasswordHash: string): void {
    initDatabase();
    db.prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?').run(
      newPasswordHash,
      new Date().toISOString(),
      userId
    );
  },

  recordFailedLogin(userId: string, lockThreshold = 5, lockMinutes = 15): { locked: boolean } {
    initDatabase();
    const user = this.findUserById(userId);
    if (!user) return { locked: false };
    const nextAttempts = user.failedAttempts + 1;
    const lockedUntil =
      nextAttempts >= lockThreshold
        ? new Date(Date.now() + lockMinutes * 60_000).toISOString()
        : null;
    db.prepare('UPDATE users SET failed_attempts = ?, locked_until = ?, updated_at = ? WHERE id = ?').run(
      nextAttempts,
      lockedUntil,
      new Date().toISOString(),
      userId
    );
    return { locked: lockedUntil !== null };
  },

  resetFailedLogins(userId: string): void {
    initDatabase();
    db.prepare('UPDATE users SET failed_attempts = 0, locked_until = NULL, updated_at = ? WHERE id = ?').run(
      new Date().toISOString(),
      userId
    );
  },

  // --- REFRESH TOKENS (SHA-256 HASHED + FAMILY ROTATION) ---
  storeRefreshToken(input: {
    userId: string;
    tokenHash: string;
    familyId: string;
    expiresAt: string;
    ipMasked: string;
    userAgent: string;
  }): void {
    initDatabase();
    db.prepare(`
      INSERT INTO refresh_tokens (id, user_id, token_hash, family_id, revoked, expires_at, created_at, ip_masked, user_agent)
      VALUES (?, ?, ?, ?, 0, ?, ?, ?, ?)
    `).run(
      crypto.randomUUID(),
      input.userId,
      input.tokenHash,
      input.familyId,
      input.expiresAt,
      new Date().toISOString(),
      input.ipMasked,
      input.userAgent
    );
  },

  findRefreshToken(tokenHash: string): RefreshTokenRecord | null {
    initDatabase();
    const r = db.prepare('SELECT * FROM refresh_tokens WHERE token_hash = ?').get(tokenHash) as
      | Record<string, unknown>
      | undefined;
    if (!r) return null;
    return {
      id: String(r.id),
      userId: String(r.user_id),
      tokenHash: String(r.token_hash),
      familyId: String(r.family_id),
      revoked: Boolean(r.revoked),
      expiresAt: String(r.expires_at),
      createdAt: String(r.created_at),
    };
  },

  revokeRefreshToken(tokenHash: string): void {
    initDatabase();
    db.prepare('UPDATE refresh_tokens SET revoked = 1 WHERE token_hash = ?').run(tokenHash);
  },

  revokeTokenFamily(familyId: string): void {
    initDatabase();
    db.prepare('UPDATE refresh_tokens SET revoked = 1 WHERE family_id = ?').run(familyId);
  },

  revokeAllUserRefreshTokens(userId: string): void {
    initDatabase();
    db.prepare('UPDATE refresh_tokens SET revoked = 1 WHERE user_id = ?').run(userId);
  },

  getActiveSessions(userId: string): Array<{
    id: string;
    tokenHash: string;
    ipMasked: string;
    userAgent: string;
    createdAt: string;
    expiresAt: string;
  }> {
    initDatabase();
    const now = new Date().toISOString();
    const rows = db
      .prepare(
        'SELECT id, token_hash, ip_masked, user_agent, created_at, expires_at FROM refresh_tokens WHERE user_id = ? AND revoked = 0 AND expires_at > ? ORDER BY created_at DESC LIMIT 20'
      )
      .all(userId, now) as Record<string, unknown>[];
    return rows.map((r) => ({
      id: String(r.id),
      tokenHash: String(r.token_hash),
      ipMasked: String(r.ip_masked || 'gizli'),
      userAgent: String(r.user_agent || 'Bilinmeyen Cihaz'),
      createdAt: String(r.created_at),
      expiresAt: String(r.expires_at),
    }));
  },

  revokeSessionById(userId: string, sessionId: string): boolean {
    initDatabase();
    const res = db
      .prepare('UPDATE refresh_tokens SET revoked = 1 WHERE id = ? AND user_id = ?')
      .run(sessionId, userId);
    return Number(res.changes) > 0;
  },

  revokeOtherSessions(userId: string, keepTokenHash: string): number {
    initDatabase();
    const res = db
      .prepare('UPDATE refresh_tokens SET revoked = 1 WHERE user_id = ? AND token_hash != ? AND revoked = 0')
      .run(userId, keepTokenHash);
    return Number(res.changes);
  },

  // --- SECURITY AUDIT LOGS ---
  addAuditLog(userId: string, event: string, ipMasked: string, userAgent: string): void {
    initDatabase();
    db.prepare(`
      INSERT INTO security_audit_logs (id, user_id, event, ip_masked, user_agent, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(crypto.randomUUID(), userId, event, ipMasked, userAgent.slice(0, 120), new Date().toISOString());
  },

  getAuditLogs(userId: string, limit = 15): SecurityAuditLog[] {
    initDatabase();
    const rows = db
      .prepare('SELECT id, event, ip_masked, user_agent, created_at FROM security_audit_logs WHERE user_id = ? ORDER BY created_at DESC LIMIT ?')
      .all(userId, limit) as Record<string, unknown>[];
    return rows.map((r) => ({
      id: String(r.id),
      event: String(r.event),
      ipMasked: String(r.ip_masked),
      userAgent: String(r.user_agent),
      createdAt: String(r.created_at),
    }));
  },

  // --- USER-SCOPED ASSETS (STRICT MULTI-TENANT ISOLATION) ---
  getAllAssets(userId: string): Asset[] {
    initDatabase();
    const rows = db
      .prepare('SELECT * FROM assets WHERE user_id = ? ORDER BY created_at DESC')
      .all(userId) as Record<string, unknown>[];
    return rows.map(rowToAsset);
  },

  getAssetById(userId: string, id: string): Asset | null {
    initDatabase();
    const row = db
      .prepare('SELECT * FROM assets WHERE id = ? AND user_id = ?')
      .get(id, userId) as Record<string, unknown> | undefined;
    return row ? rowToAsset(row) : null;
  },

  createAsset(userId: string, input: Omit<Asset, 'id' | 'createdAt' | 'updatedAt'>): Asset {
    initDatabase();
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO assets (
        id, user_id, symbol, name, category, quantity, avg_cost, currency,
        manual_price, purchase_date, notes, location_or_meta, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      userId,
      input.symbol.trim().toUpperCase(),
      input.name.trim(),
      input.category,
      input.quantity,
      input.avgCost,
      input.currency,
      input.manualPrice ?? null,
      input.purchaseDate || now.slice(0, 10),
      input.notes ?? null,
      input.locationOrMeta ?? null,
      now,
      now
    );
    return this.getAssetById(userId, id)!;
  },

  updateAsset(
    userId: string,
    id: string,
    patch: Partial<Omit<Asset, 'id' | 'createdAt' | 'updatedAt'>>
  ): Asset | null {
    initDatabase();
    const existing = this.getAssetById(userId, id);
    if (!existing) return null;

    const cleanPatch = Object.fromEntries(
      Object.entries(patch).filter(([, v]) => v !== undefined)
    ) as Partial<Omit<Asset, 'id' | 'createdAt' | 'updatedAt'>>;

    const updated: Asset = {
      ...existing,
      ...cleanPatch,
      symbol: cleanPatch.symbol ? cleanPatch.symbol.trim().toUpperCase() : existing.symbol,
      name: cleanPatch.name ? cleanPatch.name.trim() : existing.name,
      updatedAt: new Date().toISOString(),
    };

    db.prepare(`
      UPDATE assets SET
        symbol = ?, name = ?, category = ?, quantity = ?, avg_cost = ?,
        currency = ?, manual_price = ?, purchase_date = ?, notes = ?,
        location_or_meta = ?, updated_at = ?
      WHERE id = ? AND user_id = ?
    `).run(
      updated.symbol,
      updated.name,
      updated.category,
      updated.quantity,
      updated.avgCost,
      updated.currency,
      updated.manualPrice ?? null,
      updated.purchaseDate,
      updated.notes ?? null,
      updated.locationOrMeta ?? null,
      updated.updatedAt,
      id,
      userId
    );

    return updated;
  },

  deleteAsset(userId: string, id: string): boolean {
    initDatabase();
    const res = db.prepare('DELETE FROM assets WHERE id = ? AND user_id = ?').run(id, userId);
    return Number(res.changes) > 0;
  },

  // --- USER-SCOPED PRICE ALERTS ---
  getAlerts(userId: string): PriceAlert[] {
    initDatabase();
    const rows = db
      .prepare('SELECT * FROM price_alerts WHERE user_id = ? ORDER BY created_at DESC')
      .all(userId) as Record<string, unknown>[];
    return rows.map((r) => ({
      id: String(r.id),
      symbol: String(r.symbol),
      assetName: String(r.asset_name),
      condition: r.condition as 'above' | 'below',
      targetPrice: Number(r.target_price),
      currency: r.currency as CurrencyCode,
      active: Boolean(r.active),
      triggered: Boolean(r.triggered),
      triggeredAt: r.triggered_at ? String(r.triggered_at) : undefined,
      createdAt: String(r.created_at),
    }));
  },

  createAlert(
    userId: string,
    input: Omit<PriceAlert, 'id' | 'active' | 'triggered' | 'triggeredAt' | 'createdAt'>
  ): PriceAlert {
    initDatabase();
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO price_alerts (id, user_id, symbol, asset_name, condition, target_price, currency, active, triggered, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, 1, 0, ?)
    `).run(id, userId, input.symbol.toUpperCase(), input.assetName, input.condition, input.targetPrice, input.currency, now);
    return this.getAlerts(userId).find((a) => a.id === id)!;
  },

  toggleAlert(userId: string, id: string, active: boolean): boolean {
    initDatabase();
    const res = db
      .prepare('UPDATE price_alerts SET active = ?, triggered = 0 WHERE id = ? AND user_id = ?')
      .run(active ? 1 : 0, id, userId);
    return Number(res.changes) > 0;
  },

  deleteAlert(userId: string, id: string): boolean {
    initDatabase();
    const res = db.prepare('DELETE FROM price_alerts WHERE id = ? AND user_id = ?').run(id, userId);
    return Number(res.changes) > 0;
  },

  // --- USER-SCOPED WEALTH GOALS ---
  getGoals(userId: string): WealthGoal[] {
    initDatabase();
    const rows = db
      .prepare('SELECT * FROM wealth_goals WHERE user_id = ? ORDER BY created_at DESC')
      .all(userId) as Record<string, unknown>[];
    return rows.map((r) => ({
      id: String(r.id),
      title: String(r.title),
      targetAmount: Number(r.target_amount),
      currentAmount: Number(r.current_amount),
      currency: r.currency as CurrencyCode,
      deadline: String(r.deadline),
      category: String(r.category),
      linkedToPortfolio: Boolean(r.linked_to_portfolio),
      createdAt: String(r.created_at),
    }));
  },

  createGoal(userId: string, input: Omit<WealthGoal, 'id' | 'createdAt'>): WealthGoal {
    initDatabase();
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO wealth_goals (id, user_id, title, target_amount, current_amount, currency, deadline, category, linked_to_portfolio, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      userId,
      input.title,
      input.targetAmount,
      input.currentAmount,
      input.currency,
      input.deadline,
      input.category,
      input.linkedToPortfolio ? 1 : 0,
      now
    );
    return this.getGoals(userId).find((g) => g.id === id)!;
  },

  deleteGoal(userId: string, id: string): boolean {
    initDatabase();
    const res = db.prepare('DELETE FROM wealth_goals WHERE id = ? AND user_id = ?').run(id, userId);
    return Number(res.changes) > 0;
  },

  // --- USER-SCOPED WATCHLIST ---
  getWatchlist(userId: string): WatchlistItem[] {
    initDatabase();
    const rows = db
      .prepare('SELECT * FROM watchlist WHERE user_id = ? ORDER BY created_at DESC')
      .all(userId) as Record<string, unknown>[];
    return rows.map((r) => ({
      id: String(r.id),
      symbol: String(r.symbol),
      name: String(r.name),
      category: r.category as AssetCategory,
      currency: r.currency as CurrencyCode,
      exchange: r.exchange != null ? String(r.exchange) : undefined,
      createdAt: String(r.created_at),
    }));
  },

  addToWatchlist(userId: string, input: Omit<WatchlistItem, 'id' | 'createdAt'>): WatchlistItem {
    initDatabase();
    const sym = input.symbol.trim().toUpperCase();
    const existing = db
      .prepare('SELECT * FROM watchlist WHERE user_id = ? AND symbol = ?')
      .get(userId, sym) as Record<string, unknown> | undefined;
    if (existing) {
      return {
        id: String(existing.id),
        symbol: String(existing.symbol),
        name: String(existing.name),
        category: existing.category as AssetCategory,
        currency: existing.currency as CurrencyCode,
        exchange: existing.exchange != null ? String(existing.exchange) : undefined,
        createdAt: String(existing.created_at),
      };
    }

    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO watchlist (id, user_id, symbol, name, category, currency, exchange, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id, userId, sym, input.name.trim(), input.category, input.currency, input.exchange ?? null, now);

    return {
      id,
      symbol: sym,
      name: input.name.trim(),
      category: input.category,
      currency: input.currency,
      exchange: input.exchange,
      createdAt: now,
    };
  },

  removeFromWatchlist(userId: string, id: string): boolean {
    initDatabase();
    const res = db.prepare('DELETE FROM watchlist WHERE id = ? AND user_id = ?').run(id, userId);
    return Number(res.changes) > 0;
  },

  // --- USER-SCOPED SETTINGS (AES-256-GCM ENCRYPTED SECRETS) ---
  getUserSetting(userId: string, key: string): string | null {
    initDatabase();
    const row = db
      .prepare('SELECT value FROM user_settings WHERE user_id = ? AND key = ?')
      .get(userId, key) as { value: string } | undefined;
    if (!row) return null;
    if (key === 'geminiApiKey') return decryptSecret(row.value);
    return row.value;
  },

  setUserSetting(userId: string, key: string, value: string): void {
    initDatabase();
    const stored = key === 'geminiApiKey' && value ? encryptSecret(value) : value;
    db.prepare('INSERT OR REPLACE INTO user_settings (user_id, key, value) VALUES (?, ?, ?)').run(
      userId,
      key,
      stored
    );
  },

  // --- INTERNAL ENGINE-ONLY QUERIES (Never exposed to HTTP routes) ---
  getDistinctSymbolsForEngine(): Array<{ symbol: string; category: AssetCategory; currency: CurrencyCode }> {
    initDatabase();
    const rows = db
      .prepare(`
        SELECT DISTINCT symbol, category, currency FROM assets
        WHERE category NOT IN ('real_estate', 'vehicle', 'cash_other')
        UNION
        SELECT DISTINCT symbol, category, currency FROM watchlist
      `)
      .all() as Array<{ symbol: string; category: AssetCategory; currency: CurrencyCode }>;
    return rows;
  },

  getActiveAlertsForEngine(): EngineAlertRecord[] {
    initDatabase();
    const rows = db
      .prepare('SELECT * FROM price_alerts WHERE active = 1 AND triggered = 0')
      .all() as Record<string, unknown>[];
    return rows.map((r) => ({
      id: String(r.id),
      userId: String(r.user_id),
      symbol: String(r.symbol),
      assetName: String(r.asset_name),
      condition: r.condition as 'above' | 'below',
      targetPrice: Number(r.target_price),
      currency: r.currency as CurrencyCode,
      active: true,
      triggered: false,
      createdAt: String(r.created_at),
    }));
  },

  markAlertTriggeredByEngine(id: string): void {
    initDatabase();
    db.prepare('UPDATE price_alerts SET triggered = 1, triggered_at = ? WHERE id = ?').run(
      new Date().toISOString(),
      id
    );
  },

  // --- ONBOARDING SEEDS FOR NEW ACCOUNTS ---
  seedDefaultWatchlist(userId: string): void {
    const now = new Date().toISOString();
    const defaults: Array<Omit<WatchlistItem, 'id' | 'createdAt'>> = [
      { symbol: 'BTC', name: 'Bitcoin', category: 'crypto', currency: 'USD', exchange: 'Binance' },
      { symbol: 'ETH', name: 'Ethereum', category: 'crypto', currency: 'USD', exchange: 'Binance' },
      { symbol: 'XAU_GRAM', name: 'Gram Altın (24 Ayar)', category: 'gold_commodity', currency: 'TRY', exchange: 'Canlı' },
      { symbol: 'USD', name: 'Amerikan Doları', category: 'forex', currency: 'TRY', exchange: 'Döviz' },
      { symbol: 'EUR', name: 'Euro', category: 'forex', currency: 'TRY', exchange: 'Döviz' },
      { symbol: 'THYAO.IS', name: 'Türk Hava Yolları', category: 'stock', currency: 'TRY', exchange: 'BIST' },
      { symbol: 'AAPL', name: 'Apple Inc.', category: 'stock', currency: 'USD', exchange: 'NASDAQ' },
      { symbol: 'NVDA', name: 'NVIDIA Corporation', category: 'stock', currency: 'USD', exchange: 'NASDAQ' },
    ];
    const stmt = db.prepare(`
      INSERT OR IGNORE INTO watchlist (id, user_id, symbol, name, category, currency, exchange, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const item of defaults) {
      stmt.run(crypto.randomUUID(), userId, item.symbol, item.name, item.category, item.currency, item.exchange ?? null, now);
    }
  },

  seedStarterPortfolio(userId: string): void {
    const now = new Date().toISOString();
    const starters: Array<Omit<Asset, 'id' | 'createdAt' | 'updatedAt'>> = [
      { symbol: 'AAPL', name: 'Apple Inc.', category: 'stock', quantity: 5, avgCost: 220, currency: 'USD', purchaseDate: '2025-06-01', locationOrMeta: 'NASDAQ' },
      { symbol: 'THYAO.IS', name: 'Türk Hava Yolları', category: 'stock', quantity: 100, avgCost: 290, currency: 'TRY', purchaseDate: '2025-08-10', locationOrMeta: 'BIST' },
      { symbol: 'BTC', name: 'Bitcoin', category: 'crypto', quantity: 0.05, avgCost: 52000, currency: 'USD', purchaseDate: '2025-04-15', locationOrMeta: 'Kripto' },
      { symbol: 'XAU_GRAM', name: 'Gram Altın (24 Ayar)', category: 'gold_commodity', quantity: 25, avgCost: 4200, currency: 'TRY', purchaseDate: '2025-05-01', locationOrMeta: 'Emtia' },
      { symbol: 'USD', name: 'Amerikan Doları', category: 'forex', quantity: 2000, avgCost: 42, currency: 'TRY', purchaseDate: '2025-03-01', locationOrMeta: 'Döviz' },
    ];
    for (const a of starters) {
      this.createAsset(userId, a);
    }
    this.createGoal(userId, {
      title: 'İlk Yatırım Hedefim',
      targetAmount: 1000000,
      currentAmount: 0,
      currency: 'TRY',
      deadline: '2028-12-31',
      category: 'Yatırım',
      linkedToPortfolio: true,
    });
    void now;
  },
};
