import { Router } from 'express';
import { config } from '../config.js';
import { dbRepo } from '../db/database.js';
import { enrichAssets } from '../services/analytics.js';
import { CurrencyCode } from '../types/index.js';

export const toolsRouter = Router();

// --- PRICE ALERTS ---
toolsRouter.get('/alerts', (_req, res) => {
  res.json({ items: dbRepo.getAlerts() });
});

toolsRouter.post('/alerts', (req, res) => {
  const { symbol, assetName, condition, targetPrice, currency } = req.body || {};
  if (!symbol || !condition || targetPrice == null) {
    res.status(400).json({ error: 'Sembol, koşul ve hedef fiyat gereklidir.' });
    return;
  }
  const created = dbRepo.createAlert({
    symbol: String(symbol).toUpperCase(),
    assetName: String(assetName || symbol),
    condition: condition === 'below' ? 'below' : 'above',
    targetPrice: Number(targetPrice),
    currency: (currency as CurrencyCode) || 'TRY',
  });
  res.status(201).json(created);
});

toolsRouter.patch('/alerts/:id', (req, res) => {
  dbRepo.toggleAlert(req.params.id, Boolean(req.body?.active));
  res.json({ ok: true });
});

toolsRouter.delete('/alerts/:id', (req, res) => {
  const ok = dbRepo.deleteAlert(req.params.id);
  res.json({ ok });
});

// --- WEALTH GOALS ---
toolsRouter.get('/goals', async (req, res) => {
  try {
    const currency = ((req.query.currency as string) || 'TRY').toUpperCase() as CurrencyCode;
    const goals = dbRepo.getGoals();
    const assets = dbRepo.getAllAssets();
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
  const { title, targetAmount, currentAmount, currency, deadline, category, linkedToPortfolio } = req.body || {};
  if (!title || !targetAmount) {
    res.status(400).json({ error: 'Hedef başlığı ve tutarı zorunludur.' });
    return;
  }
  const created = dbRepo.createGoal({
    title: String(title),
    targetAmount: Number(targetAmount),
    currentAmount: Number(currentAmount || 0),
    currency: (currency as CurrencyCode) || 'TRY',
    deadline: String(deadline || '2028-12-31'),
    category: String(category || 'Yatırım'),
    linkedToPortfolio: Boolean(linkedToPortfolio),
  });
  res.status(201).json(created);
});

toolsRouter.delete('/goals/:id', (req, res) => {
  const ok = dbRepo.deleteGoal(req.params.id);
  res.json({ ok });
});

// --- SETTINGS (Currency & Optional Gemini AI Key) ---
toolsRouter.get('/settings', (_req, res) => {
  const baseCurrency = (dbRepo.getSetting('baseCurrency') as CurrencyCode) || 'TRY';
  const storedKey = dbRepo.getSetting('geminiApiKey') || config.geminiApiKey || '';
  res.json({
    baseCurrency,
    geminiApiKeyConfigured: storedKey.length > 5,
    refreshIntervalMs: config.priceRefreshIntervalMs,
  });
});

toolsRouter.put('/settings', (req, res) => {
  if (req.body?.baseCurrency) {
    dbRepo.setSetting('baseCurrency', String(req.body.baseCurrency).toUpperCase());
  }
  if (typeof req.body?.geminiApiKey === 'string') {
    dbRepo.setSetting('geminiApiKey', req.body.geminiApiKey.trim());
  }
  const storedKey = dbRepo.getSetting('geminiApiKey') || config.geminiApiKey || '';
  res.json({
    ok: true,
    baseCurrency: dbRepo.getSetting('baseCurrency') || 'TRY',
    geminiApiKeyConfigured: storedKey.length > 5,
  });
});
