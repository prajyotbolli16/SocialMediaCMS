import { beforeEach, describe, expect, it } from "vitest";

import { config } from "../src/config/env.js";
import { getSupabaseRuntimeDiagnostics } from "../src/services/supabase.js";

function makeJwt(payload: Record<string, unknown>) {
  const encode = (value: string) => Buffer.from(value).toString("base64url");
  return `${encode(JSON.stringify({ alg: "HS256", typ: "JWT" }))}.${encode(JSON.stringify(payload))}.test-signature`;
}

beforeEach(() => {
  config.supabaseUrl = "https://cms-project.supabase.co";
  config.supabaseAnonKey = "";
  config.supabaseServiceRoleKey = "";
});

describe("Supabase runtime diagnostics", () => {
  it("reports key presence, JWT role claims and project matches without exposing keys", () => {
    const anonKey = makeJwt({ role: "anon", ref: "cms-project" });
    const serviceRoleKey = makeJwt({ role: "service_role", ref: "cms-project" });
    config.supabaseAnonKey = anonKey;
    config.supabaseServiceRoleKey = serviceRoleKey;

    const diagnostics = getSupabaseRuntimeDiagnostics();

    expect(diagnostics).toMatchObject({
      url_host: "cms-project.supabase.co",
      anon_key_configured: true,
      anon_key_project_matches_url: true,
      service_role_key_configured: true,
      service_role_key_format: "jwt",
      service_role_jwt_role_claim: "service_role",
      service_role_key_project_matches_url: true,
    });
    expect(JSON.stringify(diagnostics)).not.toContain(anonKey);
    expect(JSON.stringify(diagnostics)).not.toContain(serviceRoleKey);
  });

  it("flags a JWT configured under the service-role variable when its claim is not service_role", () => {
    const wrongKey = makeJwt({ role: "anon", ref: "another-project" });
    config.supabaseServiceRoleKey = wrongKey;

    const diagnostics = getSupabaseRuntimeDiagnostics();

    expect(diagnostics.service_role_jwt_role_claim).toBe("anon");
    expect(diagnostics.service_role_key_project_matches_url).toBe(false);
    expect(JSON.stringify(diagnostics)).not.toContain(wrongKey);
  });

  it("recognizes a current-format server secret without logging it", () => {
    const secretKey = `sb_secret_${"s".repeat(32)}`;
    config.supabaseServiceRoleKey = secretKey;

    const diagnostics = getSupabaseRuntimeDiagnostics();

    expect(diagnostics.service_role_key_format).toBe("secret-key");
    expect(diagnostics.service_role_jwt_role_claim).toBeNull();
    expect(JSON.stringify(diagnostics)).not.toContain(secretKey);
  });
});
