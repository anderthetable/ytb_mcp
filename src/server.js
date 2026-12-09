import "dotenv/config";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createApp } from "./createApp.js";

export function startServer() {
  const { app, config } = createApp();
  const server = app.listen(config.port, () => {
    console.log(`YouTube Intelligence MCP listening on port ${config.port}`);
  });
  return { app, server, config };
}

const isDirectRun =
  Boolean(process.argv[1]) &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectRun) {
  startServer();
}
