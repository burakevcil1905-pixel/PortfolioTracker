import { TelemetryStats } from '../types/index.js';

interface CacheEntry<T> {
  value: T;
  freshUntil: number;
  staleUntil: number;
  updatedAt: number;
}

/**
 * Multi-tier LRU + TTL Cache with:
 * - Stale-While-Revalidate (SWR): serves stale data immediately while triggering background refresh
 * - Single-Flight Request Coalescing: deduplicates concurrent requests for the same key
 * - Live Telemetry: tracks hit rates, batch latency, and coalesced requests
 */
export class SwrCache<T> {
  private store = new Map<string, CacheEntry<T>>();
  private inflight = new Map<string, Promise<T>>();
  private maxEntries: number;

  public hits = 0;
  public misses = 0;
  public staleServed = 0;
  public coalescedRequests = 0;

  constructor(maxEntries = 1000) {
    this.maxEntries = maxEntries;
  }

  get(key: string): { value: T; isFresh: boolean } | null {
    const entry = this.store.get(key);
    if (!entry) return null;

    const now = Date.now();
    if (now > entry.staleUntil) {
      this.store.delete(key);
      return null;
    }

    // Refresh LRU order
    this.store.delete(key);
    this.store.set(key, entry);

    const isFresh = now <= entry.freshUntil;
    if (isFresh) {
      this.hits++;
    } else {
      this.staleServed++;
    }
    return { value: entry.value, isFresh };
  }

  set(key: string, value: T, freshTtlMs: number, staleTtlMs: number): void {
    if (this.store.size >= this.maxEntries) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey !== undefined) this.store.delete(oldestKey);
    }
    const now = Date.now();
    this.store.set(key, {
      value,
      freshUntil: now + freshTtlMs,
      staleUntil: now + Math.max(freshTtlMs, staleTtlMs),
      updatedAt: now,
    });
  }

  async getOrFetch(
    key: string,
    fetcher: () => Promise<T>,
    freshTtlMs: number,
    staleTtlMs: number
  ): Promise<T> {
    const cached = this.get(key);
    if (cached?.isFresh) {
      return cached.value;
    }

    // Stale-while-revalidate: return stale immediately & refresh in background
    if (cached && !cached.isFresh) {
      if (!this.inflight.has(key)) {
        const bgPromise = fetcher()
          .then((fresh) => {
            this.set(key, fresh, freshTtlMs, staleTtlMs);
            return fresh;
          })
          .catch(() => cached.value)
          .finally(() => {
            this.inflight.delete(key);
          });
        this.inflight.set(key, bgPromise);
      } else {
        this.coalescedRequests++;
      }
      return cached.value;
    }

    // Single-flight deduplication for cache misses
    const existingInflight = this.inflight.get(key);
    if (existingInflight) {
      this.coalescedRequests++;
      return existingInflight;
    }

    this.misses++;
    const promise = fetcher()
      .then((fresh) => {
        this.set(key, fresh, freshTtlMs, staleTtlMs);
        return fresh;
      })
      .finally(() => {
        this.inflight.delete(key);
      });

    this.inflight.set(key, promise);
    return promise;
  }

  size(): number {
    return this.store.size;
  }

  entries(): Array<[string, T]> {
    const out: Array<[string, T]> = [];
    const now = Date.now();
    for (const [k, v] of this.store.entries()) {
      if (now <= v.staleUntil) {
        out.push([k, v.value]);
      }
    }
    return out;
  }
}

class TelemetryTracker {
  private startTime = Date.now();
  public batchCallsExecuted = 0;
  private totalBatchLatencyMs = 0;
  public activeWsClients = 0;
  public lastBroadcastAt: string | null = null;

  recordBatch(latencyMs: number) {
    this.batchCallsExecuted++;
    this.totalBatchLatencyMs += latencyMs;
  }

  getSnapshot(priceCache: SwrCache<unknown>): TelemetryStats {
    const totalLookups = priceCache.hits + priceCache.misses + priceCache.staleServed;
    return {
      cacheHits: priceCache.hits,
      cacheMisses: priceCache.misses,
      cacheHitRate: totalLookups > 0 ? Number((((priceCache.hits + priceCache.staleServed) / totalLookups) * 100).toFixed(1)) : 100,
      staleServed: priceCache.staleServed,
      coalescedRequests: priceCache.coalescedRequests,
      batchCallsExecuted: this.batchCallsExecuted,
      avgBatchLatencyMs:
        this.batchCallsExecuted > 0
          ? Math.round(this.totalBatchLatencyMs / this.batchCallsExecuted)
          : 0,
      activeWsClients: this.activeWsClients,
      cachedSymbolsCount: priceCache.size(),
      lastBroadcastAt: this.lastBroadcastAt,
      uptimeSeconds: Math.floor((Date.now() - this.startTime) / 1000),
    };
  }
}

export const telemetry = new TelemetryTracker();
