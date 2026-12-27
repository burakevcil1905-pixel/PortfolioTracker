import { Router } from 'express';
import { dbRepo } from '../db/database.js';
import { buildPortfolioAnalytics } from '../services/analytics.js';
import { requireAuth } from '../security/middleware.js';
import { CurrencyCode, TimeRange } from '../types/index.js';

export const analyticsRouter = Router();
analyticsRouter.use(requireAuth);

const VALID_RANGES = new Set<TimeRange>(['1D', '1W', '1M', '1Y', 'ALL']);

analyticsRouter.get('/', async (req, res) => {
  try {
    const userId = req.user!.id;
    const currency = ((req.query.currency as string) || 'TRY').toUpperCase() as CurrencyCode;
    const rawRange = ((req.query.range as string) || '1M').toUpperCase() as TimeRange;
    const range: TimeRange = VALID_RANGES.has(rawRange) ? rawRange : '1M';

    const assets = dbRepo.getAllAssets(userId);
    const data = await buildPortfolioAnalytics(assets, currency, range);
    res.json(data);
  } catch (err) {
    console.error('[GET /api/analytics]', err);
    res.status(500).json({ error: 'Performans analizi hesaplanamadı.' });
  }
});
