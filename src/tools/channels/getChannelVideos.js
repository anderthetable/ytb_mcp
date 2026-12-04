import { z } from "zod";
import { mapOrderedVideos } from "../../normalizers/video.js";
import {
  DETAIL_LEVELS,
  READ_ONLY_TOOL_ANNOTATIONS,
  videoOutputSchema
} from "../../normalizers/schemas.js";
import { createJsonToolResult, withToolExecution } from "../../mcp/responses.js";
import { AppError, ERROR_CODES } from "../../utils/errors.js";

const channelVideosOutputSchema = {
  channelId: z.string(),
  count: z.number().int(),
  nextPageToken: z.string().nullable(),
  unavailableCount: z.number().int(),
  unavailableVideoIds: z.array(z.string()),
  videos: z.array(videoOutputSchema)
};

/**
 * Registers the `get_channel_videos` MCP tool.
 */
export function registerGetChannelVideosTool(server, deps) {
  const { youtubeService } = deps;

  server.registerTool(
    "get_channel_videos",
    {
      title: "Get Channel Videos",
      description:
        "Get the latest videos uploaded by a specific YouTube channel.",
      annotations: READ_ONLY_TOOL_ANNOTATIONS,
      inputSchema: {
        channel: z
          .string()
          .trim()
          .min(1)
          .describe("YouTube channel ID, @handle, or YouTube channel URL."),
        maxResults: z
          .number()
          .int()
          .min(1)
          .max(50)
          .default(10)
          .describe("Maximum number of videos to return (1-50)."),
        pageToken: z
          .string()
          .trim()
          .min(1)
          .optional()
          .describe("Token for retrieving the next page of channel videos."),
        detailLevel: z
          .enum(DETAIL_LEVELS)
          .default("standard")
          .describe("Response verbosity: minimal, standard (default, truncated description), or full")
      },
      outputSchema: channelVideosOutputSchema
    },
    withToolExecution("get_channel_videos", deps, async ({
      channel,
      maxResults,
      pageToken,
      detailLevel
    }) => {
      const channelData = await youtubeService.getChannel(channel, ["id", "contentDetails"]);

      if (!channelData) {
        throw new AppError(ERROR_CODES.NOT_FOUND, "YouTube channel not found", {
          details: { input: channel }
        });
      }

      const channelId = channelData.id;
      const uploadsPlaylistId = channelData.contentDetails?.relatedPlaylists?.uploads;

      if (!uploadsPlaylistId) {
        throw new AppError(ERROR_CODES.NOT_FOUND, "Uploads playlist not found", {
          details: { channelId }
        });
      }

      const playlistData = await youtubeService.getPlaylistItems({
        playlistId: uploadsPlaylistId,
        maxResults,
        pageToken
      });

      const videoIds = [
        ...new Set(
          (playlistData.items ?? [])
            .map(item => item?.contentDetails?.videoId)
            .filter(Boolean)
        )
      ];

      if (videoIds.length === 0) {
        return createJsonToolResult({
          channelId,
          count: 0,
          nextPageToken: playlistData.nextPageToken ?? null,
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
        channelId,
        count: videos.length,
        nextPageToken: playlistData.nextPageToken ?? null,
        unavailableCount,
        unavailableVideoIds,
        videos
      });
    })
  );
}
