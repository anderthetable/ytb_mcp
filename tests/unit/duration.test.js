import test from "node:test";
import assert from "node:assert/strict";
import { parseYouTubeDuration } from "../../src/utils/duration.js";

test("parseYouTubeDuration parses seconds, minutes, hours, days, and >24h durations", () => {
  assert.deepEqual(parseYouTubeDuration("PT45S"), {
    iso: "PT45S",
    seconds: 45,
    formatted: "0:45"
  });
  assert.deepEqual(parseYouTubeDuration("PT3M5S"), {
    iso: "PT3M5S",
    seconds: 185,
    formatted: "3:05"
  });
  assert.deepEqual(parseYouTubeDuration("PT1H2M3S"), {
    iso: "PT1H2M3S",
    seconds: 3723,
    formatted: "1:02:03"
  });
  assert.deepEqual(parseYouTubeDuration("P1D"), {
    iso: "P1D",
    seconds: 86400,
    formatted: "24:00:00"
  });
  assert.deepEqual(parseYouTubeDuration("P1DT2H3M4S"), {
    iso: "P1DT2H3M4S",
    seconds: 93784,
    formatted: "26:03:04"
  });
  assert.deepEqual(parseYouTubeDuration("PT25H0M10S"), {
    iso: "PT25H0M10S",
    seconds: 90010,
    formatted: "25:00:10"
  });
  assert.deepEqual(parseYouTubeDuration("PT0S"), {
    iso: "PT0S",
    seconds: 0,
    formatted: "0:00"
  });
  assert.deepEqual(parseYouTubeDuration("P0D"), {
    iso: "P0D",
    seconds: 0,
    formatted: "0:00"
  });
});

test("parseYouTubeDuration returns null fields for missing or invalid durations", () => {
  assert.deepEqual(parseYouTubeDuration(undefined), {
    iso: null,
    seconds: null,
    formatted: null
  });
  assert.deepEqual(parseYouTubeDuration(null), {
    iso: null,
    seconds: null,
    formatted: null
  });
  assert.deepEqual(parseYouTubeDuration(""), {
    iso: null,
    seconds: null,
    formatted: null
  });
  assert.deepEqual(parseYouTubeDuration("PT"), {
    iso: "PT",
    seconds: null,
    formatted: null
  });
  assert.deepEqual(parseYouTubeDuration("P"), {
    iso: "P",
    seconds: null,
    formatted: null
  });
  assert.deepEqual(parseYouTubeDuration("P1DT"), {
    iso: "P1DT",
    seconds: null,
    formatted: null
  });
  assert.deepEqual(parseYouTubeDuration("INVALID"), {
    iso: "INVALID",
    seconds: null,
    formatted: null
  });
});
