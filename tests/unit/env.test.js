import test from "node:test";
import assert from "node:assert/strict";
import { loadConfig } from "../../src/config/env.js";
import { AppError, ERROR_CODES } from "../../src/utils/errors.js";

test("loadConfig validates required YOUTUBE_API_KEY and applies safe defaults", () => {
  assert.throws(
    () => loadConfig({}),
    err => err instanceof AppError && err.code === ERROR_CODES.INTERNAL_ERROR
  );

  const config = loadConfig({ YOUTUBE_API_KEY: "test-key" });
  assert.equal(config.port, 3000);
  assert.equal(config.youtubeApiKey, "test-key");
  assert.equal(config.youtubeTimeoutMs, 10000);
  assert.equal(config.youtubeMaxRetries, 2);
  assert.equal(config.isServerless, false);
});

test("loadConfig allows missing API key when explicitly permitted and rejects invalid numeric bounds", () => {
  const testConfig = loadConfig({ VERCEL: "1", PORT: "8080" }, { allowMissingApiKey: true });
  assert.equal(testConfig.youtubeApiKey, undefined);
  assert.equal(testConfig.port, 8080);
  assert.equal(testConfig.isServerless, true);

  const emptyVarsConfig = loadConfig(
    { PORT: "", YOUTUBE_TIMEOUT_MS: "", CACHE_ENABLED: "" },
    { allowMissingApiKey: true }
  );
  assert.equal(emptyVarsConfig.port, 3000);
  assert.equal(emptyVarsConfig.youtubeTimeoutMs, 10000);
  assert.equal(emptyVarsConfig.cache.enabled, true);

  assert.throws(
    () => loadConfig({ YOUTUBE_API_KEY: "k", PORT: "99999" }),
    err => err instanceof AppError && err.code === ERROR_CODES.INTERNAL_ERROR
  );
});
