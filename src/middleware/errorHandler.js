import { AppError, ERROR_CODES, mapYouTubeError } from "../utils/errors.js";

/**
 * Global Express error-handling middleware.
 * Never leaks stack traces, credentials, or raw upstream request details.
 */
export function errorHandler(err, _req, res, next) {
  if (res.headersSent) {
    return next(err);
  }

  if (err instanceof SyntaxError && err.status === 400 && "body" in err) {
    const appError = new AppError(ERROR_CODES.INVALID_INPUT, "Malformed JSON request body");
    return res.status(appError.statusCode).json(appError.toJSON());
  }

  const appError = mapYouTubeError(err);
  return res.status(appError.statusCode).json(appError.toJSON());
}
