import "dotenv/config";

import { createApp } from "./app.js";
import { assertRuntimeConfig, config } from "./config/env.js";

assertRuntimeConfig();

const server = createApp().listen(config.port, () => {
  console.log(`Social Media CMS API listening on port ${config.port}.`);
});

function shutdown(signal: string) {
  server.close((error) => {
    if (error) {
      console.error(`Server shutdown failed after ${signal}.`, error);
      process.exitCode = 1;
      return;
    }
    process.exit(0);
  });
}

process.once("SIGINT", () => shutdown("SIGINT"));
process.once("SIGTERM", () => shutdown("SIGTERM"));
