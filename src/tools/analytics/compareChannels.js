import { z } from "zod";
import { analyzeChannelVideos } from "../../analytics/outliers.js";
import { READ_ONLY_TOOL_ANNOTATIONS } from "../../normalizers/schemas.js";
import { createJsonToolResult, withToolExecution } from "../../mcp/responses.js";
import { validateDateRange } from "../../utils/dates.js";
import { fetchChannelUploadsSample } from "./channelSample.js";

const comparedChannelSchema = z.object({
  id: z.string().nullable(),
  title: z.string().nullable(),
  customUrl: z.string().nullable(),
  subscribers: z.number().nullable(),
  hiddenSubscriberCount: z.boolean().nullable(),
  lifetimeViews: z.number().nullable(),
  lifetimeVideos: z.number().nullable(),
  sampleSize: z.number().int(),
  sampleSpanDays: z.number().nullable(),
  uploadsPerMonthInSample: z.number().nullable(),
  medianViews: z.number().nullable(),
  meanViews: z.number().nullable(),
  medianViewsPerDay: z.number().nullable(),
  medianEngagementRatePercent: z.number().nullable(),
  medianViewsToSubscribers: z.number().nullable(),
  medianDurationSeconds: z.number().nullable(),
  limitations: z.array(z.string())
});

const compareChannelsOutputSchema = {
  channelsCount: z.number().int(),
  videosPerChannelRequested: z.number().int(),
  dateRange: z.object({
    publishedAfter: z.string().nullable(),
    publishedBefore: z.string().nullable()
  }),
  comparabilityWarnings: z.array(z.string()),
  channels: z.array(comparedChannelSchema)
};

/**
 * Registers the `compare_channels` MCP analytical tool.
 */
export function registerCompareChannelsTool(server, deps) {
  const { youtubeService, limits } = deps;

  server.registerTool(
    "compare_channels",
    {
      title: "Compare YouTube Channels",
      description:
        "Compare 2 to 5 YouTube channels using homogeneous sample metrics, explaining sample size and publishing-window differences instead of producing misleading rankings.",
      annotations: READ_ONLY_TOOL_ANNOTATIONS,
      inputSchema: {
        channels: z
          .array(z.string().trim().min(1))
          .min(2)
          .max(5)
          .describe("List of 2 to 5 YouTube channel IDs, @handles, or URLs"),
        videosPerChannel: z
          .number()
          .int()
          .min(5)
          .max(50)
          .default(20)
          .describe("Number of recent videos to sample per channel (5-50)"),
        publishedAfter: z
          .string()
          .datetime({ offset: true })
          .optional()
          .describe("Normalize comparison window: only include videos published at or after this ISO 8601 date"),
        publishedBefore: z
          .string()
          .datetime({ offset: true })
          .optional()
          .describe("Normalize comparison window: only include videos published before or at this ISO 8601 date")
      },
      outputSchema: compareChannelsOutputSchema
    },
    withToolExecution("compare_channels", deps, async ({
      channels: channelInputs,
      videosPerChannel,
      publishedAfter,
      publishedBefore
    }) => {
      validateDateRange(publishedAfter, publishedBefore);

      const comparisons = [];
      for (const input of channelInputs) {
        const sample = await fetchChannelUploadsSample(youtubeService, {
          channel: input,
          maxVideos: videosPerChannel,
          publishedAfter,
          publishedBefore,
          maxPages: limits?.maxPagesPerOperation ?? 5,
          detailLevel: "standard"
        });

        const analysis = analyzeChannelVideos(sample.channel, sample.videos);
        comparisons.push({
          id: sample.channel.id,
          title: sample.channel.title,
          customUrl: sample.channel.customUrl,
          subscribers: sample.channel.statistics.subscribers,
          hiddenSubscriberCount: sample.channel.statistics.hiddenSubscriberCount,
          lifetimeViews: sample.channel.statistics.views,
          lifetimeVideos: sample.channel.statistics.videos,
          sampleSize: analysis.sampleSize,
          sampleSpanDays: analysis.publishingFrequency.sampleSpanDays,
          uploadsPerMonthInSample: analysis.publishingFrequency.uploadsPerMonthInSample,
          medianViews: analysis.viewsDistribution.median,
          meanViews: analysis.viewsDistribution.mean,
          medianViewsPerDay: analysis.viewsPerDayDistribution.median,
          medianEngagementRatePercent: analysis.engagementRatePercent.median,
          medianViewsToSubscribers: analysis.viewsToSubscribersDistribution.median,
          medianDurationSeconds: analysis.durationSeconds.median,
          limitations: analysis.limitations
        });
      }

      const comparabilityWarnings = [];
      const sampleSizes = comparisons.map(c => c.sampleSize);
      if (Math.min(...sampleSizes) !== Math.max(...sampleSizes)) {
        comparabilityWarnings.push(
          `Sample sizes differ across channels (${sampleSizes.join(", ")}); direct comparisons should account for sample size differences.`
        );
      }

      const spans = comparisons.map(c => c.sampleSpanDays).filter(s => typeof s === "number");
      if (spans.length >= 2 && Math.max(...spans) > Math.max(1, Math.min(...spans)) * 2) {
        comparabilityWarnings.push(
          "Channels cover substantially different publication time spans in this sample; consider passing publishedAfter/publishedBefore to align time windows."
        );
      }

      if (comparisons.some(c => c.hiddenSubscriberCount === true)) {
        comparabilityWarnings.push(
          "One or more channels hide subscriber counts; subscriber-normalized metrics are omitted for those channels."
        );
      }

      return createJsonToolResult({
        channelsCount: comparisons.length,
        videosPerChannelRequested: videosPerChannel,
        dateRange: {
          publishedAfter: publishedAfter ?? null,
          publishedBefore: publishedBefore ?? null
        },
        comparabilityWarnings,
        channels: comparisons
      });
    })
  );
}
