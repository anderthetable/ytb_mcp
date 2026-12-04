import { AsyncLocalStorage } from "node:async_hooks";
import { AppError, ERROR_CODES } from "../utils/errors.js";

/**
 * Official YouTube Data API v3 read operation quota estimates (units per call).
 * Note: These are server-side estimates; authoritative quota usage is reported
 * exclusively in Google Cloud Console.
 */
export const YOUTUBE_QUOTA_COSTS = Object.freeze({
  "search.list": 100,
  "videos.list": 1,
  "channels.list": 1,
  "playlistItems.list": 1,
  "playlists.list": 1,
  "commentThreads.list": 1,
  "comments.list": 1
});

const executionStorage = new AsyncLocalStorage();

export function getEndpointQuotaCost(endpoint) {
  return YOUTUBE_QUOTA_COSTS[endpoint] ?? 1;
}

/**
 * Runs a function inside a request/tool-scoped execution & quota budget context.
 *
 * @template T
 * @param {{
 *   requestId: string,
 *   toolName: string,
 *   maxRequests?: number,
 *   maxQuota?: number
 * }} options
 * @param {(ctx: ReturnType<typeof createExecutionMetrics>) => Promise<T>} fn
 * @returns {Promise<T>}
 */
export function runWithExecutionContext(options, fn) {
  const ctx = createExecutionMetrics(options);
  return executionStorage.run(ctx, () => fn(ctx));
}

export function getExecutionContext() {
  return executionStorage.getStore() ?? null;
}

export function createExecutionMetrics({
  requestId,
  toolName,
  maxRequests = Infinity,
  maxQuota = Infinity
}) {
  return {
    requestId,
    toolName,
    maxRequests,
    maxQuota,
    youtubeCalls: 0,
    estimatedQuota: 0,
    cacheHits: 0,
    cacheMisses: 0,
    errors: 0,
    endpoints: [],
    assertBudget(endpoint) {
      const cost = getEndpointQuotaCost(endpoint);
      if (this.youtubeCalls + 1 > this.maxRequests) {
        throw new AppError(
          ERROR_CODES.RATE_LIMITED,
          `Operation exceeded per-invocation YouTube API request budget (${this.maxRequests})`,
          { details: { maxRequests: this.maxRequests, endpoint } }
        );
      }
      if (this.estimatedQuota + cost > this.maxQuota) {
        throw new AppError(
          ERROR_CODES.RATE_LIMITED,
          `Operation exceeded per-invocation estimated quota budget (${this.maxQuota} units)`,
          { details: { maxQuota: this.maxQuota, estimatedQuota: this.estimatedQuota, endpoint, cost } }
        );
      }
    },
    recordCacheHit(endpoint) {
      this.cacheHits += 1;
      this.endpoints.push({ endpoint, cacheHit: true, estimatedUnits: 0, durationMs: 0 });
    },
    recordCall({ endpoint, durationMs, errorCode = null }) {
      const cost = getEndpointQuotaCost(endpoint);
      this.cacheMisses += 1;
      this.youtubeCalls += 1;
      this.estimatedQuota += cost;
      if (errorCode) {
        this.errors += 1;
      }
      this.endpoints.push({
        endpoint,
        cacheHit: false,
        estimatedUnits: cost,
        durationMs,
        ...(errorCode ? { errorCode } : {})
      });
    },
    getSummary() {
      return {
        requestId: this.requestId,
        toolName: this.toolName,
        youtubeCalls: this.youtubeCalls,
        estimatedQuota: this.estimatedQuota,
        quotaSource: "estimated",
        cacheHits: this.cacheHits,
        cacheMisses: this.cacheMisses,
        errors: this.errors
      };
    }
  };
}

/**
 * Tracks cumulative estimated quota and call metrics across the service lifetime.
 */
export function createQuotaTracker() {
  const byEndpoint = {};
  let totalCalls = 0;
  let totalEstimatedQuota = 0;
  let totalCacheHits = 0;
  let totalCacheMisses = 0;
  let totalErrors = 0;

  function ensureEndpoint(endpoint) {
    if (!byEndpoint[endpoint]) {
      byEndpoint[endpoint] = {
        calls: 0,
        estimatedQuota: 0,
        cacheHits: 0,
        cacheMisses: 0,
        errors: 0,
        totalDurationMs: 0
      };
    }
    return byEndpoint[endpoint];
  }

  return {
    assertBudget(endpoint) {
      const ctx = getExecutionContext();
      if (ctx) {
        ctx.assertBudget(endpoint);
      }
    },
    recordCacheHit(endpoint) {
      totalCacheHits += 1;
      ensureEndpoint(endpoint).cacheHits += 1;
      const ctx = getExecutionContext();
      if (ctx) {
        ctx.recordCacheHit(endpoint);
      }
    },
    recordCall({ endpoint, durationMs, errorCode = null }) {
      const cost = getEndpointQuotaCost(endpoint);
      totalCalls += 1;
      totalCacheMisses += 1;
      totalEstimatedQuota += cost;
      if (errorCode) {
        totalErrors += 1;
      }

      const bucket = ensureEndpoint(endpoint);
      bucket.calls += 1;
      bucket.cacheMisses += 1;
      bucket.estimatedQuota += cost;
      bucket.totalDurationMs += durationMs;
      if (errorCode) {
        bucket.errors += 1;
      }

      const ctx = getExecutionContext();
      if (ctx) {
        ctx.recordCall({ endpoint, durationMs, errorCode });
      }
    },
    getStats() {
      return {
        quotaSource: "server_estimate_not_google_reported",
        totalCalls,
        totalEstimatedQuota,
        totalCacheHits,
        totalCacheMisses,
        totalErrors,
        byEndpoint: structuredClone(byEndpoint)
      };
    }
  };
}
