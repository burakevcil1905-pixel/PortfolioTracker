import { Router } from 'express';
import { dbRepo } from '../db/database.js';
import { enrichAssets } from '../services/analytics.js';
import { getPortfolioNews } from '../services/newsService.js';
import { generateDailyAIBriefing } from '../services/aiSummary.js';
import { createRateLimiter, requireAuth } from '../security/middleware.js';
import { AssetCategory, CurrencyCode } from '../types/index.js';

export const newsRouter = Router();
newsRouter.use(requireAuth);

const aiRateLimit = createRateLimiter({
  windowMs: 60_000,
  maxRequests: 30,
  keyPrefix: 'ai_news',
  message: 'Çok sık haber yenileme isteği. Lütfen kısa bir süre bekleyin.',
});

newsRouter.get('/briefing', aiRateLimit, async (req, res) => {
  try {
    const userId = req.user!.id;
    const currency = ((req.query.currency as string) || 'TRY').toUpperCase() as CurrencyCode;
    const forceRefresh = req.query.refresh === '1';

    const assets = dbRepo.getAllAssets(userId);
    const [{ enriched }, articles] = await Promise.all([
      enrichAssets(assets, currency),
      getPortfolioNews(assets, forceRefresh),
    ]);

    const briefing = await generateDailyAIBriefing(userId, enriched, articles, forceRefresh);
    res.json(briefing);
  } catch (err) {
    console.error('[GET /api/news/briefing]', err);
    res.status(500).json({ error: 'AI günlük haber özeti oluşturulamadı.' });
  }
});

newsRouter.get('/', aiRateLimit, async (req, res) => {
  try {
    const userId = req.user!.id;
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(30, Math.max(1, Number(req.query.limit) || 10));
    const category = req.query.category as AssetCategory | 'all' | undefined;
    const onlyMine = req.query.onlyMine === '1' || req.query.onlyMine === 'true';
    const forceRefresh = req.query.refresh === '1';

    const assets = dbRepo.getAllAssets(userId);
    let articles = await getPortfolioNews(assets, forceRefresh);

    if (onlyMine) {
      articles = articles.filter((a) => a.relatedSymbols.length > 0);
    }
    if (category && category !== 'all') {
      articles = articles.filter((a) => a.relatedCategories.includes(category));
    }

    const total = articles.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const startIdx = (page - 1) * limit;
    const items = articles.slice(startIdx, startIdx + limit);

    res.json({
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
    console.error('[GET /api/news]', err);
    res.status(500).json({ error: 'Haber akışı alınamadı.' });
  }
});
