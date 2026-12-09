import test from "node:test";
import assert from "node:assert/strict";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { createApp } from "../../src/createApp.js";
import { loadConfig } from "../../src/config/env.js";
import { createMemoryCache } from "../../src/services/cache.js";
import { createQuotaTracker } from "../../src/services/quota.js";
import { createYouTubeService } from "../../src/services/youtube.js";
import { createLogger } from "../../src/utils/logger.js";
import { createMockYouTubeClient } from "../fixtures/youtubeMocks.js";

test("Bearer authentication, rate limiting, caching, and sanitized structured logging work end-to-end", async () => {
  const logs = [];
  const logger = createLogger({
    level: "info",
    sink: line => logs.push(JSON.parse(line))
  });

  const { client: ytClient, calls } = createMockYouTubeClient();
  const cache = createMemoryCache({ enabled: true, maxEntries: 50 });
  const quotaTracker = createQuotaTracker();
  const youtubeService = createYouTubeService({
    client: ytClient,
    cache,
    quotaTracker,
    maxRetries: 0
  });

  const config = loadConfig(
    {
      NODE_ENV: "test",
      MCP_AUTH_TOKEN: "super-secret-mcp-token",
      RATE_LIMIT_MAX_REQUESTS: "6",
      RATE_LIMIT_WINDOW_MS: "60000"
    },
    { allowMissingApiKey: true }
  );

  const { app } = createApp({ config, youtubeService, logger, cache, quotaTracker });
  const httpServer = await new Promise(resolve => {
    const srv = app.listen(0, "127.0.0.1", () => resolve(srv));
  });

  try {
    const baseUrl = `http://127.0.0.1:${httpServer.address().port}`;

    // Unauthenticated POST /mcp -> 401
    const unauthRes = await fetch(`${baseUrl}/mcp`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({})
    });
    assert.equal(unauthRes.status, 401);

    // Wrong token -> 401
    const wrongRes = await fetch(`${baseUrl}/mcp`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: "Bearer wrong-token"
      },
      body: JSON.stringify({})
    });
    assert.equal(wrongRes.status, 401);

    // Authenticated MCP client call twice -> second call hits cache
    const mcpClient = new Client({ name: "auth-client", version: "1.0.0" });
    const transport = new StreamableHTTPClientTransport(new URL(`${baseUrl}/mcp`), {
      requestInit: {
        headers: {
          authorization: "Bearer super-secret-mcp-token"
        }
      }
    });

    await mcpClient.connect(transport);
    try {
      await mcpClient.callTool({
        name: "get_youtube_video",
        arguments: { video: "dQw4w9WgXcQ" }
      });
      await mcpClient.callTool({
        name: "get_youtube_video",
        arguments: { video: "dQw4w9WgXcQ" }
      });
    } finally {
      await mcpClient.close();
    }

    assert.equal(calls.filter(c => c.resource === "videos.list").length, 1);
    assert.equal(quotaTracker.getStats().totalCacheHits, 1);
    assert.ok(logs.length >= 2);
    assert.equal(JSON.stringify(logs).includes("super-secret-mcp-token"), false);

    // Exhaust remaining rate limit quota -> 429
    let got429 = false;
    for (let i = 0; i < 6; i += 1) {
      const r = await fetch(`${baseUrl}/mcp`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: "Bearer super-secret-mcp-token"
        },
        body: JSON.stringify({})
      });
      if (r.status === 429) {
        got429 = true;
        break;
      }
    }
    assert.equal(got429, true);
  } finally {
    await new Promise(resolve => httpServer.close(resolve));
  }
});
