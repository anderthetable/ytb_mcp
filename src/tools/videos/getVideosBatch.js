import { z } from "zod";
import { mapOrderedVideos } from "../../normalizers/video.js";
import {
  DETAIL_LEVELS,
  READ_ONLY_TOOL_ANNOTATIONS,
  videoOutputSchema
} from "../../normalizers/schemas.js";
import { createJsonToolResult, withToolExecution } from "../../mcp/responses.js";
import { AppError, ERROR_CODES } from "../../utils/errors.js";
import { extractYouTubeVideoId } from "../../utils/identifiers.js";

const getVideosBatchOutputSchema = {
  requestedCount: z.number().int(),
  deduplicatedCount: z.number().int(),
  count: z.number().int(),
  notFoundIds: z.array(z.string()),
  videos: z.array(videoOutputSchema)
};

/**
 * Registers the `get_videos_batch` MCP tool.
 */
export function registerGetVideosBatchTool(server, deps) {
  const { youtubeService } = deps;

  server.registerTool(
    "get_videos_batch",
    {
      title: "Get YouTube Videos Batch",
      description:
        "Fetch metadata and statistics for multiple YouTube video IDs or URLs in batched API calls, preserving requested order and reporting missing videos.",
      annotations: READ_ONLY_TOOL_ANNOTATIONS,
      inputSchema: {
        videos: z
          .array(z.string().trim().min(1))
          .min(1)
          .max(100)
          .describe("List of YouTube video IDs or URLs (1 to 100 entries)"),
        detailLevel: z
          .enum(DETAIL_LEVELS)
          .default("standard")
          .describe("Response verbosity: minimal, standard (default), or full")
      },
      outputSchema: getVideosBatchOutputSchema
    },
    withToolExecution("get_videos_batch", deps, async ({ videos: inputs, detailLevel }) => {
      const invalidInputs = [];
      const uniqueIds = [];
      const seen = new Set();

      for (const rawInput of inputs) {
        const videoId = extractYouTubeVideoId(rawInput);
        if (!videoId) {
          invalidInputs.push(rawInput);
          continue;
        }
        if (!seen.has(videoId)) {
          seen.add(videoId);
          uniqueIds.push(videoId);
        }
      }

      if (invalidInputs.length > 0) {
        throw new AppError(
          ERROR_CODES.INVALID_INPUT,
          "One or more YouTube video IDs or URLs are invalid",
          { details: { invalidInputs } }
        );
      }

      const rawVideos = await youtubeService.getVideosByIds(uniqueIds);
      const { videos, unavailableVideoIds } = mapOrderedVideos(
        uniqueIds,
        rawVideos,
        detailLevel
      );

      return createJsonToolResult({
        requestedCount: inputs.length,
        deduplicatedCount: uniqueIds.length,
        count: videos.length,
        notFoundIds: unavailableVideoIds,
        videos
      });
    })
  );
}
