import cors from "cors";
import express from "express";
import helmet from "helmet";

import { config } from "./config/env.js";
import { authenticate } from "./middleware/authenticate.js";
import { errorHandler, notFoundHandler } from "./middleware/errors.js";
import { createRateLimiter } from "./middleware/rateLimit.js";
import { accountsRouter } from "./routes/accounts.js";
import { aiRouter } from "./routes/ai.js";
import { analyticsRouter } from "./routes/analytics.js";
import { mediaRouter } from "./routes/media.js";
import { postsRouter } from "./routes/posts.js";
import { HttpError } from "./utils/errors.js";

export function createApp() {
  const app = express();

  app.disable("x-powered-by");
  app.use(helmet());
  app.use(
    cors({
      origin(origin, callback) {
        if (!origin || config.corsOrigins.includes(origin)) {
          callback(null, true);
          return;
        }
        callback(new HttpError(403, "CORS_ORIGIN_DENIED", "Origin is not allowed."));
      },
    }),
  );
  app.use(express.json({ limit: "1mb" }));

  app.get("/health", (_request, response) => {
    response.json({ data: { status: "ok" } });
  });

  app.use("/api", authenticate);
  app.use("/api/ai", createRateLimiter(20, 60_000), aiRouter);
  app.use("/api/analytics", analyticsRouter);
  app.use("/api/media", createRateLimiter(30, 60_000), mediaRouter);
  app.use("/api/accounts", accountsRouter);
  app.use("/api/posts", postsRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
