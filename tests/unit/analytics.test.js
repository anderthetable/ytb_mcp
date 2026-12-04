import test from "node:test";
import assert from "node:assert/strict";
import {
  groupByPeriod,
  interquartileRange,
  mean,
  median,
  percentile,
  standardDeviation,
  weightedMean
} from "../../src/analytics/statistics.js";
import {
  computeEngagementRate,
  computeViewsPerDay,
  computeViewsToSubscribers,
  getDurationBucket
} from "../../src/analytics/metrics.js";
import { detectChannelOutliers } from "../../src/analytics/outliers.js";

test("pure statistical functions handle numbers, empty arrays, and missing entries", () => {
  assert.equal(mean([]), null);
  assert.equal(median([]), null);
  assert.equal(mean([10, null, 20, undefined, 30]), 20);
  assert.equal(median([10, 20, 30, 40]), 25);
  assert.equal(percentile([10, 20, 30, 40], 25), 17.5);
  assert.equal(percentile([10, 20, 30, 40], 75), 32.5);
  assert.equal(standardDeviation([10, 10, 10]), 0);
  assert.equal(standardDeviation([10], { sample: true }), null);

  const iqr = interquartileRange([10, 20, 30, 40, 50]);
  assert.equal(iqr.q1, 20);
  assert.equal(iqr.median, 30);
  assert.equal(iqr.q3, 40);
  assert.equal(iqr.iqr, 20);
  assert.equal(iqr.upperFence, 70);

  assert.equal(
    weightedMean([
      { value: 10, weight: 1 },
      { value: 20, weight: 3 }
    ]),
    17.5
  );
  assert.equal(weightedMean([{ value: 10, weight: 0 }]), null);

  const grouped = groupByPeriod(
    [{ d: "2025-01-05T00:00:00Z" }, { d: "2025-01-20T00:00:00Z" }, { d: "2025-02-01T00:00:00Z" }],
    { getDate: x => x.d, period: "month" }
  );
  assert.deepEqual(
    grouped.map(g => ({ period: g.period, count: g.count })),
    [
      { period: "2025-01", count: 2 },
      { period: "2025-02", count: 1 }
    ]
  );
});

test("video metric functions guard against missing data, hidden subscribers, and zero divisions", () => {
  const ref = Date.parse("2025-01-11T00:00:00Z");
  assert.equal(computeViewsPerDay(1000, "2025-01-01T00:00:00Z", ref), 100);
  assert.equal(computeViewsPerDay(1000, "2025-01-11T00:00:00Z", ref), null);
  assert.equal(computeViewsPerDay(null, "2025-01-01T00:00:00Z", ref), null);

  assert.equal(computeEngagementRate(1000, 40, 10), 5);
  assert.equal(computeEngagementRate(0, 0, 0), null);
  assert.equal(computeEngagementRate(1000, 40, null), null);

  assert.equal(computeViewsToSubscribers(5000, 1000), 5);
  assert.equal(computeViewsToSubscribers(5000, null), null);
  assert.equal(computeViewsToSubscribers(5000, 0), null);

  assert.equal(getDurationBucket(45), "under_60s");
  assert.equal(getDurationBucket(300), "60s_to_600s");
  assert.equal(getDurationBucket(1200), "over_600s");
  assert.equal(getDurationBucket(null), "unknown");
});

test("detectChannelOutliers guards insufficient samples and detects real outliers cleanly", () => {
  const ref = Date.parse("2025-02-01T00:00:00Z");
  const makeVideo = (id, views, seconds = 300) => ({
    id,
    title: id,
    url: `https://www.youtube.com/watch?v=${id}`,
    publishedAt: "2025-01-01T00:00:00Z",
    duration: { iso: `PT${seconds}S`, seconds, formatted: "5:00" },
    statistics: { views, likes: 10, comments: 2 }
  });

  const smallSample = detectChannelOutliers([makeVideo("a", 100), makeVideo("b", 1000)], {
    minSampleSize: 5,
    minOutlierScore: 1.5,
    referenceMs: ref
  });
  assert.equal(smallSample.insufficientSample, true);
  assert.equal(smallSample.outliers.length, 0);
  assert.equal(smallSample.exploratoryCandidates.length, 1);

  const fullSample = detectChannelOutliers(
    [
      makeVideo("v1", 100),
      makeVideo("v2", 110),
      makeVideo("v3", 105),
      makeVideo("v4", 95),
      makeVideo("v5", 500)
    ],
    { minSampleSize: 5, minOutlierScore: 2.0, referenceMs: ref }
  );
  assert.equal(fullSample.insufficientSample, false);
  assert.equal(fullSample.outliers.length, 1);
  assert.equal(fullSample.outliers[0].video.id, "v5");
  assert.equal(fullSample.outliers[0].comparisonBasis, "duration_bucket:60s_to_600s");
});
