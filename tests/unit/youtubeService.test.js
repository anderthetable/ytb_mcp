import test from "node:test";
import assert from "node:assert/strict";
import { createYouTubeService } from "../../src/services/youtube.js";
import { AppError, ERROR_CODES } from "../../src/utils/errors.js";

test("youtubeService retries transient 503 errors with exponential backoff and succeeds", async () => {
  let calls = 0;
  const sleepDelays = [];

  const service = createYouTubeService({
    maxRetries: 2,
    retryBaseDelayMs: 50,
    sleep: async ms => {
      sleepDelays.push(ms);
    },
    client: {
      videos: {
        async list() {
          calls += 1;
          if (calls < 3) {
            const err = new Error("Service Unavailable");
            err.response = { status: 503 };
            throw err;
          }
          return { data: { items: [{ id: "dQw4w9WgXcQ" }] } };
        }
      }
    }
  });

  const items = await service.getVideosByIds(["dQw4w9WgXcQ"]);
  assert.equal(calls, 3);
  assert.equal(sleepDelays.length, 2);
  assert.ok(sleepDelays[0] >= 50);
  assert.ok(sleepDelays[1] >= 100);
  assert.equal(items.length, 1);
});

test("youtubeService does not retry quotaExceeded or invalid input errors", async () => {
  let calls = 0;
  const service = createYouTubeService({
    maxRetries: 3,
    sleep: async () => {},
    client: {
      search: {
        async list() {
          calls += 1;
          const err = new Error("Quota exceeded");
          err.response = {
            status: 403,
            data: { error: { errors: [{ reason: "quotaExceeded" }] } }
          };
          throw err;
        }
      }
    }
  });

  await assert.rejects(
    () => service.searchVideos({ query: "nodejs" }),
    err => err instanceof AppError && err.code === ERROR_CODES.QUOTA_EXCEEDED
  );
  assert.equal(calls, 1);
});

test("youtubeService times out slow requests and maps to TIMEOUT", async () => {
  const service = createYouTubeService({
    timeoutMs: 25,
    maxRetries: 0,
    client: {
      videos: {
        list(_params, { signal }) {
          return new Promise((_resolve, reject) => {
            signal.addEventListener("abort", () => {
              const err = new Error("Aborted");
              err.name = "AbortError";
              reject(err);
            });
          });
        }
      }
    }
  });

  await assert.rejects(
    () => service.getVideosByIds(["dQw4w9WgXcQ"]),
    err => err instanceof AppError && err.code === ERROR_CODES.TIMEOUT
  );
});

test("youtubeService.getChannel resolves @handle in a single channels.list call and rejects /c/ URLs cleanly", async () => {
  let lastParams = null;
  let calls = 0;
  const service = createYouTubeService({
    client: {
      channels: {
        async list(params) {
          calls += 1;
          lastParams = params;
          return { data: { items: [{ id: "UC_x5XG1OV2P6uZZ5FSM9Ttw" }] } };
        }
      }
    }
  });

  const channel = await service.getChannel("@GoogleDevelopers");
  assert.equal(calls, 1);
  assert.equal(lastParams.forHandle, "@GoogleDevelopers");
  assert.deepEqual(lastParams.part, ["snippet", "statistics", "contentDetails"]);
  assert.equal(channel.id, "UC_x5XG1OV2P6uZZ5FSM9Ttw");

  await assert.rejects(
    () => service.getChannel("https://www.youtube.com/c/LegacyChannel"),
    err => err instanceof AppError && err.code === ERROR_CODES.INVALID_INPUT
  );
  assert.equal(calls, 1);
});
