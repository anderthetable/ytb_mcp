import test from "node:test";
import assert from "node:assert/strict";
import {
  extractYouTubeVideoId,
  parseChannelIdentifier,
  extractYouTubePlaylistId
} from "../../src/utils/identifiers.js";

test("extractYouTubeVideoId accepts valid direct IDs and canonical URLs", () => {
  const id = "dQw4w9WgXcQ";
  assert.equal(extractYouTubeVideoId(id), id);
  assert.equal(extractYouTubeVideoId(`  ${id}  `), id);
  assert.equal(extractYouTubeVideoId(`https://www.youtube.com/watch?v=${id}`), id);
  assert.equal(extractYouTubeVideoId(`https://youtube.com/watch?v=${id}&t=42s`), id);
  assert.equal(extractYouTubeVideoId(`https://m.youtube.com/watch?v=${id}`), id);
  assert.equal(extractYouTubeVideoId(`https://music.youtube.com/watch?v=${id}&list=PL1234567890abcdef`), id);
  assert.equal(extractYouTubeVideoId(`https://youtu.be/${id}`), id);
  assert.equal(extractYouTubeVideoId(`https://youtu.be/${id}?si=sharetoken`), id);
  assert.equal(extractYouTubeVideoId(`https://www.youtube.com/shorts/${id}`), id);
  assert.equal(extractYouTubeVideoId(`https://www.youtube.com/shorts/${id}/`), id);
  assert.equal(extractYouTubeVideoId(`https://www.youtube.com/embed/${id}`), id);
  assert.equal(extractYouTubeVideoId(`https://www.youtube-nocookie.com/embed/${id}`), id);
  assert.equal(extractYouTubeVideoId(`https://www.youtube.com/live/${id}?feature=share`), id);
});

test("extractYouTubeVideoId strictly rejects partially valid IDs, unknown hosts, and malformed URLs", () => {
  assert.equal(extractYouTubeVideoId(null), null);
  assert.equal(extractYouTubeVideoId(""), null);
  assert.equal(extractYouTubeVideoId("tooShort"), null);
  assert.equal(extractYouTubeVideoId("dQw4w9WgXcQ123"), null);
  assert.equal(extractYouTubeVideoId("https://www.youtube.com/shorts/dQw4w9WgXcQEXTRA"), null);
  assert.equal(extractYouTubeVideoId("https://www.youtube.com/embed/dQw4w9WgXcQEXTRA"), null);
  assert.equal(extractYouTubeVideoId("https://www.youtube.com/live/dQw4w9WgXcQ/extra"), null);
  assert.equal(extractYouTubeVideoId("https://youtu.be/dQw4w9WgXcQ/extra"), null);
  assert.equal(extractYouTubeVideoId("https://www.youtube.com/notwatch?v=dQw4w9WgXcQ"), null);
  assert.equal(extractYouTubeVideoId("https://www.youtube.com/watch?v=dQw4w9WgXcQ&v=another12345"), null);
  assert.equal(extractYouTubeVideoId("https://evil-youtube.com/watch?v=dQw4w9WgXcQ"), null);
  assert.equal(extractYouTubeVideoId("https://www.youtube-nocookie.com/watch?v=dQw4w9WgXcQ"), null);
  assert.equal(extractYouTubeVideoId("ftp://www.youtube.com/watch?v=dQw4w9WgXcQ"), null);
  assert.equal(extractYouTubeVideoId("https://user:pass@www.youtube.com/watch?v=dQw4w9WgXcQ"), null);
  assert.equal(extractYouTubeVideoId("https://www.youtube.com:8443/watch?v=dQw4w9WgXcQ"), null);
});

test("parseChannelIdentifier supports IDs, handles, and canonical channel URLs", () => {
  const channelId = "UC_x5XG1OV2P6uZZ5FSM9Ttw";
  assert.deepEqual(parseChannelIdentifier(channelId), { type: "id", value: channelId });
  assert.deepEqual(parseChannelIdentifier("@GoogleDevelopers"), { type: "handle", value: "@GoogleDevelopers" });
  assert.deepEqual(parseChannelIdentifier(`https://www.youtube.com/channel/${channelId}`), {
    type: "id",
    value: channelId
  });
  assert.deepEqual(parseChannelIdentifier(`https://www.youtube.com/channel/${channelId}/videos`), {
    type: "id",
    value: channelId
  });
  assert.deepEqual(parseChannelIdentifier("https://youtube.com/@GoogleDevelopers"), {
    type: "handle",
    value: "@GoogleDevelopers"
  });
  assert.deepEqual(parseChannelIdentifier("https://m.youtube.com/@GoogleDevelopers/shorts"), {
    type: "handle",
    value: "@GoogleDevelopers"
  });
  assert.deepEqual(parseChannelIdentifier("https://www.youtube.com/user/GoogleDevelopers"), {
    type: "username",
    value: "GoogleDevelopers"
  });
  assert.deepEqual(parseChannelIdentifier("https://www.youtube.com/c/GoogleDevelopers"), {
    type: "custom",
    value: "GoogleDevelopers"
  });
});

test("parseChannelIdentifier rejects partially valid channel identifiers and invalid hosts", () => {
  assert.equal(parseChannelIdentifier(""), null);
  assert.equal(parseChannelIdentifier(undefined), null);
  assert.equal(parseChannelIdentifier("UC123"), null);
  assert.equal(parseChannelIdentifier("@"), null);
  assert.equal(parseChannelIdentifier("@invalid/handle"), null);
  assert.equal(parseChannelIdentifier("@invalid handle"), null);
  assert.equal(parseChannelIdentifier("https://www.youtube.com/channel/UC_x5XG1OV2P6uZZ5FSM9TtwEXTRA"), null);
  assert.equal(parseChannelIdentifier("https://www.youtube.com/channel/UC_x5XG1OV2P6uZZ5FSM9Ttw/unknown-tab"), null);
  assert.equal(parseChannelIdentifier("https://www.youtube.com/@GoogleDevelopers/not-a-tab"), null);
  assert.equal(parseChannelIdentifier("https://evil.com/@GoogleDevelopers"), null);
  assert.equal(parseChannelIdentifier("https://www.youtube.com/watch?v=dQw4w9WgXcQ"), null);
});

test("extractYouTubePlaylistId extracts and strictly validates playlist IDs and URLs", () => {
  const playlistId = "PLrAXtmErZgOeiKm4sgNOknGvNjby9efdf";
  assert.equal(extractYouTubePlaylistId(playlistId), playlistId);
  assert.equal(extractYouTubePlaylistId(`https://www.youtube.com/playlist?list=${playlistId}`), playlistId);
  assert.equal(
    extractYouTubePlaylistId(`https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=${playlistId}`),
    playlistId
  );
  assert.equal(
    extractYouTubePlaylistId("OLAK5uy_k7oQ8yG2w7M9wZ8A1b2c3d4e5f6g7h8i9j"),
    "OLAK5uy_k7oQ8yG2w7M9wZ8A1b2c3d4e5f6g7h8i9j"
  );

  assert.equal(extractYouTubePlaylistId("dQw4w9WgXcQ"), null);
  assert.equal(extractYouTubePlaylistId("PLshort"), null);
  assert.equal(extractYouTubePlaylistId(`https://evil.com/playlist?list=${playlistId}`), null);
  assert.equal(extractYouTubePlaylistId(`https://www.youtube.com/shorts/dQw4w9WgXcQ?list=${playlistId}`), null);
  assert.equal(
    extractYouTubePlaylistId(`https://www.youtube.com/playlist?list=${playlistId}&list=PLother1234567890`),
    null
  );
});
