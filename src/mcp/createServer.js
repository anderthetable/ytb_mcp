import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { registerTools } from "../tools/index.js";

export const SERVER_INFO = Object.freeze({
  name: "youtube-intelligence-mcp",
  version: "1.0.0"
});

/**
 * Creates a configured McpServer instance with all registered tools.
 *
 * @param {{
 *   youtubeService: ReturnType<import("../services/youtube.js").createYouTubeService>,
 *   logger?: ReturnType<import("../utils/logger.js").createLogger>,
 *   config?: ReturnType<import("../config/env.js").loadConfig>,
 *   serverInfo?: { name: string, version: string }
 * }} deps
 */
export function createMcpServer({
  youtubeService,
  logger,
  config,
  serverInfo = SERVER_INFO
}) {
  const server = new McpServer(serverInfo);
  registerTools(server, {
    youtubeService,
    logger,
    limits: config?.limits
  });
  return server;
}
