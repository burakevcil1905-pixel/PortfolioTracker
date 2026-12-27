import { WebSocketServer, WebSocket } from 'ws';
import type { Server as HttpServer } from 'http';
import { config } from '../config.js';
import { dbRepo } from '../db/database.js';
import { getBatchQuotes, getLiveFxRates } from './marketData.js';
import { telemetry } from './cache.js';
import { PriceAlert, PriceQuote } from '../types/index.js';

interface WsMessage {
  type: 'snapshot' | 'delta' | 'alert_triggered' | 'heartbeat';
  timestamp: string;
  quotes?: Record<string, PriceQuote>;
  fx?: { USD_TRY: number; EUR_TRY: number; GBP_TRY: number };
  alert?: PriceAlert;
}

class RealTimePriceEngine {
  private wss: WebSocketServer | null = null;
  private timer: NodeJS.Timeout | null = null;
  private lastBroadcastPrices = new Map<string, number>();
  private latestQuotes = new Map<string, PriceQuote>();
  private isTicking = false;

  attach(server: HttpServer) {
    this.wss = new WebSocketServer({ server, path: '/ws/prices' });

    this.wss.on('connection', async (ws) => {
      telemetry.activeWsClients = this.wss?.clients.size ?? 0;

      // Immediately push current cached snapshot to newly connected client
      try {
        const fx = await getLiveFxRates();
        const quotesObj: Record<string, PriceQuote> = {};
        for (const [k, v] of this.latestQuotes.entries()) {
          quotesObj[k] = v;
        }
        const msg: WsMessage = {
          type: 'snapshot',
          timestamp: new Date().toISOString(),
          quotes: quotesObj,
          fx: { USD_TRY: fx.USD_TRY, EUR_TRY: fx.EUR_TRY, GBP_TRY: fx.GBP_TRY },
        };
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify(msg));
        }
      } catch {
        // Ignore initial send error
      }

      ws.on('close', () => {
        telemetry.activeWsClients = this.wss?.clients.size ?? 0;
      });
    });

    // Warm up immediately & start background batched ticker loop
    void this.tick(true);
    this.timer = setInterval(() => {
      void this.tick(false);
    }, config.priceRefreshIntervalMs);
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
    if (this.wss) this.wss.close();
  }

  async tick(forceRefresh = false) {
    if (this.isTicking) return;
    this.isTicking = true;
    try {
      const assets = dbRepo.getAllAssets();
      const watchlist = dbRepo.getWatchlist();
      const alerts = dbRepo.getAlerts().filter((a) => a.active && !a.triggered);

      // Deduplicate all symbols across portfolio assets + watchlist + active alerts + major benchmarks
      const uniqueMap = new Map<
        string,
        { symbol: string; category: (typeof assets)[number]['category']; currency: (typeof assets)[number]['currency']; manualPrice?: number }
      >();

      for (const a of assets) {
        uniqueMap.set(a.symbol.toUpperCase(), {
          symbol: a.symbol.toUpperCase(),
          category: a.category,
          currency: a.currency,
          manualPrice: a.manualPrice,
        });
      }
      for (const w of watchlist) {
        const sym = w.symbol.toUpperCase();
        if (!uniqueMap.has(sym)) {
          uniqueMap.set(sym, { symbol: sym, category: w.category, currency: w.currency });
        }
      }
      for (const al of alerts) {
        const sym = al.symbol.toUpperCase();
        if (!uniqueMap.has(sym)) {
          uniqueMap.set(sym, { symbol: sym, category: 'stock', currency: al.currency });
        }
      }
      // Always track USD, EUR, XAU_GRAM for currency converter & header
      for (const core of [
        { symbol: 'USD', category: 'forex' as const, currency: 'TRY' as const },
        { symbol: 'EUR', category: 'forex' as const, currency: 'TRY' as const },
        { symbol: 'XAU_GRAM', category: 'gold_commodity' as const, currency: 'TRY' as const },
      ]) {
        if (!uniqueMap.has(core.symbol)) uniqueMap.set(core.symbol, core);
      }

      const quotes = await getBatchQuotes(Array.from(uniqueMap.values()), { forceRefresh });
      const fx = await getLiveFxRates();

      // Compute delta payload: ONLY include symbols whose price changed (or first broadcast)
      const delta: Record<string, PriceQuote> = {};
      for (const [sym, q] of quotes.entries()) {
        this.latestQuotes.set(sym, q);
        const prev = this.lastBroadcastPrices.get(sym);
        if (prev === undefined || Math.abs(prev - q.price) > 1e-6) {
          delta[sym] = q;
          this.lastBroadcastPrices.set(sym, q.price);
        }
      }

      // Evaluate live price alerts
      for (const alert of alerts) {
        const q = quotes.get(alert.symbol.toUpperCase());
        if (!q) continue;
        const hit =
          (alert.condition === 'above' && q.price >= alert.targetPrice) ||
          (alert.condition === 'below' && q.price <= alert.targetPrice);
        if (hit) {
          dbRepo.markAlertTriggered(alert.id);
          this.broadcast({
            type: 'alert_triggered',
            timestamp: new Date().toISOString(),
            alert: { ...alert, triggered: true, triggeredAt: new Date().toISOString() },
          });
        }
      }

      if (Object.keys(delta).length > 0) {
        telemetry.lastBroadcastAt = new Date().toISOString();
        this.broadcast({
          type: 'delta',
          timestamp: telemetry.lastBroadcastAt,
          quotes: delta,
          fx: { USD_TRY: fx.USD_TRY, EUR_TRY: fx.EUR_TRY, GBP_TRY: fx.GBP_TRY },
        });
      }
    } catch (err) {
      console.error('[PriceEngine] tick error:', err);
    } finally {
      this.isTicking = false;
    }
  }

  private broadcast(message: WsMessage) {
    if (!this.wss || this.wss.clients.size === 0) return;
    const payload = JSON.stringify(message);
    for (const client of this.wss.clients) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(payload);
      }
    }
  }
}

export const priceEngine = new RealTimePriceEngine();
