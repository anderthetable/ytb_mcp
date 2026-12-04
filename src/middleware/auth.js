import crypto from "node:crypto";
import { AppError, ERROR_CODES } from "../utils/errors.js";

function sha256(value) {
  return crypto.createHash("sha256").update(value, "utf8").digest();
}

function safeTokenEquals(provided, expected) {
  return crypto.timingSafeEqual(sha256(provided), sha256(expected));
}

/**
 * Creates optional Bearer token authentication middleware for private MCP deployments.
 * When `token` is not configured, requests pass through.
 * Note: For public multi-user integrations, MCP specification requires OAuth 2.1
 * with Protected Resource Metadata; see docs/DECISIONS.md (ADR-009).
 *
 * @param {{ token?: string }} [options={}]
 */
export function createBearerAuthMiddleware(options = {}) {
  const { token } = options;

  return function bearerAuthMiddleware(req, res, next) {
    if (!token) {
      return next();
    }

    const authHeader = req.get("authorization");
    if (!authHeader) {
      res.set("WWW-Authenticate", "Bearer");
      const err = new AppError(ERROR_CODES.UNAUTHORIZED, "Missing Authorization Bearer token");
      return res.status(err.statusCode).json(err.toJSON());
    }

    const match = authHeader.match(/^Bearer\s+(.+)$/i);
    const providedToken = match?.[1]?.trim();

    if (!providedToken || !safeTokenEquals(providedToken, token)) {
      res.set("WWW-Authenticate", 'Bearer error="invalid_token"');
      const err = new AppError(ERROR_CODES.UNAUTHORIZED, "Invalid Authorization Bearer token");
      return res.status(err.statusCode).json(err.toJSON());
    }

    return next();
  };
}
