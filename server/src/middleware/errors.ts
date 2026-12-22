import { ZodError } from "zod";
import type { ErrorRequestHandler, NextFunction, Request, Response } from "express";

import { HttpError } from "../utils/errors.js";

export function notFoundHandler(
  request: Request,
  _response: Response,
  next: NextFunction,
) {
  next(new HttpError(404, "NOT_FOUND", `No route for ${request.method} ${request.path}.`));
}

export const errorHandler: ErrorRequestHandler = (error, _request, response, _next) => {
  if (error instanceof HttpError) {
    response.status(error.status).json({
      error: { code: error.code, message: error.message },
    });
    return;
  }

  if (error instanceof ZodError) {
    response.status(400).json({
      error: {
        code: "VALIDATION_ERROR",
        message: "The request contains invalid values.",
        details: error.issues.map((issue) => ({
          path: issue.path.join("."),
          message: issue.message,
        })),
      },
    });
    return;
  }

  if (error instanceof SyntaxError && "body" in error) {
    response.status(400).json({
      error: { code: "INVALID_JSON", message: "The request body must be valid JSON." },
    });
    return;
  }

  console.error("Unhandled API error.", {
    name: error instanceof Error ? error.name : "UnknownError",
  });
  response.status(500).json({
    error: { code: "INTERNAL_ERROR", message: "An unexpected server error occurred." },
  });
};
