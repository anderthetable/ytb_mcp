import { getAgeInDays } from "../utils/dates.js";
import { enrichVideoMetrics } from "./metrics.js";
import {
  groupByPeriod,
  interquartileRange,
  median,
  roundMetric,
  summarizeNumericDistribution
} from "./statistics.js";

export const DEFAULT_MIN_SAMPLE_SIZE = 5;

/**
 * Detects outlier videos within a channel's comparable sample.
 * Groups by neutral duration bucket when enough peers exist (>= minSampleSize);
 * otherwise falls back to the overall sample median and documents the basis.
 */
export function detectChannelOutliers(
  videos,
  {
    channelSubscribers = null,
    minOutlierScore = 2.0,
    minSampleSize = DEFAULT_MIN_SAMPLE_SIZE,
    maxAgeDays,
    maxResults = 10,
    referenceMs = Date.now()
  } = {}
) {
  const filteredVideos = videos.filter(video => {
    if (maxAgeDays === undefined) {
      return true;
    }
    const age = getAgeInDays(video.publishedAt, referenceMs);
    return age !== null && age <= maxAgeDays;
  });

  const enriched = filteredVideos.map(video => ({
    video,
    metrics: enrichVideoMetrics(video, { channelSubscribers, referenceMs })
  }));

  const withViews = enriched.filter(item => typeof item.video.statistics?.views === "number");
  const overallMedianViews = median(withViews.map(item => item.video.statistics.views));
  const iqrStats = interquartileRange(withViews.map(item => item.video.statistics.views));

  const insufficientSample = withViews.length < minSampleSize;
  const limitations = [
    "outlierScore compares view counts against the median of the retrieved video sample, not all lifetime uploads unless the full channel was sampled."
  ];

  if (insufficientSample) {
    limitations.push(
      `Sample size (${withViews.length}) is below minimum threshold (${minSampleSize}); outlier results are exploratory and not statistically reliable.`
    );
  }

  // Group peers by duration bucket for fairer comparison when bucket has enough peers
  const viewsByBucket = new Map();
  for (const item of withViews) {
    const bucket = item.metrics.durationBucket;
    if (!viewsByBucket.has(bucket)) {
      viewsByBucket.set(bucket, []);
    }
    viewsByBucket.get(bucket).push(item.video.statistics.views);
  }

  const scored = [];
  for (const item of withViews) {
    const views = item.video.statistics.views;
    const bucket = item.metrics.durationBucket;
    const bucketViews = viewsByBucket.get(bucket) ?? [];
    const useBucket = bucket !== "unknown" && bucketViews.length >= minSampleSize;
    const comparableViews = useBucket ? bucketViews : withViews.map(v => v.video.statistics.views);
    const comparableMedian = median(comparableViews);

    if (comparableMedian === null || comparableMedian <= 0) {
      continue;
    }

    const outlierScore = views / comparableMedian;
    if (outlierScore >= minOutlierScore) {
      scored.push({
        video: item.video,
        metrics: item.metrics,
        outlierScore: roundMetric(outlierScore, 2),
        comparableMedianViews: roundMetric(comparableMedian, 2),
        comparableSampleSize: comparableViews.length,
        comparisonBasis: useBucket ? `duration_bucket:${bucket}` : "overall_sample",
        exceedsIqrUpperFence:
          iqrStats.upperFence !== null ? views > iqrStats.upperFence : null
      });
    }
  }

  scored.sort((a, b) => (b.outlierScore ?? 0) - (a.outlierScore ?? 0));

  return {
    sampleSize: withViews.length,
    insufficientSample,
    minSampleSize,
    overallMedianViews: roundMetric(overallMedianViews, 2),
    iqrUpperFence: roundMetric(iqrStats.upperFence, 2),
    outliers: insufficientSample ? [] : scored.slice(0, maxResults),
    exploratoryCandidates: insufficientSample ? scored.slice(0, maxResults) : [],
    limitations
  };
}

/**
 * Computes comprehensive descriptive statistics for a channel's sampled videos.
 */
export function analyzeChannelVideos(
  channel,
  videos,
  { referenceMs = Date.now(), minSampleSize = DEFAULT_MIN_SAMPLE_SIZE } = {}
) {
  const channelSubscribers = channel?.statistics?.subscribers ?? null;
  const enriched = videos.map(video => ({
    video,
    metrics: enrichVideoMetrics(video, { channelSubscribers, referenceMs })
  }));

  const viewsList = enriched.map(e => e.video.statistics?.views);
  const likesList = enriched.map(e => e.video.statistics?.likes);
  const commentsList = enriched.map(e => e.video.statistics?.comments);
  const durationsList = enriched.map(e => e.video.duration?.seconds);
  const viewsPerDayList = enriched.map(e => e.metrics.viewsPerDay);
  const engagementList = enriched.map(e => e.metrics.engagementRate);
  const likeRateList = enriched.map(e => e.metrics.likeRate);
  const v2sList = enriched.map(e => e.metrics.viewsToSubscribers);

  const sortedByDate = [...enriched]
    .filter(e => Number.isFinite(Date.parse(e.video.publishedAt ?? "")))
    .sort((a, b) => Date.parse(a.video.publishedAt) - Date.parse(b.video.publishedAt));

  let publishingFrequency = {
    sampleSpanDays: null,
    avgDaysBetweenUploads: null,
    uploadsPerWeekInSample: null,
    uploadsPerMonthInSample: null,
    byMonth: []
  };

  if (sortedByDate.length >= 2) {
    const firstMs = Date.parse(sortedByDate[0].video.publishedAt);
    const lastMs = Date.parse(sortedByDate[sortedByDate.length - 1].video.publishedAt);
    const spanDays = Math.max((lastMs - firstMs) / 86400000, 0);
    const intervals = sortedByDate.length - 1;

    publishingFrequency = {
      sampleSpanDays: roundMetric(spanDays, 2),
      avgDaysBetweenUploads: spanDays > 0 ? roundMetric(spanDays / intervals, 2) : 0,
      uploadsPerWeekInSample: spanDays >= 1 ? roundMetric((sortedByDate.length / spanDays) * 7, 2) : null,
      uploadsPerMonthInSample: spanDays >= 1 ? roundMetric((sortedByDate.length / spanDays) * 30.4375, 2) : null,
      byMonth: groupByPeriod(sortedByDate, {
        getDate: item => item.video.publishedAt,
        period: "month"
      }).map(bucket => ({ period: bucket.period, uploads: bucket.count }))
    };
  } else if (sortedByDate.length === 1) {
    publishingFrequency.byMonth = [
      { period: sortedByDate[0].video.publishedAt.slice(0, 7), uploads: 1 }
    ];
  }

  const byViewsDesc = [...enriched]
    .filter(e => typeof e.video.statistics?.views === "number")
    .sort((a, b) => b.video.statistics.views - a.video.statistics.views);

  const topVideos = byViewsDesc.slice(0, 5).map(item => ({
    id: item.video.id,
    title: item.video.title,
    url: item.video.url,
    publishedAt: item.video.publishedAt,
    views: item.video.statistics.views,
    likes: item.video.statistics.likes,
    comments: item.video.statistics.comments,
    ...item.metrics
  }));

  const bottomVideos = [...byViewsDesc]
    .reverse()
    .slice(0, 5)
    .map(item => ({
      id: item.video.id,
      title: item.video.title,
      url: item.video.url,
      publishedAt: item.video.publishedAt,
      views: item.video.statistics.views,
      likes: item.video.statistics.likes,
      comments: item.video.statistics.comments,
      ...item.metrics
    }));

  const limitations = [];
  if (videos.length < minSampleSize) {
    limitations.push(
      `Small sample size (${videos.length} videos); averages and percentiles may be unstable.`
    );
  }
  if (channel?.statistics?.hiddenSubscriberCount === true) {
    limitations.push("Channel subscriber count is hidden; viewsToSubscribers cannot be computed.");
  }
  const missingCommentsCount = enriched.filter(e => e.video.statistics?.comments === null).length;
  if (missingCommentsCount > 0) {
    limitations.push(
      `${missingCommentsCount} video(s) have missing/disabled comment counts; engagementRate is omitted for those items instead of assuming 0 comments.`
    );
  }
  const subDayVideos = enriched.filter(e => e.metrics.ageInDays !== null && e.metrics.ageInDays < 1).length;
  if (subDayVideos > 0) {
    limitations.push(
      `${subDayVideos} video(s) are less than 1 day old; viewsPerDay represents cumulative average since publication and can be volatile for very recent uploads.`
    );
  }

  return {
    sampleSize: videos.length,
    publishingFrequency,
    durationSeconds: summarizeNumericDistribution(durationsList),
    viewsDistribution: summarizeNumericDistribution(viewsList),
    likesDistribution: summarizeNumericDistribution(likesList),
    commentsDistribution: summarizeNumericDistribution(commentsList),
    viewsPerDayDistribution: summarizeNumericDistribution(viewsPerDayList),
    engagementRatePercent: summarizeNumericDistribution(engagementList),
    likeRatePercent: summarizeNumericDistribution(likeRateList),
    viewsToSubscribersDistribution: summarizeNumericDistribution(v2sList),
    topVideos,
    bottomVideos,
    limitations
  };
}
