import test from "node:test";
import assert from "node:assert/strict";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createMcpServer } from "../../src/mcp/createServer.js";
import { createMemoryCache } from "../../src/services/cache.js";
import { createYouTubeService } from "../../src/services/youtube.js";
import { createMockYouTubeClient } from "../fixtures/youtubeMocks.js";

async function setupClient(mockOverrides = {}) {
  const { client: ytClient, calls } = createMockYouTubeClient(mockOverrides);
  const youtubeService = createYouTubeService({
    client: ytClient,
    cache: createMemoryCache({ enabled: true, maxEntries: 100 }),
    maxRetries: 0
  });
  const server = createMcpServer({ youtubeService });
  const client = new Client({ name: "phase4-7-test", version: "1.0.0" });
  const [ct, st] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(st), client.connect(ct)]);

  return {
    client,
    calls,
    async close() {
      await client.close();
      await server.close();
    }
  };
}

test("detailLevel controls payload verbosity and structuredContent matches outputSchema", async () => {
  const ctx = await setupClient();
  try {
    const minimal = await ctx.client.callTool({
      name: "get_youtube_video",
      arguments: { video: "dQw4w9WgXcQ", detailLevel: "minimal" }
    });
    assert.equal(minimal.structuredContent.id, "dQw4w9WgXcQ");
    assert.equal("description" in minimal.structuredContent, false);
    assert.equal("tags" in minimal.structuredContent, false);

    const full = await ctx.client.callTool({
      name: "get_youtube_video",
      arguments: { video: "dQw4w9WgXcQ", detailLevel: "full" }
    });
    assert.deepEqual(full.structuredContent.tags, ["mcp", "youtube"]);
  } finally {
    await ctx.close();
  }
});

test("get_videos_batch deduplicates, preserves order, batches >50 IDs, and reports notFoundIds", async () => {
  const videoIds = Array.from({ length: 55 }, (_, i) => `vid${String(i).padStart(8, "0")}`);
  const ctx = await setupClient({
    videosList: async params => ({
      data: {
        items: params.id
          .filter(id => id !== "vid00000003")
          .map(id => ({
            id,
            snippet: { title: `Title ${id}`, channelTitle: "Ch", channelId: "UC1234567890123456789012" },
            contentDetails: { duration: "PT1M" },
            statistics: { viewCount: "100" }
          }))
      }
    })
  });

  try {
    const inputs = [
      `https://www.youtube.com/watch?v=${videoIds[0]}`,
      ...videoIds.slice(1),
      videoIds[0] // duplicate should be deduplicated
    ];
    const res = await ctx.client.callTool({
      name: "get_videos_batch",
      arguments: { videos: inputs, detailLevel: "minimal" }
    });
    assert.equal(Boolean(res.isError), false);
    assert.equal(res.structuredContent.requestedCount, 56);
    assert.equal(res.structuredContent.deduplicatedCount, 55);
    assert.equal(res.structuredContent.count, 54);
    assert.deepEqual(res.structuredContent.notFoundIds, ["vid00000003"]);
    assert.equal(res.structuredContent.videos[0].id, videoIds[0]);
    assert.equal(ctx.calls.filter(c => c.resource === "videos.list").length, 2);
  } finally {
    await ctx.close();
  }
});

test("search_youtube_channels, get_video_comments, get_playlist_info, get_playlist_videos, and get_trending_videos work", async () => {
  const ctx = await setupClient();
  try {
    const chSearch = await ctx.client.callTool({
      name: "search_youtube_channels",
      arguments: { query: "developers" }
    });
    assert.equal(chSearch.structuredContent.count, 1);
    assert.equal(chSearch.structuredContent.channels[0].statistics.subscribers, 42000);

    const comments = await ctx.client.callTool({
      name: "get_video_comments",
      arguments: { video: "dQw4w9WgXcQ", includeReplies: true }
    });
    assert.equal(comments.structuredContent.count, 1);
    assert.equal(comments.structuredContent.hasTruncatedReplies, true);
    assert.equal(comments.structuredContent.comments[0].repliesTruncated, true);

    const plInfo = await ctx.client.callTool({
      name: "get_playlist_info",
      arguments: { playlist: "https://www.youtube.com/playlist?list=PLrAXtmErZgOeiKm4sgNOknGvNjby9efdf" }
    });
    assert.equal(plInfo.structuredContent.itemCount, 2);

    const plVideos = await ctx.client.callTool({
      name: "get_playlist_videos",
      arguments: { playlist: "PLrAXtmErZgOeiKm4sgNOknGvNjby9efdf" }
    });
    assert.equal(plVideos.structuredContent.count, 2);
    assert.equal(plVideos.structuredContent.nextPageToken, "PAGE_2_TOKEN");

    const trending = await ctx.client.callTool({
      name: "get_trending_videos",
      arguments: { regionCode: "es" }
    });
    assert.equal(trending.structuredContent.regionCode, "ES");
    assert.match(trending.structuredContent.scopeNote, /Regional mostPopular/);
  } finally {
    await ctx.close();
  }
});

test("get_video_comments handles disabled comments with FORBIDDEN isError", async () => {
  const ctx = await setupClient({
    commentThreadsList: async () => {
      const err = new Error("Disabled");
      err.response = {
        status: 403,
        data: { error: { errors: [{ reason: "commentsDisabled" }] } }
      };
      throw err;
    }
  });
  try {
    const res = await ctx.client.callTool({
      name: "get_video_comments",
      arguments: { video: "dQw4w9WgXcQ" }
    });
    assert.equal(res.isError, true);
    const body = JSON.parse(res.content[0].text);
    assert.equal(body.code, "FORBIDDEN");
  } finally {
    await ctx.close();
  }
});

test("analytical tools analyze_channel, find_outlier_videos, compare_channels, and analyze_niche work", async () => {
  const sampleVideos = [
    { id: "vid00000001", views: 100, pub: "2025-01-01T00:00:00Z" },
    { id: "vid00000002", views: 110, pub: "2025-01-03T00:00:00Z" },
    { id: "vid00000003", views: 95, pub: "2025-01-05T00:00:00Z" },
    { id: "vid00000004", views: 105, pub: "2025-01-07T00:00:00Z" },
    { id: "vid00000005", views: 600, pub: "2025-01-09T00:00:00Z" }
  ];

  const ctx = await setupClient({
    playlistItemsList: async () => ({
      data: {
        items: sampleVideos.map(v => ({
          contentDetails: { videoId: v.id },
          snippet: { publishedAt: v.pub }
        }))
      }
    }),
    videosList: async params => ({
      data: {
        items: (params.id ?? [])
          .map(id => {
            const found = sampleVideos.find(v => v.id === id);
            if (!found) return null;
            return {
              id: found.id,
              snippet: {
                title: `Video ${found.id}`,
                channelTitle: "Sample Channel",
                channelId: "UC_x5XG1OV2P6uZZ5FSM9Ttw",
                publishedAt: found.pub,
                tags: ["analytics", "youtube"]
              },
              contentDetails: { duration: "PT5M" },
              statistics: {
                viewCount: String(found.views),
                likeCount: "10",
                commentCount: "2"
              }
            };
          })
          .filter(Boolean)
      }
    }),
    searchList: async () => ({
      data: {
        items: sampleVideos.map(v => ({ id: { videoId: v.id } }))
      }
    })
  });

  try {
    const channelAnalysis = await ctx.client.callTool({
      name: "analyze_channel",
      arguments: { channel: "@SampleChannel", maxVideos: 10 }
    });
    assert.equal(channelAnalysis.structuredContent.sampleSize, 5);
    assert.equal(channelAnalysis.structuredContent.viewsDistribution.median, 105);

    const outliers = await ctx.client.callTool({
      name: "find_outlier_videos",
      arguments: { channel: "@SampleChannel", sampleSize: 10, minOutlierScore: 2.0 }
    });
    assert.equal(outliers.structuredContent.insufficientSample, false);
    assert.equal(outliers.structuredContent.outliers.length, 1);
    assert.equal(outliers.structuredContent.outliers[0].video.id, "vid00000005");

    const compared = await ctx.client.callTool({
      name: "compare_channels",
      arguments: {
        channels: ["UC_x5XG1OV2P6uZZ5FSM9Ttw", "@SampleChannel"],
        videosPerChannel: 5
      }
    });
    assert.equal(compared.structuredContent.channelsCount, 2);

    const niche = await ctx.client.callTool({
      name: "analyze_niche",
      arguments: { keyword: "youtube analytics", quotaBudget: 150 }
    });
    assert.equal(niche.structuredContent.sample.videosCount, 5);
    assert.ok(niche.structuredContent.observedTopTags.length > 0);
    assert.ok(niche.structuredContent.limitationsAndBiases.length > 0);
  } finally {
    await ctx.close();
  }
});
