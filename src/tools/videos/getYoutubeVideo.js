import { z } from "zod";
import { normalizeVideo } from "../../normalizers/video.js";
import {
  DETAIL_LEVELS,
  READ_ONLY_TOOL_ANNOTATIONS,
  videoOutputSchema
} from "../../normalizers/schemas.js";
import { createJsonToolResult, withToolExecution } from "../../mcp/responses.js";
import { AppError, ERROR_CODES } from "../../utils/errors.js";
import { extractYouTubeVideoId } from "../../utils/identifiers.js";

/**
 * Registers the `get_youtube_video` MCP tool.
 */
export function registerGetYoutubeVideoTool(server, deps) {
  const { youtubeService } = deps;

  server.registerTool(
    "get_youtube_video",
    {
      title: "Get YouTube Video",
      description:
        "Get detailed metadata and statistics for a specific YouTube video.",
      annotations: READ_ONLY_TOOL_ANNOTATIONS,
      inputSchema: {
        video: z
          .string()
          .trim()
          .min(1)
          .describe(
            "YouTube video ID or URL. Supports youtube.com/watch, youtu.be, youtube.com/shorts, youtube.com/embed, and youtube.com/live URLs."
          ),
        detailLevel: z
          .enum(DETAIL_LEVELS)
          .default("full")
          .describe("Response verbosity: minimal, standard, or full (default)")
      },
      outputSchema: videoOutputSchema
    },
    withToolExecution("get_youtube_video", deps, async ({ video, detailLevel }) => {
      const videoId = extractYouTubeVideoId(video);

      if (!videoId) {
        throw new AppError(ERROR_CODES.INVALID_INPUT, "Invalid YouTube video ID or URL", {
          details: { input: video }
        });
      }

      const videos = await youtubeService.getVideosByIds([videoId]);
      const videoData = videos[0];

      if (!videoData) {
        throw new AppError(ERROR_CODES.NOT_FOUND, "Video not found", {
          details: { videoId }
        });
      }

      return createJsonToolResult(normalizeVideo(videoData, detailLevel));
    })
  );
}
