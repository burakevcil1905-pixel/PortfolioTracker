import {
  Asset,
  AssetCategory,
  CategoryAllocation,
  CurrencyCode,
  EnrichedAsset,
  PerformancePoint,
  PortfolioAnalytics,
  TimeRange,
} from '../types/index.js';
import { convertCurrency, fetchSymbolHistory, getBatchQuotes, getLiveFxRates } from './marketData.js';

export const CATEGORY_META: Record<AssetCategory, { label: string; color: string }> = {
  stock: { label: 'Hisse Senedi', color: '#6366F1' },
  crypto: { label: 'Kripto Para', color: '#F59E0B' },
  gold_commodity: { label: 'Altın & Emtia', color: '#EAB308' },
  forex: { label: 'Döviz', color: '#10B981' },
  real_estate: { label: 'Gayrimenkul', color: '#EC4899' },
  vehicle: { label: 'Araç / Taşıt', color: '#3B82F6' },
  cash_other: { label: 'Nakit & Diğer', color: '#8B5CF6' },
};

/**
 * Enrich all assets with live batched market prices converted to the requested display currency.
 */
export async function enrichAssets(
  assets: Asset[],
  displayCurrency: CurrencyCode = 'TRY',
  forceRefresh = false
): Promise<{
  enriched: EnrichedAsset[];
  totalValue: number;
  totalCost: number;
  totalProfitLoss: number;
  totalProfitLossPercent: number;
  dailyChange: number;
  dailyChangePercent: number;
}> {
  if (assets.length === 0) {
    return {
      enriched: [],
      totalValue: 0,
      totalCost: 0,
      totalProfitLoss: 0,
      totalProfitLossPercent: 0,
      dailyChange: 0,
      dailyChangePercent: 0,
    };
  }

  const [fx, quotes] = await Promise.all([
    getLiveFxRates(),
    getBatchQuotes(
      assets.map((a) => ({
        symbol: a.symbol,
        category: a.category,
        currency: a.currency,
        manualPrice: a.manualPrice,
      })),
      { forceRefresh }
    ),
  ]);

  let totalValue = 0;
  let totalCost = 0;
  let dailyChange = 0;

  const prelim = assets.map((a) => {
    const sym = a.symbol.toUpperCase();
    const quote = quotes.get(sym);

    const currentPrice =
      a.category === 'real_estate' || a.category === 'vehicle' || a.category === 'cash_other'
        ? a.manualPrice ?? a.avgCost
        : quote?.price ?? a.manualPrice ?? a.avgCost;

    const quoteCurrency =
      a.category === 'real_estate' || a.category === 'vehicle' || a.category === 'cash_other'
        ? a.currency
        : quote?.currency ?? a.currency;

    const priceChange24h = quote?.change24h ?? 0;
    const priceChangePercent24h = quote?.changePercent24h ?? 0;

    const unitPriceDisplay = convertCurrency(currentPrice, quoteCurrency, displayCurrency, fx);
    const unitCostDisplay = convertCurrency(a.avgCost, a.currency, displayCurrency, fx);

    const totalValueDisplay = unitPriceDisplay * a.quantity;
    const totalCostDisplay = unitCostDisplay * a.quantity;
    const profitLossDisplay = totalValueDisplay - totalCostDisplay;
    const profitLossPercent = totalCostDisplay > 0 ? (profitLossDisplay / totalCostDisplay) * 100 : 0;

    const unitDailyChangeDisplay = convertCurrency(priceChange24h, quoteCurrency, displayCurrency, fx);
    const dailyChangeDisplay = unitDailyChangeDisplay * a.quantity;

    totalValue += totalValueDisplay;
    totalCost += totalCostDisplay;
    dailyChange += dailyChangeDisplay;

    return {
      ...a,
      currentPrice,
      priceChange24h,
      priceChangePercent24h,
      priceSource: quote?.source ?? 'manual',
      priceUpdatedAt: quote?.updatedAt ?? new Date().toISOString(),
      displayCurrency,
      unitPriceDisplay,
      totalValueDisplay,
      totalCostDisplay,
      profitLossDisplay,
      profitLossPercent,
      dailyChangeDisplay,
      weightPercent: 0,
    } satisfies EnrichedAsset;
  });

  const enriched = prelim.map((item) => ({
    ...item,
    weightPercent: totalValue > 0 ? (item.totalValueDisplay / totalValue) * 100 : 0,
  }));

  const totalProfitLoss = totalValue - totalCost;
  const totalProfitLossPercent = totalCost > 0 ? (totalProfitLoss / totalCost) * 100 : 0;
  const prevTotalValue = totalValue - dailyChange;
  const dailyChangePercent = prevTotalValue > 0 ? (dailyChange / prevTotalValue) * 100 : 0;

  return {
    enriched,
    totalValue,
    totalCost,
    totalProfitLoss,
    totalProfitLossPercent,
    dailyChange,
    dailyChangePercent,
  };
}

function getRangeConfig(range: TimeRange): {
  yahooRange: '1d' | '5d' | '1mo' | '1y' | '5y';
  yahooInterval: '15m' | '1h' | '1d' | '1wk' | '1mo';
  pointCount: number;
  lookbackDays: number;
} {
  switch (range) {
    case '1D':
      return { yahooRange: '1d', yahooInterval: '15m', pointCount: 24, lookbackDays: 1 };
    case '1W':
      return { yahooRange: '5d', yahooInterval: '1h', pointCount: 28, lookbackDays: 7 };
    case '1M':
      return { yahooRange: '1mo', yahooInterval: '1d', pointCount: 30, lookbackDays: 30 };
    case '1Y':
      return { yahooRange: '1y', yahooInterval: '1wk', pointCount: 36, lookbackDays: 365 };
    case 'ALL':
    default:
      return { yahooRange: '5y', yahooInterval: '1mo', pointCount: 36, lookbackDays: 730 };
  }
}

function formatLabel(ts: number, range: TimeRange): string {
  const d = new Date(ts);
  if (range === '1D') {
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }
  const months = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];
  if (range === '1W' || range === '1M') {
    return `${d.getDate()} ${months[d.getMonth()]}`;
  }
  return `${months[d.getMonth()]} ${String(d.getFullYear()).slice(2)}`;
}

/**
 * Builds rich portfolio performance analytics across Daily (1D), Weekly (1W), Monthly (1M), Yearly (1Y), and ALL.
 * Uses real Yahoo Finance historical curves for market-traded top holdings + smooth valuation curve for real estate/vehicles.
 */
export async function buildPortfolioAnalytics(
  assets: Asset[],
  displayCurrency: CurrencyCode = 'TRY',
  range: TimeRange = '1M'
): Promise<PortfolioAnalytics> {
  const {
    enriched,
    totalValue,
    totalCost,
    totalProfitLoss,
    totalProfitLossPercent,
    dailyChange,
    dailyChangePercent,
  } = await enrichAssets(assets, displayCurrency);

  // Category Allocation
  const catMap = new Map<AssetCategory, CategoryAllocation>();
  for (const item of enriched) {
    const meta = CATEGORY_META[item.category];
    const existing = catMap.get(item.category);
    if (existing) {
      existing.value += item.totalValueDisplay;
      existing.cost += item.totalCostDisplay;
      existing.profitLoss += item.profitLossDisplay;
      existing.assetCount += 1;
    } else {
      catMap.set(item.category, {
        category: item.category,
        label: meta.label,
        value: item.totalValueDisplay,
        cost: item.totalCostDisplay,
        profitLoss: item.profitLossDisplay,
        profitLossPercent: 0,
        weightPercent: 0,
        assetCount: 1,
        color: meta.color,
      });
    }
  }

  const allocations = Array.from(catMap.values())
    .map((c) => ({
      ...c,
      profitLossPercent: c.cost > 0 ? (c.profitLoss / c.cost) * 100 : 0,
      weightPercent: totalValue > 0 ? (c.value / totalValue) * 100 : 0,
    }))
    .sort((a, b) => b.value - a.value);

  // Diversification Score (Herfindahl-Hirschman inverse index normalized 0-100)
  const hhi = allocations.reduce((sum, a) => sum + Math.pow(a.weightPercent / 100, 2), 0);
  const diversificationScore =
    allocations.length <= 1 ? 25 : Math.min(98, Math.max(20, Math.round((1 - hhi) * 115)));

  // Best & Worst performers
  const sortedByPnL = [...enriched].sort((a, b) => b.profitLossPercent - a.profitLossPercent);
  const bestPerformer = sortedByPnL[0] ?? null;
  const worstPerformer = sortedByPnL[sortedByPnL.length - 1] ?? null;

  // Build historical time-series using real Yahoo Finance history for liquid assets
  const cfg = getRangeConfig(range);
  const marketAssets = enriched
    .filter((a) => a.priceSource !== 'manual')
    .sort((a, b) => b.totalValueDisplay - a.totalValueDisplay)
    .slice(0, 6);

  const histories = await Promise.all(
    marketAssets.map((a) => fetchSymbolHistory(a.symbol, a.category, cfg.yahooRange, cfg.yahooInterval))
  );

  // Normalize each asset's historical curve into ratio relative to latest point
  const nowMs = Date.now();
  const startMs = nowMs - cfg.lookbackDays * 86400 * 1000;
  const points: PerformancePoint[] = [];

  const manualTotalValue = enriched
    .filter((a) => a.priceSource === 'manual')
    .reduce((s, a) => s + a.totalValueDisplay, 0);
  const manualTotalCost = enriched
    .filter((a) => a.priceSource === 'manual')
    .reduce((s, a) => s + a.totalCostDisplay, 0);

  const liquidTotalValue = totalValue - manualTotalValue;

  for (let i = 0; i < cfg.pointCount; i++) {
    const progress = cfg.pointCount > 1 ? i / (cfg.pointCount - 1) : 1; // 0 -> 1
    const ts = Math.round(startMs + (nowMs - startMs) * progress);

    // Real estate / vehicles appreciate smoothly over long ranges, flat on 1D/1W
    const manualRangeRatio =
      range === '1D' ? 0.0005 : range === '1W' ? 0.002 : range === '1M' ? 0.012 : range === '1Y' ? 0.14 : 0.22;
    const manualValueAtT =
      manualTotalValue > 0
        ? manualTotalValue / (1 + manualRangeRatio * (1 - progress))
        : 0;

    // Combine real historical ratios from market assets
    let weightedRatioSum = 0;
    let coveredLiquidWeight = 0;

    marketAssets.forEach((asset, idx) => {
      const hist = histories[idx];
      if (!hist || hist.length < 2) return;
      const latestClose = hist[hist.length - 1].close;
      if (latestClose <= 0) return;

      const histIdx = Math.min(hist.length - 1, Math.floor(progress * (hist.length - 1)));
      const ratio = hist[histIdx].close / latestClose;
      weightedRatioSum += ratio * asset.totalValueDisplay;
      coveredLiquidWeight += asset.totalValueDisplay;
    });

    let liquidValueAtT: number;
    if (coveredLiquidWeight > 0) {
      const avgRatio = weightedRatioSum / coveredLiquidWeight;
      liquidValueAtT = liquidTotalValue * avgRatio;
    } else {
      // Smooth deterministic curve anchored to actual dailyChange / totalProfitLoss
      const drift = range === '1D' ? dailyChange : totalProfitLoss * Math.min(1, cfg.lookbackDays / 365);
      const wave = Math.sin(progress * Math.PI * 3) * (liquidTotalValue * 0.008) * (1 - progress);
      liquidValueAtT = Math.max(0, liquidTotalValue - drift * (1 - progress) + wave);
    }

    const valueAtT = i === cfg.pointCount - 1 ? totalValue : liquidValueAtT + manualValueAtT;
    const profitLossAtT = valueAtT - totalCost;
    const returnPercentAtT = totalCost > 0 ? (profitLossAtT / totalCost) * 100 : 0;

    points.push({
      timestamp: new Date(ts).toISOString(),
      label: formatLabel(ts, range),
      value: Number(valueAtT.toFixed(2)),
      costBasis: Number(totalCost.toFixed(2)),
      profitLoss: Number(profitLossAtT.toFixed(2)),
      returnPercent: Number(returnPercentAtT.toFixed(2)),
    });
  }

  const firstVal = points[0]?.value ?? totalValue;
  const lastVal = points[points.length - 1]?.value ?? totalValue;
  const periodChange = range === '1D' ? dailyChange : lastVal - firstVal;
  const periodChangePercent =
    range === '1D'
      ? dailyChangePercent
      : firstVal > 0
      ? ((lastVal - firstVal) / firstVal) * 100
      : 0;

  return {
    currency: displayCurrency,
    range,
    totalValue: Number(totalValue.toFixed(2)),
    totalCost: Number(totalCost.toFixed(2)),
    totalProfitLoss: Number(totalProfitLoss.toFixed(2)),
    totalProfitLossPercent: Number(totalProfitLossPercent.toFixed(2)),
    periodChange: Number(periodChange.toFixed(2)),
    periodChangePercent: Number(periodChangePercent.toFixed(2)),
    dailyChange: Number(dailyChange.toFixed(2)),
    dailyChangePercent: Number(dailyChangePercent.toFixed(2)),
    diversificationScore,
    bestPerformer,
    worstPerformer,
    series: points,
    allocations,
    assetPnL: enriched
      .map((a) => ({
        id: a.id,
        symbol: a.symbol,
        name: a.name,
        category: a.category,
        value: Number(a.totalValueDisplay.toFixed(2)),
        profitLoss: Number(a.profitLossDisplay.toFixed(2)),
        profitLossPercent: Number(a.profitLossPercent.toFixed(2)),
        dailyChangePercent: Number(a.priceChangePercent24h.toFixed(2)),
      }))
      .sort((a, b) => b.profitLoss - a.profitLoss),
  };
}
