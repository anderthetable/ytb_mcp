import { z } from "zod";
import { mapOrderedVideos } from "../../normalizers/video.js";
import {
  DETAIL_LEVELS,
  READ_ONLY_TOOL_ANNOTATIONS,
  videoOutputSchema
} from "../../normalizers/schemas.js";
import { createJsonToolResult, withToolExecution } from "../../mcp/responses.js";
import { AppError, ERROR_CODES } from "../../utils/errors.js";
import { extractYouTubePlaylistId } from "../../utils/identifiers.js";

const playlistVideosOutputSchema = {
  playlistId: z.string(),
  count: z.number().int(),
  nextPageToken: z.string().nullable(),
  unavailableCount: z.number().int(),
  unavailableVideoIds: z.array(z.string()),
  videos: z.array(videoOutputSchema)
};

/**
 * Registers the `get_playlist_videos` MCP tool.
 */
export function registerGetPlaylistVideosTool(server, deps) {
  const { youtubeService } = deps;

  server.registerTool(
    "get_playlist_videos",
    {
      title: "Get YouTube Playlist Videos",
      description:
        "Retrieve videos from a YouTube playlist with pagination and enriched video statistics.",
      annotations: READ_ONLY_TOOL_ANNOTATIONS,
      inputSchema: {
        playlist: z
          .string()
          .trim()
          .min(1)
          .describe("YouTube playlist ID or URL"),
        maxResults: z
          .number()
          .int()
          .min(1)
          .max(50)
          .default(20)
          .describe("Maximum number of playlist items to return (1-50)"),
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
      outputSchema: playlistVideosOutputSchema
    },
    withToolExecution("get_playlist_videos", deps, async ({
      playlist,
      maxResults,
      pageToken,
      detailLevel
    }) => {
      const playlistId = extractYouTubePlaylistId(playlist);
      if (!playlistId) {
        throw new AppError(ERROR_CODES.INVALID_INPUT, "Invalid YouTube playlist ID or URL", {
          details: { input: playlist }
        });
      }

      const playlistData = await youtubeService.getPlaylistItems({
        playlistId,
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
          playlistId,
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
        playlistId,
        count: videos.length,
        nextPageToken: playlistData.nextPageToken ?? null,
        unavailableCount,
        unavailableVideoIds,
        videos
      });
    })
  );
}
