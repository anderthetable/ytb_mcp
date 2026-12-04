const VIDEO_ID_REGEX = /^[A-Za-z0-9_-]{11}$/;
const CHANNEL_ID_REGEX = /^UC[A-Za-z0-9_-]{22}$/;
const HANDLE_REGEX = /^@[A-Za-z0-9_-](?:[A-Za-z0-9._-]{0,28}[A-Za-z0-9_-])?$/;
const USERNAME_REGEX = /^[A-Za-z0-9._-]{1,64}$/;
const PLAYLIST_ID_REGEX = /^(?:(?:PL|UU|FL|LL|RD|EL|CL)[A-Za-z0-9_-]{10,48}|OLAK5uy_[A-Za-z0-9_-]{20,48})$/;

const YOUTUBE_MAIN_HOSTS = new Set([
  "youtube.com",
  "www.youtube.com",
  "m.youtube.com",
  "music.youtube.com"
]);

const YOUTUBE_CHANNEL_HOSTS = new Set([
  "youtube.com",
  "www.youtube.com",
  "m.youtube.com"
]);

const YOUTUBE_EMBED_NOCOOKIE_HOSTS = new Set([
  "youtube-nocookie.com",
  "www.youtube-nocookie.com"
]);

const CHANNEL_TAB_SEGMENTS = new Set([
  "featured",
  "videos",
  "shorts",
  "streams",
  "live",
  "playlists",
  "community",
  "posts",
  "podcasts",
  "releases",
  "store",
  "about"
]);

function parseStrictHttpUrl(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    return null;
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") {
    return null;
  }

  if (url.username || url.password || url.port) {
    return null;
  }

  return url;
}

function getPathSegments(pathname) {
  return pathname.split("/").filter(Boolean);
}

/**
 * Strictly extracts and validates a YouTube video ID from an ID or URL.
 * Rejects partially valid IDs, unknown hosts, or unexpected path structures.
 *
 * @param {string} input
 * @returns {string | null}
 */
export function extractYouTubeVideoId(input) {
  if (typeof input !== "string") {
    return null;
  }

  const value = input.trim();
  if (!value) {
    return null;
  }

  if (VIDEO_ID_REGEX.test(value)) {
    return value;
  }

  const url = parseStrictHttpUrl(value);
  if (!url) {
    return null;
  }

  const host = url.hostname.toLowerCase();
  const segments = getPathSegments(url.pathname);

  if (host === "youtu.be") {
    if (segments.length !== 1) {
      return null;
    }
    return VIDEO_ID_REGEX.test(segments[0]) ? segments[0] : null;
  }

  if (YOUTUBE_EMBED_NOCOOKIE_HOSTS.has(host)) {
    if (segments.length === 2 && segments[0] === "embed" && VIDEO_ID_REGEX.test(segments[1])) {
      return segments[1];
    }
    return null;
  }

  if (!YOUTUBE_MAIN_HOSTS.has(host)) {
    return null;
  }

  if (segments.length === 1 && segments[0] === "watch") {
    const vValues = url.searchParams.getAll("v");
    if (vValues.length !== 1) {
      return null;
    }
    return VIDEO_ID_REGEX.test(vValues[0]) ? vValues[0] : null;
  }

  if (
    segments.length === 2 &&
    (segments[0] === "shorts" || segments[0] === "embed" || segments[0] === "live") &&
    VIDEO_ID_REGEX.test(segments[1])
  ) {
    return segments[1];
  }

  return null;
}

function hasValidOptionalChannelTab(segments, baseLength) {
  if (segments.length === baseLength) {
    return true;
  }
  if (segments.length === baseLength + 1) {
    return CHANNEL_TAB_SEGMENTS.has(segments[baseLength].toLowerCase());
  }
  return false;
}

/**
 * Strictly parses a YouTube channel identifier (UC... ID, @handle, or URL).
 *
 * @param {string} input
 * @returns {{ type: "id" | "handle" | "username" | "custom", value: string } | null}
 */
export function parseChannelIdentifier(input) {
  if (typeof input !== "string") {
    return null;
  }

  const value = input.trim();
  if (!value) {
    return null;
  }

  if (CHANNEL_ID_REGEX.test(value)) {
    return { type: "id", value };
  }

  if (HANDLE_REGEX.test(value)) {
    return { type: "handle", value };
  }

  const url = parseStrictHttpUrl(value);
  if (!url) {
    return null;
  }

  const host = url.hostname.toLowerCase();
  if (!YOUTUBE_CHANNEL_HOSTS.has(host)) {
    return null;
  }

  const segments = getPathSegments(url.pathname);
  if (segments.length === 0) {
    return null;
  }

  if (segments[0] === "channel" && segments.length >= 2) {
    const channelId = segments[1];
    if (CHANNEL_ID_REGEX.test(channelId) && hasValidOptionalChannelTab(segments, 2)) {
      return { type: "id", value: channelId };
    }
    return null;
  }

  if (segments[0].startsWith("@")) {
    let decodedHandle;
    try {
      decodedHandle = decodeURIComponent(segments[0]);
    } catch {
      return null;
    }
    if (HANDLE_REGEX.test(decodedHandle) && hasValidOptionalChannelTab(segments, 1)) {
      return { type: "handle", value: decodedHandle };
    }
    return null;
  }

  if (segments[0] === "user" && segments.length >= 2) {
    const username = segments[1];
    if (USERNAME_REGEX.test(username) && hasValidOptionalChannelTab(segments, 2)) {
      return { type: "username", value: username };
    }
    return null;
  }

  if (segments[0] === "c" && segments.length >= 2) {
    const customName = segments[1];
    if (USERNAME_REGEX.test(customName) && hasValidOptionalChannelTab(segments, 2)) {
      return { type: "custom", value: customName };
    }
    return null;
  }

  return null;
}

/**
 * Strictly extracts and validates a YouTube playlist ID from an ID or URL.
 *
 * @param {string} input
 * @returns {string | null}
 */
export function extractYouTubePlaylistId(input) {
  if (typeof input !== "string") {
    return null;
  }

  const value = input.trim();
  if (!value) {
    return null;
  }

  if (PLAYLIST_ID_REGEX.test(value)) {
    return value;
  }

  const url = parseStrictHttpUrl(value);
  if (!url) {
    return null;
  }

  const host = url.hostname.toLowerCase();
  if (!YOUTUBE_MAIN_HOSTS.has(host)) {
    return null;
  }

  const segments = getPathSegments(url.pathname);
  if (segments.length !== 1 || (segments[0] !== "playlist" && segments[0] !== "watch")) {
    return null;
  }

  if (segments[0] === "watch") {
    const vValues = url.searchParams.getAll("v");
    if (vValues.length > 0 && (vValues.length !== 1 || !VIDEO_ID_REGEX.test(vValues[0]))) {
      return null;
    }
  }

  const listValues = url.searchParams.getAll("list");
  if (listValues.length !== 1) {
    return null;
  }

  return PLAYLIST_ID_REGEX.test(listValues[0]) ? listValues[0] : null;
}
