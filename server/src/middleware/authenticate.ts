import { createClient } from "@supabase/supabase-js";
import type { NextFunction, Request, Response } from "express";

import { config } from "../config/env.js";
import { HttpError } from "../utils/errors.js";

export async function authenticate(
  request: Request,
  _response: Response,
  next: NextFunction,
) {
  const authorization = request.header("authorization");
  const token = authorization?.match(/^Bearer\s+(.+)$/i)?.[1];

  if (!token) {
    next(new HttpError(401, "UNAUTHORIZED", "A valid bearer token is required."));
    return;
  }

  if (!config.supabaseUrl || !config.supabaseAnonKey) {
    next(new HttpError(503, "AUTH_NOT_CONFIGURED", "Authentication is not configured."));
    return;
  }

  try {
    const verifier = createClient(config.supabaseUrl, config.supabaseAnonKey, {
      auth: {
        autoRefreshToken: false,
        detectSessionInUrl: false,
        persistSession: false,
      },
    });
    const { data, error } = await verifier.auth.getUser(token);

    if (
      error &&
      typeof error.status === "number" &&
      (error.status === 0 || error.status >= 500)
    ) {
      next(
        new HttpError(
          503,
          "AUTH_UNAVAILABLE",
          "Authentication could not be verified. Please retry.",
        ),
      );
      return;
    }
    if (error || !data.user) {
      next(new HttpError(401, "UNAUTHORIZED", "The access token is invalid or expired."));
      return;
    }

    request.user = { id: data.user.id, email: data.user.email };
    request.supabase = createClient(config.supabaseUrl, config.supabaseAnonKey, {
      auth: {
        autoRefreshToken: false,
        detectSessionInUrl: false,
        persistSession: false,
      },
      global: { headers: { Authorization: `Bearer ${token}` } },
    });
    next();
  } catch {
    next(
      new HttpError(
        503,
        "AUTH_UNAVAILABLE",
        "Authentication could not be verified. Please retry.",
      ),
    );
  }
}

export function requestUser(request: Request) {
  if (!request.user || !request.supabase) {
    throw new HttpError(401, "UNAUTHORIZED", "Authentication is required.");
  }
  return { user: request.user, supabase: request.supabase };
}
