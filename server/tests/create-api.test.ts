import { createHash } from "node:crypto";

import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";

import { config } from "../src/config/env.js";
import { createApp } from "../src/app.js";
import {
  createUploadSignature,
  validateUploadRequest,
  verifyUploadResult,
} from "../src/services/cloudinary.js";
import {
  decryptRefreshToken,
  encryptRefreshToken,
} from "../src/services/tokenEncryption.js";
import { validateYoutubeMetadata } from "../src/services/youtube.js";

const userId = "11111111-1111-4111-8111-111111111111";

beforeEach(() => {
  config.cloudinaryCloudName = "demo-cloud";
  config.cloudinaryApiKey = "test-api-key";
  config.cloudinaryApiSecret = "test-api-secret";
  config.cloudinaryImagePreset = "signed-images";
  config.cloudinaryVideoPreset = "signed-videos";
  config.youtubeTokenEncryptionKey = "1".repeat(64);
});

describe("YouTube token and metadata security", () => {
  it("encrypts refresh tokens at rest and rejects tampering", () => {
    const token = "google-refresh-token-test";
    const encrypted = encryptRefreshToken(token);
    expect(encrypted).not.toContain(token);
    expect(decryptRefreshToken(encrypted)).toBe(token);
    expect(() => decryptRefreshToken(`${encrypted.slice(0, -2)}00`)).toThrow(
      "The YouTube connection must be renewed.",
    );
  });

  it("accepts supported visibility values and requires future scheduling", () => {
    for (const visibility of ["public", "private", "unlisted"] as const) {
      expect(() =>
        validateYoutubeMetadata({
          title: "Video",
          description: "",
          tags: [],
          category_id: "22",
          visibility,
          made_for_kids: false,
        }),
      ).not.toThrow();
    }
    expect(() =>
      validateYoutubeMetadata({
        title: "Video",
        description: "",
        tags: [],
        category_id: "22",
        visibility: "public",
        made_for_kids: false,
        scheduled_at_utc: new Date(10_000).toISOString(),
      }, 10_000),
    ).toThrow("Choose a future publication time.");
    expect(() =>
      validateYoutubeMetadata({
        title: "Video",
        description: "",
        tags: [],
        category_id: "22",
        visibility: "private",
        made_for_kids: false,
        scheduled_at_utc: new Date(20_000).toISOString(),
      }, 10_000),
    ).toThrow("Choose public visibility.");
    expect(() =>
      validateYoutubeMetadata({
        title: " ".repeat(101),
        description: "",
        tags: [],
        category_id: "22",
        visibility: "private",
        made_for_kids: false,
      }),
    ).toThrow("The YouTube title, description or tags are invalid.");
  });
});

describe("protected API", () => {
  it("rejects requests without a Supabase bearer token", async () => {
    const response = await request(createApp()).get("/api/posts");
    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe("UNAUTHORIZED");
  });

  it("protects user-specific dashboard analytics", async () => {
    const response = await request(createApp()).get("/api/analytics/summary");
    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe("UNAUTHORIZED");
  });

  it("protects YouTube account and video endpoints with Supabase Auth", async () => {
    const app = createApp();
    const accountResponse = await request(app).get("/api/youtube/accounts");
    const uploadResponse = await request(app).post("/api/youtube/upload").send({});
    expect(accountResponse.status).toBe(401);
    expect(uploadResponse.status).toBe(401);
  });

  it("keeps the health endpoint public", async () => {
    const response = await request(createApp()).get("/health");
    expect(response.status).toBe(200);
    expect(response.body.data.status).toBe("ok");
    expect(response.headers["x-request-id"]).toMatch(/^[0-9a-f-]{36}$/i);
  });
});

describe("Cloudinary upload validation", () => {
  it("accepts supported image and video types within the size limits", () => {
    expect(validateUploadRequest("image/png", 1024).resourceType).toBe("image");
    expect(validateUploadRequest("video/mp4", 1024).resourceType).toBe("video");
  });

  it("rejects unsupported formats and oversized files", () => {
    expect(() => validateUploadRequest("image/gif", 1000)).toThrow(
      "Choose a supported image or video format.",
    );
    expect(() => validateUploadRequest("image/png", 21 * 1024 * 1024)).toThrow(
      "exceeds the 20 MB limit",
    );
    expect(() => validateUploadRequest("video/mp4", 201 * 1024 * 1024)).toThrow(
      "exceeds the 200 MB limit",
    );
  });

  it("verifies upload ownership, URL, and Cloudinary response signature", () => {
    const authorization = createUploadSignature(userId, "image/png", 24_000, "cover.png");
    const retryAuthorization = createUploadSignature(
      userId,
      "image/png",
      24_000,
      "cover.png",
      authorization.upload_id,
    );
    expect(retryAuthorization.public_id).toBe(authorization.public_id);
    expect(retryAuthorization.overwrite).toBe(true);
    expect(retryAuthorization.filename_override).toBe("cover.png");
    const signedRetryParameters = [
      "filename_override=cover.png",
      "overwrite=true",
      `public_id=${retryAuthorization.public_id}`,
      `timestamp=${retryAuthorization.timestamp}`,
      "unique_filename=false",
      "upload_preset=signed-images",
    ].join("&");
    expect(retryAuthorization.signature).toBe(
      createHash("sha1")
        .update(`${signedRetryParameters}${config.cloudinaryApiSecret}`)
        .digest("hex"),
    );
    const version = 1_735_000_000;
    const responseSignature = createHash("sha1")
      .update(`public_id=${authorization.public_id}&version=${version}${config.cloudinaryApiSecret}`)
      .digest("hex");
    const result = {
      public_id: authorization.public_id,
      resource_type: "image" as const,
      secure_url: `https://res.cloudinary.com/demo-cloud/image/upload/v${version}/${authorization.public_id}.png`,
      format: "png",
      bytes: 24_000,
      width: 800,
      height: 600,
      version,
      signature: responseSignature,
    };

    expect(verifyUploadResult(userId, "image/png", 24_000, result).public_id).toBe(
      authorization.public_id,
    );
    expect(() =>
      verifyUploadResult(userId, "image/png", 24_000, { ...result, signature: "0".repeat(40) }),
    ).toThrow("Cloudinary could not verify this upload.");
    expect(() =>
      verifyUploadResult("22222222-2222-4222-8222-222222222222", "image/png", 24_000, result),
    ).toThrow("does not match its authorization");
  });
});
