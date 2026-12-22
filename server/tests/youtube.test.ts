import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";

import express from "express";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  adminClient: { from: vi.fn() },
  getToken: vi.fn(),
  authUrlOptions: [] as Array<Record<string, unknown>>,
  getAccessToken: vi.fn(),
  revokeToken: vi.fn(),
  channelsList: vi.fn(),
  videosInsert: vi.fn(),
  videosUpdate: vi.fn(),
  youtubeFactory: vi.fn(),
  httpsGet: vi.fn(),
  upserts: [] as Array<Record<string, unknown>>,
  upsertOptions: [] as Array<Record<string, unknown>>,
  upsertError: null as { code: string; message: string } | null,
  oauthStateAvailable: false,
  oauthStateInserts: [] as Array<Record<string, unknown>>,
  adminUpdates: [] as Array<{ table: string; values: Record<string, unknown> }>,
  ownedAccount: true,
  ownedMedia: true,
  attachedMedia: true,
  ownedTarget: true,
  targetStatus: "pending",
  reservePost: true,
  reserveTarget: true,
}));

vi.mock("googleapis", () => ({
  google: {
    auth: {
      OAuth2: class {
        generateAuthUrl(options: Record<string, unknown>) {
          mocks.authUrlOptions.push(options);
          return "https://accounts.google.com/o/oauth2/auth";
        }
        getToken(...args: unknown[]) {
          return mocks.getToken(...args);
        }
        setCredentials() {}
        on() {}
        getAccessToken() {
          return mocks.getAccessToken();
        }
        revokeToken(token: string) {
          return mocks.revokeToken(token);
        }
      },
    },
    youtube: (...args: unknown[]) => mocks.youtubeFactory(...args),
  },
}));

vi.mock("node:https", () => ({
  get: (...args: unknown[]) => mocks.httpsGet(...args),
}));

vi.mock("../src/services/supabase.js", () => ({
  createAdminSupabaseClient: () => mocks.adminClient,
}));

import { config } from "../src/config/env.js";
import { youtubeCallbackRouter } from "../src/routes/youtube.js";
import {
  createYoutubeAuthorizationUrl,
  connectYoutubeAccount,
  publishYoutubeVideo,
  reserveYoutubeTarget,
  revokeYoutubeAccountToken,
  validateYoutubeAppRedirectUri,
} from "../src/services/youtube.js";
import { decryptRefreshToken, encryptRefreshToken } from "../src/services/tokenEncryption.js";

const userId = "11111111-1111-4111-8111-111111111111";
const accountId = "22222222-2222-4222-8222-222222222222";
const postId = "33333333-3333-4333-8333-333333333333";
const mediaId = "44444444-4444-4444-8444-444444444444";
const cloudinaryPublicId = `users/${userId}/uploads/video-asset`;
const metadata = {
  title: "Test video",
  description: "Test description",
  tags: ["testing"],
  category_id: "22",
  visibility: "private" as const,
  made_for_kids: false,
};

describe("YouTube OAuth return URLs", () => {
  it("allows the app scheme and private Expo Go URLs only", () => {
    expect(validateYoutubeAppRedirectUri("socialmediacms://create")).toBe(
      "socialmediacms://create",
    );
    expect(
      validateYoutubeAppRedirectUri("exp://192.168.1.23:8081/--/create"),
    ).toBe("exp://192.168.1.23:8081/--/create");
    expect(() =>
      validateYoutubeAppRedirectUri("https://attacker.example/callback"),
    ).toThrow("The mobile OAuth return URL is not allowed.");
  });
});

function createAdminQuery(table: string) {
  let result: { error: null } = { error: null };
  const query = {
    select() {
      return this;
    },
    eq() {
      return this;
    },
    gt() {
      return this;
    },
    is() {
      return this;
    },
    delete() {
      return this;
    },
    lt() {
      return this;
    },
    insert(values: Record<string, unknown>) {
      if (table === "youtube_oauth_states") {
        mocks.oauthStateInserts.push(values);
        mocks.oauthStateAvailable = true;
      }
      return this;
    },
    update(values: Record<string, unknown>) {
      mocks.adminUpdates.push({ table, values });
      return this;
    },
    upsert(values: Record<string, unknown>, options: Record<string, unknown>) {
      mocks.upserts.push(values);
      mocks.upsertOptions.push(options);
      return Promise.resolve({ error: mocks.upsertError });
    },
    maybeSingle() {
      if (table === "youtube_oauth_states") {
        if (!mocks.oauthStateAvailable) return Promise.resolve({ data: null, error: null });
        mocks.oauthStateAvailable = false;
        return Promise.resolve({ data: { user_id: userId }, error: null });
      }
      if (table === "social_accounts") {
        return Promise.resolve({
          data: { id: accountId, encrypted_refresh_token: encryptRefreshToken("refresh-token") },
          error: null,
        });
      }
      if (table === "posts") {
        return Promise.resolve({ data: mocks.reservePost ? { id: postId } : null, error: null });
      }
      if (table === "post_targets") {
        return Promise.resolve({ data: mocks.reserveTarget ? { post_id: postId } : null, error: null });
      }
      return Promise.resolve({ data: null, error: null });
    },
    then(resolve: (value: { error: null }) => unknown, reject: (error: unknown) => unknown) {
      return Promise.resolve(result).then(resolve, reject);
    },
  };
  return query;
}

function createUserClient() {
  return {
    from(table: string) {
      const query = {
        select() {
          return this;
        },
        eq() {
          return this;
        },
        maybeSingle() {
          if (table === "social_accounts") {
            return Promise.resolve({
              data: mocks.ownedAccount ? { id: accountId } : null,
              error: null,
            });
          }
          if (table === "media") {
            return Promise.resolve({
              data: mocks.ownedMedia
                ? {
                    id: mediaId,
                    cloudinary_public_id: cloudinaryPublicId,
                    secure_url: `https://res.cloudinary.com/demo-cloud/video/upload/v1/${cloudinaryPublicId}.mp4`,
                    resource_type: "video",
                    format: "mp4",
                    bytes: 5,
                    deleting: false,
                  }
                : null,
              error: null,
            });
          }
          if (table === "post_media") {
            return Promise.resolve({
              data: mocks.attachedMedia ? { media_id: mediaId } : null,
              error: null,
            });
          }
          if (table === "post_targets") {
            return Promise.resolve({
              data: mocks.ownedTarget
                ? { post_id: postId, social_account_id: accountId, status: mocks.targetStatus, video_id: null }
                : null,
              error: null,
            });
          }
          return Promise.resolve({ data: null, error: null });
        },
        then(
          resolve: (value: { data: Array<{ social_account_id: string }>; error: null }) => unknown,
          reject: (error: unknown) => unknown,
        ) {
          return Promise.resolve({
            data: [{ social_account_id: accountId }],
            error: null,
          }).then(resolve, reject);
        },
      };
      return query;
    },
  };
}

function createCloudinaryResponse(body = Buffer.from("video")) {
  mocks.httpsGet.mockImplementation((_url: unknown, _options: unknown, callback: (response: PassThrough) => void) => {
    const request = new EventEmitter();
    Object.assign(request, {
      destroy(error?: Error) {
        if (error) request.emit("error", error);
        return request;
      },
    });
    process.nextTick(() => {
      const response = new PassThrough() as PassThrough & { statusCode: number };
      response.statusCode = 200;
      callback(response);
      response.end(body);
    });
    return request;
  });
}

function createYoutubeInput(overrides: {
  visibility?: "public" | "private" | "unlisted";
  scheduled_at_utc?: string;
} = {}) {
  return {
    admin: mocks.adminClient,
    media: {
      secure_url: `https://res.cloudinary.com/demo-cloud/video/upload/v1/${cloudinaryPublicId}.mp4`,
      cloudinary_public_id: cloudinaryPublicId,
      format: "mp4",
      bytes: 5,
    },
    metadata: { ...metadata, ...overrides },
    accountId,
    postId,
    userId,
  };
}

function createCallbackApp() {
  const app = express();
  app.use("/api/youtube", youtubeCallbackRouter);
  return app;
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.upserts.length = 0;
  mocks.upsertOptions.length = 0;
  mocks.authUrlOptions.length = 0;
  mocks.oauthStateInserts.length = 0;
  mocks.upsertError = null;
  mocks.oauthStateAvailable = false;
  mocks.adminUpdates.length = 0;
  mocks.ownedAccount = true;
  mocks.ownedMedia = true;
  mocks.attachedMedia = true;
  mocks.ownedTarget = true;
  mocks.targetStatus = "pending";
  mocks.reservePost = true;
  mocks.reserveTarget = true;
  config.youtubeClientId = "client-id";
  config.youtubeClientSecret = "client-secret";
  config.youtubeRedirectUri = "https://api.example.test/api/youtube/callback";
  config.publicBackendUrl = "";
  config.youtubeTokenEncryptionKey = "1".repeat(64);
  config.cloudinaryCloudName = "demo-cloud";
  mocks.adminClient.from.mockImplementation((table: string) => createAdminQuery(table));
  mocks.getToken.mockResolvedValue({
    tokens: { refresh_token: "google-refresh-token", expiry_date: Date.now() + 3600_000 },
  });
  mocks.getAccessToken.mockResolvedValue({ token: "access-token" });
  mocks.revokeToken.mockResolvedValue({});
  mocks.channelsList.mockResolvedValue({
    data: { items: [{ id: "youtube-channel", snippet: { title: "Channel title" } }] },
  });
  mocks.videosInsert.mockImplementation(async (params: { media: { body: AsyncIterable<Buffer> } }) => {
    for await (const _chunk of params.media.body) {
      // Consume the stream as the API client would.
    }
    return { data: { id: "youtube-video" } };
  });
  mocks.videosUpdate.mockResolvedValue({ data: {} });
  mocks.youtubeFactory.mockReturnValue({
    channels: { list: mocks.channelsList },
    videos: { insert: mocks.videosInsert, update: mocks.videosUpdate },
  });
  createCloudinaryResponse();
});

describe("YouTube account connection", () => {
  it("exchanges OAuth tokens and stores the refresh token encrypted", async () => {
    const account = await connectYoutubeAccount(userId, "authorization-code");
    const savedAccount = mocks.upserts[0];
    expect(account).toEqual({ channelId: "youtube-channel", channelTitle: "Channel title" });
    expect(savedAccount.youtube_channel_id).toBe("youtube-channel");
    expect(savedAccount.youtube_channel_title).toBe("Channel title");
    expect(savedAccount.encrypted_refresh_token).not.toBe("google-refresh-token");
    expect(decryptRefreshToken(String(savedAccount.encrypted_refresh_token))).toBe("google-refresh-token");
    expect(mocks.upsertOptions[0]).toEqual({
      onConflict: "user_id,platform,account_id",
    });
  });

  it("revokes the server-held refresh token when disconnecting", async () => {
    await revokeYoutubeAccountToken(userId, accountId);
    expect(mocks.revokeToken).toHaveBeenCalledWith("refresh-token");
  });
});

describe("YouTube OAuth callback", () => {
  const appRedirectUri = "exp://192.168.1.23:8081/--/create";

  async function authorizationState() {
    await createYoutubeAuthorizationUrl(userId, appRedirectUri);
    return String(mocks.authUrlOptions[0].state);
  }

  it("requests YouTube scopes and redirects to Expo Go only after account persistence", async () => {
    const state = await authorizationState();
    const authOptions = mocks.authUrlOptions[0];
    expect(authOptions.access_type).toBe("offline");
    expect(authOptions.prompt).toBe("consent");
    expect(authOptions.scope).toEqual([
      "https://www.googleapis.com/auth/youtube.upload",
      "https://www.googleapis.com/auth/youtube.readonly",
      "https://www.googleapis.com/auth/youtube",
    ]);
    expect(mocks.oauthStateInserts[0].user_id).toBe(userId);

    const response = await request(createCallbackApp())
      .get("/api/youtube/callback")
      .query({ state, code: "authorization-code" });

    expect(response.status).toBe(303);
    expect(response.headers.location).toBe(`${appRedirectUri}?connected=1`);
    expect(mocks.getToken).toHaveBeenCalledWith("authorization-code");
    expect(mocks.upserts).toHaveLength(1);
    expect(response.headers.location).not.toContain("refresh-token");
  });

  it("redirects OAuth denial to the original mobile URI", async () => {
    const state = await authorizationState();

    const response = await request(createCallbackApp())
      .get("/api/youtube/callback")
      .query({ state, error: "access_denied" });

    expect(response.status).toBe(303);
    expect(response.headers.location).toBe(`${appRedirectUri}?error=access_denied`);
    expect(mocks.getToken).not.toHaveBeenCalled();
  });

  it("redirects registration failures to the original Expo Go URI and logs the database error", async () => {
    const state = await authorizationState();
    mocks.upsertError = {
      code: "42501",
      message: "permission denied for table social_accounts",
    };
    const errorLog = vi.spyOn(console, "error").mockImplementation(() => {});

    const response = await request(createCallbackApp())
      .get("/api/youtube/callback")
      .query({ state, code: "authorization-code" });

    expect(response.status).toBe(303);
    expect(response.headers.location).toBe(`${appRedirectUri}?error=connection_failed`);
    expect(errorLog).toHaveBeenCalledWith(
      "Could not save YouTube account.",
      expect.objectContaining({
        error_code: "42501",
        error_message: "permission denied for table social_accounts",
      }),
    );
    expect(response.headers.location).not.toContain("google-refresh-token");
    errorLog.mockRestore();
  });

  it("consumes OAuth state once and preserves the Expo redirect on callback replay", async () => {
    const state = await authorizationState();
    const app = createCallbackApp();

    const firstResponse = await request(app)
      .get("/api/youtube/callback")
      .query({ state, code: "authorization-code" });
    const duplicateResponse = await request(app)
      .get("/api/youtube/callback")
      .query({ state, code: "authorization-code" });

    expect(firstResponse.status).toBe(303);
    expect(firstResponse.headers.location).toBe(`${appRedirectUri}?connected=1`);
    expect(duplicateResponse.status).toBe(303);
    expect(duplicateResponse.headers.location).toBe(`${appRedirectUri}?error=connection_failed`);
    expect(mocks.getToken).toHaveBeenCalledTimes(1);
    expect(mocks.upserts).toHaveLength(1);
  });
});

describe("YouTube publishing", () => {
  it.each(["public", "private", "unlisted"] as const)(
    "uploads with %s visibility",
    async (visibility) => {
      const result = await publishYoutubeVideo({
        ...createYoutubeInput({ visibility }),
        onProgress: vi.fn(),
      });
      expect(result.videoUrl).toBe("https://www.youtube.com/watch?v=youtube-video");
      expect(mocks.videosInsert.mock.calls[0][0].requestBody.status.privacyStatus).toBe(visibility);
      expect(mocks.videosInsert.mock.calls[0][0].uploadType).toBe("resumable");
    },
  );

  it("sets a future YouTube-native publish time after a private upload", async () => {
    const scheduledAt = new Date(Date.now() + 60_000).toISOString();
    const result = await publishYoutubeVideo({
      ...createYoutubeInput({ visibility: "public", scheduled_at_utc: scheduledAt }),
      onProgress: vi.fn(),
    });
    expect(result.status).toBe("scheduled");
    expect(mocks.videosInsert.mock.calls[0][0].requestBody.status.privacyStatus).toBe("private");
    expect(mocks.videosUpdate).toHaveBeenCalledWith({
      part: ["status"],
      requestBody: {
        id: "youtube-video",
        status: { privacyStatus: "private", publishAt: scheduledAt },
      },
    });
  });

  it("marks invalid refresh tokens as requiring reconnection", async () => {
    mocks.getAccessToken.mockRejectedValue({ response: { data: { error: "invalid_grant" } } });
    await expect(publishYoutubeVideo(createYoutubeInput())).rejects.toMatchObject({
      code: "YOUTUBE_REAUTH_REQUIRED",
    });
    expect(mocks.adminUpdates.some(({ table, values }) =>
      table === "post_targets" && values.upload_status === "failed",
    )).toBe(true);
  });

  it("records interrupted media streams as failed without buffering the video", async () => {
    mocks.httpsGet.mockImplementation((_url: unknown, _options: unknown, callback: (response: PassThrough) => void) => {
      const request = new EventEmitter();
      Object.assign(request, { destroy: () => request });
      process.nextTick(() => {
        const response = new PassThrough() as PassThrough & { statusCode: number };
        response.statusCode = 200;
        callback(response);
        response.destroy(new Error("connection interrupted"));
      });
      return request;
    });
    mocks.videosInsert.mockImplementation(async (params: { media: { body: AsyncIterable<Buffer> } }) => {
      for await (const _chunk of params.media.body) {
        // Consume until the upstream stream interrupts.
      }
      return { data: { id: "youtube-video" } };
    });
    await expect(publishYoutubeVideo(createYoutubeInput())).rejects.toThrow();
    expect(mocks.adminUpdates.some(({ table, values }) =>
      table === "post_targets" && values.upload_status === "failed",
    )).toBe(true);
  });
});

describe("YouTube ownership and duplicate protection", () => {
  it("denies a channel that is not owned by the signed-in user", async () => {
    mocks.ownedAccount = false;
    await expect(
      reserveYoutubeTarget(createUserClient() as never, userId, postId, accountId, mediaId, metadata),
    ).rejects.toMatchObject({ code: "YOUTUBE_ACCOUNT_NOT_FOUND" });
  });

  it("rejects a target that has already started uploading", async () => {
    mocks.targetStatus = "processing";
    await expect(
      reserveYoutubeTarget(createUserClient() as never, userId, postId, accountId, mediaId, metadata),
    ).rejects.toMatchObject({ code: "YOUTUBE_DUPLICATE_UPLOAD" });
  });
});
