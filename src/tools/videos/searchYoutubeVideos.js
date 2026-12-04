import { z } from "zod";
import { mapOrderedVideos } from "../../normalizers/video.js";
import {
  DETAIL_LEVELS,
  READ_ONLY_TOOL_ANNOTATIONS,
  videoOutputSchema
} from "../../normalizers/schemas.js";
import { createJsonToolResult, withToolExecution } from "../../mcp/responses.js";
import { validateDateRange } from "../../utils/dates.js";
import { AppError, ERROR_CODES } from "../../utils/errors.js";
import { parseChannelIdentifier } from "../../utils/identifiers.js";

const searchVideosOutputSchema = {
  query: z.string(),
  count: z.number().int(),
  nextPageToken: z.string().nullable(),
  unavailableCount: z.number().int(),
  unavailableVideoIds: z.array(z.string()),
  videos: z.array(videoOutputSchema)
};

/**
 * Registers the `search_youtube_videos` MCP tool.
 */
export function registerSearchYoutubeVideosTool(server, deps) {
  const { youtubeService } = deps;

  server.registerTool(
    "search_youtube_videos",
    {
      title: "Search YouTube Videos",
      description:
        "Search YouTube videos with official filters, pagination, and enriched metadata/statistics.",
      annotations: READ_ONLY_TOOL_ANNOTATIONS,
      inputSchema: {
        query: z
          .string()
          .trim()
          .min(1)
          .describe("Search query for YouTube"),
        maxResults: z
          .number()
          .int()
          .min(1)
          .max(50)
          .default(20)
          .describe("Maximum number of videos to return (1-50)"),
        order: z
          .enum(["relevance", "date", "viewCount", "rating"])
          .default("relevance")
          .describe("Order of search results"),
        publishedAfter: z
          .string()
          .datetime({ offset: true })
          .optional()
          .describe("Only return videos published at or after this ISO 8601 date"),
        publishedBefore: z
          .string()
          .datetime({ offset: true })
          .optional()
          .describe("Only return videos published before or at this ISO 8601 date"),
        videoDuration: z
          .enum(["any", "short", "medium", "long"])
          .default("any")
          .describe("Filter videos by duration"),
        regionCode: z
          .string()
          .length(2)
          .optional()
          .describe("Two-letter ISO 3166-1 alpha-2 country code, for example ES or US"),
        language: z
          .string()
          .min(2)
          .optional()
          .describe("Relevance language code, for example es or en"),
        channel: z
          .string()
          .trim()
          .min(1)
          .optional()
          .describe("Optional YouTube channel ID, @handle, or URL to restrict the search"),
        eventType: z
          .enum(["completed", "live", "upcoming"])
          .optional()
          .describe("Filter by broadcast status"),
        safeSearch: z
          .enum(["moderate", "none", "strict"])
          .optional()
          .describe("Filter restricted content in search results"),
        videoCaption: z
          .enum(["any", "closedCaption", "none"])
          .optional()
          .describe("Filter videos by caption availability"),
        videoCategoryId: z
          .string()
          .trim()
          .min(1)
          .optional()
          .describe("Filter videos by YouTube category ID"),
        videoDefinition: z
          .enum(["any", "high", "standard"])
          .optional()
          .describe("Filter videos by resolution definition"),
        videoEmbeddable: z
          .enum(["any", "true"])
          .optional()
          .describe("Filter only embeddable videos"),
        videoLicense: z
          .enum(["any", "creativeCommon", "youtube"])
          .optional()
          .describe("Filter videos by license"),
        pageToken: z
          .string()
          .trim()
          .min(1)
          .optional()
          .describe("Pagination token from a previous search response"),
        detailLevel: z
          .enum(DETAIL_LEVELS)
          .default("standard")
          .describe("Response verbosity: minimal, standard (default, truncated description), or full")
      },
      outputSchema: searchVideosOutputSchema
    },
    withToolExecution("search_youtube_videos", deps, async ({
      query,
      maxResults,
      order,
      publishedAfter,
      publishedBefore,
      videoDuration,
      regionCode,
      language,
      channel,
      eventType,
      safeSearch,
      videoCaption,
      videoCategoryId,
      videoDefinition,
      videoEmbeddable,
      videoLicense,
      pageToken,
      detailLevel
    }) => {
      validateDateRange(publishedAfter, publishedBefore);

      let resolvedChannelId;
      if (channel) {
        const parsedChannel = parseChannelIdentifier(channel);
        if (!parsedChannel) {
          throw new AppError(ERROR_CODES.INVALID_INPUT, "Invalid channel filter identifier", {
            details: { channel }
          });
        }
        if (parsedChannel.type === "id") {
          resolvedChannelId = parsedChannel.value;
        } else {
          const channelResource = await youtubeService.getChannel(channel, ["id"]);
          if (!channelResource?.id) {
            throw new AppError(ERROR_CODES.NOT_FOUND, "Channel filter not found", {
              details: { channel }
            });
          }
          resolvedChannelId = channelResource.id;
        }
      }

      const searchData = await youtubeService.searchVideos({
        query,
        maxResults,
        order,
        publishedAfter,
        publishedBefore,
        videoDuration,
        regionCode,
        language,
        channelId: resolvedChannelId,
        eventType,
        safeSearch,
        videoCaption,
        videoCategoryId,
        videoDefinition,
        videoEmbeddable,
        videoLicense,
        pageToken
      });

      const videoIds = [
        ...new Set(
          (searchData.items ?? [])
            .map(item => item?.id?.videoId)
            .filter(Boolean)
        )
      ];

      if (videoIds.length === 0) {
        return createJsonToolResult({
          query,
          count: 0,
          nextPageToken: searchData.nextPageToken ?? null,
          unavailableCount: 0,
          unavailableVideoIds: [],
          videos: []
        });
      }

      const rawVideos = await youtubeService.getVideosByIds(videoIds);
      const { videos, unavailableVideoIds, unavailableCount } = mapOrderedVideos(
        videoIds,
        rawVideos,
        detailLevel
      );

      return createJsonToolResult({
        query,
        count: videos.length,
        nextPageToken: searchData.nextPageToken ?? null,
        unavailableCount,
        unavailableVideoIds,
        videos
      });
    })
  );
}
