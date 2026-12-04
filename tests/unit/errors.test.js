import test from "node:test";
import assert from "node:assert/strict";
import {
  AppError,
  ERROR_CODES,
  mapYouTubeError,
  sanitizeErrorMessage
} from "../../src/utils/errors.js";

test("sanitizeErrorMessage redacts API keys and bearer tokens", () => {
  const sanitized = sanitizeErrorMessage(
    "Request failed at https://www.googleapis.com/youtube/v3/videos?part=snippet&key=AIzaSySecretKey1234567890abc with Bearer my-secret-token"
  );
  assert.equal(sanitized.includes("AIzaSySecretKey1234567890abc"), false);
  assert.equal(sanitized.includes("my-secret-token"), false);
  assert.match(sanitized, /\[REDACTED\]/);
});

test("mapYouTubeError classifies Google API, timeout, and network errors cleanly", () => {
  const quotaErr = mapYouTubeError({
    response: {
      status: 403,
      data: { error: { errors: [{ reason: "quotaExceeded" }] } }
    }
  });
  assert.equal(quotaErr.code, ERROR_CODES.QUOTA_EXCEEDED);
  assert.equal(quotaErr.retryable, false);

  const rateLimitErr = mapYouTubeError({
    response: {
      status: 403,
      data: { error: { errors: [{ reason: "rateLimitExceeded" }] } }
    }
  });
  assert.equal(rateLimitErr.code, ERROR_CODES.RATE_LIMITED);
  assert.equal(rateLimitErr.retryable, true);

  const keyInvalidErr = mapYouTubeError({
    response: {
      status: 400,
      data: { error: { errors: [{ reason: "keyInvalid" }] } }
    }
  });
  assert.equal(keyInvalidErr.code, ERROR_CODES.UNAUTHORIZED);
  assert.equal(keyInvalidErr.retryable, false);

  const forbiddenErr = mapYouTubeError({ response: { status: 403 } });
  assert.equal(forbiddenErr.code, ERROR_CODES.FORBIDDEN);

  const notFoundErr = mapYouTubeError({ response: { status: 404 } });
  assert.equal(notFoundErr.code, ERROR_CODES.NOT_FOUND);

  const upstreamErr = mapYouTubeError({ response: { status: 503 } });
  assert.equal(upstreamErr.code, ERROR_CODES.UPSTREAM_ERROR);
  assert.equal(upstreamErr.retryable, true);

  const networkErr = mapYouTubeError({ code: "ECONNRESET" });
  assert.equal(networkErr.code, ERROR_CODES.UPSTREAM_ERROR);
  assert.equal(networkErr.retryable, true);

  const timeoutErr = mapYouTubeError({ name: "AbortError", message: "The operation was aborted" });
  assert.equal(timeoutErr.code, ERROR_CODES.TIMEOUT);
  assert.equal(timeoutErr.retryable, true);

  const passthrough = new AppError(ERROR_CODES.INVALID_INPUT, "Bad input");
  assert.equal(mapYouTubeError(passthrough), passthrough);
});
