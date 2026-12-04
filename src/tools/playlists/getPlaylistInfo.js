import { z } from "zod";
import { normalizePlaylist } from "../../normalizers/playlist.js";
import { DETAIL_LEVELS, READ_ONLY_TOOL_ANNOTATIONS } from "../../normalizers/schemas.js";
import { createJsonToolResult, withToolExecution } from "../../mcp/responses.js";
import { AppError, ERROR_CODES } from "../../utils/errors.js";
import { extractYouTubePlaylistId } from "../../utils/identifiers.js";

const playlistOutputSchema = {
  id: z.string().nullable(),
  title: z.string().nullable(),
  url: z.string().nullable(),
  channel: z.string().nullable(),
  channelId: z.string().nullable(),
  publishedAt: z.string().nullable(),
  itemCount: z.number().nullable(),
  privacyStatus: z.string().nullable(),
  description: z.string().nullable().optional(),
  thumbnails: z
    .object({
      default: z.string().nullable(),
      medium: z.string().nullable(),
      high: z.string().nullable()
    })
    .optional(),
  tags: z.array(z.string()).optional(),
  podcastStatus: z.string().nullable().optional()
};

/**
 * Registers the `get_playlist_info` MCP tool.
 */
export function registerGetPlaylistInfoTool(server, deps) {
  const { youtubeService } = deps;

  server.registerTool(
    "get_playlist_info",
    {
      title: "Get YouTube Playlist Info",
      description: "Get metadata and item count for a YouTube playlist from its ID or URL.",
      annotations: READ_ONLY_TOOL_ANNOTATIONS,
      inputSchema: {
        playlist: z
          .string()
          .trim()
          .min(1)
          .describe("YouTube playlist ID (e.g. PL...) or playlist URL"),
        detailLevel: z
          .enum(DETAIL_LEVELS)
          .default("full")
          .describe("Response verbosity: minimal, standard, or full (default)")
      },
      outputSchema: playlistOutputSchema
    },
    withToolExecution("get_playlist_info", deps, async ({ playlist, detailLevel }) => {
      const playlistId = extractYouTubePlaylistId(playlist);
      if (!playlistId) {
        throw new AppError(ERROR_CODES.INVALID_INPUT, "Invalid YouTube playlist ID or URL", {
          details: { input: playlist }
        });
      }

      const playlistData = await youtubeService.getPlaylist(playlistId);
      if (!playlistData) {
        throw new AppError(ERROR_CODES.NOT_FOUND, "Playlist not found", {
          details: { playlistId }
        });
      }

      return createJsonToolResult(normalizePlaylist(playlistData, detailLevel));
    })
  );
}
