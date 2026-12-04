import { parseStatisticCount, truncateText } from "./common.js";

const STANDARD_DESCRIPTION_MAX_CHARS = 500;

/**
 * Normalizes a raw YouTube Data API v3 playlist resource.
 *
 * @param {Record<string, any>} playlist
 * @param {"minimal" | "standard" | "full"} [detailLevel="full"]
 */
export function normalizePlaylist(playlist, detailLevel = "full") {
  const id = playlist?.id ?? null;
  const snippet = playlist?.snippet ?? {};
  const thumbnails = snippet.thumbnails ?? {};
  const contentDetails = playlist?.contentDetails ?? {};
  const status = playlist?.status ?? {};

  const minimal = {
    id,
    title: snippet.title ?? null,
    url: id ? `https://www.youtube.com/playlist?list=${id}` : null,
    channel: snippet.channelTitle ?? null,
    channelId: snippet.channelId ?? null,
    publishedAt: snippet.publishedAt ?? null,
    itemCount: parseStatisticCount(contentDetails.itemCount),
    privacyStatus: status.privacyStatus ?? null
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
    thumbnails: resolvedThumbnails,
    tags: Array.isArray(snippet.tags) ? snippet.tags : [],
    podcastStatus: status.podcastStatus ?? null
  };
}
