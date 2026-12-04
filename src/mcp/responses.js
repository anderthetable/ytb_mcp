import crypto from "node:crypto";
import { mapYouTubeError } from "../utils/errors.js";
import { runWithExecutionContext } from "../services/quota.js";

/**
 * Formats a successful MCP tool payload as both JSON text content
 * (compatible with all MCP clients) and structuredContent (for outputSchema-aware clients).
 *
 * @param {Record<string, unknown>} payload
 */
export function createJsonToolResult(payload) {
  return {
    content: [
      {
        type: "text",
        text: JSON.stringify(payload)
      }
    ],
    structuredContent: payload
  };
}

/**
 * Formats an error into an MCP tool error response with `isError: true`
 * and sanitized JSON error details.
 *
 * @param {unknown} error
 */
export function createErrorToolResult(error) {
  const appError = mapYouTubeError(error);

  return {
    isError: true,
    content: [
      {
        type: "text",
        text: JSON.stringify(appError.toJSON())
      }
    ]
  };
}

/**
 * Wraps an MCP tool handler with execution context, quota budget enforcement,
 * structured observability logging, and sanitized error handling.
 *
 * @param {string} toolName
 * @param {{ logger?: ReturnType<import("../utils/logger.js").createLogger>, limits?: { maxYtRequestsPerCall?: number, maxQuotaPerCall?: number } }} deps
 * @param {Function} handler
 */
export function withToolExecution(toolName, deps, handler) {
  const { logger, limits } = deps ?? {};

  return async (...args) => {
    const requestId = crypto.randomUUID();
    const startedAt = Date.now();

    return runWithExecutionContext(
      {
        requestId,
        toolName,
        maxRequests: limits?.maxYtRequestsPerCall ?? Infinity,
        maxQuota: limits?.maxQuotaPerCall ?? Infinity
      },
      async ctx => {
        try {
          const result = await handler(...args);
          logger?.info("mcp.tool.completed", {
            durationMs: Date.now() - startedAt,
            status: "ok",
            ...ctx.getSummary()
          });
          return result;
        } catch (error) {
          const mapped = mapYouTubeError(error);
          logger?.warn("mcp.tool.failed", {
            durationMs: Date.now() - startedAt,
            status: "error",
            errorCode: mapped.code,
            ...ctx.getSummary()
          });
          return createErrorToolResult(mapped);
        }
      }
    );
  };
}

/**
 * Backward-compatible alias for simple wrapping without explicit tool metadata.
 *
 * @param {Function} handler
 */
export function withToolErrorHandling(handler) {
  return withToolExecution("unknown_tool", {}, handler);
}
