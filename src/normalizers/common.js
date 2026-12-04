/**
 * Parses a YouTube numeric statistic string/number without turning missing
 * or invalid values into zero.
 *
 * @param {string | number | null | undefined} value
 * @returns {number | null}
 */
export function parseStatisticCount(value) {
  if (value === undefined || value === null || value === "") {
    return null;
  }

  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

/**
 * Truncates text cleanly without exceeding maxLength.
 *
 * @param {string | null | undefined} text
 * @param {number} maxLength
 * @returns {string | null}
 */
export function truncateText(text, maxLength) {
  if (typeof text !== "string") {
    return null;
  }
  if (text.length <= maxLength) {
    return text;
  }
  if (maxLength <= 3) {
    return text.slice(0, maxLength);
  }
  return `${text.slice(0, maxLength - 3)}...`;
}
