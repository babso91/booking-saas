export type RateLimitResult = {
  allowed: boolean;
  retryAfterSeconds: number;
};

/**
 * Bounded in-memory sliding-window rate limiter keyed by trusted client IP.
 * Protects upstream free proxies (e.g. French BAN API, 50 req/s/IP) from
 * burst abuse without holding unbounded keys in memory.
 */
export function createIpRateLimiter(options: {
  maxRequests: number;
  windowMs: number;
  maxTrackedKeys?: number;
}) {
  const { maxRequests, windowMs, maxTrackedKeys = 5000 } = options;
  const buckets = new Map<string, number[]>();

  function prune(now: number) {
    if (buckets.size <= maxTrackedKeys) return;
    const cutoff = now - windowMs;
    for (const [key, timestamps] of buckets) {
      const recent = timestamps.filter((t) => t > cutoff);
      if (recent.length === 0) {
        buckets.delete(key);
      } else {
        buckets.set(key, recent);
      }
      if (buckets.size <= maxTrackedKeys) break;
    }
    // If still over cap after pruning expired entries, evict oldest insertion.
    while (buckets.size > maxTrackedKeys) {
      const firstKey = buckets.keys().next().value;
      if (firstKey === undefined) break;
      buckets.delete(firstKey);
    }
  }

  return {
    check(key: string, now = Date.now()): RateLimitResult {
      const cutoff = now - windowMs;
      const existing = buckets.get(key) ?? [];
      const recent = existing.filter((t) => t > cutoff);

      if (recent.length >= maxRequests) {
        buckets.set(key, recent);
        const oldest = recent[0] ?? now;
        const retryAfterMs = Math.max(1000, oldest + windowMs - now);
        return {
          allowed: false,
          retryAfterSeconds: Math.ceil(retryAfterMs / 1000),
        };
      }

      recent.push(now);
      buckets.set(key, recent);
      prune(now);
      return { allowed: true, retryAfterSeconds: 0 };
    },
    reset() {
      buckets.clear();
    },
  };
}
