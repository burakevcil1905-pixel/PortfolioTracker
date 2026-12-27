import { Router } from 'express';
import { config } from '../config.js';
import { dbRepo } from '../db/database.js';
import { enrichAssets } from '../services/analytics.js';
import { requireAuth, sanitizeSymbol, sanitizeText } from '../security/middleware.js';
import { CurrencyCode } from '../types/index.js';

export const toolsRouter = Router();
toolsRouter.use(requireAuth);

const VALID_CURRENCIES = new Set<CurrencyCode>(['TRY', 'USD', 'EUR']);

// --- USER-SCOPED PRICE ALERTS ---
toolsRouter.get('/alerts', (req, res) => {
  res.json({ items: dbRepo.getAlerts(req.user!.id) });
});

toolsRouter.post('/alerts', (req, res) => {
  const userId = req.user!.id;
  const symbol = sanitizeSymbol(req.body?.symbol);
  const targetPrice = Number(req.body?.targetPrice);
  const condition = req.body?.condition === 'below' ? 'below' : 'above';
  const rawCur = String(req.body?.currency || 'TRY').toUpperCase() as CurrencyCode;
  const currency: CurrencyCode = VALID_CURRENCIES.has(rawCur) ? rawCur : 'TRY';

  if (!symbol || !Number.isFinite(targetPrice) || targetPrice <= 0) {
    res.status(400).json({ error: 'Geçerli sembol ve hedef fiyat gereklidir.' });
    return;
  }

  const created = dbRepo.createAlert(userId, {
    symbol,
    assetName: sanitizeText(req.body?.assetName, 80) || symbol,
    condition,
    targetPrice,
    currency,
  });
  res.status(201).json(created);
});

toolsRouter.patch('/alerts/:id', (req, res) => {
  const ok = dbRepo.toggleAlert(req.user!.id, req.params.id, Boolean(req.body?.active));
  if (!ok) {
    res.status(404).json({ error: 'Alarm bulunamadı.' });
    return;
  }
  res.json({ ok: true });
});

toolsRouter.delete('/alerts/:id', (req, res) => {
  const ok = dbRepo.deleteAlert(req.user!.id, req.params.id);
  if (!ok) {
    res.status(404).json({ error: 'Alarm bulunamadı.' });
    return;
  }
  res.json({ ok: true });
});

// --- USER-SCOPED WEALTH GOALS ---
toolsRouter.get('/goals', async (req, res) => {
  try {
    const userId = req.user!.id;
    const rawCur = ((req.query.currency as string) || 'TRY').toUpperCase() as CurrencyCode;
    const currency: CurrencyCode = VALID_CURRENCIES.has(rawCur) ? rawCur : 'TRY';

    const goals = dbRepo.getGoals(userId);
    const assets = dbRepo.getAllAssets(userId);
    const { totalValue } = await enrichAssets(assets, currency);

    const enrichedGoals = goals.map((g) => {
      const current = g.linkedToPortfolio ? totalValue : g.currentAmount;
      const progressPercent = g.targetAmount > 0 ? Math.min(100, (current / g.targetAmount) * 100) : 0;
      return {
        ...g,
        currentAmount: Number(current.toFixed(2)),
        progressPercent: Number(progressPercent.toFixed(1)),
      };
    });

    res.json({ items: enrichedGoals });
  } catch (err) {
    console.error('[GET /api/tools/goals]', err);
    res.status(500).json({ error: 'Hedefler alınamadı.' });
  }
});

toolsRouter.post('/goals', (req, res) => {
  const userId = req.user!.id;
  const title = sanitizeText(req.body?.title, 100);
  const targetAmount = Number(req.body?.targetAmount);
  const currentAmount = Number(req.body?.currentAmount || 0);
  const rawCur = String(req.body?.currency || 'TRY').toUpperCase() as CurrencyCode;
  const currency: CurrencyCode = VALID_CURRENCIES.has(rawCur) ? rawCur : 'TRY';

  if (!title || !Number.isFinite(targetAmount) || targetAmount <= 0) {
    res.status(400).json({ error: 'Geçerli hedef başlığı ve tutarı zorunludur.' });
    return;
  }

  const created = dbRepo.createGoal(userId, {
    title,
    targetAmount,
    currentAmount: Number.isFinite(currentAmount) ? Math.max(0, currentAmount) : 0,
    currency,
    deadline: sanitizeText(req.body?.deadline, 20) || '2028-12-31',
    category: sanitizeText(req.body?.category, 40) || 'Yatırım',
    linkedToPortfolio: Boolean(req.body?.linkedToPortfolio),
  });
  res.status(201).json(created);
});

toolsRouter.delete('/goals/:id', (req, res) => {
  const ok = dbRepo.deleteGoal(req.user!.id, req.params.id);
  if (!ok) {
    res.status(404).json({ error: 'Hedef bulunamadı.' });
    return;
  }
  res.json({ ok: true });
});

// --- USER-SCOPED SETTINGS (Per-user encrypted Gemini API Key, NEVER returned in plaintext) ---
toolsRouter.get('/settings', (req, res) => {
  const userId = req.user!.id;
  const baseCurrency = (dbRepo.getUserSetting(userId, 'baseCurrency') as CurrencyCode) || 'TRY';
  const storedKey = dbRepo.getUserSetting(userId, 'geminiApiKey') || config.geminiApiKey || '';
  res.json({
    baseCurrency,
    geminiApiKeyConfigured: storedKey.length > 5,
    refreshIntervalMs: config.priceRefreshIntervalMs,
  });
});

toolsRouter.put('/settings', (req, res) => {
  const userId = req.user!.id;
  if (req.body?.baseCurrency) {
    const cur = String(req.body.baseCurrency).toUpperCase() as CurrencyCode;
    if (VALID_CURRENCIES.has(cur)) {
      dbRepo.setUserSetting(userId, 'baseCurrency', cur);
    }
  }
  if (typeof req.body?.geminiApiKey === 'string') {
    dbRepo.setUserSetting(userId, 'geminiApiKey', req.body.geminiApiKey.trim().slice(0, 200));
  }
  const storedKey = dbRepo.getUserSetting(userId, 'geminiApiKey') || config.geminiApiKey || '';
  res.json({
    ok: true,
    baseCurrency: dbRepo.getUserSetting(userId, 'baseCurrency') || 'TRY',
    geminiApiKeyConfigured: storedKey.length > 5,
  });
});
