import "dotenv/config";
import { loadConfig } from "../src/config/env.js";
import { createApp } from "../src/createApp.js";

const config = loadConfig(process.env, { allowMissingApiKey: true });
const { app } = createApp({ config });

export default app;
