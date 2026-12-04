import test from "node:test";
import assert from "node:assert/strict";
import { normalizeVideo } from "../../src/normalizers/video.js";
import { normalizeChannel } from "../../src/normalizers/channel.js";

test("normalizeVideo preserves zero counts and represents missing statistics/duration as null", () => {
  const normalized = normalizeVideo({
    id: "dQw4w9WgXcQ",
    snippet: {
      title: "Live Stream",
      channelTitle: "Test Channel",
      channelId: "UC_x5XG1OV2P6uZZ5FSM9Ttw",
      publishedAt: "2025-01-01T00:00:00Z",
      description: "Live event",
      thumbnails: {
        medium: { url: "https://i.ytimg.com/vi/dQw4w9WgXcQ/mqdefault.jpg" }
      }
    },
    contentDetails: {},
    statistics: {
      viewCount: "0",
      likeCount: "12"
      // commentCount intentionally omitted (e.g. comments disabled)
    }
  });

  assert.equal(normalized.id, "dQw4w9WgXcQ");
  assert.equal(normalized.url, "https://www.youtube.com/watch?v=dQw4w9WgXcQ");
  assert.equal(normalized.thumbnail, "https://i.ytimg.com/vi/dQw4w9WgXcQ/mqdefault.jpg");
  assert.deepEqual(normalized.tags, []);
  assert.deepEqual(normalized.duration, { iso: null, seconds: null, formatted: null });
  assert.deepEqual(normalized.statistics, {
    views: 0,
    likes: 12,
    comments: null
  });
});

test("normalizeChannel represents hidden subscriber counts as null and preserves hiddenSubscriberCount flag", () => {
  const hiddenChannel = normalizeChannel({
    id: "UC_x5XG1OV2P6uZZ5FSM9Ttw",
    snippet: {
      title: "Hidden Subs Channel",
      publishedAt: "2020-01-01T00:00:00Z"
    },
    statistics: {
      hiddenSubscriberCount: true,
      subscriberCount: "0",
      viewCount: "5000",
      videoCount: "25"
    },
    contentDetails: {
      relatedPlaylists: {
        uploads: "UU_x5XG1OV2P6uZZ5FSM9Ttw"
      }
    }
  });

  assert.deepEqual(hiddenChannel.statistics, {
    subscribers: null,
    hiddenSubscriberCount: true,
    views: 5000,
    videos: 25
  });
  assert.equal(hiddenChannel.uploadsPlaylistId, "UU_x5XG1OV2P6uZZ5FSM9Ttw");

  const publicChannel = normalizeChannel({
    id: "UC_x5XG1OV2P6uZZ5FSM9Ttw",
    snippet: { title: "Public Channel" },
    statistics: {
      hiddenSubscriberCount: false,
      subscriberCount: "1500",
      viewCount: undefined,
      videoCount: "0"
    }
  });

  assert.deepEqual(publicChannel.statistics, {
    subscribers: 1500,
    hiddenSubscriberCount: false,
    views: null,
    videos: 0
  });
});
