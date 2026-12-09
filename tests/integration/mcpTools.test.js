import test from "node:test";
import assert from "node:assert/strict";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { createMcpServer } from "../../src/mcp/createServer.js";
import { createYouTubeService } from "../../src/services/youtube.js";
import { createApp } from "../../src/createApp.js";
import { loadConfig } from "../../src/config/env.js";
import { createMockYouTubeClient } from "../fixtures/youtubeMocks.js";

async function createConnectedTestClient(mockOverrides = {}) {
  const { client: ytClient, calls } = createMockYouTubeClient(mockOverrides);
  const youtubeService = createYouTubeService({
    client: ytClient,
    maxRetries: 0
  });
  const server = createMcpServer({ youtubeService });
  const client = new Client({ name: "test-client", version: "1.0.0" });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();

  await Promise.all([
    server.connect(serverTransport),
    client.connect(clientTransport)
  ]);

  return {
    client,
    calls,
    async close() {
      await client.close();
      await server.close();
    }
  };
}

function parseToolJson(result) {
  assert.ok(Array.isArray(result.content) && result.content.length > 0);
  return JSON.parse(result.content[0].text);
}

test("MCP server exposes all 14 intelligence tools including baseline tools", async () => {
  const ctx = await createConnectedTestClient();
  try {
    const listResult = await ctx.client.listTools();
    const names = listResult.tools.map(tool => tool.name).sort();
    assert.deepEqual(names, [
      "analyze_channel",
      "analyze_niche",
      "compare_channels",
      "find_outlier_videos",
      "get_channel_videos",
      "get_playlist_info",
      "get_playlist_videos",
      "get_trending_videos",
      "get_video_comments",
      "get_videos_batch",
      "get_youtube_channel",
      "get_youtube_video",
      "search_youtube_channels",
      "search_youtube_videos"
    ]);
  } finally {
    await ctx.close();
  }
});

test("search_youtube_videos returns normalized videos preserving order and null stats", async () => {
  const ctx = await createConnectedTestClient();
  try {
    const result = await ctx.client.callTool({
      name: "search_youtube_videos",
      arguments: { query: "mcp server", maxResults: 5 }
    });
    assert.equal(Boolean(result.isError), false);
    const data = parseToolJson(result);
    assert.equal(data.query, "mcp server");
    assert.equal(data.count, 2);
    assert.equal(data.videos[0].id, "dQw4w9WgXcQ");
    assert.equal(data.videos[1].id, "jNQXAC9IVRw");
    assert.equal(data.videos[1].statistics.comments, null);
    assert.equal(data.videos[1].duration.formatted, "25:02:03");
  } finally {
    await ctx.close();
  }
});

test("search_youtube_videos handles empty results without calling videos.list", async () => {
  const ctx = await createConnectedTestClient({
    searchList: async () => ({ data: { items: [] } })
  });
  try {
    const result = await ctx.client.callTool({
      name: "search_youtube_videos",
      arguments: { query: "nonexistent_xyz" }
    });
    assert.equal(Boolean(result.isError), false);
    const data = parseToolJson(result);
    assert.deepEqual(data, {
      query: "nonexistent_xyz",
      count: 0,
      nextPageToken: null,
      unavailableCount: 0,
      unavailableVideoIds: [],
      videos: []
    });
    assert.equal(ctx.calls.some(call => call.resource === "videos.list"), false);
  } finally {
    await ctx.close();
  }
});

test("search_youtube_videos surfaces QUOTA_EXCEEDED with isError and no secret leaks", async () => {
  const ctx = await createConnectedTestClient({
    searchList: async () => {
      const err = new Error(
        "Failed GET https://youtube.googleapis.com/youtube/v3/search?key=AIzaSySecretTestKey1234567890"
      );
      err.response = {
        status: 403,
        data: { error: { errors: [{ reason: "quotaExceeded" }] } }
      };
      throw err;
    }
  });
  try {
    const result = await ctx.client.callTool({
      name: "search_youtube_videos",
      arguments: { query: "test" }
    });
    assert.equal(result.isError, true);
    const data = parseToolJson(result);
    assert.equal(data.code, "QUOTA_EXCEEDED");
    assert.equal(JSON.stringify(data).includes("AIzaSySecretTestKey1234567890"), false);
  } finally {
    await ctx.close();
  }
});

test("get_youtube_video resolves live/shorts URLs and rejects invalid or missing videos with isError", async () => {
  const ctx = await createConnectedTestClient();
  try {
    const okResult = await ctx.client.callTool({
      name: "get_youtube_video",
      arguments: { video: "https://www.youtube.com/live/dQw4w9WgXcQ?feature=share" }
    });
    assert.equal(Boolean(okResult.isError), false);
    assert.equal(parseToolJson(okResult).id, "dQw4w9WgXcQ");

    const invalidResult = await ctx.client.callTool({
      name: "get_youtube_video",
      arguments: { video: "https://www.youtube.com/shorts/dQw4w9WgXcQEXTRA" }
    });
    assert.equal(invalidResult.isError, true);
    assert.equal(parseToolJson(invalidResult).code, "INVALID_INPUT");

    const notFoundResult = await ctx.client.callTool({
      name: "get_youtube_video",
      arguments: { video: "aaaaaaaaaaa" }
    });
    assert.equal(notFoundResult.isError, true);
    assert.equal(parseToolJson(notFoundResult).code, "NOT_FOUND");
  } finally {
    await ctx.close();
  }
});

test("get_youtube_channel handles @handle in 1 call and preserves hiddenSubscriberCount", async () => {
  const ctx = await createConnectedTestClient({
    channelsList: async () => ({
      data: {
        items: [
          {
            id: "UC_x5XG1OV2P6uZZ5FSM9Ttw",
            snippet: { title: "Private Subs" },
            statistics: {
              hiddenSubscriberCount: true,
              subscriberCount: "0",
              viewCount: "100",
              videoCount: "5"
            },
            contentDetails: {
              relatedPlaylists: { uploads: "UU_x5XG1OV2P6uZZ5FSM9Ttw" }
            }
          }
        ]
      }
    })
  });
  try {
    const result = await ctx.client.callTool({
      name: "get_youtube_channel",
      arguments: { channel: "https://www.youtube.com/@SampleChannel" }
    });
    assert.equal(Boolean(result.isError), false);
    const data = parseToolJson(result);
    assert.equal(data.statistics.subscribers, null);
    assert.equal(data.statistics.hiddenSubscriberCount, true);
    assert.equal(ctx.calls.filter(c => c.resource === "channels.list").length, 1);
  } finally {
    await ctx.close();
  }
});

test("get_channel_videos returns paginated videos preserving playlist order", async () => {
  const ctx = await createConnectedTestClient();
  try {
    const result = await ctx.client.callTool({
      name: "get_channel_videos",
      arguments: {
        channel: "@SampleChannel",
        maxResults: 2,
        pageToken: "PAGE_1"
      }
    });
    assert.equal(Boolean(result.isError), false);
    const data = parseToolJson(result);
    assert.equal(data.channelId, "UC_x5XG1OV2P6uZZ5FSM9Ttw");
    assert.equal(data.count, 2);
    assert.equal(data.nextPageToken, "PAGE_2_TOKEN");
    assert.deepEqual(
      data.videos.map(v => v.id),
      ["jNQXAC9IVRw", "dQw4w9WgXcQ"]
    );
  } finally {
    await ctx.close();
  }
});

test("Express HTTP app serves /health, rejects GET /mcp, handles bad JSON, and serves Streamable HTTP MCP", async () => {
  const { client: ytClient } = createMockYouTubeClient();
  const youtubeService = createYouTubeService({ client: ytClient, maxRetries: 0 });
  const config = loadConfig({ NODE_ENV: "test" }, { allowMissingApiKey: true });
  const { app } = createApp({ config, youtubeService });

  const httpServer = await new Promise(resolve => {
    const srv = app.listen(0, "127.0.0.1", () => resolve(srv));
  });

  try {
    const address = httpServer.address();
    const baseUrl = `http://127.0.0.1:${address.port}`;

    const healthRes = await fetch(`${baseUrl}/health`);
    assert.equal(healthRes.status, 200);
    assert.deepEqual(await healthRes.json(), { status: "ok", service: "youtube-mcp" });

    const getMcpRes = await fetch(`${baseUrl}/mcp`);
    assert.equal(getMcpRes.status, 405);
    assert.equal(getMcpRes.headers.get("allow"), "POST");

    const badJsonRes = await fetch(`${baseUrl}/mcp`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{bad-json"
    });
    assert.equal(badJsonRes.status, 400);
    const badJsonBody = await badJsonRes.json();
    assert.equal(badJsonBody.code, "INVALID_INPUT");

    const mcpClient = new Client({ name: "http-test-client", version: "1.0.0" });
    const httpTransport = new StreamableHTTPClientTransport(new URL(`${baseUrl}/mcp`));
    await mcpClient.connect(httpTransport);

    try {
      const tools = await mcpClient.listTools();
      assert.equal(tools.tools.length, 14);

      const videoResult = await mcpClient.callTool({
        name: "get_youtube_video",
        arguments: { video: "dQw4w9WgXcQ" }
      });
      assert.equal(Boolean(videoResult.isError), false);
      assert.equal(parseToolJson(videoResult).id, "dQw4w9WgXcQ");
    } finally {
      await mcpClient.close();
    }
  } finally {
    await new Promise(resolve => httpServer.close(resolve));
  }
});
