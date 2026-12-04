import { z } from "zod";
import { enrichVideoMetrics, getDurationBucket } from "../../analytics/metrics.js";
import { summarizeNumericDistribution } from "../../analytics/statistics.js";
import { normalizeChannel } from "../../normalizers/channel.js";
import { mapOrderedVideos } from "../../normalizers/video.js";
import {
  channelOutputSchema,
  READ_ONLY_TOOL_ANNOTATIONS,
  videoOutputSchema
} from "../../normalizers/schemas.js";
import { createJsonToolResult, withToolExecution } from "../../mcp/responses.js";
import { getEndpointQuotaCost } from "../../services/quota.js";
import { validateDateRange } from "../../utils/dates.js";
import { AppError, ERROR_CODES } from "../../utils/errors.js";

function classifyChannelSizeBucket(subscribers, hiddenSubscriberCount) {
  if (hiddenSubscriberCount === true || subscribers === null) {
    return "hiddenOrUnknown";
  }
  if (subscribers < 1000) return "under_1k";
  if (subscribers < 10000) return "1k_to_10k";
  if (subscribers < 100000) return "10k_to_100k";
  if (subscribers < 1000000) return "100k_to_1M";
  return "over_1M";
}

const analyzeNicheOutputSchema = {
  keyword: z.string(),
  filters: z.object({
    regionCode: z.string().nullable(),
    language: z.string().nullable(),
    publishedAfter: z.string().nullable(),
    publishedBefore: z.string().nullable()
  }),
  estimatedQuotaBudget: z.number().int(),
  estimatedMaxPlannedQuota: z.number().int(),
  sample: z.object({
    videosCount: z.number().int(),
    channelsCount: z.number().int(),
    unavailableVideoCount: z.number().int()
  }),
  channelSizeDistribution: z.record(z.string(), z.number().int()),
  durationBucketDistribution: z.record(z.string(), z.number().int()),
  viewsDistribution: z.record(z.string(), z.number().nullable()),
  observedTopTags: z.array(
    z.object({
      tag: z.string(),
      occurrences: z.number().int()
    })
  ),
  exploratoryCompetitionIndicators: z.object({
    uniqueChannelsInSample: z.number().int(),
    channelConcentrationRatio: z.number().nullable(),
    medianChannelSubscribers: z.number().nullable()
  }),
  channelsFound: z.array(channelOutputSchema),
  topRecentOrHighPerformingVideos: z.array(
    z.object({
      video: videoOutputSchema,
      metrics: z.record(z.string(), z.unknown())
    })
  ),
  limitationsAndBiases: z.array(z.string())
};

/**
 * Registers the `analyze_niche` exploratory research tool.
 * Strictly avoids fabricating search volume, revenue, or market demand estimates.
 */
export function registerAnalyzeNicheTool(server, deps) {
  const { youtubeService } = deps;

  server.registerTool(
    "analyze_niche",
    {
      title: "Analyze YouTube Niche (Exploratory)",
      description:
        "Perform exploratory niche research for a keyword using YouTube search, video enrichment, and channel size distribution within an explicit quota budget. Does not fabricate search volume, demand, or revenue.",
      annotations: READ_ONLY_TOOL_ANNOTATIONS,
      inputSchema: {
        keyword: z
          .string()
          .trim()
          .min(1)
          .describe("Niche keyword or topic query"),
        regionCode: z
          .string()
          .length(2)
          .optional()
          .describe("Optional two-letter country code (e.g. ES, US)"),
        language: z
          .string()
          .min(2)
          .optional()
          .describe("Optional relevance language code (e.g. es, en)"),
        publishedAfter: z
          .string()
          .datetime({ offset: true })
          .optional()
          .describe("Optional ISO 8601 start date"),
        publishedBefore: z
          .string()
          .datetime({ offset: true })
          .optional()
          .describe("Optional ISO 8601 end date"),
        maxVideos: z
          .number()
          .int()
          .min(5)
          .max(50)
          .default(25)
          .describe("Maximum number of videos to sample from search (5-50)"),
        maxChannels: z
          .number()
          .int()
          .min(1)
          .max(25)
          .default(15)
          .describe("Maximum number of unique channels from the sample to enrich (1-25)"),
        quotaBudget: z
          .number()
          .int()
          .min(100)
          .max(500)
          .default(150)
          .describe("Estimated YouTube API quota budget for this exploratory call (min 100 units)")
      },
      outputSchema: analyzeNicheOutputSchema
    },
    withToolExecution("analyze_niche", deps, async ({
      keyword,
      regionCode,
      language,
      publishedAfter,
      publishedBefore,
      maxVideos,
      maxChannels,
      quotaBudget
    }) => {
      validateDateRange(publishedAfter, publishedBefore);

      const plannedBaseCost =
        getEndpointQuotaCost("search.list") +
        getEndpointQuotaCost("videos.list") +
        getEndpointQuotaCost("channels.list");

      if (quotaBudget < getEndpointQuotaCost("search.list")) {
        throw new AppError(
          ERROR_CODES.INVALID_INPUT,
          "quotaBudget must be at least 100 units to run a YouTube search.list query",
          { details: { quotaBudget } }
        );
      }

      const searchData = await youtubeService.searchVideos({
        query: keyword,
        maxResults: maxVideos,
        order: "relevance",
        publishedAfter,
        publishedBefore,
        regionCode,
        language
      });

      const videoIds = [
        ...new Set(
          (searchData.items ?? [])
            .map(item => item?.id?.videoId)
            .filter(Boolean)
        )
      ];

      const canEnrichVideos =
        videoIds.length > 0 &&
        quotaBudget >= getEndpointQuotaCost("search.list") + getEndpointQuotaCost("videos.list");

      const rawVideos = canEnrichVideos ? await youtubeService.getVideosByIds(videoIds) : [];
      const { videos: fullVideos, unavailableCount } = mapOrderedVideos(videoIds, rawVideos, "full");
      const { videos: standardVideos } = mapOrderedVideos(videoIds, rawVideos, "standard");

      const uniqueChannelIds = [
        ...new Set(fullVideos.map(v => v.channelId).filter(Boolean))
      ].slice(0, maxChannels);

      const canEnrichChannels =
        uniqueChannelIds.length > 0 && quotaBudget >= plannedBaseCost;

      const rawChannels = canEnrichChannels
        ? await youtubeService.getChannelsByIds(uniqueChannelIds)
        : [];
      const channelsFound = rawChannels.map(ch => normalizeChannel(ch, "minimal"));
      const channelById = new Map(channelsFound.map(ch => [ch.id, ch]));

      const channelSizeDistribution = {
        under_1k: 0,
        "1k_to_10k": 0,
        "10k_to_100k": 0,
        "100k_to_1M": 0,
        over_1M: 0,
        hiddenOrUnknown: 0
      };
      for (const ch of channelsFound) {
        const bucket = classifyChannelSizeBucket(
          ch.statistics.subscribers,
          ch.statistics.hiddenSubscriberCount
        );
        channelSizeDistribution[bucket] += 1;
      }

      const durationBucketDistribution = {
        under_60s: 0,
        "60s_to_600s": 0,
        over_600s: 0,
        unknown: 0
      };
      const tagCounts = new Map();
      const enrichedEntries = [];

      for (let i = 0; i < fullVideos.length; i += 1) {
        const fullVideo = fullVideos[i];
        const standardVideo = standardVideos[i];
        const bucket = getDurationBucket(fullVideo.duration?.seconds ?? null);
        durationBucketDistribution[bucket] += 1;

        for (const tag of fullVideo.tags ?? []) {
          const normalizedTag = tag.trim().toLowerCase();
          if (normalizedTag) {
            tagCounts.set(normalizedTag, (tagCounts.get(normalizedTag) ?? 0) + 1);
          }
        }

        const ch = channelById.get(fullVideo.channelId);
        const metrics = enrichVideoMetrics(fullVideo, {
          channelSubscribers: ch?.statistics?.subscribers ?? null
        });
        enrichedEntries.push({
          video: standardVideo,
          metrics
        });
      }

      const observedTopTags = [...tagCounts.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 15)
        .map(([tag, occurrences]) => ({ tag, occurrences }));

      const topRecentOrHighPerformingVideos = [...enrichedEntries]
        .sort((a, b) => (b.metrics.viewsPerDay ?? -1) - (a.metrics.viewsPerDay ?? -1))
        .slice(0, 10);

      const allSampleChannelIds = fullVideos.map(v => v.channelId).filter(Boolean);
      const uniqueSampleChannelCount = new Set(allSampleChannelIds).size;
      const channelConcentrationRatio =
        allSampleChannelIds.length > 0
          ? Math.round((uniqueSampleChannelCount / allSampleChannelIds.length) * 100) / 100
          : null;

      const subscriberDist = summarizeNumericDistribution(
        channelsFound.map(ch => ch.statistics.subscribers)
      );

      const limitationsAndBiases = [
        "Exploratory sample derived from YouTube Data API search.list (order=relevance); does not represent the entire market or total search demand.",
        "YouTube Data API v3 does not provide keyword search volume, RPM, monetization, or revenue data; none of those metrics are estimated or invented.",
        `Sample contains ${fullVideos.length} videos and ${channelsFound.length} enriched channels.`
      ];
      if (!canEnrichChannels && uniqueChannelIds.length > 0) {
        limitationsAndBiases.push(
          `Channel enrichment skipped because quotaBudget (${quotaBudget}) was below ${plannedBaseCost} units.`
        );
      }

      return createJsonToolResult({
        keyword,
        filters: {
          regionCode: regionCode ?? null,
          language: language ?? null,
          publishedAfter: publishedAfter ?? null,
          publishedBefore: publishedBefore ?? null
        },
        estimatedQuotaBudget: quotaBudget,
        estimatedMaxPlannedQuota: plannedBaseCost,
        sample: {
          videosCount: fullVideos.length,
          channelsCount: channelsFound.length,
          unavailableVideoCount: unavailableCount
        },
        channelSizeDistribution,
        durationBucketDistribution,
        viewsDistribution: summarizeNumericDistribution(
          fullVideos.map(v => v.statistics?.views)
        ),
        observedTopTags,
        exploratoryCompetitionIndicators: {
          uniqueChannelsInSample: uniqueSampleChannelCount,
          channelConcentrationRatio,
          medianChannelSubscribers: subscriberDist.median
        },
        channelsFound,
        topRecentOrHighPerformingVideos,
        limitationsAndBiases
      });
    })
  );
}
