export const ERROR_CODES = Object.freeze({
  INVALID_INPUT: "INVALID_INPUT",
  NOT_FOUND: "NOT_FOUND",
  UNAUTHORIZED: "UNAUTHORIZED",
  FORBIDDEN: "FORBIDDEN",
  QUOTA_EXCEEDED: "QUOTA_EXCEEDED",
  RATE_LIMITED: "RATE_LIMITED",
  UPSTREAM_ERROR: "UPSTREAM_ERROR",
  TIMEOUT: "TIMEOUT",
  INTERNAL_ERROR: "INTERNAL_ERROR"
});

const STATUS_BY_CODE = Object.freeze({
  [ERROR_CODES.INVALID_INPUT]: 400,
  [ERROR_CODES.UNAUTHORIZED]: 401,
  [ERROR_CODES.FORBIDDEN]: 403,
  [ERROR_CODES.QUOTA_EXCEEDED]: 403,
  [ERROR_CODES.NOT_FOUND]: 404,
  [ERROR_CODES.RATE_LIMITED]: 429,
  [ERROR_CODES.INTERNAL_ERROR]: 500,
  [ERROR_CODES.UPSTREAM_ERROR]: 502,
  [ERROR_CODES.TIMEOUT]: 504
});

const TRANSIENT_NETWORK_CODES = new Set([
  "ECONNRESET",
  "ECONNREFUSED",
  "ENOTFOUND",
  "EAI_AGAIN",
  "EPIPE",
  "ERR_NETWORK",
  "UND_ERR_CONNECT_TIMEOUT",
  "UND_ERR_SOCKET"
]);

/**
 * Strips potentially sensitive query parameters or bearer tokens from messages.
 *
 * @param {string} message
 * @returns {string}
 */
export function sanitizeErrorMessage(message) {
  if (typeof message !== "string" || !message.trim()) {
    return "An unexpected error occurred";
  }

  return message
    .replace(/([?&]key=)[^&\s]+/gi, "$1[REDACTED]")
    .replace(/(Bearer\s+)\S+/gi, "$1[REDACTED]")
    .replace(/(AIza[0-9A-Za-z_-]{20,})/g, "[REDACTED]");
}

/**
 * Application-level structured error safe for client and MCP responses.
 */
export class AppError extends Error {
  /**
   * @param {string} code
   * @param {string} message
   * @param {{ statusCode?: number, details?: Record<string, unknown>, retryable?: boolean, cause?: unknown }} [options={}]
   */
  constructor(code, message, options = {}) {
    const safeCode = ERROR_CODES[code] ? code : ERROR_CODES.INTERNAL_ERROR;
    super(sanitizeErrorMessage(message), { cause: options.cause });
    this.name = "AppError";
    this.code = safeCode;
    this.statusCode = options.statusCode ?? STATUS_BY_CODE[safeCode] ?? 500;
    this.details = options.details ?? null;
    this.retryable = Boolean(options.retryable);
  }

  toJSON() {
    const payload = {
      error: this.message,
      code: this.code
    };

    if (this.details && Object.keys(this.details).length > 0) {
      payload.details = this.details;
    }

    return payload;
  }
}

function extractGoogleErrorReasons(error) {
  const apiErrors = error?.response?.data?.error?.errors ?? error?.errors;
  if (!Array.isArray(apiErrors)) {
    return [];
  }
  return apiErrors
    .map(item => item?.reason)
    .filter(reason => typeof reason === "string");
}

/**
 * Normalizes upstream Google/YouTube/network errors into a safe AppError.
 *
 * @param {unknown} error
 * @returns {AppError}
 */
export function mapYouTubeError(error) {
  if (error instanceof AppError) {
    return error;
  }

  const err = error && typeof error === "object" ? error : {};
  const errCode = typeof err.code === "string" ? err.code : undefined;
  const errName = typeof err.name === "string" ? err.name : undefined;
  const errMessage = typeof err.message === "string" ? err.message : "";

  if (
    errName === "AbortError" ||
    errCode === "ETIMEDOUT" ||
    errCode === "ESOCKETTIMEDOUT" ||
    errCode === "UND_ERR_CONNECT_TIMEOUT" ||
    /timeout/i.test(errMessage)
  ) {
    return new AppError(ERROR_CODES.TIMEOUT, "Request to YouTube Data API timed out", {
      retryable: true,
      cause: error
    });
  }

  if (errCode && TRANSIENT_NETWORK_CODES.has(errCode)) {
    return new AppError(ERROR_CODES.UPSTREAM_ERROR, "Network error communicating with YouTube Data API", {
      retryable: true,
      cause: error
    });
  }

  const status =
    typeof err?.response?.status === "number"
      ? err.response.status
      : typeof err?.status === "number"
        ? err.status
        : undefined;

  const reasons = extractGoogleErrorReasons(err);

  if (status === 400) {
    if (reasons.includes("keyInvalid")) {
      return new AppError(ERROR_CODES.UNAUTHORIZED, "YouTube API key is invalid", {
        retryable: false,
        cause: error
      });
    }
    return new AppError(ERROR_CODES.INVALID_INPUT, "Invalid request parameters rejected by YouTube Data API", {
      retryable: false,
      cause: error
    });
  }

  if (status === 401) {
    return new AppError(ERROR_CODES.UNAUTHORIZED, "Unauthorized request to YouTube Data API", {
      retryable: false,
      cause: error
    });
  }

  if (status === 403) {
    if (
      reasons.some(reason =>
        reason === "quotaExceeded" ||
        reason === "dailyLimitExceeded" ||
        reason === "dailyLimitExceededUnreg"
      )
    ) {
      return new AppError(ERROR_CODES.QUOTA_EXCEEDED, "YouTube Data API quota exceeded", {
        retryable: false,
        cause: error
      });
    }

    if (
      reasons.some(reason =>
        reason === "rateLimitExceeded" ||
        reason === "userRateLimitExceeded" ||
        reason === "servingLimitExceeded"
      )
    ) {
      return new AppError(ERROR_CODES.RATE_LIMITED, "YouTube Data API rate limit exceeded", {
        statusCode: 429,
        retryable: true,
        cause: error
      });
    }

    if (reasons.includes("commentsDisabled")) {
      return new AppError(ERROR_CODES.FORBIDDEN, "Comments are disabled for this video", {
        retryable: false,
        cause: error
      });
    }

    return new AppError(ERROR_CODES.FORBIDDEN, "Access forbidden by YouTube Data API", {
      retryable: false,
      cause: error
    });
  }

  if (status === 404) {
    return new AppError(ERROR_CODES.NOT_FOUND, "Requested YouTube resource was not found", {
      retryable: false,
      cause: error
    });
  }

  if (status === 429) {
    return new AppError(ERROR_CODES.RATE_LIMITED, "YouTube Data API rate limit exceeded", {
      retryable: true,
      cause: error
    });
  }

  if (status !== undefined && status >= 500 && status < 600) {
    return new AppError(ERROR_CODES.UPSTREAM_ERROR, "YouTube Data API upstream service error", {
      retryable: true,
      cause: error
    });
  }

  if (status !== undefined && status >= 400 && status < 500) {
    return new AppError(ERROR_CODES.UPSTREAM_ERROR, "YouTube Data API rejected the request", {
      retryable: false,
      cause: error
    });
  }

  return new AppError(ERROR_CODES.INTERNAL_ERROR, "Unexpected internal error", {
    retryable: false,
    cause: error
  });
}
