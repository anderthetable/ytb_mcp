import { AppError, ERROR_CODES } from "../utils/errors.js";

function defaultClientKey(req) {
  const forwarded = req.get("x-forwarded-for");
  if (forwarded) {
    const firstIp = forwarded.split(",")[0]?.trim();
    if (firstIp) {
      return firstIp;
    }
  }
  return req.ip || req.socket?.remoteAddress || "unknown";
}

/**
 * Creates an in-memory per-client rate limit + concurrency middleware.
 * Note: Counters are local to the current Node.js instance. In multi-instance
 * serverless environments (such as Vercel under high concurrency), distributed
 * rate limiting (e.g. Redis/Upstash) is required for strict global enforcement.
 *
 * @param {{
 *   windowMs?: number,
 *   maxRequests?: number,
 *   maxConcurrent?: number,
 *   keyGenerator?: (req: import("express").Request) => string,
 *   now?: () => number
 * }} [options={}]
 */
export function createRateLimitMiddleware(options = {}) {
  const {
    windowMs = 60000,
    maxRequests = 60,
    maxConcurrent = 10,
    keyGenerator = defaultClientKey,
    now = Date.now
  } = options;

  const buckets = new Map();
  let activeRequests = 0;

  function pruneIfNeeded(currentTime) {
    if (buckets.size < 1000) {
      return;
    }
    for (const [key, bucket] of buckets.entries()) {
      if (bucket.resetAt <= currentTime) {
        buckets.delete(key);
      }
    }
  }

  return function rateLimitMiddleware(req, res, next) {
    const currentTime = now();
    pruneIfNeeded(currentTime);

    if (activeRequests >= maxConcurrent) {
      res.set("Retry-After", "1");
      const err = new AppError(
        ERROR_CODES.RATE_LIMITED,
        "Server concurrency limit reached, please retry shortly",
        { statusCode: 429 }
      );
      return res.status(err.statusCode).json(err.toJSON());
    }

    const clientKey = keyGenerator(req);
    let bucket = buckets.get(clientKey);
    if (!bucket || bucket.resetAt <= currentTime) {
      bucket = { count: 0, resetAt: currentTime + windowMs };
      buckets.set(clientKey, bucket);
    }

    bucket.count += 1;
    const remaining = Math.max(0, maxRequests - bucket.count);
    const resetSeconds = Math.max(1, Math.ceil((bucket.resetAt - currentTime) / 1000));

    res.set("RateLimit-Limit", String(maxRequests));
    res.set("RateLimit-Remaining", String(remaining));
    res.set("RateLimit-Reset", String(resetSeconds));

    if (bucket.count > maxRequests) {
      res.set("Retry-After", String(resetSeconds));
      const err = new AppError(
        ERROR_CODES.RATE_LIMITED,
        "Too many requests, rate limit exceeded",
        { statusCode: 429 }
      );
      return res.status(err.statusCode).json(err.toJSON());
    }

    activeRequests += 1;
    let released = false;
    const release = () => {
      if (!released) {
        released = true;
        activeRequests = Math.max(0, activeRequests - 1);
      }
    };

    res.on("finish", release);
    res.on("close", release);

    return next();
  };
}
