import { createClient } from "@supabase/supabase-js";

import { config } from "../config/env.js";

type JwtClaims = Record<string, unknown>;

function decodeJwtClaims(key: string): JwtClaims | null {
  const payload = key.split(".")[1];
  if (!payload) return null;
  try {
    const claims: unknown = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    return typeof claims === "object" && claims !== null
      ? claims as JwtClaims
      : null;
  } catch {
    return null;
  }
}

function projectRefFromUrl(value: string) {
  try {
    const hostname = new URL(value).hostname.toLowerCase();
    return hostname.endsWith(".supabase.co")
      ? hostname.slice(0, -".supabase.co".length)
      : null;
  } catch {
    return null;
  }
}

function keyProjectMatchesUrl(key: string, projectRef: string | null) {
  if (!projectRef) return null;
  const keyProjectRef = decodeJwtClaims(key)?.ref;
  return typeof keyProjectRef === "string" ? keyProjectRef === projectRef : null;
}

export function getSupabaseRuntimeDiagnostics() {
  const serviceRoleKey = config.supabaseServiceRoleKey;
  const serviceRoleClaims = decodeJwtClaims(serviceRoleKey);
  const projectRef = projectRefFromUrl(config.supabaseUrl);
  const serviceRoleClaim = serviceRoleClaims?.role;

  return {
    url_host: (() => {
      try {
        return new URL(config.supabaseUrl).host;
      } catch {
        return "invalid";
      }
    })(),
    anon_key_configured: Boolean(config.supabaseAnonKey),
    anon_key_project_matches_url: keyProjectMatchesUrl(config.supabaseAnonKey, projectRef),
    service_role_key_configured: Boolean(serviceRoleKey),
    service_role_key_format: !serviceRoleKey
      ? "missing"
      : serviceRoleKey.startsWith("sb_secret_")
        ? "secret-key"
        : serviceRoleClaims
          ? "jwt"
          : "unrecognized",
    service_role_jwt_role_claim:
      serviceRoleClaim === "service_role" ||
      serviceRoleClaim === "anon" ||
      serviceRoleClaim === "authenticated"
        ? serviceRoleClaim
        : null,
    service_role_key_project_matches_url: keyProjectMatchesUrl(serviceRoleKey, projectRef),
  };
}

export function createAdminSupabaseClient() {
  return createClient(config.supabaseUrl, config.supabaseServiceRoleKey, {
    auth: {
      autoRefreshToken: false,
      detectSessionInUrl: false,
      persistSession: false,
    },
  });
}
