import { AppError, ERROR_CODES } from "./errors.js";

/**
 * Validates an optional publishedAfter / publishedBefore date range.
 *
 * @param {string | undefined} publishedAfter
 * @param {string | undefined} publishedBefore
 */
export function validateDateRange(publishedAfter, publishedBefore) {
  const afterMs = publishedAfter ? Date.parse(publishedAfter) : null;
  const beforeMs = publishedBefore ? Date.parse(publishedBefore) : null;

  if (publishedAfter && !Number.isFinite(afterMs)) {
    throw new AppError(ERROR_CODES.INVALID_INPUT, "Invalid publishedAfter ISO 8601 date", {
      details: { publishedAfter }
    });
  }

  if (publishedBefore && !Number.isFinite(beforeMs)) {
    throw new AppError(ERROR_CODES.INVALID_INPUT, "Invalid publishedBefore ISO 8601 date", {
      details: { publishedBefore }
    });
  }

  if (afterMs !== null && beforeMs !== null && afterMs > beforeMs) {
    throw new AppError(
      ERROR_CODES.INVALID_INPUT,
      "publishedAfter must be earlier than or equal to publishedBefore",
      { details: { publishedAfter, publishedBefore } }
    );
  }
}

/**
 * Computes age in fractional days from an ISO publication timestamp.
 * Returns null if timestamp is missing, invalid, or in the future relative to referenceMs.
 *
 * @param {string | null | undefined} publishedAt
 * @param {number} [referenceMs=Date.now()]
 * @returns {number | null}
 */
export function getAgeInDays(publishedAt, referenceMs = Date.now()) {
  if (typeof publishedAt !== "string" || !publishedAt.trim()) {
    return null;
  }

  const publishedMs = Date.parse(publishedAt);
  if (!Number.isFinite(publishedMs)) {
    return null;
  }

  const diffMs = referenceMs - publishedMs;
  if (diffMs < 0) {
    return null;
  }

  return diffMs / 86400000;
}
