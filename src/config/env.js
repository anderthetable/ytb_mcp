import { z } from "zod";
import { AppError, ERROR_CODES } from "../utils/errors.js";

const emptyToUndefined = val => (typeof val === "string" && val.trim() === "" ? undefined : val);

const optionalCoercedInt = (min, max, defaultValue) =>
  z.preprocess(emptyToUndefined, z.coerce.number().int().min(min).max(max).default(defaultValue));

const booleanish = z
  .union([z.boolean(), z.string()])
  .transform(val => {
    if (typeof val === "boolean") return val;
    const normalized = val.trim().toLowerCase();
    if (normalized === "true" || normalized === "1" || normalized === "yes") return true;
    if (normalized === "false" || normalized === "0" || normalized === "no" || normalized === "") return false;
    return Boolean(val);
  });

const envSchema = z.object({
  PORT: optionalCoercedInt(1, 65535, 3000),
  NODE_ENV: z.preprocess(emptyToUndefined, z.string().trim().min(1).default("development")),
  YOUTUBE_API_KEY: z.string().trim().optional(),
  YOUTUBE_TIMEOUT_MS: optionalCoercedInt(1000, 60000, 10000),
  YOUTUBE_MAX_RETRIES: optionalCoercedInt(0, 5, 2),
  YOUTUBE_RETRY_BASE_DELAY_MS: optionalCoercedInt(50, 5000, 300),
  MCP_AUTH_TOKEN: z.string().trim().optional(),
  RATE_LIMIT_WINDOW_MS: optionalCoercedInt(1000, 3600000, 60000),
  RATE_LIMIT_MAX_REQUESTS: optionalCoercedInt(1, 10000, 60),
  MAX_CONCURRENT_REQUESTS: optionalCoercedInt(1, 1000, 10),
  MAX_RESULTS_PER_CALL: optionalCoercedInt(1, 100, 50),
  MAX_PAGES_PER_OPERATION: optionalCoercedInt(1, 20, 5),
  MAX_YT_REQUESTS_PER_CALL: optionalCoercedInt(1, 100, 15),
  MAX_QUOTA_PER_CALL: optionalCoercedInt(1, 10000, 500),
  CACHE_ENABLED: z.preprocess(emptyToUndefined, booleanish.default(true)),
  CACHE_MAX_ENTRIES: optionalCoercedInt(1, 50000, 500),
  CACHE_TTL_SEARCH_MS: optionalCoercedInt(0, 86400000, 300000),
  CACHE_TTL_VIDEO_MS: optionalCoercedInt(0, 86400000, 600000),
  CACHE_TTL_CHANNEL_MS: optionalCoercedInt(0, 86400000, 1800000),
  CACHE_TTL_PLAYLIST_MS: optionalCoercedInt(0, 86400000, 900000),
  CACHE_TTL_COMMENTS_MS: optionalCoercedInt(0, 86400000, 300000),
  LOG_LEVEL: z.preprocess(
    emptyToUndefined,
    z.enum(["debug", "info", "warn", "error", "silent"]).optional()
  ),
  VERCEL: z.string().optional()
});

/**
 * Loads and validates runtime configuration from environment variables.
 *
 * @param {Record<string, string | undefined>} [env=process.env]
 * @param {{ allowMissingApiKey?: boolean }} [options={}]
 */
export function loadConfig(env = process.env, options = {}) {
  const { allowMissingApiKey = false } = options;

  const parsed = envSchema.safeParse(env);
  if (!parsed.success) {
    const issues = parsed.error.issues.map(issue => `${issue.path.join(".") || "env"}: ${issue.message}`);
    throw new AppError(ERROR_CODES.INTERNAL_ERROR, "Invalid environment configuration", {
      details: { issues }
    });
  }

  const data = parsed.data;
  const apiKey = data.YOUTUBE_API_KEY && data.YOUTUBE_API_KEY.length > 0 ? data.YOUTUBE_API_KEY : undefined;
  const mcpAuthToken = data.MCP_AUTH_TOKEN && data.MCP_AUTH_TOKEN.length > 0 ? data.MCP_AUTH_TOKEN : undefined;

  if (!allowMissingApiKey && !apiKey) {
    throw new AppError(
      ERROR_CODES.INTERNAL_ERROR,
      "Missing required environment variable: YOUTUBE_API_KEY"
    );
  }

  const logLevel = data.LOG_LEVEL ?? (data.NODE_ENV === "test" ? "silent" : "info");

  return Object.freeze({
    port: data.PORT,
    nodeEnv: data.NODE_ENV,
    youtubeApiKey: apiKey,
    youtubeTimeoutMs: data.YOUTUBE_TIMEOUT_MS,
    youtubeMaxRetries: data.YOUTUBE_MAX_RETRIES,
    youtubeRetryBaseDelayMs: data.YOUTUBE_RETRY_BASE_DELAY_MS,
    mcpAuthToken,
    rateLimit: Object.freeze({
      windowMs: data.RATE_LIMIT_WINDOW_MS,
      maxRequests: data.RATE_LIMIT_MAX_REQUESTS,
      maxConcurrent: data.MAX_CONCURRENT_REQUESTS
    }),
    limits: Object.freeze({
      maxResultsPerCall: data.MAX_RESULTS_PER_CALL,
      maxPagesPerOperation: data.MAX_PAGES_PER_OPERATION,
      maxYtRequestsPerCall: data.MAX_YT_REQUESTS_PER_CALL,
      maxQuotaPerCall: data.MAX_QUOTA_PER_CALL
    }),
    cache: Object.freeze({
      enabled: data.CACHE_ENABLED,
      maxEntries: data.CACHE_MAX_ENTRIES,
      ttlByResourceMs: Object.freeze({
        search: data.CACHE_TTL_SEARCH_MS,
        video: data.CACHE_TTL_VIDEO_MS,
        channel: data.CACHE_TTL_CHANNEL_MS,
        playlist: data.CACHE_TTL_PLAYLIST_MS,
        comments: data.CACHE_TTL_COMMENTS_MS
      })
    }),
    logLevel,
    isServerless: Boolean(data.VERCEL)
  });
}
