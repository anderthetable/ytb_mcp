import { z } from "zod";
import { normalizeCommentThread } from "../../normalizers/comment.js";
import { READ_ONLY_TOOL_ANNOTATIONS } from "../../normalizers/schemas.js";
import { createJsonToolResult, withToolExecution } from "../../mcp/responses.js";
import { AppError, ERROR_CODES } from "../../utils/errors.js";
import { extractYouTubeVideoId } from "../../utils/identifiers.js";

const replyCommentSchema = z.object({
  id: z.string().nullable(),
  author: z.string().nullable(),
  authorChannelId: z.string().nullable(),
  text: z.string().nullable(),
  publishedAt: z.string().nullable(),
  updatedAt: z.string().nullable(),
  likes: z.number().nullable()
});

const commentThreadOutputSchema = replyCommentSchema.extend({
  threadId: z.string().nullable(),
  replyCount: z.number().nullable(),
  isPublic: z.boolean().nullable(),
  replies: z.array(replyCommentSchema).optional(),
  repliesIncludedCount: z.number().int().optional(),
  repliesTruncated: z.boolean().optional()
});

const videoCommentsOutputSchema = {
  videoId: z.string(),
  order: z.enum(["relevance", "time"]),
  includeReplies: z.boolean(),
  count: z.number().int(),
  nextPageToken: z.string().nullable(),
  hasTruncatedReplies: z.boolean(),
  comments: z.array(commentThreadOutputSchema)
};

/**
 * Registers the `get_video_comments` MCP tool.
 */
export function registerGetVideoCommentsTool(server, deps) {
  const { youtubeService } = deps;

  server.registerTool(
    "get_video_comments",
    {
      title: "Get YouTube Video Comments",
      description:
        "Retrieve top-level comment threads (and optional inline replies) for a YouTube video. Distinguishes partial inline replies from complete threads.",
      annotations: READ_ONLY_TOOL_ANNOTATIONS,
      inputSchema: {
        video: z
          .string()
          .trim()
          .min(1)
          .describe("YouTube video ID or URL"),
        maxResults: z
          .number()
          .int()
          .min(1)
          .max(100)
          .default(20)
          .describe("Maximum number of top-level comment threads to return (1-100)"),
        order: z
          .enum(["relevance", "time"])
          .default("relevance")
          .describe("Sort order of comment threads"),
        pageToken: z
          .string()
          .trim()
          .min(1)
          .optional()
          .describe("Pagination token from a previous comments response"),
        includeReplies: z
          .boolean()
          .default(false)
          .describe(
            "Include inline top-level replies returned by commentThreads.list (note: YouTube caps inline replies and marks truncated threads)"
          )
      },
      outputSchema: videoCommentsOutputSchema
    },
    withToolExecution("get_video_comments", deps, async ({
      video,
      maxResults,
      order,
      pageToken,
      includeReplies
    }) => {
      const videoId = extractYouTubeVideoId(video);
      if (!videoId) {
        throw new AppError(ERROR_CODES.INVALID_INPUT, "Invalid YouTube video ID or URL", {
          details: { input: video }
        });
      }

      const data = await youtubeService.getCommentThreads({
        videoId,
        maxResults,
        order,
        pageToken,
        includeReplies
      });

      const comments = (data.items ?? []).map(thread =>
        normalizeCommentThread(thread, includeReplies)
      );

      const hasTruncatedReplies = includeReplies
        ? comments.some(comment => comment.repliesTruncated === true)
        : false;

      return createJsonToolResult({
        videoId,
        order,
        includeReplies,
        count: comments.length,
        nextPageToken: data.nextPageToken ?? null,
        hasTruncatedReplies,
        comments
      });
    })
  );
}
