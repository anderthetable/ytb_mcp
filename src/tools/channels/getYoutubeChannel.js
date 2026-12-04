import { z } from "zod";
import { normalizeChannel } from "../../normalizers/channel.js";
import {
  channelOutputSchema,
  DETAIL_LEVELS,
  READ_ONLY_TOOL_ANNOTATIONS
} from "../../normalizers/schemas.js";
import { createJsonToolResult, withToolExecution } from "../../mcp/responses.js";
import { AppError, ERROR_CODES } from "../../utils/errors.js";

/**
 * Registers the `get_youtube_channel` MCP tool.
 */
export function registerGetYoutubeChannelTool(server, deps) {
  const { youtubeService } = deps;

  server.registerTool(
    "get_youtube_channel",
    {
      title: "Get YouTube Channel",
      description:
        "Get detailed information and statistics about a specific YouTube channel.",
      annotations: READ_ONLY_TOOL_ANNOTATIONS,
      inputSchema: {
        channel: z
          .string()
          .trim()
          .min(1)
          .describe("YouTube channel ID, @handle, or YouTube channel URL."),
        detailLevel: z
          .enum(DETAIL_LEVELS)
          .default("full")
          .describe("Response verbosity: minimal, standard, or full (default)")
      },
      outputSchema: channelOutputSchema
    },
    withToolExecution("get_youtube_channel", deps, async ({ channel, detailLevel }) => {
      const channelData = await youtubeService.getChannel(channel);

      if (!channelData) {
        throw new AppError(ERROR_CODES.NOT_FOUND, "YouTube channel not found", {
          details: { input: channel }
        });
      }

      return createJsonToolResult(normalizeChannel(channelData, detailLevel));
    })
  );
}
