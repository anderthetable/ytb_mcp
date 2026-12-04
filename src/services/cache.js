function canonicalize(value) {
  if (value === null || value === undefined) {
    return null;
  }
  if (Array.isArray(value)) {
    return value.map(canonicalize);
  }
  if (typeof value === "object") {
    const sorted = {};
    for (const key of Object.keys(value).sort()) {
      if (value[key] !== undefined) {
        sorted[key] = canonicalize(value[key]);
      }
    }
    return sorted;
  }
  return value;
}

/**
 * Produces a deterministic cache key from a namespace and parameter payload.
 *
 * @param {string} namespace
 * @param {unknown} params
 * @returns {string}
 */
export function buildCacheKey(namespace, params) {
  return `${namespace}:${JSON.stringify(canonicalize(params))}`;
}

/**
 * Creates a pluggable in-memory LRU+TTL cache with in-flight request deduplication.
 * Note: In-memory cache does not persist across serverless cold starts or instances;
 * the async-friendly interface allows swapping in a distributed store (e.g. Redis).
 *
 * @param {{ maxEntries?: number, defaultTtlMs?: number, now?: () => number, enabled?: boolean }} [options={}]
 */
export function createMemoryCache(options = {}) {
  const {
    maxEntries = 500,
    defaultTtlMs = 300000,
    now = Date.now,
    enabled = true
  } = options;

  const store = new Map();
  const inflight = new Map();
  const stats = {
    hits: 0,
    misses: 0,
    evictions: 0,
    deduped: 0
  };

  function get(key) {
    if (!enabled) {
      stats.misses += 1;
      return undefined;
    }

    const entry = store.get(key);
    if (!entry) {
      stats.misses += 1;
      return undefined;
    }

    if (entry.expiresAt <= now()) {
      store.delete(key);
      stats.misses += 1;
      return undefined;
    }

    // Refresh LRU order
    store.delete(key);
    store.set(key, entry);
    stats.hits += 1;
    return entry.value;
  }

  function set(key, value, ttlMs = defaultTtlMs) {
    if (!enabled || ttlMs <= 0) {
      return;
    }

    if (store.has(key)) {
      store.delete(key);
    } else if (store.size >= maxEntries) {
      const oldestKey = store.keys().next().value;
      if (oldestKey !== undefined) {
        store.delete(oldestKey);
        stats.evictions += 1;
      }
    }

    store.set(key, {
      value,
      expiresAt: now() + ttlMs
    });
  }

  function del(key) {
    return store.delete(key);
  }

  function clear() {
    store.clear();
    inflight.clear();
  }

  /**
   * Returns a cached value or deduplicates concurrent fetches for the same key.
   *
   * @template T
   * @param {string} key
   * @param {number} ttlMs
   * @param {() => Promise<T>} factory
   * @returns {Promise<{ value: T, cacheHit: boolean }>}
   */
  async function getOrSet(key, ttlMs, factory) {
    const cached = get(key);
    if (cached !== undefined) {
      return { value: cached, cacheHit: true };
    }

    if (inflight.has(key)) {
      stats.deduped += 1;
      const value = await inflight.get(key);
      return { value, cacheHit: true };
    }

    const promise = (async () => {
      const value = await factory();
      set(key, value, ttlMs);
      return value;
    })();

    inflight.set(key, promise);
    try {
      const value = await promise;
      return { value, cacheHit: false };
    } finally {
      inflight.delete(key);
    }
  }

  return {
    get,
    set,
    delete: del,
    clear,
    getOrSet,
    getStats() {
      return {
        ...stats,
        size: store.size,
        maxEntries,
        enabled,
        scope: "in-memory-instance"
      };
    }
  };
}
