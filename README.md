# YouTube Intelligence MCP

Advanced **Model Context Protocol (MCP)** server in Node.js (ESM) + Express for researching, collecting, comparing, and analyzing YouTube videos, channels, playlists, comments, and niches.

---

## 1. Description & Capabilities

**YouTube Intelligence MCP** goes beyond a raw wrapper around YouTube Data API v3:

- **Strict identifier validation**: validates video IDs/URLs (`watch`, `youtu.be`, `shorts`, `embed`, `live`, `youtube-nocookie`), channel IDs/`@handles`/URLs, and playlist IDs/URLs, rejecting partially valid inputs.
- **Honest data representation**: missing statistics (e.g. disabled comments), hidden subscriber counts (`hiddenSubscriberCount: true`), and missing/invalid ISO 8601 durations are preserved as `null` rather than coerced to `0`.
- **Quota & latency efficiency**: in-memory LRU+TTL cache with in-flight request deduplication, per-invocation quota & call budgets, batching up to 50 IDs per call, and single-call `@handle` channel resolution.
- **Resilience & security**: configurable timeouts, exponential backoff retries limited to transient errors, sanitized error taxonomy (`isError: true`, no secret/stack leaks), optional Bearer token authentication, and per-client rate/concurrency limits.
- **AI-agent optimization**: `detailLevel` (`minimal`, `standard`, `full`), `structuredContent` + `outputSchema`, MCP `annotations`, and pure statistical analytics (`analyze_channel`, `find_outlier_videos`, `compare_channels`, `analyze_niche`).

---

## 2. Architecture

```text
youtube-intelligence-mcp/
├── api/index.js                 # Vercel serverless entrypoint (exports Express app)
├── vercel.json                  # Catch-all rewrite to /api/index.js for Vercel
├── server.js                    # Root compatibility entrypoint
├── src/
│   ├── server.js                # Standalone HTTP server startup
│   ├── createApp.js             # Express app wiring (stateless Streamable HTTP MCP)
│   ├── config/env.js            # Zod-validated environment configuration
│   ├── mcp/
│   │   ├── createServer.js      # McpServer factory
│   │   └── responses.js         # Result formatting, structuredContent, execution telemetry
│   ├── middleware/
│   │   ├── auth.js              # Optional constant-time Bearer token auth
│   │   ├── rateLimit.js         # Per-client rate limit & concurrency guard
│   │   └── errorHandler.js      # Global sanitized Express error middleware
│   ├── services/
│   │   ├── youtube.js           # Centralized YouTube Data API v3 client + retry/timeout/batching
│   │   ├── cache.js             # Pluggable LRU+TTL cache + in-flight deduplication
│   │   └── quota.js             # AsyncLocalStorage budgets & estimated quota tracking
│   ├── normalizers/             # Shared video, channel, comment, playlist DTOs & Zod schemas
│   ├── analytics/               # Pure statistical, metrics, and outlier detection functions
│   ├── tools/                   # Modular MCP tool registrations (videos, channels, comments, playlists, analytics)
│   └── utils/                   # Strict identifiers, ISO 8601 duration, dates, errors, JSON logger
├── tests/                       # Node native test suite (unit, integration, fixtures)
└── docs/                        # Audit, ADR decisions, roadmap, transcript & storage research
```

---

## 3. Installation

Requirements: **Node.js >= 20** (tested on Node `v24.21.0`).

```bash
git clone <repository-url>
cd ytb_mcp
npm install
cp .env.example .env
```

---

## 4. Environment Variables

See [`.env.example`](.env.example):

| Variable | Default | Description |
| --- | --- | --- |
| `YOUTUBE_API_KEY` | **Required** | YouTube Data API v3 key |
| `PORT` | `3000` | HTTP port for standalone mode |
| `NODE_ENV` | `development` | Environment (`development`, `production`, `test`) |
| `LOG_LEVEL` | `info` (`silent` in `test`) | `debug`, `info`, `warn`, `error`, `silent` |
| `MCP_AUTH_TOKEN` | _(empty)_ | Optional Bearer token protecting `/mcp` for private remote deployments |
| `YOUTUBE_TIMEOUT_MS` | `10000` | Per-request timeout to YouTube API (ms) |
| `YOUTUBE_MAX_RETRIES` | `2` | Max retries for transient 429/5xx/network/timeout errors |
| `YOUTUBE_RETRY_BASE_DELAY_MS` | `300` | Base exponential backoff delay (ms) |
| `RATE_LIMIT_WINDOW_MS` | `60000` | Rate limit window (ms) |
| `RATE_LIMIT_MAX_REQUESTS` | `60` | Max requests per client IP per window |
| `MAX_CONCURRENT_REQUESTS` | `10` | Max concurrent `/mcp` requests per instance |
| `MAX_PAGES_PER_OPERATION` | `5` | Max playlist pages sampled in analytical tools |
| `MAX_YT_REQUESTS_PER_CALL` | `15` | Max YouTube API calls per single MCP tool call |
| `MAX_QUOTA_PER_CALL` | `500` | Max estimated quota units per single MCP tool call |
| `CACHE_ENABLED` | `true` | Enable in-memory LRU+TTL cache |
| `CACHE_MAX_ENTRIES` | `500` | Max cached entries per instance |
| `CACHE_TTL_SEARCH_MS` | `300000` | Search cache TTL (5m) |
| `CACHE_TTL_VIDEO_MS` | `600000` | Video cache TTL (10m) |
| `CACHE_TTL_CHANNEL_MS` | `1800000` | Channel cache TTL (30m) |
| `CACHE_TTL_PLAYLIST_MS` | `900000` | Playlist cache TTL (15m) |
| `CACHE_TTL_COMMENTS_MS` | `300000` | Comments cache TTL (5m) |

---

## 5. Obtaining a YouTube Data API v3 Key

1. Open the [Google Cloud Console](https://console.cloud.google.com/).
2. Create or select a project and enable **YouTube Data API v3**.
3. Go to **APIs & Services -> Credentials -> Create Credentials -> API key**.
4. Restrict the key to **YouTube Data API v3** (and optionally server IP restrictions).
5. Place the key in `.env` as `YOUTUBE_API_KEY=...` (never commit `.env`).

---

## 6. Running Locally & Remote Deployment

### Local development

```bash
npm start
# or watch mode:
npm run dev
```

Endpoints:
- `GET /health` → `{ "status": "ok", "service": "youtube-mcp" }`
- `POST /mcp` → Stateless MCP Streamable HTTP endpoint (`GET /mcp` returns `405 Method Not Allowed`).

### Remote / Serverless Deployment (Vercel)

- Root `server.js` exports `app` as default and skips `app.listen()` when imported by serverless platforms or when `VERCEL` is set.
- `StreamableHTTPServerTransport({ sessionIdGenerator: undefined })` runs in stateless mode, requiring no sticky sessions.
- Set `YOUTUBE_API_KEY` and a strong random `MCP_AUTH_TOKEN` in your deployment environment variables.
- **Note on serverless state**: in-memory cache and in-memory rate limits apply per warm instance; distributed enforcement across instances requires Redis/Upstash if scaled horizontally.

---

## 7. MCP Client Configuration

Example HTTP MCP client configuration:

```json
{
  "mcpServers": {
    "youtube-intelligence": {
      "type": "http",
      "url": "http://localhost:3000/mcp",
      "headers": {
        "Authorization": "Bearer YOUR_MCP_AUTH_TOKEN"
      }
    }
  }
}
```

---

## 8. Available MCP Tools (14)

### Video Tools
- `search_youtube_videos`: Search videos with official filters (`order`, `publishedAfter`/`Before`, `videoDuration`, `regionCode`, `language`, `channel`, `eventType`, `safeSearch`, `videoCaption`, `videoCategoryId`, `videoDefinition`, `videoEmbeddable`, `videoLicense`), pagination (`pageToken`), `detailLevel`, and unavailable video reporting.
- `get_youtube_video`: Get detailed metadata and statistics for a single video ID or URL.
- `get_videos_batch`: Fetch up to 100 video IDs/URLs (deduplicated, batched in groups of 50, requested order preserved, missing IDs reported).
- `get_trending_videos`: Regional `chart=mostPopular` videos for a specific `regionCode` (explicitly scoped to region, not global YouTube trends).

### Channel Tools
- `get_youtube_channel`: Fetch channel metadata, statistics, `hiddenSubscriberCount`, and `uploadsPlaylistId` from ID, `@handle`, or URL (1 quota unit).
- `get_channel_videos`: Paginated channel uploads enriched with video statistics and `detailLevel`.
- `search_youtube_channels`: Search channels by keyword and batch-enrich with channel statistics.

### Comments & Playlist Tools
- `get_video_comments`: Top-level comment threads with `order`, `pageToken`, optional inline `includeReplies` (explicitly marking truncated reply threads), and disabled-comments handling.
- `get_playlist_info`: Playlist metadata, `itemCount`, and privacy status.
- `get_playlist_videos`: Paginated playlist items enriched with video statistics and unavailable-item reporting.

### Analytical Tools
- `analyze_channel`: Publishing cadence, duration distribution, mean/median/percentiles/IQR for views, `viewsPerDay`, `engagementRate`, `viewsToSubscribers`, top/bottom videos, and explicit sample limitations.
- `find_outlier_videos`: Detects high-performing outliers (`outlierScore = views / medianComparableViews`) using duration-bucket peers when sample permits, with minimum sample guards (`minSampleSize = 5`).
- `compare_channels`: Homogeneous side-by-side channel comparison with date-window normalization and sample/span comparability warnings.
- `analyze_niche`: Exploratory niche analysis (channels found, size buckets, duration buckets, observed tags, concentration ratio, explicit biases/limitations; zero fabricated search volume or revenue).

> **Pending tool (`get_video_transcript`)**: See [`docs/TRANSCRIPTS_RESEARCH.md`](docs/TRANSCRIPTS_RESEARCH.md). Official caption downloads require OAuth 2.0 video-owner authorization and cannot legally/reliably access arbitrary public videos via API Key.

---

## 9. Example Tool Invocations

```json
{
  "name": "get_videos_batch",
  "arguments": {
    "videos": [
      "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
      "https://youtu.be/jNQXAC9IVRw"
    ],
    "detailLevel": "minimal"
  }
}
```

```json
{
  "name": "analyze_channel",
  "arguments": {
    "channel": "@GoogleDevelopers",
    "maxVideos": 25,
    "detailLevel": "standard"
  }
}
```

---

## 10. Estimated YouTube API Quota Consumption

YouTube Data API v3 default project quota is **10,000 units/day** (authoritative usage is reported in Google Cloud Console; server metrics are estimates).

| Tool | Underlying Endpoints | Estimated Units (Uncached) |
| --- | --- | --- |
| `get_youtube_video` | `videos.list` | 1 |
| `get_videos_batch` (N videos) | `videos.list` (ceil(N/50)) | 1–2 |
| `get_trending_videos` | `videos.list` (`chart=mostPopular`) | 1 |
| `get_youtube_channel` | `channels.list` | 1 |
| `get_channel_videos` | `channels.list` + `playlistItems.list` + `videos.list` | 3 |
| `get_playlist_info` | `playlists.list` | 1 |
| `get_playlist_videos` | `playlistItems.list` + `videos.list` | 2 |
| `get_video_comments` | `commentThreads.list` | 1 |
| `search_youtube_videos` | `search.list` + `videos.list` | 101 |
| `search_youtube_channels` | `search.list` + `channels.list` | 101 |
| `analyze_channel` (30 videos) | `channels.list` + `playlistItems.list` + `videos.list` | 3 |
| `find_outlier_videos` (30 videos) | `channels.list` + `playlistItems.list` + `videos.list` | 3 |
| `compare_channels` (3 channels) | 3 × (`channels.list` + `playlistItems.list` + `videos.list`) | 9 |
| `analyze_niche` | `search.list` + `videos.list` + `channels.list` | 102 |

---

## 11. Security & API Restrictions

- **Never commit `.env` or API keys**; logs and error responses redact `?key=`, `AIza...`, and `Bearer` tokens.
- **Authentication**: set `MCP_AUTH_TOKEN` for remote private deployments. Public multi-user deployments should implement MCP OAuth 2.1 authorization (see [`docs/DECISIONS.md`](docs/DECISIONS.md)).
- **YouTube API compliance**: metrics are computed strictly from official API fields; hidden subscriber counts and disabled comments are represented as `null`; no search volume or revenue estimates are fabricated.

---

## 12. Testing

```bash
npm test
```

- Runs Node's native test runner (`node --test`) using mocked YouTube API clients — **consumes zero real YouTube quota**.
- Covers identifier parsing, ISO 8601 duration parsing, normalizers, error sanitization, LRU+TTL cache & deduplication, quota budgets, statistical/analytics math, auth/rate-limiting middleware, and end-to-end MCP tool + Streamable HTTP integration.
