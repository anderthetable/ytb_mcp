import { registerAnalyzeChannelTool } from "./analytics/analyzeChannel.js";
import { registerAnalyzeNicheTool } from "./analytics/analyzeNiche.js";
import { registerCompareChannelsTool } from "./analytics/compareChannels.js";
import { registerFindOutlierVideosTool } from "./analytics/findOutlierVideos.js";
import { registerGetChannelVideosTool } from "./channels/getChannelVideos.js";
import { registerGetYoutubeChannelTool } from "./channels/getYoutubeChannel.js";
import { registerSearchYoutubeChannelsTool } from "./channels/searchYoutubeChannels.js";
import { registerGetVideoCommentsTool } from "./comments/getVideoComments.js";
import { registerGetPlaylistInfoTool } from "./playlists/getPlaylistInfo.js";
import { registerGetPlaylistVideosTool } from "./playlists/getPlaylistVideos.js";
import { registerGetTrendingVideosTool } from "./videos/getTrendingVideos.js";
import { registerGetVideosBatchTool } from "./videos/getVideosBatch.js";
import { registerGetYoutubeVideoTool } from "./videos/getYoutubeVideo.js";
import { registerSearchYoutubeVideosTool } from "./videos/searchYoutubeVideos.js";

/**
 * Registers all MCP tools on the given server instance.
 */
export function registerTools(server, deps) {
  // Core & collection video tools
  registerSearchYoutubeVideosTool(server, deps);
  registerGetYoutubeVideoTool(server, deps);
  registerGetVideosBatchTool(server, deps);
  registerGetTrendingVideosTool(server, deps);

  // Channel tools
  registerGetYoutubeChannelTool(server, deps);
  registerGetChannelVideosTool(server, deps);
  registerSearchYoutubeChannelsTool(server, deps);

  // Comments & playlist tools
  registerGetVideoCommentsTool(server, deps);
  registerGetPlaylistInfoTool(server, deps);
  registerGetPlaylistVideosTool(server, deps);

  // Analytical tools
  registerAnalyzeChannelTool(server, deps);
  registerFindOutlierVideosTool(server, deps);
  registerCompareChannelsTool(server, deps);
  registerAnalyzeNicheTool(server, deps);
}
