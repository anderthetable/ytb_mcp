import { parseYouTubeDuration } from "../utils/duration.js";
import { parseStatisticCount, truncateText } from "./common.js";

const STANDARD_DESCRIPTION_MAX_CHARS = 500;

/**
 * Normalizes a raw YouTube Data API v3 video resource into a consistent DTO.
 * Missing statistics or durations remain null instead of 0.
 *
 * @param {Record<string, any>} video
 * @param {"minimal" | "standard" | "full"} [detailLevel="full"]
 */
export function normalizeVideo(video, detailLevel = "full") {
  const id = video?.id ?? null;
  const snippet = video?.snippet ?? {};
  const thumbnails = snippet.thumbnails ?? {};
  const statistics = video?.statistics ?? {};
  const contentDetails = video?.contentDetails ?? {};

  const minimal = {
    id,
    title: snippet.title ?? null,
    url: id ? `https://www.youtube.com/watch?v=${id}` : null,
    channel: snippet.channelTitle ?? null,
    channelId: snippet.channelId ?? null,
    publishedAt: snippet.publishedAt ?? null,
    statistics: {
      views: parseStatisticCount(statistics.viewCount),
      likes: parseStatisticCount(statistics.likeCount),
      comments: parseStatisticCount(statistics.commentCount)
    }
  };

  if (detailLevel === "minimal") {
    return minimal;
  }

  const thumbnail =
    thumbnails.high?.url ??
    thumbnails.medium?.url ??
    thumbnails.default?.url ??
    null;

  const duration = parseYouTubeDuration(contentDetails.duration);

  if (detailLevel === "standard") {
    return {
      ...minimal,
      description: truncateText(snippet.description ?? null, STANDARD_DESCRIPTION_MAX_CHARS),
      thumbnail,
      duration
    };
  }

  return {
    ...minimal,
    description: snippet.description ?? null,
    thumbnail,
    tags: Array.isArray(snippet.tags) ? snippet.tags : [],
    duration
  };
}

/**
 * Maps raw YouTube video resources back into the requested ID order,
 * tracking any unavailable/private/deleted video IDs.
 *
 * @param {string[]} orderedIds
 * @param {Record<string, any>[]} rawVideos
 * @param {"minimal" | "standard" | "full"} [detailLevel="standard"]
 */
export function mapOrderedVideos(orderedIds, rawVideos, detailLevel = "standard") {
  const byId = new Map(
    rawVideos.map(video => [video.id, normalizeVideo(video, detailLevel)])
  );
  const videos = [];
  const unavailableVideoIds = [];

  for (const id of orderedIds) {
    const item = byId.get(id);
    if (item) {
      videos.push(item);
    } else {
      unavailableVideoIds.push(id);
    }
  }

  return {
    videos,
    unavailableVideoIds,
    unavailableCount: unavailableVideoIds.length
  };
}

