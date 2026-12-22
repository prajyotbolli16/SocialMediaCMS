import { createHash } from "node:crypto";
import express from "express";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createAdminSupabaseClient: vi.fn(),
}));

vi.mock("../src/services/supabase.js", () => ({
  createAdminSupabaseClient: mocks.createAdminSupabaseClient,
}));

import { createClient } from "@supabase/supabase-js";

import { config } from "../src/config/env.js";
import { createApp } from "../src/app.js";
import { errorHandler } from "../src/middleware/errors.js";
import { mediaRouter } from "../src/routes/media.js";
import { createUploadSignature } from "../src/services/cloudinary.js";

const userId = "11111111-1111-4111-8111-111111111111";
const mediaId = "22222222-2222-4222-8222-222222222222";
let userScopedMedia: Record<string, unknown> | null = null;
const requestSupabase = createClient("https://test.supabase.co", "test-anon-key", {
  global: {
    fetch: async () =>
      userScopedMedia
        ? Response.json(userScopedMedia)
        : new Response(null, { status: 406 }),
  },
});

type DbError = { code: string; message: string };
type DbResult = { data: Record<string, unknown> | null; error: DbError | null };

function createAdminClient(
  insert: (payload: Record<string, unknown> | null) => DbResult,
) {
  let insertedPayload: Record<string, unknown> | null = null;
  return {
    client: {
      from: () => ({
        insert: async (values: Record<string, unknown>) => {
          insertedPayload = values;
          return insert(values);
        },
      }),
    },
    insertedPayload: () => insertedPayload,
  };
}

function createAuthenticatedApp() {
  const app = express();
  app.use(express.json());
  app.use((request, _response, next) => {
    request.user = { id: userId };
    request.supabase = requestSupabase;
    next();
  });
  app.use("/api/media", mediaRouter);
  app.use(errorHandler);
  return app;
}

function createRegistrationBody(resourceType: "image" | "video") {
  const mimeType = resourceType === "image" ? "image/png" : "video/mp4";
  const format = resourceType === "image" ? "png" : "mp4";
  const bytes = 24_000;
  const authorization = createUploadSignature(
    userId,
    mimeType,
    bytes,
    `asset.${format}`,
    "33333333-3333-4333-8333-333333333333",
  );
  const version = 1_735_000_000;
  const result = {
    public_id: authorization.public_id,
    resource_type: resourceType,
    secure_url: `https://res.cloudinary.com/demo-cloud/${resourceType}/upload/v${version}/${authorization.public_id}.${format}`,
    format,
    bytes,
    width: 800,
    height: 600,
    ...(resourceType === "video" ? { duration: 12.5 } : {}),
    version,
    signature: createHash("sha1")
      .update(
        `public_id=${authorization.public_id}&version=${version}${config.cloudinaryApiSecret}`,
      )
      .digest("hex"),
  };
  return { mime_type: mimeType, requested_bytes: bytes, result };
}

beforeEach(() => {
  vi.clearAllMocks();
  userScopedMedia = null;
  config.cloudinaryCloudName = "demo-cloud";
  config.cloudinaryApiKey = "test-api-key";
  config.cloudinaryApiSecret = "test-api-secret";
  config.cloudinaryImagePreset = "signed-images";
  config.cloudinaryVideoPreset = "signed-videos";
});

describe("media registration", () => {
  it.each(["image", "video"] as const)(
    "maps Cloudinary %s metadata to the media table schema",
    async (resourceType) => {
      const body = createRegistrationBody(resourceType);
      const insertClient = createAdminClient((payload) => {
        userScopedMedia = {
          id: mediaId,
          ...(payload ?? {}),
          deleting: false,
          created_at: "2026-12-22T00:00:00.000Z",
        };
        return { data: null, error: null };
      });
      mocks.createAdminSupabaseClient.mockReturnValue(insertClient.client);

      const response = await request(createAuthenticatedApp())
        .post("/api/media/complete")
        .send(body);

      expect(response.status).toBe(201);
      expect(insertClient.insertedPayload()).toEqual(
        expect.objectContaining({
          user_id: userId,
          cloudinary_public_id: body.result.public_id,
          secure_url: body.result.secure_url,
          resource_type: resourceType,
          format: body.result.format,
          bytes: body.result.bytes,
          width: body.result.width,
          height: body.result.height,
          duration_seconds: resourceType === "video" ? 12.5 : null,
        }),
      );
      expect(insertClient.insertedPayload()).not.toHaveProperty("public_id");
      expect(response.body.data.id).toBe(mediaId);
      expect(response.body.data.cloudinary_public_id).toBe(body.result.public_id);
    },
  );

  it("returns a validation error for an invalid registration payload", async () => {
    const response = await request(createAuthenticatedApp())
      .post("/api/media/complete")
      .send({ mime_type: "video/mp4", requested_bytes: 0, result: {} });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("VALIDATION_ERROR");
    expect(mocks.createAdminSupabaseClient).not.toHaveBeenCalled();
  });

  it("rejects registration without authentication", async () => {
    const response = await request(createApp())
      .post("/api/media/complete")
      .send(createRegistrationBody("image"));

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe("UNAUTHORIZED");
    expect(mocks.createAdminSupabaseClient).not.toHaveBeenCalled();
  });

  it("logs Supabase constraint details and retries registration without re-uploading", async () => {
    const body = createRegistrationBody("video");
    const failedInsert = createAdminClient(() => ({
      data: null,
      error: { code: "23514", message: "media duration constraint failed" },
    }));
    const successfulRetry = createAdminClient((payload) => {
      userScopedMedia = { id: mediaId, ...(payload ?? {}), deleting: false };
      return { data: null, error: null };
    });
    mocks.createAdminSupabaseClient
      .mockReturnValueOnce(failedInsert.client)
      .mockReturnValueOnce(successfulRetry.client);
    const errorLog = vi.spyOn(console, "error").mockImplementation(() => {});

    const firstResponse = await request(createAuthenticatedApp())
      .post("/api/media/complete")
      .send(body);
    const retryResponse = await request(createAuthenticatedApp())
      .post("/api/media/complete")
      .send(body);

    expect(firstResponse.status).toBe(500);
    expect(firstResponse.body.error.message).toBe("Media could not be registered.");
    expect(errorLog).toHaveBeenCalledWith(
      "Could not register media.",
      expect.objectContaining({
        error_code: "23514",
        error_message: "media duration constraint failed",
      }),
    );
    expect(retryResponse.status).toBe(201);
    expect(successfulRetry.insertedPayload()).toEqual(failedInsert.insertedPayload());
    expect(successfulRetry.insertedPayload()).toHaveProperty(
      "cloudinary_public_id",
      body.result.public_id,
    );
    errorLog.mockRestore();
  });

  it("returns an existing row when a registration retry hits the unique constraint", async () => {
    const body = createRegistrationBody("image");
    const existing = {
      id: mediaId,
      user_id: userId,
      cloudinary_public_id: body.result.public_id,
      secure_url: body.result.secure_url,
      resource_type: "image",
      format: "png",
      bytes: body.result.bytes,
      width: body.result.width,
      height: body.result.height,
      duration_seconds: null,
      deleting: false,
    };
    userScopedMedia = existing;
    const admin = createAdminClient(() => ({
      data: null,
      error: { code: "23505", message: "duplicate media" },
    }));
    mocks.createAdminSupabaseClient.mockReturnValue(admin.client);

    const response = await request(createAuthenticatedApp())
      .post("/api/media/complete")
      .send(body);

    expect(response.status).toBe(200);
    expect(response.body.data.id).toBe(mediaId);
    expect(response.body.data.cloudinary_public_id).toBe(body.result.public_id);
  });
});
