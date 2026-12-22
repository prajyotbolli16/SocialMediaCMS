import cors from "cors";
import { randomUUID } from "node:crypto";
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
import { youtubeCallbackRouter, youtubeRouter } from "./routes/youtube.js";
import { HttpError } from "./utils/errors.js";

export function createApp() {
  const app = express();

  app.disable("x-powered-by");
  app.use(helmet());
  app.use((request, response, next) => {
    const requestId = randomUUID();
    const startedAt = Date.now();
    response.setHeader("x-request-id", requestId);
    response.once("finish", () => {
      console.info("API request completed.", {
        request_id: requestId,
        method: request.method,
        route: request.baseUrl + (request.route?.path ?? "[unmatched]"),
        status: response.statusCode,
        duration_ms: Date.now() - startedAt,
      });
    });
    next();
  });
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

  app.use("/api/youtube", createRateLimiter(10, 60_000), youtubeCallbackRouter);
  app.use("/api", authenticate);
  app.use("/api/ai", createRateLimiter(20, 60_000), aiRouter);
  app.use("/api/analytics", analyticsRouter);
  app.use("/api/media", createRateLimiter(30, 60_000), mediaRouter);
  app.use("/api/accounts", accountsRouter);
  app.use("/api/posts", postsRouter);
  app.use("/api/youtube", createRateLimiter(90, 60_000), youtubeRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
