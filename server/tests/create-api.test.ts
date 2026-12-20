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

const userId = "11111111-1111-4111-8111-111111111111";

beforeEach(() => {
  config.cloudinaryCloudName = "demo-cloud";
  config.cloudinaryApiKey = "test-api-key";
  config.cloudinaryApiSecret = "test-api-secret";
  config.cloudinaryImagePreset = "signed-images";
  config.cloudinaryVideoPreset = "signed-videos";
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

  it("keeps the health endpoint public", async () => {
    const response = await request(createApp()).get("/health");
    expect(response.status).toBe(200);
    expect(response.body.data.status).toBe("ok");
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
    const authorization = createUploadSignature(userId, "image/png", 24_000);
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
