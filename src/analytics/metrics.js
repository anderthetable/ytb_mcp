import { getAgeInDays } from "../utils/dates.js";
import { roundMetric } from "./statistics.js";

/**
 * Average views per day since publication.
 * Represents cumulative lifetime average, not current growth velocity.
 */
export function computeViewsPerDay(views, publishedAt, referenceMs = Date.now()) {
  if (typeof views !== "number" || !Number.isFinite(views) || views < 0) {
    return null;
  }
  const ageInDays = getAgeInDays(publishedAt, referenceMs);
  if (ageInDays === null || ageInDays <= 0) {
    return null;
  }
  return views / ageInDays;
}

/**
 * Engagement rate = (likes + comments) / views * 100.
 * Returns null if views <= 0 or if either likes or comments is missing/null,
 * avoiding silent coercion of disabled comments to zero.
 */
export function computeEngagementRate(views, likes, comments) {
  if (
    typeof views !== "number" ||
    !Number.isFinite(views) ||
    views <= 0 ||
    typeof likes !== "number" ||
    !Number.isFinite(likes) ||
    typeof comments !== "number" ||
    !Number.isFinite(comments)
  ) {
    return null;
  }
  return ((likes + comments) / views) * 100;
}

export function computeRatioPercent(numerator, denominator) {
  if (
    typeof numerator !== "number" ||
    !Number.isFinite(numerator) ||
    typeof denominator !== "number" ||
    !Number.isFinite(denominator) ||
    denominator <= 0
  ) {
    return null;
  }
  return (numerator / denominator) * 100;
}

/**
 * Views-to-subscribers ratio. Never computed when subscribers are hidden/unknown or <= 0.
 */
export function computeViewsToSubscribers(views, subscribers) {
  if (
    typeof views !== "number" ||
    !Number.isFinite(views) ||
    typeof subscribers !== "number" ||
    !Number.isFinite(subscribers) ||
    subscribers <= 0
  ) {
    return null;
  }
  return views / subscribers;
}

/**
 * Neutral duration bucket without misclassifying all short videos as Shorts.
 */
export function getDurationBucket(seconds) {
  if (typeof seconds !== "number" || !Number.isFinite(seconds) || seconds < 0) {
    return "unknown";
  }
  if (seconds < 60) {
    return "under_60s";
  }
  if (seconds <= 600) {
    return "60s_to_600s";
  }
  return "over_600s";
}

export function enrichVideoMetrics(video, { channelSubscribers = null, referenceMs = Date.now() } = {}) {
  const views = video?.statistics?.views ?? null;
  const likes = video?.statistics?.likes ?? null;
  const comments = video?.statistics?.comments ?? null;
  const ageInDays = getAgeInDays(video?.publishedAt, referenceMs);

  return {
    ageInDays: roundMetric(ageInDays, 2),
    viewsPerDay: roundMetric(computeViewsPerDay(views, video?.publishedAt, referenceMs), 2),
    engagementRate: roundMetric(computeEngagementRate(views, likes, comments), 3),
    likeRate: roundMetric(computeRatioPercent(likes, views), 3),
    commentRate: roundMetric(computeRatioPercent(comments, views), 3),
    viewsToSubscribers: roundMetric(computeViewsToSubscribers(views, channelSubscribers), 4),
    durationBucket: getDurationBucket(video?.duration?.seconds ?? null)
  };
}
