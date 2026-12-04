import { z } from "zod";
import { normalizeChannel } from "../../normalizers/channel.js";
import {
  channelOutputSchema,
  DETAIL_LEVELS,
  READ_ONLY_TOOL_ANNOTATIONS
} from "../../normalizers/schemas.js";
import { createJsonToolResult, withToolExecution } from "../../mcp/responses.js";
import { validateDateRange } from "../../utils/dates.js";

const searchChannelsOutputSchema = {
  query: z.string(),
  count: z.number().int(),
  nextPageToken: z.string().nullable(),
  unavailableChannelIds: z.array(z.string()),
  channels: z.array(channelOutputSchema)
};

/**
 * Registers the `search_youtube_channels` MCP tool.
 */
export function registerSearchYoutubeChannelsTool(server, deps) {
  const { youtubeService } = deps;

  server.registerTool(
    "search_youtube_channels",
    {
      title: "Search YouTube Channels",
      description:
        "Search YouTube channels by keyword and enrich results with subscriber, view, and video statistics.",
      annotations: READ_ONLY_TOOL_ANNOTATIONS,
      inputSchema: {
        query: z
          .string()
          .trim()
          .min(1)
          .describe("Search query for YouTube channels"),
        maxResults: z
          .number()
          .int()
          .min(1)
          .max(50)
          .default(10)
          .describe("Maximum number of channels to return (1-50)"),
        order: z
          .enum(["relevance", "date", "viewCount", "title", "videoCount"])
          .default("relevance")
          .describe("Order of search results"),
        publishedAfter: z
          .string()
          .datetime({ offset: true })
          .optional()
          .describe("Only return channels created at or after this ISO 8601 date"),
        publishedBefore: z
          .string()
          .datetime({ offset: true })
          .optional()
          .describe("Only return channels created before or at this ISO 8601 date"),
        regionCode: z
          .string()
          .length(2)
          .optional()
          .describe("Two-letter country code, for example ES or US"),
        language: z
          .string()
          .min(2)
          .optional()
          .describe("Relevance language preference, for example es or en"),
        pageToken: z
          .string()
          .trim()
          .min(1)
          .optional()
          .describe("Pagination token from a previous search"),
        detailLevel: z
          .enum(DETAIL_LEVELS)
          .default("standard")
          .describe("Response verbosity: minimal, standard (default), or full")
      },
      outputSchema: searchChannelsOutputSchema
    },
    withToolExecution("search_youtube_channels", deps, async ({
      query,
      maxResults,
      order,
      publishedAfter,
      publishedBefore,
      regionCode,
      language,
      pageToken,
      detailLevel
    }) => {
      validateDateRange(publishedAfter, publishedBefore);

      const searchData = await youtubeService.searchChannels({
        query,
        maxResults,
        order,
        publishedAfter,
        publishedBefore,
        regionCode,
        language,
        pageToken
      });

      const channelIds = [
        ...new Set(
          (searchData.items ?? [])
            .map(item => item?.id?.channelId ?? item?.snippet?.channelId)
            .filter(Boolean)
        )
      ];

      if (channelIds.length === 0) {
        return createJsonToolResult({
          query,
          count: 0,
          nextPageToken: searchData.nextPageToken ?? null,
          unavailableChannelIds: [],
          channels: []
        });
      }

      const rawChannels = await youtubeService.getChannelsByIds(channelIds);
      const byId = new Map(
        rawChannels.map(ch => [ch.id, normalizeChannel(ch, detailLevel)])
      );
      const channels = [];
      const unavailableChannelIds = [];

      for (const id of channelIds) {
        const ch = byId.get(id);
        if (ch) {
          channels.push(ch);
        } else {
          unavailableChannelIds.push(id);
        }
      }

      return createJsonToolResult({
        query,
        count: channels.length,
        nextPageToken: searchData.nextPageToken ?? null,
        unavailableChannelIds,
        channels
      });
    })
  );
}
