import { z } from "zod";
import { normalizeVideo } from "../../normalizers/video.js";
import {
  DETAIL_LEVELS,
  READ_ONLY_TOOL_ANNOTATIONS,
  videoOutputSchema
} from "../../normalizers/schemas.js";
import { createJsonToolResult, withToolExecution } from "../../mcp/responses.js";

const trendingOutputSchema = {
  regionCode: z.string(),
  videoCategoryId: z.string().nullable(),
  count: z.number().int(),
  nextPageToken: z.string().nullable(),
  scopeNote: z.string(),
  videos: z.array(videoOutputSchema)
};

/**
 * Registers the `get_trending_videos` MCP tool using YouTube's official
 * `videos.list(chart="mostPopular")` endpoint (regional chart).
 */
export function registerGetTrendingVideosTool(server, deps) {
  const { youtubeService } = deps;

  server.registerTool(
    "get_trending_videos",
    {
      title: "Get Regional Most Popular YouTube Videos",
      description:
        "Get YouTube's official chart=mostPopular videos for a specific country/region (costs 1 quota unit). Note: results reflect only the specified regionCode, not global trends.",
      annotations: READ_ONLY_TOOL_ANNOTATIONS,
      inputSchema: {
        regionCode: z
          .string()
          .trim()
          .length(2)
          .transform(val => val.toUpperCase())
          .default("US")
          .describe("Two-letter ISO 3166-1 alpha-2 country code (e.g. US, ES, MX, GB)"),
        videoCategoryId: z
          .string()
          .trim()
          .min(1)
          .optional()
          .describe("Optional YouTube video category ID"),
        maxResults: z
          .number()
          .int()
          .min(1)
          .max(50)
          .default(20)
          .describe("Maximum number of videos to return (1-50)"),
        pageToken: z
          .string()
          .trim()
          .min(1)
          .optional()
          .describe("Pagination token from a previous response"),
        detailLevel: z
          .enum(DETAIL_LEVELS)
          .default("standard")
          .describe("Response verbosity: minimal, standard (default), or full")
      },
      outputSchema: trendingOutputSchema
    },
    withToolExecution("get_trending_videos", deps, async ({
      regionCode,
      videoCategoryId,
      maxResults,
      pageToken,
      detailLevel
    }) => {
      const data = await youtubeService.getTrendingVideos({
        regionCode,
        videoCategoryId,
        maxResults,
        pageToken
      });

      const videos = (data.items ?? []).map(item => normalizeVideo(item, detailLevel));

      return createJsonToolResult({
        regionCode,
        videoCategoryId: videoCategoryId ?? null,
        count: videos.length,
        nextPageToken: data.nextPageToken ?? null,
        scopeNote:
          "Regional mostPopular chart for the specified regionCode; does not represent global YouTube trends.",
        videos
      });
    })
  );
}
