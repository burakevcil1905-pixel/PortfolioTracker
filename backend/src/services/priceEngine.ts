import { WebSocketServer, WebSocket } from 'ws';
import type { Server as HttpServer, IncomingMessage } from 'http';
import { config } from '../config.js';
import { dbRepo } from '../db/database.js';
import { getBatchQuotes, getLiveFxRates } from './marketData.js';
import { telemetry } from './cache.js';
import { verifyAccessToken } from '../security/crypto.js';
import { PriceAlert, PriceQuote } from '../types/index.js';

interface WsMessage {
  type: 'snapshot' | 'delta' | 'alert_triggered' | 'heartbeat';
  timestamp: string;
  quotes?: Record<string, PriceQuote>;
  fx?: { USD_TRY: number; EUR_TRY: number; GBP_TRY: number };
  alert?: PriceAlert;
}

interface AuthenticatedSocket extends WebSocket {
  userId?: string;
}

class RealTimePriceEngine {
  private wss: WebSocketServer | null = null;
  private timer: NodeJS.Timeout | null = null;
  private lastBroadcastPrices = new Map<string, number>();
  private latestQuotes = new Map<string, PriceQuote>();
  private isTicking = false;

  attach(server: HttpServer) {
    this.wss = new WebSocketServer({ server, path: '/ws/prices' });

    this.wss.on('connection', async (ws: AuthenticatedSocket, req: IncomingMessage) => {
      // Strictly authenticate WebSocket connection using verified JWT access token
      const token = this.extractWsToken(req);
      const payload = token ? verifyAccessToken(token) : null;
      if (!payload) {
        ws.close(4401, 'Unauthorized');
        return;
      }

      ws.userId = payload.sub;
      telemetry.activeWsClients = this.wss?.clients.size ?? 0;

      // Immediately push current cached public market snapshot to authenticated client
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

  private extractWsToken(req: IncomingMessage): string | null {
    try {
      const url = new URL(req.url || '/', 'http://localhost');
      const fromQuery = url.searchParams.get('token');
      if (fromQuery) return fromQuery;
      const auth = req.headers.authorization;
      if (auth?.startsWith('Bearer ')) return auth.slice(7).trim();
      return null;
    } catch {
      return null;
    }
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
    if (this.wss) this.wss.close();
  }

  async tick(forceRefresh = false) {
    if (this.isTicking) return;
    this.isTicking = true;
    try {
      const distinctSymbols = dbRepo.getDistinctSymbolsForEngine();
      const alerts = dbRepo.getActiveAlertsForEngine();

      const uniqueMap = new Map<
        string,
        { symbol: string; category: (typeof distinctSymbols)[number]['category']; currency: (typeof distinctSymbols)[number]['currency'] }
      >();

      for (const s of distinctSymbols) {
        uniqueMap.set(s.symbol.toUpperCase(), {
          symbol: s.symbol.toUpperCase(),
          category: s.category,
          currency: s.currency,
        });
      }
      for (const al of alerts) {
        const sym = al.symbol.toUpperCase();
        if (!uniqueMap.has(sym)) {
          uniqueMap.set(sym, { symbol: sym, category: 'stock', currency: al.currency });
        }
      }
      // Core public market benchmarks
      for (const core of [
        { symbol: 'USD', category: 'forex' as const, currency: 'TRY' as const },
        { symbol: 'EUR', category: 'forex' as const, currency: 'TRY' as const },
        { symbol: 'XAU_GRAM', category: 'gold_commodity' as const, currency: 'TRY' as const },
        { symbol: 'BTC', category: 'crypto' as const, currency: 'USD' as const },
      ]) {
        if (!uniqueMap.has(core.symbol)) uniqueMap.set(core.symbol, core);
      }

      const quotes = await getBatchQuotes(Array.from(uniqueMap.values()), { forceRefresh });
      const fx = await getLiveFxRates();

      const delta: Record<string, PriceQuote> = {};
      for (const [sym, q] of quotes.entries()) {
        this.latestQuotes.set(sym, q);
        const prev = this.lastBroadcastPrices.get(sym);
        if (prev === undefined || Math.abs(prev - q.price) > 1e-6) {
          delta[sym] = q;
          this.lastBroadcastPrices.set(sym, q.price);
        }
      }

      // Evaluate live price alerts — route triggered alert EXCLUSIVELY to its owner's WebSocket(s)!
      for (const alert of alerts) {
        const q = quotes.get(alert.symbol.toUpperCase());
        if (!q) continue;
        const hit =
          (alert.condition === 'above' && q.price >= alert.targetPrice) ||
          (alert.condition === 'below' && q.price <= alert.targetPrice);
        if (hit) {
          dbRepo.markAlertTriggeredByEngine(alert.id);
          const { userId, ...publicAlert } = alert;
          this.sendToUser(userId, {
            type: 'alert_triggered',
            timestamp: new Date().toISOString(),
            alert: { ...publicAlert, triggered: true, triggeredAt: new Date().toISOString() },
          });
        }
      }

      if (Object.keys(delta).length > 0) {
        telemetry.lastBroadcastAt = new Date().toISOString();
        this.broadcastPublicMarket({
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

  private broadcastPublicMarket(message: WsMessage) {
    if (!this.wss || this.wss.clients.size === 0) return;
    const payload = JSON.stringify(message);
    for (const client of this.wss.clients as Set<AuthenticatedSocket>) {
      if (client.readyState === WebSocket.OPEN && client.userId) {
        client.send(payload);
      }
    }
  }

  private sendToUser(targetUserId: string, message: WsMessage) {
    if (!this.wss || this.wss.clients.size === 0) return;
    const payload = JSON.stringify(message);
    for (const client of this.wss.clients as Set<AuthenticatedSocket>) {
      if (client.readyState === WebSocket.OPEN && client.userId === targetUserId) {
        client.send(payload);
      }
    }
  }
}

export const priceEngine = new RealTimePriceEngine();
