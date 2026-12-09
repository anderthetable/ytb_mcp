import express from "express";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { loadConfig } from "./config/env.js";
import { createMcpServer } from "./mcp/createServer.js";
import { createBearerAuthMiddleware } from "./middleware/auth.js";
import { errorHandler } from "./middleware/errorHandler.js";
import { createRateLimitMiddleware } from "./middleware/rateLimit.js";
import { createMemoryCache } from "./services/cache.js";
import { createQuotaTracker } from "./services/quota.js";
import { createYouTubeService } from "./services/youtube.js";
import { createLogger } from "./utils/logger.js";

/**
 * Creates the configured Express application without binding a network port.
 * Suitable for both standalone servers and serverless platforms such as Vercel.
 *
 * @param {{
 *   app?: import("express").Express,
 *   config?: ReturnType<typeof loadConfig>,
 *   youtubeService?: ReturnType<typeof createYouTubeService>,
 *   logger?: ReturnType<typeof createLogger>,
 *   cache?: ReturnType<typeof createMemoryCache>,
 *   quotaTracker?: ReturnType<typeof createQuotaTracker>
 * }} [options={}]
 */
export function createApp(options = {}) {
  const config =
    options.config ??
    loadConfig(process.env, { allowMissingApiKey: Boolean(options.youtubeService) });

  const logger = options.logger ?? createLogger({ level: config.logLevel });

  const cache =
    options.cache ??
    createMemoryCache({
      enabled: config.cache.enabled,
      maxEntries: config.cache.maxEntries
    });

  const quotaTracker = options.quotaTracker ?? createQuotaTracker();

  const youtubeService =
    options.youtubeService ??
    createYouTubeService({
      apiKey: config.youtubeApiKey,
      timeoutMs: config.youtubeTimeoutMs,
      maxRetries: config.youtubeMaxRetries,
      retryBaseDelayMs: config.youtubeRetryBaseDelayMs,
      cache,
      ttlByResourceMs: config.cache.ttlByResourceMs,
      quotaTracker
    });

  const authMiddleware = createBearerAuthMiddleware({
    token: config.mcpAuthToken
  });

  const rateLimitMiddleware = createRateLimitMiddleware({
    windowMs: config.rateLimit.windowMs,
    maxRequests: config.rateLimit.maxRequests,
    maxConcurrent: config.rateLimit.maxConcurrent
  });

  const app = options.app ?? express();
  app.disable("x-powered-by");
  app.set("trust proxy", 1);
  app.use(express.json({ limit: "1mb" }));

  app.get("/health", (_req, res) => {
    res.json({
      status: "ok",
      service: "youtube-mcp"
    });
  });

  app.post("/mcp", authMiddleware, rateLimitMiddleware, async (req, res, next) => {
    const server = createMcpServer({ youtubeService, logger, config });
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined
    });

    let closed = false;
    const cleanup = () => {
      if (closed) {
        return;
      }
      closed = true;
      Promise.resolve(transport.close()).catch(() => {});
      Promise.resolve(server.close()).catch(() => {});
    };

    res.on("close", cleanup);

    try {
      await server.connect(transport);
      await transport.handleRequest(req, res, req.body);
    } catch (error) {
      cleanup();
      next(error);
    }
  });

  app.all("/mcp", authMiddleware, (_req, res) => {
    res
      .status(405)
      .set("Allow", "POST")
      .json({
        jsonrpc: "2.0",
        error: {
          code: -32000,
          message: "Method not allowed. Use POST /mcp in stateless mode."
        },
        id: null
      });
  });

  app.use(errorHandler);

  return { app, config, youtubeService, logger, cache, quotaTracker };
}
