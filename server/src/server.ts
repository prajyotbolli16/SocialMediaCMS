import "dotenv/config";

import { createApp } from "./app.js";
import { assertRuntimeConfig, config } from "./config/env.js";
import { getSupabaseRuntimeDiagnostics } from "./services/supabase.js";

assertRuntimeConfig();
console.info("Supabase runtime diagnostics.", getSupabaseRuntimeDiagnostics());

const server = createApp().listen(config.port, "0.0.0.0", () => {
  console.log(`Social Media CMS API listening on 0.0.0.0:${config.port}.`);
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
