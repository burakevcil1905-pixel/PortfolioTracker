import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { DatabaseSync } from 'node:sqlite';
import { config } from '../config.js';
import { Asset, AssetCategory, CurrencyCode, PriceAlert, WatchlistItem, WealthGoal } from '../types/index.js';

let db: DatabaseSync;

export function initDatabase(): DatabaseSync {
  if (db) return db;

  const dir = path.dirname(config.dbPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  db = new DatabaseSync(config.dbPath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');

  db.exec(`
    CREATE TABLE IF NOT EXISTS assets (
      id TEXT PRIMARY KEY,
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
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_assets_category ON assets(category);
    CREATE INDEX IF NOT EXISTS idx_assets_symbol ON assets(symbol);

    CREATE TABLE IF NOT EXISTS price_alerts (
      id TEXT PRIMARY KEY,
      symbol TEXT NOT NULL,
      asset_name TEXT NOT NULL,
      condition TEXT NOT NULL,
      target_price REAL NOT NULL,
      currency TEXT NOT NULL,
      active INTEGER NOT NULL DEFAULT 1,
      triggered INTEGER NOT NULL DEFAULT 0,
      triggered_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS wealth_goals (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      target_amount REAL NOT NULL,
      current_amount REAL NOT NULL,
      currency TEXT NOT NULL,
      deadline TEXT NOT NULL,
      category TEXT NOT NULL,
      linked_to_portfolio INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS watchlist (
      id TEXT PRIMARY KEY,
      symbol TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      currency TEXT NOT NULL,
      exchange TEXT,
      created_at TEXT NOT NULL
    );
  `);

  seedInitialDataIfEmpty();
  seedWatchlistIfEmpty();
  return db;
}

function seedWatchlistIfEmpty() {
  const row = db.prepare('SELECT COUNT(*) as count FROM watchlist').get() as { count: number };
  if (row.count > 0) return;

  const now = new Date().toISOString();
  const defaults: Array<Omit<WatchlistItem, 'id' | 'createdAt'>> = [
    { symbol: 'BTC', name: 'Bitcoin', category: 'crypto', currency: 'USD', exchange: 'Binance' },
    { symbol: 'ETH', name: 'Ethereum', category: 'crypto', currency: 'USD', exchange: 'Binance' },
    { symbol: 'SOL', name: 'Solana', category: 'crypto', currency: 'USD', exchange: 'Binance' },
    { symbol: 'XAU_GRAM', name: 'Gram Altın (24 Ayar)', category: 'gold_commodity', currency: 'TRY', exchange: 'Canlı' },
    { symbol: 'XAU_CEYREK', name: 'Çeyrek Altın', category: 'gold_commodity', currency: 'TRY', exchange: 'Canlı' },
    { symbol: 'XAU', name: 'Ons Altın (XAU/USD)', category: 'gold_commodity', currency: 'USD', exchange: 'COMEX' },
    { symbol: 'USD', name: 'Amerikan Doları', category: 'forex', currency: 'TRY', exchange: 'Döviz' },
    { symbol: 'EUR', name: 'Euro', category: 'forex', currency: 'TRY', exchange: 'Döviz' },
    { symbol: 'THYAO.IS', name: 'Türk Hava Yolları', category: 'stock', currency: 'TRY', exchange: 'BIST' },
    { symbol: 'ASELS.IS', name: 'Aselsan Elektronik', category: 'stock', currency: 'TRY', exchange: 'BIST' },
    { symbol: 'AAPL', name: 'Apple Inc.', category: 'stock', currency: 'USD', exchange: 'NASDAQ' },
    { symbol: 'NVDA', name: 'NVIDIA Corporation', category: 'stock', currency: 'USD', exchange: 'NASDAQ' },
    { symbol: 'TSLA', name: 'Tesla, Inc.', category: 'stock', currency: 'USD', exchange: 'NASDAQ' },
  ];

  const stmt = db.prepare(`
    INSERT OR IGNORE INTO watchlist (id, symbol, name, category, currency, exchange, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  for (const item of defaults) {
    stmt.run(crypto.randomUUID(), item.symbol, item.name, item.category, item.currency, item.exchange ?? null, now);
  }
}

function seedInitialDataIfEmpty() {
  const row = db.prepare('SELECT COUNT(*) as count FROM assets').get() as { count: number };
  if (row.count > 0) return;

  const now = new Date().toISOString();
  const initialAssets: Omit<Asset, 'id' | 'createdAt' | 'updatedAt'>[] = [
    {
      symbol: 'AAPL',
      name: 'Apple Inc.',
      category: 'stock',
      quantity: 18,
      avgCost: 192.5,
      currency: 'USD',
      purchaseDate: '2025-04-12',
      notes: 'Uzun vadeli teknoloji portföyü',
      locationOrMeta: 'NASDAQ • Teknoloji',
    },
    {
      symbol: 'NVDA',
      name: 'NVIDIA Corporation',
      category: 'stock',
      quantity: 25,
      avgCost: 112.0,
      currency: 'USD',
      purchaseDate: '2025-06-18',
      notes: 'Yapay zeka çip lideri',
      locationOrMeta: 'NASDAQ • Yarı İletken',
    },
    {
      symbol: 'THYAO.IS',
      name: 'Türk Hava Yolları',
      category: 'stock',
      quantity: 350,
      avgCost: 274.0,
      currency: 'TRY',
      purchaseDate: '2025-08-05',
      notes: 'BIST 30 ana taşıyıcı hisse',
      locationOrMeta: 'BIST • Havacılık',
    },
    {
      symbol: 'ASELS.IS',
      name: 'Aselsan Elektronik',
      category: 'stock',
      quantity: 600,
      avgCost: 68.5,
      currency: 'TRY',
      purchaseDate: '2025-09-20',
      notes: 'Savunma sanayi büyüme hissesi',
      locationOrMeta: 'BIST • Savunma',
    },
    {
      symbol: 'BTC',
      name: 'Bitcoin',
      category: 'crypto',
      quantity: 0.145,
      avgCost: 68500,
      currency: 'USD',
      purchaseDate: '2025-02-14',
      notes: 'Soğuk cüzdanda saklanıyor',
      locationOrMeta: 'Kripto • Layer 1',
    },
    {
      symbol: 'ETH',
      name: 'Ethereum',
      category: 'crypto',
      quantity: 1.85,
      avgCost: 2680,
      currency: 'USD',
      purchaseDate: '2025-05-03',
      notes: 'Staking getirili ETH',
      locationOrMeta: 'Kripto • Akıllı Kontrat',
    },
    {
      symbol: 'SOL',
      name: 'Solana',
      category: 'crypto',
      quantity: 18,
      avgCost: 142,
      currency: 'USD',
      purchaseDate: '2025-07-11',
      notes: 'Yüksek beta kripto pozisyonu',
      locationOrMeta: 'Kripto • Ekosistem',
    },
    {
      symbol: 'XAU_GRAM',
      name: 'Gram Altın (24 Ayar)',
      category: 'gold_commodity',
      quantity: 85,
      avgCost: 2890,
      currency: 'TRY',
      purchaseDate: '2025-03-10',
      notes: 'Fiziki + banka altın hesabı',
      locationOrMeta: 'Emtia • Güvenli Liman',
    },
    {
      symbol: 'XAU_CEYREK',
      name: 'Çeyrek Altın',
      category: 'gold_commodity',
      quantity: 12,
      avgCost: 4820,
      currency: 'TRY',
      purchaseDate: '2025-05-22',
      notes: 'Kasa birikimi',
      locationOrMeta: 'Emtia • Fiziki Altın',
    },
    {
      symbol: 'USD',
      name: 'Amerikan Doları',
      category: 'forex',
      quantity: 6500,
      avgCost: 34.4,
      currency: 'TRY',
      purchaseDate: '2025-01-19',
      notes: 'Acil likit döviz rezervi',
      locationOrMeta: 'Döviz • Nakit',
    },
    {
      symbol: 'EUR',
      name: 'Euro',
      category: 'forex',
      quantity: 3200,
      avgCost: 37.2,
      currency: 'TRY',
      purchaseDate: '2025-04-02',
      notes: 'Avrupa seyahat & yedek fon',
      locationOrMeta: 'Döviz • Nakit',
    },
    {
      symbol: 'RE_KDKY_01',
      name: 'Kadıköy 3+1 Daire',
      category: 'real_estate',
      quantity: 1,
      avgCost: 7850000,
      currency: 'TRY',
      manualPrice: 9400000,
      purchaseDate: '2023-11-15',
      notes: 'Kira getirili yatırım dairesi (Aylık 42.000 ₺)',
      locationOrMeta: 'İstanbul / Kadıköy • 125 m²',
    },
    {
      symbol: 'CAR_BMW_320',
      name: 'BMW 320i M Sport',
      category: 'vehicle',
      quantity: 1,
      avgCost: 2450000,
      currency: 'TRY',
      manualPrice: 2780000,
      purchaseDate: '2024-06-10',
      notes: 'Kaskolu, boyasız şahsi araç',
      locationOrMeta: '2023 Model • 28.500 km',
    },
    {
      symbol: 'CASH_PPF',
      name: 'Para Piyasası Fonu (PPF)',
      category: 'cash_other',
      quantity: 1,
      avgCost: 420000,
      currency: 'TRY',
      manualPrice: 468000,
      purchaseDate: '2025-10-01',
      notes: 'Günlük likit getiri fonu',
      locationOrMeta: 'TEFAS • Likit Fon',
    },
  ];

  const insertAsset = db.prepare(`
    INSERT INTO assets (
      id, symbol, name, category, quantity, avg_cost, currency,
      manual_price, purchase_date, notes, location_or_meta, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  for (const a of initialAssets) {
    insertAsset.run(
      crypto.randomUUID(),
      a.symbol,
      a.name,
      a.category,
      a.quantity,
      a.avgCost,
      a.currency,
      a.manualPrice ?? null,
      a.purchaseDate,
      a.notes ?? null,
      a.locationOrMeta ?? null,
      now,
      now
    );
  }

  // Seed default alerts
  const insertAlert = db.prepare(`
    INSERT INTO price_alerts (id, symbol, asset_name, condition, target_price, currency, active, triggered, created_at)
    VALUES (?, ?, ?, ?, ?, ?, 1, 0, ?)
  `);
  insertAlert.run(crypto.randomUUID(), 'BTC', 'Bitcoin', 'above', 105000, 'USD', now);
  insertAlert.run(crypto.randomUUID(), 'XAU_GRAM', 'Gram Altın (24 Ayar)', 'above', 3600, 'TRY', now);
  insertAlert.run(crypto.randomUUID(), 'THYAO.IS', 'Türk Hava Yolları', 'below', 270, 'TRY', now);

  // Seed wealth goals
  const insertGoal = db.prepare(`
    INSERT INTO wealth_goals (id, title, target_amount, current_amount, currency, deadline, category, linked_to_portfolio, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  insertGoal.run(
    crypto.randomUUID(),
    'Finansal Özgürlük Portföyü',
    25000000,
    0,
    'TRY',
    '2030-12-31',
    'Yatırım',
    1,
    now
  );
  insertGoal.run(
    crypto.randomUUID(),
    'Yazlık Arsa Peşinatı',
    3500000,
    1850000,
    'TRY',
    '2027-09-01',
    'Gayrimenkul',
    0,
    now
  );
  insertGoal.run(
    crypto.randomUUID(),
    'Acil Durum Likit Fonu',
    750000,
    468000,
    'TRY',
    '2027-03-01',
    'Nakit',
    0,
    now
  );

  // Seed default settings
  const insertSetting = db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)');
  insertSetting.run('baseCurrency', 'TRY');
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
  getAllAssets(): Asset[] {
    initDatabase();
    const rows = db.prepare('SELECT * FROM assets ORDER BY created_at DESC').all() as Record<string, unknown>[];
    return rows.map(rowToAsset);
  },

  getAssetById(id: string): Asset | null {
    initDatabase();
    const row = db.prepare('SELECT * FROM assets WHERE id = ?').get(id) as Record<string, unknown> | undefined;
    return row ? rowToAsset(row) : null;
  },

  createAsset(input: Omit<Asset, 'id' | 'createdAt' | 'updatedAt'>): Asset {
    initDatabase();
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO assets (
        id, symbol, name, category, quantity, avg_cost, currency,
        manual_price, purchase_date, notes, location_or_meta, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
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
    return this.getAssetById(id)!;
  },

  updateAsset(id: string, patch: Partial<Omit<Asset, 'id' | 'createdAt' | 'updatedAt'>>): Asset | null {
    initDatabase();
    const existing = this.getAssetById(id);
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
      WHERE id = ?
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
      id
    );

    return updated;
  },

  deleteAsset(id: string): boolean {
    initDatabase();
    const res = db.prepare('DELETE FROM assets WHERE id = ?').run(id);
    return Number(res.changes) > 0;
  },

  // Alerts
  getAlerts(): PriceAlert[] {
    initDatabase();
    const rows = db.prepare('SELECT * FROM price_alerts ORDER BY created_at DESC').all() as Record<string, unknown>[];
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

  createAlert(input: Omit<PriceAlert, 'id' | 'active' | 'triggered' | 'triggeredAt' | 'createdAt'>): PriceAlert {
    initDatabase();
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO price_alerts (id, symbol, asset_name, condition, target_price, currency, active, triggered, created_at)
      VALUES (?, ?, ?, ?, ?, ?, 1, 0, ?)
    `).run(id, input.symbol.toUpperCase(), input.assetName, input.condition, input.targetPrice, input.currency, now);
    return this.getAlerts().find((a) => a.id === id)!;
  },

  markAlertTriggered(id: string): void {
    initDatabase();
    db.prepare('UPDATE price_alerts SET triggered = 1, triggered_at = ? WHERE id = ?').run(
      new Date().toISOString(),
      id
    );
  },

  toggleAlert(id: string, active: boolean): void {
    initDatabase();
    db.prepare('UPDATE price_alerts SET active = ?, triggered = 0 WHERE id = ?').run(active ? 1 : 0, id);
  },

  deleteAlert(id: string): boolean {
    initDatabase();
    const res = db.prepare('DELETE FROM price_alerts WHERE id = ?').run(id);
    return Number(res.changes) > 0;
  },

  // Wealth Goals
  getGoals(): WealthGoal[] {
    initDatabase();
    const rows = db.prepare('SELECT * FROM wealth_goals ORDER BY created_at DESC').all() as Record<string, unknown>[];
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

  createGoal(input: Omit<WealthGoal, 'id' | 'createdAt'>): WealthGoal {
    initDatabase();
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO wealth_goals (id, title, target_amount, current_amount, currency, deadline, category, linked_to_portfolio, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      input.title,
      input.targetAmount,
      input.currentAmount,
      input.currency,
      input.deadline,
      input.category,
      input.linkedToPortfolio ? 1 : 0,
      now
    );
    return this.getGoals().find((g) => g.id === id)!;
  },

  deleteGoal(id: string): boolean {
    initDatabase();
    const res = db.prepare('DELETE FROM wealth_goals WHERE id = ?').run(id);
    return Number(res.changes) > 0;
  },

  // Settings
  getSetting(key: string): string | null {
    initDatabase();
    const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key) as { value: string } | undefined;
    return row ? row.value : null;
  },

  setSetting(key: string, value: string): void {
    initDatabase();
    db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)').run(key, value);
  },

  // Watchlist
  getWatchlist(): WatchlistItem[] {
    initDatabase();
    const rows = db.prepare('SELECT * FROM watchlist ORDER BY created_at DESC').all() as Record<string, unknown>[];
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

  addToWatchlist(input: Omit<WatchlistItem, 'id' | 'createdAt'>): WatchlistItem {
    initDatabase();
    const sym = input.symbol.trim().toUpperCase();
    const existing = db.prepare('SELECT * FROM watchlist WHERE symbol = ?').get(sym) as Record<string, unknown> | undefined;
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
      INSERT INTO watchlist (id, symbol, name, category, currency, exchange, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(id, sym, input.name.trim(), input.category, input.currency, input.exchange ?? null, now);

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

  removeFromWatchlist(id: string): boolean {
    initDatabase();
    const res = db.prepare('DELETE FROM watchlist WHERE id = ?').run(id);
    return Number(res.changes) > 0;
  },
};
