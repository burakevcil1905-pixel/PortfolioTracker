import { Router } from 'express';
import { dbRepo } from '../db/database.js';
import { enrichAssets } from '../services/analytics.js';
import { priceEngine } from '../services/priceEngine.js';
import { AssetCategory, CurrencyCode } from '../types/index.js';

export const assetsRouter = Router();

/**
 * GET /api/assets
 * Paginated, searchable, filterable, sortable asset list enriched with real-time prices
 */
assetsRouter.get('/', async (req, res) => {
  try {
    const currency = ((req.query.currency as string) || 'TRY').toUpperCase() as CurrencyCode;
    const category = req.query.category as AssetCategory | 'all' | undefined;
    const search = ((req.query.search as string) || '').trim().toLowerCase();
    const sort = (req.query.sort as string) || 'value_desc';
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 15));
    const forceRefresh = req.query.refresh === '1';

    const allAssets = dbRepo.getAllAssets();
    const {
      enriched,
      totalValue,
      totalCost,
      totalProfitLoss,
      totalProfitLossPercent,
      dailyChange,
      dailyChangePercent,
    } = await enrichAssets(allAssets, currency, forceRefresh);

    // Filter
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

    // Sort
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

    // Paginate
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

/**
 * POST /api/assets
 */
assetsRouter.post('/', async (req, res) => {
  try {
    const body = req.body || {};
    if (!body.name || !body.category) {
      res.status(400).json({ error: 'Varlık adı ve kategorisi zorunludur.' });
      return;
    }

    const quantity = Number(body.quantity ?? 1);
    const avgCost = Number(body.avgCost ?? 0);
    if (Number.isNaN(quantity) || quantity <= 0) {
      res.status(400).json({ error: 'Miktar sıfırdan büyük olmalıdır.' });
      return;
    }

    const category = body.category as AssetCategory;
    const defaultSymbol =
      body.symbol && String(body.symbol).trim().length > 0
        ? String(body.symbol).trim().toUpperCase()
        : `${category.slice(0, 3).toUpperCase()}_${Date.now().toString().slice(-4)}`;

    const created = dbRepo.createAsset({
      symbol: defaultSymbol,
      name: String(body.name),
      category,
      quantity,
      avgCost: Number.isNaN(avgCost) ? 0 : avgCost,
      currency: (body.currency as CurrencyCode) || 'TRY',
      manualPrice: body.manualPrice != null && body.manualPrice !== '' ? Number(body.manualPrice) : undefined,
      purchaseDate: body.purchaseDate || new Date().toISOString().slice(0, 10),
      notes: body.notes ? String(body.notes) : undefined,
      locationOrMeta: body.locationOrMeta ? String(body.locationOrMeta) : undefined,
    });

    // Refresh price engine asynchronously for the newly added asset
    void priceEngine.tick(true);

    res.status(201).json(created);
  } catch (err) {
    console.error('[POST /api/assets]', err);
    res.status(500).json({ error: 'Varlık eklenemedi.' });
  }
});

/**
 * PUT /api/assets/:id
 */
assetsRouter.put('/:id', async (req, res) => {
  try {
    const updated = dbRepo.updateAsset(req.params.id, {
      symbol: req.body.symbol,
      name: req.body.name,
      category: req.body.category,
      quantity: req.body.quantity != null ? Number(req.body.quantity) : undefined,
      avgCost: req.body.avgCost != null ? Number(req.body.avgCost) : undefined,
      currency: req.body.currency,
      manualPrice:
        req.body.manualPrice !== undefined
          ? req.body.manualPrice === null || req.body.manualPrice === ''
            ? undefined
            : Number(req.body.manualPrice)
          : undefined,
      purchaseDate: req.body.purchaseDate,
      notes: req.body.notes,
      locationOrMeta: req.body.locationOrMeta,
    });

    if (!updated) {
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

/**
 * DELETE /api/assets/:id
 */
assetsRouter.delete('/:id', (req, res) => {
  const deleted = dbRepo.deleteAsset(req.params.id);
  if (!deleted) {
    res.status(404).json({ error: 'Varlık bulunamadı.' });
    return;
  }
  res.json({ ok: true, id: req.params.id });
});
