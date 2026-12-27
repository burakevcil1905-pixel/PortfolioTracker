import { PriceAlert, PriceQuote } from '../types';
import { WS_BASE_URL } from './api';

type QuoteBatchListener = (quotes: Record<string, PriceQuote>, fx?: { USD_TRY: number; EUR_TRY: number; GBP_TRY: number }) => void;
type StatusListener = (connected: boolean, lastSync: string | null) => void;
type AlertListener = (alert: PriceAlert) => void;

/**
 * Authenticated WebSocket real-time delta price stream client with:
 * - JWT token authentication on handshake
 * - Automatic exponential backoff reconnection
 * - 500ms micro-batch tick coalescing
 */
class RealtimePriceClient {
  private ws: WebSocket | null = null;
  private accessToken: string | null = null;
  private reconnectAttempts = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private flushTimer: ReturnType<typeof setTimeout> | null = null;
  private pendingBatch: Record<string, PriceQuote> = {};
  private latestFx?: { USD_TRY: number; EUR_TRY: number; GBP_TRY: number };

  private quoteListeners = new Set<QuoteBatchListener>();
  private statusListeners = new Set<StatusListener>();
  private alertListeners = new Set<AlertListener>();

  private connected = false;
  private lastSync: string | null = null;
  private started = false;

  start(accessToken: string) {
    this.accessToken = accessToken;
    if (this.started) {
      this.reconnectWithNewToken();
      return;
    }
    this.started = true;
    this.connect();
  }

  updateToken(accessToken: string) {
    this.accessToken = accessToken;
    if (this.started && !this.connected) {
      this.reconnectWithNewToken();
    }
  }

  stop() {
    this.started = false;
    this.accessToken = null;
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    if (this.flushTimer) clearTimeout(this.flushTimer);
    this.pendingBatch = {};
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
    this.setStatus(false);
  }

  private reconnectWithNewToken() {
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    if (this.ws) {
      this.ws.onclose = null;
      this.ws.close();
      this.ws = null;
    }
    this.reconnectAttempts = 0;
    this.connect();
  }

  subscribeQuotes(listener: QuoteBatchListener): () => void {
    this.quoteListeners.add(listener);
    return () => this.quoteListeners.delete(listener);
  }

  subscribeStatus(listener: StatusListener): () => void {
    this.statusListeners.add(listener);
    listener(this.connected, this.lastSync);
    return () => this.statusListeners.delete(listener);
  }

  subscribeAlerts(listener: AlertListener): () => void {
    this.alertListeners.add(listener);
    return () => this.alertListeners.delete(listener);
  }

  private setStatus(connected: boolean, syncTime?: string) {
    this.connected = connected;
    if (syncTime) this.lastSync = syncTime;
    for (const l of this.statusListeners) l(this.connected, this.lastSync);
  }

  private connect() {
    if (!this.started || !this.accessToken) return;
    try {
      const url = `${WS_BASE_URL}?token=${encodeURIComponent(this.accessToken)}`;
      this.ws = new WebSocket(url);

      this.ws.onopen = () => {
        this.reconnectAttempts = 0;
        this.setStatus(true, new Date().toISOString());
      };

      this.ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(String(event.data));
          if (msg.type === 'alert_triggered' && msg.alert) {
            for (const l of this.alertListeners) l(msg.alert);
            return;
          }
          if ((msg.type === 'snapshot' || msg.type === 'delta') && msg.quotes) {
            this.lastSync = msg.timestamp || new Date().toISOString();
            this.setStatus(true, this.lastSync ?? undefined);
            if (msg.fx) this.latestFx = msg.fx;
            Object.assign(this.pendingBatch, msg.quotes);
            this.scheduleFlush();
          }
        } catch {
          // Ignore malformed frame
        }
      };

      this.ws.onerror = () => {
        this.setStatus(false);
      };

      this.ws.onclose = (ev) => {
        this.setStatus(false);
        if (ev.code === 4401) {
          // Do not spin-loop on unauthorized token
          return;
        }
        this.scheduleReconnect();
      };
    } catch {
      this.setStatus(false);
      this.scheduleReconnect();
    }
  }

  private scheduleFlush() {
    if (this.flushTimer) return;
    this.flushTimer = setTimeout(() => {
      this.flushTimer = null;
      const batch = this.pendingBatch;
      this.pendingBatch = {};
      if (Object.keys(batch).length > 0) {
        for (const l of this.quoteListeners) l(batch, this.latestFx);
      }
    }, 500);
  }

  private scheduleReconnect() {
    if (!this.started || !this.accessToken) return;
    const delay = Math.min(15000, 1500 * Math.pow(1.6, this.reconnectAttempts));
    this.reconnectAttempts++;
    this.reconnectTimer = setTimeout(() => this.connect(), delay);
  }
}

export const realtimeClient = new RealtimePriceClient();
