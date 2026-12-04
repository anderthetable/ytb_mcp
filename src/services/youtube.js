import { youtube } from "@googleapis/youtube";
import { AppError, ERROR_CODES, mapYouTubeError } from "../utils/errors.js";
import { parseChannelIdentifier } from "../utils/identifiers.js";
import { buildCacheKey, createMemoryCache } from "./cache.js";
import { createQuotaTracker } from "./quota.js";

const DEFAULT_TIMEOUT_MS = 10000;
const DEFAULT_MAX_RETRIES = 2;
const DEFAULT_RETRY_BASE_DELAY_MS = 300;
const DEFAULT_CHANNEL_PARTS = ["snippet", "statistics", "contentDetails"];
const DEFAULT_VIDEO_PARTS = ["snippet", "statistics", "contentDetails"];
const DEFAULT_PLAYLIST_PARTS = ["snippet", "contentDetails", "status"];

const DEFAULT_TTLS = Object.freeze({
  search: 300000,
  video: 600000,
  channel: 1800000,
  playlist: 900000,
  comments: 300000
});

function defaultSleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function createTimeoutError() {
  const err = new Error("Operation timed out");
  err.name = "AbortError";
  return err;
}

function chunkArray(items, chunkSize) {
  const chunks = [];
  for (let i = 0; i < items.length; i += chunkSize) {
    chunks.push(items.slice(i, i + chunkSize));
  }
  return chunks;
}

/**
 * Creates a centralized YouTube Data API v3 service with timeout,
 * transient retry with exponential backoff, caching, quota tracking,
 * error normalization, and batching.
 */
export function createYouTubeService(options = {}) {
  const {
    apiKey,
    client: providedClient,
    timeoutMs = DEFAULT_TIMEOUT_MS,
    maxRetries = DEFAULT_MAX_RETRIES,
    retryBaseDelayMs = DEFAULT_RETRY_BASE_DELAY_MS,
    sleep = defaultSleep,
    cache = createMemoryCache({ enabled: false }),
    ttlByResourceMs = DEFAULT_TTLS,
    quotaTracker = createQuotaTracker()
  } = options;

  const client =
    providedClient ??
    (apiKey
      ? youtube({
          version: "v3",
          auth: apiKey,
          timeout: timeoutMs
        })
      : null);

  async function executeWithTimeoutAndRetry(endpoint, fn) {
    if (!client) {
      throw new AppError(
        ERROR_CODES.INTERNAL_ERROR,
        "Missing required environment variable: YOUTUBE_API_KEY"
      );
    }

    quotaTracker.assertBudget(endpoint);

    let attempt = 0;
    const startedAt = Date.now();

    while (true) {
      const controller = new AbortController();
      let timerId;

      try {
        const timeoutPromise = new Promise((_, reject) => {
          timerId = setTimeout(() => {
            controller.abort();
            reject(createTimeoutError());
          }, timeoutMs);
        });

        const result = await Promise.race([
          fn({ signal: controller.signal, timeout: timeoutMs }),
          timeoutPromise
        ]);

        quotaTracker.recordCall({
          endpoint,
          durationMs: Date.now() - startedAt
        });
        return result;
      } catch (rawError) {
        const mapped = mapYouTubeError(rawError);

        if (!mapped.retryable || attempt >= maxRetries) {
          quotaTracker.recordCall({
            endpoint,
            durationMs: Date.now() - startedAt,
            errorCode: mapped.code
          });
          throw mapped;
        }

        const backoff = retryBaseDelayMs * Math.pow(2, attempt);
        const jitter = Math.floor(Math.random() * Math.max(1, Math.floor(retryBaseDelayMs / 2)));
        attempt += 1;
        await sleep(backoff + jitter);
      } finally {
        clearTimeout(timerId);
      }
    }
  }

  async function cachedCall(endpoint, namespace, keyPayload, ttlMs, fn) {
    const key = buildCacheKey(namespace, keyPayload);
    const { value, cacheHit } = await cache.getOrSet(key, ttlMs, () =>
      executeWithTimeoutAndRetry(endpoint, fn)
    );
    if (cacheHit) {
      quotaTracker.recordCacheHit(endpoint);
    }
    return value;
  }

  return {
    getQuotaStats: () => quotaTracker.getStats(),
    getCacheStats: () => cache.getStats(),

    /**
     * Searches YouTube videos with official Data API v3 filters.
     */
    async searchVideos({
      query,
      maxResults = 20,
      order = "relevance",
      publishedAfter,
      publishedBefore,
      videoDuration = "any",
      regionCode,
      language,
      pageToken,
      channelId,
      eventType,
      safeSearch,
      videoCaption,
      videoCategoryId,
      videoDefinition,
      videoEmbeddable,
      videoLicense
    }) {
      const params = {
        part: ["snippet"],
        q: query,
        type: ["video"],
        maxResults,
        order,
        publishedAfter,
        publishedBefore,
        videoDuration,
        regionCode,
        relevanceLanguage: language,
        pageToken,
        channelId,
        eventType,
        safeSearch,
        videoCaption,
        videoCategoryId,
        videoDefinition,
        videoEmbeddable,
        videoLicense
      };

      const response = await cachedCall(
        "search.list",
        "search:videos",
        params,
        ttlByResourceMs.search ?? DEFAULT_TTLS.search,
        requestOptions => client.search.list(params, requestOptions)
      );

      return response.data ?? {};
    },

    /**
     * Searches YouTube channels.
     */
    async searchChannels({
      query,
      maxResults = 10,
      order = "relevance",
      publishedAfter,
      publishedBefore,
      regionCode,
      language,
      pageToken
    }) {
      const params = {
        part: ["snippet"],
        q: query,
        type: ["channel"],
        maxResults,
        order,
        publishedAfter,
        publishedBefore,
        regionCode,
        relevanceLanguage: language,
        pageToken
      };

      const response = await cachedCall(
        "search.list",
        "search:channels",
        params,
        ttlByResourceMs.search ?? DEFAULT_TTLS.search,
        requestOptions => client.search.list(params, requestOptions)
      );

      return response.data ?? {};
    },

    /**
     * Fetches metadata for one or more video IDs, automatically batching in
     * groups of 50 and caching individual video items.
     */
    async getVideosByIds(ids, parts = DEFAULT_VIDEO_PARTS) {
      if (!Array.isArray(ids) || ids.length === 0) {
        return [];
      }

      const uniqueIds = [...new Set(ids.filter(Boolean))];
      const videoTtl = ttlByResourceMs.video ?? DEFAULT_TTLS.video;
      const resultsById = new Map();
      const missingIds = [];
      const sortedParts = [...parts].sort();

      for (const id of uniqueIds) {
        const itemKey = buildCacheKey("video:item", { id, parts: sortedParts });
        const cached = await cache.get(itemKey);
        if (cached !== undefined) {
          quotaTracker.recordCacheHit("videos.list");
          if (cached !== null) {
            resultsById.set(id, cached);
          }
        } else {
          missingIds.push(id);
        }
      }

      for (const batch of chunkArray(missingIds, 50)) {
        const response = await executeWithTimeoutAndRetry("videos.list", requestOptions =>
          client.videos.list(
            {
              part: parts,
              id: batch
            },
            requestOptions
          )
        );

        const items = response.data?.items ?? [];
        const returnedIds = new Set();

        for (const item of items) {
          if (item?.id) {
            returnedIds.add(item.id);
            resultsById.set(item.id, item);
            const itemKey = buildCacheKey("video:item", { id: item.id, parts: sortedParts });
            await cache.set(itemKey, item, videoTtl);
          }
        }

        // Cache negative lookups briefly (60s) to avoid repeated misses
        for (const id of batch) {
          if (!returnedIds.has(id)) {
            const itemKey = buildCacheKey("video:item", { id, parts: sortedParts });
            await cache.set(itemKey, null, Math.min(videoTtl, 60000));
          }
        }
      }

      return uniqueIds.map(id => resultsById.get(id)).filter(Boolean);
    },

    /**
     * Fetches popular/trending videos for a specific region (YouTube chart=mostPopular).
     */
    async getTrendingVideos({ regionCode = "US", videoCategoryId, maxResults = 20, pageToken }) {
      const params = {
        part: DEFAULT_VIDEO_PARTS,
        chart: "mostPopular",
        regionCode,
        videoCategoryId,
        maxResults,
        pageToken
      };

      const response = await cachedCall(
        "videos.list",
        "videos:trending",
        params,
        ttlByResourceMs.video ?? DEFAULT_TTLS.video,
        requestOptions => client.videos.list(params, requestOptions)
      );

      return response.data ?? {};
    },

    /**
     * Fetches multiple channels by ID, batching in groups of 50.
     */
    async getChannelsByIds(ids, parts = DEFAULT_CHANNEL_PARTS) {
      if (!Array.isArray(ids) || ids.length === 0) {
        return [];
      }

      const uniqueIds = [...new Set(ids.filter(Boolean))];
      const channelTtl = ttlByResourceMs.channel ?? DEFAULT_TTLS.channel;
      const sortedParts = [...parts].sort();
      const resultsById = new Map();
      const missingIds = [];

      for (const id of uniqueIds) {
        const itemKey = buildCacheKey("channel:item", { id, parts: sortedParts });
        const cached = await cache.get(itemKey);
        if (cached !== undefined) {
          quotaTracker.recordCacheHit("channels.list");
          if (cached !== null) {
            resultsById.set(id, cached);
          }
        } else {
          missingIds.push(id);
        }
      }

      for (const batch of chunkArray(missingIds, 50)) {
        const response = await executeWithTimeoutAndRetry("channels.list", requestOptions =>
          client.channels.list(
            {
              part: parts,
              id: batch
            },
            requestOptions
          )
        );

        for (const item of response.data?.items ?? []) {
          if (item?.id) {
            resultsById.set(item.id, item);
            const itemKey = buildCacheKey("channel:item", { id: item.id, parts: sortedParts });
            await cache.set(itemKey, item, channelTtl);
          }
        }
      }

      return uniqueIds.map(id => resultsById.get(id)).filter(Boolean);
    },

    /**
     * Resolves and fetches a single channel resource from an ID, @handle, or URL
     * in a single channels.list call whenever supported by YouTube API.
     */
    async getChannel(input, parts = DEFAULT_CHANNEL_PARTS) {
      const parsed = parseChannelIdentifier(input);

      if (!parsed) {
        throw new AppError(
          ERROR_CODES.INVALID_INPUT,
          "Invalid YouTube channel ID, @handle, or URL",
          { details: { input } }
        );
      }

      if (parsed.type === "custom") {
        throw new AppError(
          ERROR_CODES.INVALID_INPUT,
          "Legacy /c/ channel URLs cannot be resolved directly by the YouTube Data API; provide a UC... channel ID, @handle, or /channel/ or /@handle URL",
          { details: { input } }
        );
      }

      const params = { part: parts };
      if (parsed.type === "id") {
        params.id = [parsed.value];
      } else if (parsed.type === "handle") {
        params.forHandle = parsed.value;
      } else if (parsed.type === "username") {
        params.forUsername = parsed.value;
      }

      const response = await cachedCall(
        "channels.list",
        "channel:lookup",
        { type: parsed.type, value: parsed.value, parts: [...parts].sort() },
        ttlByResourceMs.channel ?? DEFAULT_TTLS.channel,
        requestOptions => client.channels.list(params, requestOptions)
      );

      return response.data?.items?.[0] ?? null;
    },

    /**
     * Fetches playlist metadata.
     */
    async getPlaylist(playlistId, parts = DEFAULT_PLAYLIST_PARTS) {
      const params = {
        part: parts,
        id: [playlistId]
      };

      const response = await cachedCall(
        "playlists.list",
        "playlist:info",
        { playlistId, parts: [...parts].sort() },
        ttlByResourceMs.playlist ?? DEFAULT_TTLS.playlist,
        requestOptions => client.playlists.list(params, requestOptions)
      );

      return response.data?.items?.[0] ?? null;
    },

    /**
     * Fetches playlist items (e.g. a channel's uploads playlist or user playlist).
     */
    async getPlaylistItems({ playlistId, maxResults = 10, pageToken }) {
      const params = {
        part: ["snippet", "contentDetails"],
        playlistId,
        maxResults,
        pageToken
      };

      const response = await cachedCall(
        "playlistItems.list",
        "playlist:items",
        params,
        ttlByResourceMs.playlist ?? DEFAULT_TTLS.playlist,
        requestOptions => client.playlistItems.list(params, requestOptions)
      );

      return response.data ?? {};
    },

    /**
     * Fetches top-level comment threads (and optional inline replies) for a video.
     */
    async getCommentThreads({
      videoId,
      maxResults = 20,
      order = "relevance",
      pageToken,
      includeReplies = false
    }) {
      const params = {
        part: includeReplies ? ["snippet", "replies"] : ["snippet"],
        videoId,
        maxResults,
        order,
        pageToken,
        textFormat: "plainText"
      };

      const response = await cachedCall(
        "commentThreads.list",
        "comments:threads",
        params,
        ttlByResourceMs.comments ?? DEFAULT_TTLS.comments,
        requestOptions => client.commentThreads.list(params, requestOptions)
      );

      return response.data ?? {};
    }
  };
}
