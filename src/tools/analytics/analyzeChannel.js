import { z } from "zod";
import { analyzeChannelVideos } from "../../analytics/outliers.js";
import {
  channelOutputSchema,
  DETAIL_LEVELS,
  READ_ONLY_TOOL_ANNOTATIONS
} from "../../normalizers/schemas.js";
import { createJsonToolResult, withToolExecution } from "../../mcp/responses.js";
import { validateDateRange } from "../../utils/dates.js";
import { fetchChannelUploadsSample } from "./channelSample.js";

const distributionSchema = z.object({
  sampleSize: z.number().int(),
  min: z.number().nullable(),
  max: z.number().nullable(),
  mean: z.number().nullable(),
  median: z.number().nullable(),
  stdDev: z.number().nullable(),
  p25: z.number().nullable(),
  p75: z.number().nullable(),
  p90: z.number().nullable(),
  iqr: z.number().nullable()
});

const analyzeChannelOutputSchema = {
  channel: channelOutputSchema,
  sampleSize: z.number().int(),
  requestedMaxVideos: z.number().int(),
  pagesFetched: z.number().int(),
  unavailableCount: z.number().int(),
  dateRange: z.object({
    publishedAfter: z.string().nullable(),
    publishedBefore: z.string().nullable()
  }),
  publishingFrequency: z.object({
    sampleSpanDays: z.number().nullable(),
    avgDaysBetweenUploads: z.number().nullable(),
    uploadsPerWeekInSample: z.number().nullable(),
    uploadsPerMonthInSample: z.number().nullable(),
    byMonth: z.array(
      z.object({
        period: z.string(),
        uploads: z.number().int()
      })
    )
  }),
  durationSeconds: distributionSchema,
  viewsDistribution: distributionSchema,
  likesDistribution: distributionSchema,
  commentsDistribution: distributionSchema,
  viewsPerDayDistribution: distributionSchema,
  engagementRatePercent: distributionSchema,
  likeRatePercent: distributionSchema,
  viewsToSubscribersDistribution: distributionSchema,
  topVideos: z.array(z.record(z.string(), z.unknown())),
  bottomVideos: z.array(z.record(z.string(), z.unknown())),
  limitations: z.array(z.string())
};

/**
 * Registers the `analyze_channel` MCP analytical tool.
 */
export function registerAnalyzeChannelTool(server, deps) {
  const { youtubeService, limits } = deps;

  server.registerTool(
    "analyze_channel",
    {
      title: "Analyze YouTube Channel",
      description:
        "Analyze a YouTube channel's recent upload sample: publishing cadence, typical duration, mean/median performance, view distribution, engagement metrics, top/bottom videos, and explicit sample limitations.",
      annotations: READ_ONLY_TOOL_ANNOTATIONS,
      inputSchema: {
        channel: z
          .string()
          .trim()
          .min(1)
          .describe("YouTube channel ID, @handle, or URL"),
        maxVideos: z
          .number()
          .int()
          .min(1)
          .max(100)
          .default(30)
          .describe("Maximum number of recent uploaded videos to analyze (1-100)"),
        publishedAfter: z
          .string()
          .datetime({ offset: true })
          .optional()
          .describe("Only analyze videos published at or after this ISO 8601 date"),
        publishedBefore: z
          .string()
          .datetime({ offset: true })
          .optional()
          .describe("Only analyze videos published before or at this ISO 8601 date"),
        detailLevel: z
          .enum(DETAIL_LEVELS)
          .default("standard")
          .describe("Sample video detail level used internally: minimal, standard (default), or full")
      },
      outputSchema: analyzeChannelOutputSchema
    },
    withToolExecution("analyze_channel", deps, async ({
      channel,
      maxVideos,
      publishedAfter,
      publishedBefore,
      detailLevel
    }) => {
      validateDateRange(publishedAfter, publishedBefore);

      const sample = await fetchChannelUploadsSample(youtubeService, {
        channel,
        maxVideos,
        publishedAfter,
        publishedBefore,
        maxPages: limits?.maxPagesPerOperation ?? 5,
        detailLevel
      });

      const analysis = analyzeChannelVideos(sample.channel, sample.videos);
      const limitations = [...analysis.limitations];

      if (sample.truncatedByPageLimit) {
        limitations.push("Channel sampling stopped early due to maxPagesPerOperation safety limit.");
      }
      if (sample.unavailableCount > 0) {
        limitations.push(`${sample.unavailableCount} private or deleted item(s) in the uploads playlist were excluded.`);
      }

      return createJsonToolResult({
        channel: sample.channel,
        sampleSize: analysis.sampleSize,
        requestedMaxVideos: maxVideos,
        pagesFetched: sample.pagesFetched,
        unavailableCount: sample.unavailableCount,
        dateRange: {
          publishedAfter: publishedAfter ?? null,
          publishedBefore: publishedBefore ?? null
        },
        publishingFrequency: analysis.publishingFrequency,
        durationSeconds: analysis.durationSeconds,
        viewsDistribution: analysis.viewsDistribution,
        likesDistribution: analysis.likesDistribution,
        commentsDistribution: analysis.commentsDistribution,
        viewsPerDayDistribution: analysis.viewsPerDayDistribution,
        engagementRatePercent: analysis.engagementRatePercent,
        likeRatePercent: analysis.likeRatePercent,
        viewsToSubscribersDistribution: analysis.viewsToSubscribersDistribution,
        topVideos: analysis.topVideos,
        bottomVideos: analysis.bottomVideos,
        limitations
      });
    })
  );
}
