import { Router } from 'express';
import { dbRepo } from '../db/database.js';
import { enrichAssets } from '../services/analytics.js';
import { priceEngine } from '../services/priceEngine.js';
import { requireAuth, sanitizeSymbol, sanitizeText } from '../security/middleware.js';
import { AssetCategory, CurrencyCode } from '../types/index.js';

export const assetsRouter = Router();
assetsRouter.use(requireAuth);

const VALID_CATEGORIES = new Set<AssetCategory>([
  'stock', 'crypto', 'gold_commodity', 'forex', 'real_estate', 'vehicle', 'cash_other',
]);
const VALID_CURRENCIES = new Set<CurrencyCode>(['TRY', 'USD', 'EUR']);

assetsRouter.get('/', async (req, res) => {
  try {
    const userId = req.user!.id;
    const rawCur = ((req.query.currency as string) || 'TRY').toUpperCase() as CurrencyCode;
    const currency: CurrencyCode = VALID_CURRENCIES.has(rawCur) ? rawCur : 'TRY';
    const category = req.query.category as AssetCategory | 'all' | undefined;
    const search = sanitizeText(req.query.search, 60).toLowerCase();
    const sort = (req.query.sort as string) || 'value_desc';
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 15));
    const forceRefresh = req.query.refresh === '1';

    const allAssets = dbRepo.getAllAssets(userId);
    const {
      enriched,
      totalValue,
      totalCost,
      totalProfitLoss,
      totalProfitLossPercent,
      dailyChange,
      dailyChangePercent,
    } = await enrichAssets(allAssets, currency, forceRefresh);

    let filtered = enriched;
    if (category && category !== 'all') {
      filtered = filtered.filter((a) => a.category === category);
    }
    if (search) {
      filtered = filtered.filter(
        (a) =>
          a.symbol.toLowerCase().includes(search) ||
          a.name.toLowerCase().includes(search) ||
          (a.locationOrMeta?.toLowerCase().includes(search) ?? false) ||
          (a.notes?.toLowerCase().includes(search) ?? false)
      );
    }

    filtered.sort((a, b) => {
      switch (sort) {
        case 'value_asc':
          return a.totalValueDisplay - b.totalValueDisplay;
        case 'pnl_desc':
          return b.profitLossPercent - a.profitLossPercent;
        case 'pnl_asc':
          return a.profitLossPercent - b.profitLossPercent;
        case 'change_desc':
          return b.priceChangePercent24h - a.priceChangePercent24h;
        case 'name_asc':
          return a.name.localeCompare(b.name, 'tr');
        case 'value_desc':
        default:
          return b.totalValueDisplay - a.totalValueDisplay;
      }
    });

    const total = filtered.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const startIdx = (page - 1) * limit;
    const items = filtered.slice(startIdx, startIdx + limit);

    res.json({
      summary: {
        currency,
        totalValue: Number(totalValue.toFixed(2)),
        totalCost: Number(totalCost.toFixed(2)),
        totalProfitLoss: Number(totalProfitLoss.toFixed(2)),
        totalProfitLossPercent: Number(totalProfitLossPercent.toFixed(2)),
        dailyChange: Number(dailyChange.toFixed(2)),
        dailyChangePercent: Number(dailyChangePercent.toFixed(2)),
        assetCount: allAssets.length,
      },
      items,
      pagination: {
        page,
        limit,
        total,
        totalPages,
        hasMore: page < totalPages,
      },
    });
  } catch (err) {
    console.error('[GET /api/assets]', err);
    res.status(500).json({ error: 'Varlıklar yüklenirken bir hata oluştu.' });
  }
});

assetsRouter.post('/', async (req, res) => {
  try {
    const userId = req.user!.id;
    const body = req.body || {};
    const name = sanitizeText(body.name, 100);
    const category = body.category as AssetCategory;

    if (!name || !VALID_CATEGORIES.has(category)) {
      res.status(400).json({ error: 'Geçerli bir varlık adı ve kategorisi zorunludur.' });
      return;
    }

    const quantity = Number(body.quantity ?? 1);
    const avgCost = Number(body.avgCost ?? 0);
    if (!Number.isFinite(quantity) || quantity <= 0 || quantity > 1e12) {
      res.status(400).json({ error: 'Miktar geçerli ve sıfırdan büyük olmalıdır.' });
      return;
    }
    if (!Number.isFinite(avgCost) || avgCost < 0 || avgCost > 1e13) {
      res.status(400).json({ error: 'Alış maliyeti geçersiz.' });
      return;
    }

    const rawCur = String(body.currency || 'TRY').toUpperCase() as CurrencyCode;
    const currency: CurrencyCode = VALID_CURRENCIES.has(rawCur) ? rawCur : 'TRY';
    const cleanSym = sanitizeSymbol(body.symbol);
    const defaultSymbol =
      cleanSym.length > 0 ? cleanSym : `${category.slice(0, 3).toUpperCase()}_${Date.now().toString().slice(-4)}`;

    const manualPrice =
      body.manualPrice != null && body.manualPrice !== '' && Number.isFinite(Number(body.manualPrice))
        ? Math.max(0, Number(body.manualPrice))
        : undefined;

    const created = dbRepo.createAsset(userId, {
      symbol: defaultSymbol,
      name,
      category,
      quantity,
      avgCost,
      currency,
      manualPrice,
      purchaseDate: sanitizeText(body.purchaseDate, 20) || new Date().toISOString().slice(0, 10),
      notes: sanitizeText(body.notes, 300) || undefined,
      locationOrMeta: sanitizeText(body.locationOrMeta, 120) || undefined,
    });

    void priceEngine.tick(true);
    res.status(201).json(created);
  } catch (err) {
    console.error('[POST /api/assets]', err);
    res.status(500).json({ error: 'Varlık eklenemedi.' });
  }
});

assetsRouter.put('/:id', async (req, res) => {
  try {
    const userId = req.user!.id;
    const patch: Record<string, unknown> = {};

    if (req.body?.symbol !== undefined) {
      const sym = sanitizeSymbol(req.body.symbol);
      if (sym) patch.symbol = sym;
    }
    if (req.body?.name !== undefined) {
      const name = sanitizeText(req.body.name, 100);
      if (name) patch.name = name;
    }
    if (req.body?.category !== undefined && VALID_CATEGORIES.has(req.body.category)) {
      patch.category = req.body.category;
    }
    if (req.body?.quantity !== undefined) {
      const q = Number(req.body.quantity);
      if (!Number.isFinite(q) || q <= 0) {
        res.status(400).json({ error: 'Geçersiz miktar.' });
        return;
      }
      patch.quantity = q;
    }
    if (req.body?.avgCost !== undefined) {
      const c = Number(req.body.avgCost);
      if (!Number.isFinite(c) || c < 0) {
        res.status(400).json({ error: 'Geçersiz maliyet.' });
        return;
      }
      patch.avgCost = c;
    }
    if (req.body?.currency !== undefined && VALID_CURRENCIES.has(req.body.currency)) {
      patch.currency = req.body.currency;
    }
    if (req.body?.manualPrice !== undefined) {
      patch.manualPrice =
        req.body.manualPrice === null || req.body.manualPrice === ''
          ? undefined
          : Math.max(0, Number(req.body.manualPrice));
    }
    if (req.body?.notes !== undefined) patch.notes = sanitizeText(req.body.notes, 300);
    if (req.body?.locationOrMeta !== undefined) patch.locationOrMeta = sanitizeText(req.body.locationOrMeta, 120);

    const updated = dbRepo.updateAsset(userId, req.params.id, patch);
    if (!updated) {
      // Generic 404 prevents cross-user IDOR existence leakage
      res.status(404).json({ error: 'Varlık bulunamadı.' });
      return;
    }

    void priceEngine.tick(false);
    res.json(updated);
  } catch (err) {
    console.error('[PUT /api/assets/:id]', err);
    res.status(500).json({ error: 'Varlık güncellenemedi.' });
  }
});

assetsRouter.delete('/:id', (req, res) => {
  const deleted = dbRepo.deleteAsset(req.user!.id, req.params.id);
  if (!deleted) {
    res.status(404).json({ error: 'Varlık bulunamadı.' });
    return;
  }
  res.json({ ok: true, id: req.params.id });
});
