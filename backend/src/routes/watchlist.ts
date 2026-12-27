import { Router } from 'express';
import { dbRepo } from '../db/database.js';
import { getBatchQuotes } from '../services/marketData.js';
import { priceEngine } from '../services/priceEngine.js';
import { requireAuth, sanitizeSymbol, sanitizeText } from '../security/middleware.js';
import { AssetCategory, CurrencyCode, EnrichedWatchlistItem } from '../types/index.js';

export const watchlistRouter = Router();
watchlistRouter.use(requireAuth);

watchlistRouter.get('/', async (req, res) => {
  try {
    const userId = req.user!.id;
    const category = req.query.category as AssetCategory | 'all' | undefined;
    const search = sanitizeText(req.query.search, 60).toLowerCase();
    const forceRefresh = req.query.refresh === '1';

    let list = dbRepo.getWatchlist(userId);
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

watchlistRouter.post('/', async (req, res) => {
  try {
    const userId = req.user!.id;
    const symbol = sanitizeSymbol(req.body?.symbol);
    const name = sanitizeText(req.body?.name, 100);
    if (!symbol || !name) {
      res.status(400).json({ error: 'Geçerli sembol ve varlık adı zorunludur.' });
      return;
    }

    const created = dbRepo.addToWatchlist(userId, {
      symbol,
      name,
      category: (req.body?.category as AssetCategory) || 'stock',
      currency: (req.body?.currency as CurrencyCode) || (symbol.endsWith('.IS') ? 'TRY' : 'USD'),
      exchange: sanitizeText(req.body?.exchange, 40) || undefined,
    });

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

watchlistRouter.delete('/:id', (req, res) => {
  const ok = dbRepo.removeFromWatchlist(req.user!.id, req.params.id);
  if (!ok) {
    res.status(404).json({ error: 'Kayıt bulunamadı.' });
    return;
  }
  res.json({ ok: true, id: req.params.id });
});
