import { Router } from 'express';
import { dbRepo } from '../db/database.js';
import { getBatchQuotes } from '../services/marketData.js';
import { priceEngine } from '../services/priceEngine.js';
import { AssetCategory, CurrencyCode, EnrichedWatchlistItem } from '../types/index.js';

export const watchlistRouter = Router();

/**
 * GET /api/watchlist?category=all&search=&refresh=0
 * Returns user's live watchlist enriched with real-time batch prices
 */
watchlistRouter.get('/', async (req, res) => {
  try {
    const category = req.query.category as AssetCategory | 'all' | undefined;
    const search = ((req.query.search as string) || '').trim().toLowerCase();
    const forceRefresh = req.query.refresh === '1';

    let list = dbRepo.getWatchlist();
    if (category && category !== 'all') {
      list = list.filter((w) => w.category === category);
    }
    if (search) {
      list = list.filter(
        (w) =>
          w.symbol.toLowerCase().includes(search) ||
          w.name.toLowerCase().includes(search) ||
          (w.exchange?.toLowerCase().includes(search) ?? false)
      );
    }

    const quotes = await getBatchQuotes(
      list.map((w) => ({
        symbol: w.symbol,
        category: w.category,
        currency: w.currency,
      })),
      { forceRefresh }
    );

    const items: EnrichedWatchlistItem[] = list.map((w) => {
      const q = quotes.get(w.symbol.toUpperCase());
      return {
        ...w,
        price: q?.price ?? 0,
        currency: q?.currency ?? w.currency,
        change24h: q?.change24h ?? 0,
        changePercent24h: q?.changePercent24h ?? 0,
        high24h: q?.high24h,
        low24h: q?.low24h,
        source: q?.source ?? 'fallback',
        updatedAt: q?.updatedAt ?? new Date().toISOString(),
      };
    });

    res.json({
      count: items.length,
      timestamp: new Date().toISOString(),
      items,
    });
  } catch (err) {
    console.error('[GET /api/watchlist]', err);
    res.status(500).json({ error: 'Canlı takip listesi yüklenemedi.' });
  }
});

/**
 * POST /api/watchlist
 * Add any asset symbol to the live watchlist & trigger immediate live price fetch
 */
watchlistRouter.post('/', async (req, res) => {
  try {
    const { symbol, name, category, currency, exchange } = req.body || {};
    if (!symbol || !name) {
      res.status(400).json({ error: 'Sembol ve varlık adı zorunludur.' });
      return;
    }

    const created = dbRepo.addToWatchlist({
      symbol: String(symbol).trim().toUpperCase(),
      name: String(name).trim(),
      category: (category as AssetCategory) || 'stock',
      currency: (currency as CurrencyCode) || (String(symbol).toUpperCase().endsWith('.IS') ? 'TRY' : 'USD'),
      exchange: exchange ? String(exchange) : undefined,
    });

    // Immediately pull fresh live quote & subscribe in WebSocket delta engine
    const quotes = await getBatchQuotes(
      [{ symbol: created.symbol, category: created.category, currency: created.currency }],
      { forceRefresh: true }
    );
    void priceEngine.tick(false);

    const q = quotes.get(created.symbol);
    res.status(201).json({
      ...created,
      price: q?.price ?? 0,
      currency: q?.currency ?? created.currency,
      change24h: q?.change24h ?? 0,
      changePercent24h: q?.changePercent24h ?? 0,
      high24h: q?.high24h,
      low24h: q?.low24h,
      source: q?.source ?? 'fallback',
      updatedAt: q?.updatedAt ?? new Date().toISOString(),
    });
  } catch (err) {
    console.error('[POST /api/watchlist]', err);
    res.status(500).json({ error: 'Takip listesine eklenemedi.' });
  }
});

/**
 * DELETE /api/watchlist/:id
 */
watchlistRouter.delete('/:id', (req, res) => {
  const ok = dbRepo.removeFromWatchlist(req.params.id);
  if (!ok) {
    res.status(404).json({ error: 'Kayıt bulunamadı.' });
    return;
  }
  res.json({ ok: true, id: req.params.id });
});
