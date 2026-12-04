import test from "node:test";
import assert from "node:assert/strict";
import { getAgeInDays, validateDateRange } from "../../src/utils/dates.js";
import { AppError, ERROR_CODES } from "../../src/utils/errors.js";

test("validateDateRange accepts valid ranges and rejects inverted ranges", () => {
  assert.doesNotThrow(() =>
    validateDateRange("2025-01-01T00:00:00Z", "2025-02-01T00:00:00Z")
  );
  assert.throws(
    () => validateDateRange("2025-03-01T00:00:00Z", "2025-02-01T00:00:00Z"),
    err => err instanceof AppError && err.code === ERROR_CODES.INVALID_INPUT
  );
});

test("getAgeInDays handles valid, missing, and future dates safely", () => {
  const ref = Date.parse("2025-01-11T00:00:00Z");
  assert.equal(getAgeInDays("2025-01-01T00:00:00Z", ref), 10);
  assert.equal(getAgeInDays("2025-01-20T00:00:00Z", ref), null);
  assert.equal(getAgeInDays(null, ref), null);
  assert.equal(getAgeInDays("not-a-date", ref), null);
});
