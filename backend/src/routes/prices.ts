import { Router } from 'express';
import { getBatchQuotes, getLiveFxRates, priceCache, searchSymbols } from '../services/marketData.js';
import { telemetry } from '../services/cache.js';
import { requireAuth, sanitizeSymbol, sanitizeText } from '../security/middleware.js';
import { AssetCategory, CurrencyCode } from '../types/index.js';

export const pricesRouter = Router();
pricesRouter.use(requireAuth);

pricesRouter.post('/batch', async (req, res) => {
  try {
    const rawItems = Array.isArray(req.body?.items) ? req.body.items.slice(0, 60) : [];
    const items = rawItems
      .map((i: Record<string, unknown>) => ({
        symbol: sanitizeSymbol(i?.symbol),
        category: (i?.category as AssetCategory) || 'stock',
        currency: (i?.currency as CurrencyCode) || 'USD',
        manualPrice: typeof i?.manualPrice === 'number' ? i.manualPrice : undefined,
      }))
      .filter((i: { symbol: string }) => i.symbol.length > 0);

    const forceRefresh = Boolean(req.body?.forceRefresh);
    const quotesMap = await getBatchQuotes(items, { forceRefresh });
    const quotes: Record<string, unknown> = {};
    for (const [k, v] of quotesMap.entries()) quotes[k] = v;
    res.json({
      count: quotesMap.size,
      timestamp: new Date().toISOString(),
      quotes,
    });
  } catch (err) {
    console.error('[POST /api/prices/batch]', err);
    res.status(500).json({ error: 'Anlık fiyatlar çekilemedi.' });
  }
});

pricesRouter.get('/batch', async (req, res) => {
  try {
    const raw = String(req.query.symbols || 'BTC,ETH,AAPL,THYAO.IS,XAU_GRAM,USD,EUR');
    const symbols = raw
      .split(',')
      .map((s) => sanitizeSymbol(s))
      .filter(Boolean)
      .slice(0, 60);

    const requests = symbols.map((symbol) => {
      let category: AssetCategory = 'stock';
      let currency: CurrencyCode = symbol.endsWith('.IS') ? 'TRY' : 'USD';
      if (['BTC', 'ETH', 'SOL', 'BNB', 'XRP', 'AVAX', 'DOGE', 'SUI', 'ADA'].includes(symbol)) {
        category = 'crypto';
      } else if (symbol.startsWith('XAU') || symbol.startsWith('XAG') || symbol === 'BRENT') {
        category = 'gold_commodity';
        currency = symbol.includes('_') ? 'TRY' : 'USD';
      } else if (['USD', 'EUR', 'GBP', 'CHF'].includes(symbol)) {
        category = 'forex';
        currency = 'TRY';
      }
      return { symbol, category, currency };
    });

    const quotesMap = await getBatchQuotes(requests, { forceRefresh: req.query.refresh === '1' });
    const quotes: Record<string, unknown> = {};
    for (const [k, v] of quotesMap.entries()) quotes[k] = v;

    res.json({
      count: quotesMap.size,
      timestamp: new Date().toISOString(),
      quotes,
    });
  } catch (err) {
    console.error('[GET /api/prices/batch]', err);
    res.status(500).json({ error: 'Anlık fiyatlar çekilemedi.' });
  }
});

pricesRouter.get('/search', async (req, res) => {
  try {
    const q = sanitizeText(req.query.q, 40);
    const category = req.query.category as AssetCategory | undefined;
    const results = await searchSymbols(q, category);
    res.json({ results });
  } catch (err) {
    console.error('[GET /api/prices/search]', err);
    res.status(500).json({ error: 'Sembol araması başarısız oldu.' });
  }
});

pricesRouter.get('/fx', async (_req, res) => {
  try {
    const fx = await getLiveFxRates();
    const goldQuotes = await getBatchQuotes([
      { symbol: 'XAU_GRAM', category: 'gold_commodity', currency: 'TRY' },
      { symbol: 'XAU_CEYREK', category: 'gold_commodity', currency: 'TRY' },
      { symbol: 'XAU', category: 'gold_commodity', currency: 'USD' },
    ]);
    res.json({
      fx,
      gold: {
        gramTry: goldQuotes.get('XAU_GRAM')?.price ?? 0,
        ceyrekTry: goldQuotes.get('XAU_CEYREK')?.price ?? 0,
        onsUsd: goldQuotes.get('XAU')?.price ?? 0,
      },
    });
  } catch (err) {
    console.error('[GET /api/prices/fx]', err);
    res.status(500).json({ error: 'Döviz kurları alınamadı.' });
  }
});

pricesRouter.get('/telemetry', (_req, res) => {
  res.json(telemetry.getSnapshot(priceCache));
});
