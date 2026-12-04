const ISO_DURATION_REGEX = /^P(?:(\d+)D)?(?:T(?=\d)(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/;

/**
 * Parses a YouTube ISO 8601 duration string.
 * Unknown, missing, or invalid values return null seconds and formatted string
 * instead of silently coercing to zero.
 *
 * @param {string | null | undefined} duration
 * @returns {{ iso: string | null, seconds: number | null, formatted: string | null }}
 */
export function parseYouTubeDuration(duration) {
  if (typeof duration !== "string") {
    return {
      iso: null,
      seconds: null,
      formatted: null
    };
  }

  const trimmed = duration.trim();
  if (!trimmed) {
    return {
      iso: null,
      seconds: null,
      formatted: null
    };
  }

  const match = trimmed.match(ISO_DURATION_REGEX);
  if (!match || (match[1] === undefined && match[2] === undefined && match[3] === undefined && match[4] === undefined)) {
    return {
      iso: trimmed,
      seconds: null,
      formatted: null
    };
  }

  const days = Number(match[1] ?? 0);
  const hours = Number(match[2] ?? 0);
  const minutes = Number(match[3] ?? 0);
  const seconds = Number(match[4] ?? 0);

  if (![days, hours, minutes, seconds].every(Number.isSafeInteger)) {
    return {
      iso: trimmed,
      seconds: null,
      formatted: null
    };
  }

  const totalSeconds = days * 86400 + hours * 3600 + minutes * 60 + seconds;
  const totalHours = days * 24 + hours;

  const formatted =
    totalHours > 0
      ? `${totalHours}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`
      : `${minutes}:${String(seconds).padStart(2, "0")}`;

  return {
    iso: trimmed,
    seconds: totalSeconds,
    formatted
  };
}
