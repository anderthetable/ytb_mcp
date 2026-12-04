import { normalizeChannel } from "../../normalizers/channel.js";
import { mapOrderedVideos } from "../../normalizers/video.js";
import { AppError, ERROR_CODES } from "../../utils/errors.js";

/**
 * Fetches a paginated sample of a channel's uploaded videos, respecting
 * operation page limits and optional publication date window.
 */
export async function fetchChannelUploadsSample(
  youtubeService,
  {
    channel,
    maxVideos = 30,
    publishedAfter,
    publishedBefore,
    maxPages = 5,
    detailLevel = "full"
  }
) {
  const channelResource = await youtubeService.getChannel(channel);
  if (!channelResource) {
    throw new AppError(ERROR_CODES.NOT_FOUND, "YouTube channel not found", {
      details: { input: channel }
    });
  }

  const normalizedChannel = normalizeChannel(channelResource, "standard");
  const uploadsPlaylistId = normalizedChannel.uploadsPlaylistId;

  if (!uploadsPlaylistId) {
    throw new AppError(ERROR_CODES.NOT_FOUND, "Channel uploads playlist not found", {
      details: { channelId: normalizedChannel.id }
    });
  }

  const afterMs = publishedAfter ? Date.parse(publishedAfter) : null;
  const beforeMs = publishedBefore ? Date.parse(publishedBefore) : null;

  const collectedIds = [];
  const seen = new Set();
  let pageToken;
  let pagesFetched = 0;
  let truncatedByPageLimit = false;

  // When date filtering is active, fetch a bit more per page so we don't under-collect
  const targetCollection = afterMs !== null || beforeMs !== null ? Math.min(maxVideos * 2, 250) : maxVideos;

  while (collectedIds.length < targetCollection) {
    if (pagesFetched >= maxPages) {
      truncatedByPageLimit = Boolean(pageToken);
      break;
    }

    const pageSize = Math.min(50, Math.max(10, targetCollection - collectedIds.length));
    const pageData = await youtubeService.getPlaylistItems({
      playlistId: uploadsPlaylistId,
      maxResults: pageSize,
      pageToken
    });
    pagesFetched += 1;

    const items = pageData.items ?? [];
    if (items.length === 0) {
      break;
    }

    let hitOlderThanWindow = false;
    for (const item of items) {
      const videoId = item?.contentDetails?.videoId;
      if (!videoId || seen.has(videoId)) {
        continue;
      }

      const itemPublishedMs = item?.snippet?.publishedAt ? Date.parse(item.snippet.publishedAt) : null;
      if (afterMs !== null && Number.isFinite(itemPublishedMs) && itemPublishedMs < afterMs) {
        hitOlderThanWindow = true;
        continue;
      }

      seen.add(videoId);
      collectedIds.push(videoId);
      if (collectedIds.length >= targetCollection) {
        break;
      }
    }

    if (hitOlderThanWindow || !pageData.nextPageToken) {
      break;
    }

    pageToken = pageData.nextPageToken;
  }

  const rawVideos = collectedIds.length > 0 ? await youtubeService.getVideosByIds(collectedIds) : [];
  const { videos: orderedVideos, unavailableCount } = mapOrderedVideos(
    collectedIds,
    rawVideos,
    detailLevel
  );

  const filteredVideos = orderedVideos.filter(video => {
    if (afterMs === null && beforeMs === null) {
      return true;
    }
    const pubMs = video.publishedAt ? Date.parse(video.publishedAt) : NaN;
    if (!Number.isFinite(pubMs)) {
      return false;
    }
    if (afterMs !== null && pubMs < afterMs) {
      return false;
    }
    if (beforeMs !== null && pubMs > beforeMs) {
      return false;
    }
    return true;
  });

  return {
    channel: normalizedChannel,
    videos: filteredVideos.slice(0, maxVideos),
    pagesFetched,
    unavailableCount,
    truncatedByPageLimit
  };
}
