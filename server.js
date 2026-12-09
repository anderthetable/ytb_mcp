import "dotenv/config";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import { createApp } from "./src/createApp.js";
import { loadConfig } from "./src/config/env.js";

const config = loadConfig(process.env, {
  allowMissingApiKey: Boolean(process.env.VERCEL)
});

const app = express();
createApp({ app, config });

const isDirectRun =
  Boolean(process.argv[1]) &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectRun && !config.isServerless) {
  app.listen(config.port, () => {
    console.log(`YouTube Intelligence MCP listening on port ${config.port}`);
  });
}

export default app;
