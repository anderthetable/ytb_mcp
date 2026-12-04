import { parseStatisticCount, truncateText } from "./common.js";

const STANDARD_DESCRIPTION_MAX_CHARS = 500;

/**
 * Normalizes a raw YouTube Data API v3 channel resource into a consistent DTO.
 * Preserves hidden subscriber status and represents unknown/hidden counts as null.
 *
 * @param {Record<string, any>} channel
 * @param {"minimal" | "standard" | "full"} [detailLevel="full"]
 */
export function normalizeChannel(channel, detailLevel = "full") {
  const snippet = channel?.snippet ?? {};
  const thumbnails = snippet.thumbnails ?? {};
  const statistics = channel?.statistics ?? {};
  const contentDetails = channel?.contentDetails ?? {};

  const hiddenSubscriberCount =
    typeof statistics.hiddenSubscriberCount === "boolean"
      ? statistics.hiddenSubscriberCount
      : null;

  const subscribers =
    hiddenSubscriberCount === true
      ? null
      : parseStatisticCount(statistics.subscriberCount);

  const minimal = {
    id: channel?.id ?? null,
    title: snippet.title ?? null,
    customUrl: snippet.customUrl ?? null,
    publishedAt: snippet.publishedAt ?? null,
    statistics: {
      subscribers,
      hiddenSubscriberCount,
      views: parseStatisticCount(statistics.viewCount),
      videos: parseStatisticCount(statistics.videoCount)
    },
    uploadsPlaylistId: contentDetails.relatedPlaylists?.uploads ?? null
  };

  if (detailLevel === "minimal") {
    return minimal;
  }

  const resolvedThumbnails = {
    default: thumbnails.default?.url ?? null,
    medium: thumbnails.medium?.url ?? null,
    high: thumbnails.high?.url ?? null
  };

  if (detailLevel === "standard") {
    return {
      ...minimal,
      description: truncateText(snippet.description ?? null, STANDARD_DESCRIPTION_MAX_CHARS),
      thumbnails: resolvedThumbnails
    };
  }

  return {
    ...minimal,
    description: snippet.description ?? null,
    thumbnails: resolvedThumbnails
  };
}
