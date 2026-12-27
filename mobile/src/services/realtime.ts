import { PriceAlert, PriceQuote } from '../types';
import { WS_BASE_URL } from './api';

type QuoteBatchListener = (quotes: Record<string, PriceQuote>, fx?: { USD_TRY: number; EUR_TRY: number; GBP_TRY: number }) => void;
type StatusListener = (connected: boolean, lastSync: string | null) => void;
type AlertListener = (alert: PriceAlert) => void;

/**
 * WebSocket real-time delta price stream client with:
 * - Automatic exponential backoff reconnection
 * - 500ms micro-batch tick coalescing so high-frequency ticks never cause React re-render storms
 */
class RealtimePriceClient {
  private ws: WebSocket | null = null;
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

  start() {
    if (this.started) return;
    this.started = true;
    this.connect();
  }

  stop() {
    this.started = false;
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    if (this.flushTimer) clearTimeout(this.flushTimer);
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
    this.setStatus(false);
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
    if (!this.started) return;
    try {
      this.ws = new WebSocket(WS_BASE_URL);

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

      this.ws.onclose = () => {
        this.setStatus(false);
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
    if (!this.started) return;
    const delay = Math.min(15000, 1500 * Math.pow(1.6, this.reconnectAttempts));
    this.reconnectAttempts++;
    this.reconnectTimer = setTimeout(() => this.connect(), delay);
  }
}

export const realtimeClient = new RealtimePriceClient();
