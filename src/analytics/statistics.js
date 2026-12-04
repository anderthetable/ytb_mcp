/**
 * Pure statistical functions independent of MCP or YouTube transport.
 * Missing/non-finite inputs are filtered out cleanly; empty samples return null
 * rather than fabricating zeroes.
 */

export function filterFiniteNumbers(values) {
  if (!Array.isArray(values)) {
    return [];
  }
  return values.filter(val => typeof val === "number" && Number.isFinite(val));
}

export function roundMetric(value, decimals = 2) {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return null;
  }
  const factor = Math.pow(10, decimals);
  return Math.round(value * factor) / factor;
}

export function mean(values) {
  const nums = filterFiniteNumbers(values);
  if (nums.length === 0) {
    return null;
  }
  const sum = nums.reduce((acc, n) => acc + n, 0);
  return sum / nums.length;
}

export function median(values) {
  return percentile(values, 50);
}

/**
 * Computes linear-interpolated percentile (p in 0..100).
 */
export function percentile(values, p) {
  const nums = filterFiniteNumbers(values).sort((a, b) => a - b);
  if (nums.length === 0 || p < 0 || p > 100) {
    return null;
  }
  if (nums.length === 1) {
    return nums[0];
  }

  const index = (p / 100) * (nums.length - 1);
  const lower = Math.floor(index);
  const upper = Math.ceil(index);
  if (lower === upper) {
    return nums[lower];
  }
  const weight = index - lower;
  return nums[lower] + (nums[upper] - nums[lower]) * weight;
}

export function percentiles(values, points = [25, 50, 75, 90]) {
  const out = {};
  for (const p of points) {
    out[`p${p}`] = percentile(values, p);
  }
  return out;
}

export function standardDeviation(values, { sample = false } = {}) {
  const nums = filterFiniteNumbers(values);
  if (nums.length === 0) {
    return null;
  }
  if (sample && nums.length < 2) {
    return null;
  }

  const avg = mean(nums);
  const varianceSum = nums.reduce((acc, n) => acc + Math.pow(n - avg, 2), 0);
  const divisor = sample ? nums.length - 1 : nums.length;
  return Math.sqrt(varianceSum / divisor);
}

export function interquartileRange(values) {
  const q1 = percentile(values, 25);
  const med = percentile(values, 50);
  const q3 = percentile(values, 75);

  if (q1 === null || q3 === null) {
    return {
      q1: null,
      median: null,
      q3: null,
      iqr: null,
      lowerFence: null,
      upperFence: null
    };
  }

  const iqr = q3 - q1;
  return {
    q1,
    median: med,
    q3,
    iqr,
    lowerFence: q1 - 1.5 * iqr,
    upperFence: q3 + 1.5 * iqr
  };
}

export function weightedMean(items) {
  if (!Array.isArray(items) || items.length === 0) {
    return null;
  }

  let weightedSum = 0;
  let totalWeight = 0;

  for (const item of items) {
    if (
      typeof item?.value === "number" &&
      Number.isFinite(item.value) &&
      typeof item?.weight === "number" &&
      Number.isFinite(item.weight) &&
      item.weight > 0
    ) {
      weightedSum += item.value * item.weight;
      totalWeight += item.weight;
    }
  }

  if (totalWeight <= 0) {
    return null;
  }

  return weightedSum / totalWeight;
}

export function summarizeNumericDistribution(values) {
  const nums = filterFiniteNumbers(values).sort((a, b) => a - b);
  if (nums.length === 0) {
    return {
      sampleSize: 0,
      min: null,
      max: null,
      mean: null,
      median: null,
      stdDev: null,
      p25: null,
      p75: null,
      p90: null,
      iqr: null
    };
  }

  const iqrStats = interquartileRange(nums);
  return {
    sampleSize: nums.length,
    min: roundMetric(nums[0]),
    max: roundMetric(nums[nums.length - 1]),
    mean: roundMetric(mean(nums)),
    median: roundMetric(iqrStats.median),
    stdDev: roundMetric(standardDeviation(nums)),
    p25: roundMetric(iqrStats.q1),
    p75: roundMetric(iqrStats.q3),
    p90: roundMetric(percentile(nums, 90)),
    iqr: roundMetric(iqrStats.iqr)
  };
}

/**
 * Groups items chronologically by "day", "week" (ISO week start Monday), or "month".
 */
export function groupByPeriod(items, { getDate, period = "month" } = {}) {
  const buckets = new Map();

  for (const item of items) {
    const rawDate = getDate(item);
    if (!rawDate) continue;
    const ms = Date.parse(rawDate);
    if (!Number.isFinite(ms)) continue;

    const d = new Date(ms);
    let key;
    if (period === "day") {
      key = d.toISOString().slice(0, 10);
    } else if (period === "week") {
      const day = d.getUTCDay();
      const diffToMonday = day === 0 ? -6 : 1 - day;
      const monday = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + diffToMonday));
      key = monday.toISOString().slice(0, 10);
    } else {
      key = d.toISOString().slice(0, 7);
    }

    if (!buckets.has(key)) {
      buckets.set(key, []);
    }
    buckets.get(key).push(item);
  }

  return [...buckets.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([bucket, bucketItems]) => ({
      period: bucket,
      count: bucketItems.length,
      items: bucketItems
    }));
}
