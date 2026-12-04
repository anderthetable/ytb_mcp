import test from "node:test";
import assert from "node:assert/strict";
import { createQuotaTracker, runWithExecutionContext } from "../../src/services/quota.js";
import { AppError, ERROR_CODES } from "../../src/utils/errors.js";

test("quotaTracker tracks estimated units, cache hits, and enforces per-invocation budgets", async () => {
  const tracker = createQuotaTracker();

  await runWithExecutionContext(
    {
      requestId: "req-1",
      toolName: "test_tool",
      maxRequests: 3,
      maxQuota: 102
    },
    async ctx => {
      tracker.assertBudget("search.list");
      tracker.recordCall({ endpoint: "search.list", durationMs: 25 });

      tracker.assertBudget("videos.list");
      tracker.recordCall({ endpoint: "videos.list", durationMs: 10 });

      tracker.recordCacheHit("channels.list");

      assert.throws(
        () => tracker.assertBudget("search.list"),
        err => err instanceof AppError && err.code === ERROR_CODES.RATE_LIMITED
      );

      const summary = ctx.getSummary();
      assert.equal(summary.youtubeCalls, 2);
      assert.equal(summary.estimatedQuota, 101);
      assert.equal(summary.cacheHits, 1);
      assert.equal(summary.cacheMisses, 2);
      assert.equal(summary.quotaSource, "estimated");
    }
  );

  const stats = tracker.getStats();
  assert.equal(stats.totalEstimatedQuota, 101);
  assert.equal(stats.quotaSource, "server_estimate_not_google_reported");
});
