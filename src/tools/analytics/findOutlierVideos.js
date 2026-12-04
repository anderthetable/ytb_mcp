import { z } from "zod";
import { DEFAULT_MIN_SAMPLE_SIZE, detectChannelOutliers } from "../../analytics/outliers.js";
import { normalizeVideo } from "../../normalizers/video.js";
import {
  channelOutputSchema,
  DETAIL_LEVELS,
  READ_ONLY_TOOL_ANNOTATIONS,
  videoOutputSchema
} from "../../normalizers/schemas.js";
import { createJsonToolResult, withToolExecution } from "../../mcp/responses.js";
import { fetchChannelUploadsSample } from "./channelSample.js";

const outlierEntrySchema = z.object({
  outlierScore: z.number(),
  comparableMedianViews: z.number(),
  comparableSampleSize: z.number().int(),
  comparisonBasis: z.string(),
  exceedsIqrUpperFence: z.boolean().nullable(),
  metrics: z.record(z.string(), z.unknown()),
  video: videoOutputSchema
});

const findOutliersOutputSchema = {
  channel: channelOutputSchema,
  sampleSize: z.number().int(),
  comparableSampleSize: z.number().int(),
  insufficientSample: z.boolean(),
  minSampleSize: z.number().int(),
  minOutlierScore: z.number(),
  overallMedianViews: z.number().nullable(),
  iqrUpperFence: z.number().nullable(),
  outliers: z.array(outlierEntrySchema),
  exploratoryCandidates: z.array(outlierEntrySchema),
  limitations: z.array(z.string())
};

/**
 * Registers the `find_outlier_videos` MCP analytical tool.
 */
export function registerFindOutlierVideosTool(server, deps) {
  const { youtubeService, limits } = deps;

  server.registerTool(
    "find_outlier_videos",
    {
      title: "Find Channel Outlier Videos",
      description:
        "Detect videos that significantly outperformed comparable uploads on the same channel, guarding against small sample sizes.",
      annotations: READ_ONLY_TOOL_ANNOTATIONS,
      inputSchema: {
        channel: z
          .string()
          .trim()
          .min(1)
          .describe("YouTube channel ID, @handle, or URL"),
        sampleSize: z
          .number()
          .int()
          .min(1)
          .max(100)
          .default(30)
          .describe("Number of recent channel videos to sample (1-100)"),
        minOutlierScore: z
          .number()
          .min(1.1)
          .max(100)
          .default(2.0)
          .describe("Minimum ratio of video views to comparable median views"),
        maxAgeDays: z
          .number()
          .int()
          .min(1)
          .max(3650)
          .optional()
          .describe("Optional maximum video age in days to include in comparison"),
        maxResults: z
          .number()
          .int()
          .min(1)
          .max(25)
          .default(10)
          .describe("Maximum number of outlier videos to return (1-25)"),
        detailLevel: z
          .enum(DETAIL_LEVELS)
          .default("minimal")
          .describe("Video payload detail level: minimal (default), standard, or full")
      },
      outputSchema: findOutliersOutputSchema
    },
    withToolExecution("find_outlier_videos", deps, async ({
      channel,
      sampleSize,
      minOutlierScore,
      maxAgeDays,
      maxResults,
      detailLevel
    }) => {
      const sample = await fetchChannelUploadsSample(youtubeService, {
        channel,
        maxVideos: sampleSize,
        maxPages: limits?.maxPagesPerOperation ?? 5,
        detailLevel: "full"
      });

      const result = detectChannelOutliers(sample.videos, {
        channelSubscribers: sample.channel.statistics?.subscribers ?? null,
        minOutlierScore,
        minSampleSize: DEFAULT_MIN_SAMPLE_SIZE,
        maxAgeDays,
        maxResults
      });

      const formatEntry = entry => ({
        outlierScore: entry.outlierScore,
        comparableMedianViews: entry.comparableMedianViews,
        comparableSampleSize: entry.comparableSampleSize,
        comparisonBasis: entry.comparisonBasis,
        exceedsIqrUpperFence: entry.exceedsIqrUpperFence,
        metrics: entry.metrics,
        video:
          detailLevel === "full"
            ? entry.video
            : normalizeVideo(
                {
                  id: entry.video.id,
                  snippet: {
                    title: entry.video.title,
                    channelTitle: entry.video.channel,
                    channelId: entry.video.channelId,
                    publishedAt: entry.video.publishedAt,
                    description: entry.video.description,
                    tags: entry.video.tags,
                    thumbnails: entry.video.thumbnail
                      ? { high: { url: entry.video.thumbnail } }
                      : {}
                  },
                  contentDetails: {
                    duration: entry.video.duration?.iso
                  },
                  statistics: {
                    viewCount: entry.video.statistics?.views,
                    likeCount: entry.video.statistics?.likes,
                    commentCount: entry.video.statistics?.comments
                  }
                },
                detailLevel
              )
      });

      return createJsonToolResult({
        channel: sample.channel,
        sampleSize: sample.videos.length,
        comparableSampleSize: result.sampleSize,
        insufficientSample: result.insufficientSample,
        minSampleSize: result.minSampleSize,
        minOutlierScore,
        overallMedianViews: result.overallMedianViews,
        iqrUpperFence: result.iqrUpperFence,
        outliers: result.outliers.map(formatEntry),
        exploratoryCandidates: result.exploratoryCandidates.map(formatEntry),
        limitations: result.limitations
      });
    })
  );
}
