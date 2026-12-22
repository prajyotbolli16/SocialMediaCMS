import { google } from "googleapis";
import { createHash, randomBytes } from "node:crypto";
import { Transform, type TransformCallback } from "node:stream";
import { get } from "node:https";
import type { IncomingMessage } from "node:http";
import type { SupabaseClient } from "@supabase/supabase-js";

import { config } from "../config/env.js";
import { createAdminSupabaseClient } from "./supabase.js";
import {
  assertYoutubeTokenEncryptionConfigured,
  decryptRefreshToken,
  encryptRefreshToken,
} from "./tokenEncryption.js";
import { HttpError } from "../utils/errors.js";

export const YOUTUBE_SCOPE = "https://www.googleapis.com/auth/youtube.upload";
export const YOUTUBE_CHANNEL_SCOPE = "https://www.googleapis.com/auth/youtube.readonly";
export const YOUTUBE_MANAGE_SCOPE = "https://www.googleapis.com/auth/youtube";
export const youtubeMetadataSchemaValues = {
  maxTitleLength: 100,
  maxDescriptionLength: 5000,
  maxTags: 500,
  maxTagLength: 30,
} as const;

export type YoutubeMetadata = {
  title: string;
  description: string;
  tags: string[];
  category_id: string;
  visibility: "public" | "private" | "unlisted";
  made_for_kids: boolean;
  scheduled_at_utc?: string;
};

export function validateYoutubeMetadata(metadata: YoutubeMetadata, now = Date.now()) {
  if (
    !metadata.title.trim() ||
    metadata.title.length > youtubeMetadataSchemaValues.maxTitleLength ||
    metadata.description.length > youtubeMetadataSchemaValues.maxDescriptionLength ||
    metadata.tags.length > youtubeMetadataSchemaValues.maxTags ||
    metadata.tags.reduce((length, tag) => length + tag.length, 0) +
      Math.max(0, metadata.tags.length - 1) >
      500 ||
    metadata.tags.some((tag) => !tag.trim() || tag.length > youtubeMetadataSchemaValues.maxTagLength) ||
    !["public", "private", "unlisted"].includes(metadata.visibility)
  ) {
    throw new HttpError(400, "INVALID_YOUTUBE_METADATA", "The YouTube title, description or tags are invalid.");
  }
  if (metadata.scheduled_at_utc) {
    if (metadata.visibility !== "public") {
      throw new HttpError(
        400,
        "INVALID_YOUTUBE_SCHEDULE_VISIBILITY",
        "YouTube scheduled videos become public at the scheduled time. Choose public visibility.",
      );
    }
    const schedule = new Date(metadata.scheduled_at_utc);
    if (Number.isNaN(schedule.getTime()) || schedule.getTime() <= now) {
      throw new HttpError(400, "INVALID_SCHEDULE_TIME", "Choose a future publication time.");
    }
  }
}

function oauthClient() {
  let isSecureRedirect = false;
  try {
    const parsedRedirect = new URL(config.youtubeRedirectUri);
    isSecureRedirect =
      parsedRedirect.protocol === "https:" &&
      parsedRedirect.pathname === "/api/youtube/callback" &&
      !parsedRedirect.search &&
      !parsedRedirect.hash;
  } catch {
    isSecureRedirect = false;
  }
  if (
    config.publicBackendUrl &&
    config.youtubeRedirectUri !== `${config.publicBackendUrl}/api/youtube/callback`
  ) {
    throw new HttpError(
      503,
      "YOUTUBE_NOT_CONFIGURED",
      "The Google OAuth redirect URI must match the public backend callback URL.",
    );
  }
  if (!config.youtubeClientId || !config.youtubeClientSecret || !config.youtubeRedirectUri) {
    throw new HttpError(
      503,
      "YOUTUBE_NOT_CONFIGURED",
      "YouTube publishing is not configured on the server.",
    );
  }
  if (!isSecureRedirect) {
    throw new HttpError(
      503,
      "YOUTUBE_NOT_CONFIGURED",
      "The Google OAuth callback must use the public HTTPS backend URL.",
    );
  }
  return new google.auth.OAuth2(
    config.youtubeClientId,
    config.youtubeClientSecret,
    config.youtubeRedirectUri,
  );
}

function googleErrorReason(error: unknown) {
  if (typeof error !== "object" || error === null || !("response" in error)) return undefined;
  const response = error.response;
  if (typeof response !== "object" || response === null || !("data" in response)) return undefined;
  const data = response.data;
  if (typeof data !== "object" || data === null || !("error" in data)) return undefined;
  const value = data.error;
  return typeof value === "string" ? value : undefined;
}

function isPrivateIpv4(hostname: string) {
  const parts = hostname.split(".").map(Number);
  if (
    parts.length !== 4 ||
    parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)
  ) {
    return false;
  }
  return (
    parts[0] === 10 ||
    (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) ||
    (parts[0] === 192 && parts[1] === 168) ||
    (parts[0] === 127 && parts[1] === 0 && parts[2] === 0 && parts[3] === 1)
  );
}

export function validateYoutubeAppRedirectUri(candidate?: string) {
  const redirectUri = candidate ?? config.youtubeAppRedirectUri;
  let parsed: URL;
  try {
    parsed = new URL(redirectUri);
  } catch {
    throw new HttpError(400, "INVALID_YOUTUBE_APP_REDIRECT", "The mobile OAuth return URL is invalid.");
  }
  const isInstalledApp =
    parsed.protocol === "socialmediacms:" &&
    (parsed.hostname === "create" || parsed.hostname === "youtube-callback") &&
    !parsed.pathname &&
    !parsed.search &&
    !parsed.hash;
  const isExpoGo =
    parsed.protocol === "exp:" &&
    isPrivateIpv4(parsed.hostname) &&
    parsed.pathname === "/--/create" &&
    !parsed.search &&
    !parsed.hash;
  if (!isInstalledApp && !isExpoGo) {
    throw new HttpError(400, "INVALID_YOUTUBE_APP_REDIRECT", "The mobile OAuth return URL is not allowed.");
  }
  return redirectUri;
}

function stateWithRedirectUri(redirectUri: string) {
  return `${randomBytes(32).toString("base64url")}.${Buffer.from(redirectUri).toString("base64url")}`;
}

function redirectUriFromState(state: string) {
  const encoded = state.slice(state.lastIndexOf(".") + 1);
  try {
    return validateYoutubeAppRedirectUri(Buffer.from(encoded, "base64url").toString("utf8"));
  } catch {
    throw new HttpError(
      400,
      "YOUTUBE_OAUTH_STATE_INVALID",
      "The YouTube authorization request expired. Please try again.",
    );
  }
}

export function youtubeAppRedirectUriFromState(state: string) {
  return redirectUriFromState(state);
}

export async function createYoutubeAuthorizationUrl(userId: string, appRedirectUri?: string) {
  assertYoutubeTokenEncryptionConfigured();
  const oauth = oauthClient();
  const state = stateWithRedirectUri(validateYoutubeAppRedirectUri(appRedirectUri));
  const admin = createAdminSupabaseClient();
  const { error: cleanupError } = await admin
    .from("youtube_oauth_states")
    .delete()
    .lt("expires_at", new Date().toISOString());
  if (cleanupError) {
    console.error("Could not clean up expired YouTube OAuth state.", cleanupError.message);
    throw new HttpError(500, "YOUTUBE_CONNECT_FAILED", "YouTube authorization could not be started.");
  }
  const { error } = await admin
    .from("youtube_oauth_states")
    .insert({
      state_hash: createHash("sha256").update(state).digest("hex"),
      user_id: userId,
      expires_at: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
    });
  if (error) {
    console.error("Could not create YouTube OAuth state.", error.message);
    throw new HttpError(500, "YOUTUBE_CONNECT_FAILED", "YouTube authorization could not be started.");
  }
  return oauth.generateAuthUrl({
    access_type: "offline",
    prompt: "consent",
    include_granted_scopes: true,
    scope: [YOUTUBE_SCOPE, YOUTUBE_CHANNEL_SCOPE, YOUTUBE_MANAGE_SCOPE],
    state,
  });
}

export async function consumeYoutubeOAuthState(state: string) {
  const admin = createAdminSupabaseClient();
  const { data, error } = await admin
    .from("youtube_oauth_states")
    .delete()
    .eq("state_hash", createHash("sha256").update(state).digest("hex"))
    .gt("expires_at", new Date().toISOString())
    .select("user_id")
    .maybeSingle();
  if (error) {
    console.error("Could not consume YouTube OAuth state.", error.message);
    throw new HttpError(500, "YOUTUBE_CONNECT_FAILED", "YouTube authorization could not be completed.");
  }
  if (!data) {
    throw new HttpError(400, "YOUTUBE_OAUTH_STATE_INVALID", "The YouTube authorization request expired. Please try again.");
  }
  return {
    userId: data.user_id,
    appRedirectUri: youtubeAppRedirectUriFromState(state),
  };
}

export async function connectYoutubeAccount(userId: string, code: string) {
  const oauth = oauthClient();
  const { tokens } = await oauth.getToken(code);
  if (!tokens.refresh_token) {
    throw new HttpError(400, "YOUTUBE_REFRESH_TOKEN_MISSING", "Google did not provide offline access. Reconnect and approve access.");
  }
  oauth.setCredentials(tokens);
  const youtube = google.youtube({ version: "v3", auth: oauth });
  const channels = await youtube.channels.list({
    part: ["id", "snippet"],
    mine: true,
    maxResults: 1,
  });
  const channel = channels.data.items?.[0];
  if (!channel?.id || !channel.snippet?.title) {
    throw new HttpError(400, "YOUTUBE_CHANNEL_NOT_FOUND", "No YouTube channel is available for this Google account.");
  }

  const admin = createAdminSupabaseClient();
  const { error } = await admin.from("social_accounts").upsert(
    {
      user_id: userId,
      platform: "youtube",
      account_id: channel.id,
      handle: channel.id,
      display_name: channel.snippet.title,
      is_mock: false,
      youtube_channel_id: channel.id,
      youtube_channel_title: channel.snippet.title,
      encrypted_refresh_token: encryptRefreshToken(tokens.refresh_token),
      token_expires_at: tokens.expiry_date ? new Date(tokens.expiry_date).toISOString() : null,
    },
    { onConflict: "user_id,platform,account_id" },
  );
  if (error) {
    console.error("Could not save YouTube account.", {
      error_code: error.code,
      error_message: error.message,
    });
    throw new HttpError(500, "YOUTUBE_CONNECT_FAILED", "The YouTube account could not be connected.");
  }
  console.info("YouTube account registered.", {
    user_id: userId,
    youtube_channel_id: channel.id,
  });
  return { channelId: channel.id, channelTitle: channel.snippet.title };
}

async function getCloudinaryStream(secureUrl: string, publicId: string): Promise<IncomingMessage> {
  const parsed = new URL(secureUrl);
  const expectedSuffix = `/${publicId}.`;
  if (
    parsed.protocol !== "https:" ||
    parsed.hostname !== "res.cloudinary.com" ||
    !decodeURIComponent(parsed.pathname).startsWith(`/${config.cloudinaryCloudName}/video/upload/`) ||
    !decodeURIComponent(parsed.pathname).includes(expectedSuffix)
  ) {
    throw new HttpError(400, "INVALID_VIDEO_ASSET", "The selected video asset is invalid.");
  }
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      return await new Promise<IncomingMessage>((resolve, reject) => {
        const request = get(parsed, { timeout: 30_000 }, (response) => {
          if (response.statusCode !== 200) {
            response.resume();
            reject(new HttpError(
              response.statusCode === 429 || (response.statusCode ?? 0) >= 500 ? 503 : 502,
              "CLOUDINARY_VIDEO_UNAVAILABLE",
              "The selected video could not be retrieved.",
            ));
            return;
          }
          response.on("error", () => {});
          resolve(response);
        });
        request.on("timeout", () => request.destroy(new Error("Cloudinary request timed out.")));
        request.on("error", () =>
          reject(new HttpError(503, "CLOUDINARY_VIDEO_UNAVAILABLE", "The selected video could not be retrieved.")),
        );
      });
    } catch (error) {
      if (!(error instanceof HttpError) || error.status !== 503 || attempt === 2) throw error;
      await new Promise((resolve) => setTimeout(resolve, 250 * (attempt + 1)));
    }
  }
  throw new HttpError(502, "CLOUDINARY_VIDEO_UNAVAILABLE", "The selected video could not be retrieved.");
}

function getMimeType(format: string) {
  if (format === "mp4") return "video/mp4";
  if (format === "mov") return "video/quicktime";
  if (format === "webm") return "video/webm";
  throw new HttpError(415, "INVALID_VIDEO_ASSET", "YouTube requires an MP4, MOV or WebM video.");
}

async function loadYoutubeClient(userId: string, accountId: string) {
  const admin = createAdminSupabaseClient();
  const { data: account, error } = await admin
    .from("social_accounts")
    .select("id, encrypted_refresh_token")
    .eq("id", accountId)
    .eq("user_id", userId)
    .eq("platform", "youtube")
    .maybeSingle();
  if (error) {
    console.error("Could not load YouTube credentials.", error.message);
    throw new HttpError(500, "YOUTUBE_ACCOUNT_LOAD_FAILED", "The YouTube account could not be loaded.");
  }
  if (!account?.encrypted_refresh_token) {
    throw new HttpError(404, "YOUTUBE_ACCOUNT_NOT_FOUND", "The YouTube account is not connected.");
  }

  const oauth = oauthClient();
  oauth.setCredentials({ refresh_token: decryptRefreshToken(account.encrypted_refresh_token) });
  oauth.on("tokens", (tokens) => {
    const updates: Record<string, string | null> = {};
    if (tokens.refresh_token) updates.encrypted_refresh_token = encryptRefreshToken(tokens.refresh_token);
    if (tokens.expiry_date) updates.token_expires_at = new Date(tokens.expiry_date).toISOString();
    if (Object.keys(updates).length) {
      void admin
        .from("social_accounts")
        .update(updates)
        .eq("id", accountId)
        .eq("user_id", userId)
        .then(({ error: updateError }) => {
          if (updateError) console.error("Could not update YouTube token metadata.", updateError.message);
        });
    }
  });
  try {
    await oauth.getAccessToken();
  } catch (error) {
    if (googleErrorReason(error) === "invalid_grant") {
      throw new HttpError(
        401,
        "YOUTUBE_REAUTH_REQUIRED",
        "The YouTube connection expired. Disconnect and reconnect your channel.",
      );
    }
    throw new HttpError(502, "YOUTUBE_TOKEN_REFRESH_FAILED", "Google could not refresh the YouTube connection.");
  }
  return { youtube: google.youtube({ version: "v3", auth: oauth }), admin };
}

export async function revokeYoutubeAccountToken(userId: string, accountId: string) {
  const admin = createAdminSupabaseClient();
  const { data: account, error } = await admin
    .from("social_accounts")
    .select("encrypted_refresh_token")
    .eq("id", accountId)
    .eq("user_id", userId)
    .eq("platform", "youtube")
    .maybeSingle();
  if (error) {
    console.error("Could not load YouTube credentials for disconnect.", error.message);
    throw new HttpError(500, "YOUTUBE_ACCOUNT_DELETE_FAILED", "The YouTube account could not be disconnected.");
  }
  if (!account?.encrypted_refresh_token) {
    throw new HttpError(404, "YOUTUBE_ACCOUNT_NOT_FOUND", "The YouTube account is not connected.");
  }
  const oauth = oauthClient();
  try {
    await oauth.revokeToken(decryptRefreshToken(account.encrypted_refresh_token));
  } catch {
    throw new HttpError(502, "YOUTUBE_TOKEN_REVOKE_FAILED", "Google could not revoke this YouTube connection. Please retry.");
  }
}

export async function reserveYoutubeTarget(
  supabase: SupabaseClient,
  userId: string,
  postId: string,
  accountId: string,
  mediaId: string,
  metadata: YoutubeMetadata,
) {
  validateYoutubeMetadata(metadata);

  const { data: account, error: accountError } = await supabase
    .from("social_accounts")
    .select("id")
    .eq("id", accountId)
    .eq("user_id", userId)
    .eq("platform", "youtube")
    .maybeSingle();
  if (accountError) {
    console.error("Could not verify YouTube account ownership.", accountError.message);
    throw new HttpError(500, "YOUTUBE_ACCOUNT_LOAD_FAILED", "The YouTube account could not be loaded.");
  }
  if (!account) throw new HttpError(404, "YOUTUBE_ACCOUNT_NOT_FOUND", "The YouTube account is not connected.");

  const { data: media, error: mediaError } = await supabase
    .from("media")
    .select("id, cloudinary_public_id, secure_url, resource_type, format, bytes, deleting")
    .eq("id", mediaId)
    .eq("user_id", userId)
    .maybeSingle();
  if (mediaError) {
    console.error("Could not validate YouTube media ownership.", mediaError.message);
    throw new HttpError(500, "MEDIA_LOOKUP_FAILED", "The selected video could not be loaded.");
  }
  if (
    !media ||
    media.deleting ||
    media.resource_type !== "video" ||
    !media.cloudinary_public_id.startsWith(`users/${userId}/uploads/`)
  ) {
    throw new HttpError(404, "VIDEO_NOT_FOUND", "Choose an available video from your media library.");
  }
  getMimeType(media.format);
  const { data: postMedia, error: postMediaError } = await supabase
    .from("post_media")
    .select("media_id")
    .eq("post_id", postId)
    .eq("user_id", userId)
    .eq("media_id", mediaId)
    .maybeSingle();
  if (postMediaError) {
    console.error("Could not verify YouTube media attachment.", postMediaError.message);
    throw new HttpError(500, "MEDIA_LOOKUP_FAILED", "The selected video could not be loaded.");
  }
  if (!postMedia) throw new HttpError(403, "YOUTUBE_MEDIA_NOT_ATTACHED", "Attach this video to the post before publishing.");

  const { data: target, error: targetError } = await supabase
    .from("post_targets")
    .select("post_id, social_account_id, status, video_id")
    .eq("post_id", postId)
    .eq("social_account_id", accountId)
    .eq("user_id", userId)
    .maybeSingle();
  if (targetError) {
    console.error("Could not validate YouTube post target.", targetError.message);
    throw new HttpError(500, "YOUTUBE_TARGET_LOAD_FAILED", "The selected post target could not be loaded.");
  }
  if (!target) throw new HttpError(403, "YOUTUBE_TARGET_NOT_OWNED", "This post is not connected to the selected YouTube account.");
  const { data: allTargets, error: allTargetsError } = await supabase
    .from("post_targets")
    .select("social_account_id")
    .eq("post_id", postId)
    .eq("user_id", userId);
  if (allTargetsError) {
    console.error("Could not verify YouTube publishing targets.", allTargetsError.message);
    throw new HttpError(500, "YOUTUBE_TARGET_LOAD_FAILED", "The selected post targets could not be loaded.");
  }
  if (allTargets?.length !== 1) {
    throw new HttpError(400, "YOUTUBE_TARGETS_UNSUPPORTED", "Publish to one YouTube account at a time.");
  }
  if (target.status !== "pending" || target.video_id) {
    throw new HttpError(409, "YOUTUBE_DUPLICATE_UPLOAD", "This YouTube post has already started or completed publishing.");
  }

  const admin = createAdminSupabaseClient();
  const { data: publishingPost, error: postReserveError } = await admin
    .from("posts")
    .update({ status: "publishing", scheduled_at_utc: null })
    .eq("id", postId)
    .eq("user_id", userId)
    .eq("status", "draft")
    .select("id")
    .maybeSingle();
  if (postReserveError) {
    console.error("Could not reserve YouTube post for publishing.", postReserveError.message);
    throw new HttpError(500, "YOUTUBE_UPLOAD_START_FAILED", "The YouTube upload could not be started.");
  }
  if (!publishingPost) {
    throw new HttpError(409, "POST_NOT_PUBLISHABLE", "This draft is already being changed or published.");
  }
  const { data: reserved, error: reserveError } = await admin
    .from("post_targets")
    .update({
      status: "processing",
      upload_status: "processing",
      upload_progress: 0,
      error_message: null,
      scheduled_publication_at: metadata.scheduled_at_utc ?? null,
      platform_result: { youtube: { title: metadata.title, visibility: metadata.visibility } },
    })
    .eq("post_id", postId)
    .eq("social_account_id", accountId)
    .eq("user_id", userId)
    .eq("status", "pending")
    .is("video_id", null)
    .select("post_id")
    .maybeSingle();
  if (reserveError) {
    const { error: releaseError } = await admin
      .from("posts")
      .update({ status: "draft" })
      .eq("id", postId)
      .eq("user_id", userId)
      .eq("status", "publishing");
    if (releaseError) console.error("Could not release YouTube post reservation.", releaseError.message);
    console.error("Could not reserve YouTube publishing target.", reserveError.message);
    throw new HttpError(500, "YOUTUBE_UPLOAD_START_FAILED", "The YouTube upload could not be started.");
  }
  if (!reserved) {
    const { error: releaseError } = await admin
      .from("posts")
      .update({ status: "draft" })
      .eq("id", postId)
      .eq("user_id", userId)
      .eq("status", "publishing");
    if (releaseError) console.error("Could not release YouTube post reservation.", releaseError.message);
    throw new HttpError(409, "YOUTUBE_DUPLICATE_UPLOAD", "This YouTube post has already started or completed publishing.");
  }
  return { admin, media, metadata };
}

export async function publishYoutubeVideo(input: {
  admin: SupabaseClient;
  media: {
    secure_url: string;
    cloudinary_public_id: string;
    format: string;
    bytes: number;
  };
  metadata: YoutubeMetadata;
  accountId: string;
  postId: string;
  userId: string;
  onProgress?: (percentage: number) => void | Promise<void>;
}) {
  let videoId: string | null = null;
  try {
    const { youtube } = await loadYoutubeClient(input.userId, input.accountId);
    const source = await getCloudinaryStream(
      input.media.secure_url,
      input.media.cloudinary_public_id,
    );
    let bytesRead = 0;
    let lastProgress = 0;
    const progressStream = new Transform({
      transform(chunk: Buffer, _encoding: BufferEncoding, callback: TransformCallback) {
        bytesRead += chunk.length;
        const progress = Math.min(95, Math.floor((bytesRead / input.media.bytes) * 95));
        if (progress >= lastProgress + 5) {
          lastProgress = progress;
          void Promise.resolve(input.onProgress?.(progress)).then(
            () => callback(null, chunk),
            (error: unknown) => callback(error instanceof Error ? error : new Error("Progress could not be saved.")),
          );
          return;
        }
        callback(null, chunk);
      },
    });
    progressStream.on("error", () => source.destroy());
    if (source.errored) progressStream.destroy(source.errored);
    else source.on("error", (error) => progressStream.destroy(error));
    source.pipe(progressStream);
    const scheduled = Boolean(input.metadata.scheduled_at_utc);
    const result = await youtube.videos.insert({
      part: ["snippet", "status"],
      uploadType: "resumable",
      requestBody: {
        snippet: {
          title: input.metadata.title,
          description: input.metadata.description,
          tags: input.metadata.tags,
          categoryId: input.metadata.category_id,
        },
        status: {
          privacyStatus: scheduled ? "private" : input.metadata.visibility,
          selfDeclaredMadeForKids: input.metadata.made_for_kids,
        },
      },
      media: { body: progressStream, mimeType: getMimeType(input.media.format) },
    }, {
      retry: true,
      retryConfig: {
        retry: 3,
        retryDelay: 1000,
        httpMethodsToRetry: ["GET", "HEAD", "PUT", "OPTIONS", "DELETE"],
      },
      timeout: 30 * 60_000,
    });
    videoId = result.data.id ?? null;
    if (!videoId) throw new Error("YouTube did not return a video ID.");

    if (scheduled) {
      await input.onProgress?.(97);
      await youtube.videos.update({
        part: ["status"],
        requestBody: {
          id: videoId,
          status: {
            privacyStatus: "private",
            publishAt: new Date(input.metadata.scheduled_at_utc!).toISOString(),
          },
        },
      });
    }
    const status = scheduled ? "scheduled" : "published";
    const { error } = await input.admin
      .from("post_targets")
      .update({
        status: scheduled ? "pending" : "published",
        upload_status: status,
        upload_progress: 100,
        video_id: videoId,
        video_url: `https://www.youtube.com/watch?v=${videoId}`,
        error_message: null,
        platform_result: {
          youtube: {
            video_id: videoId,
            video_url: `https://www.youtube.com/watch?v=${videoId}`,
            visibility: input.metadata.visibility,
            scheduled_publication_at: input.metadata.scheduled_at_utc ?? null,
          },
        },
      })
      .eq("post_id", input.postId)
      .eq("social_account_id", input.accountId)
      .eq("user_id", input.userId);
    if (error) {
      console.error("Could not save YouTube publishing result.", error.message);
      throw new HttpError(500, "YOUTUBE_RESULT_SAVE_FAILED", "The YouTube result could not be saved.");
    }
    const { error: postError } = await input.admin
      .from("posts")
      .update({
        status: scheduled ? "scheduled" : "published",
        scheduled_at_utc: scheduled ? new Date(input.metadata.scheduled_at_utc!).toISOString() : null,
      })
      .eq("id", input.postId)
      .eq("user_id", input.userId);
    if (postError) {
      console.error("Could not update YouTube post status.", postError.message);
      throw new HttpError(500, "YOUTUBE_RESULT_SAVE_FAILED", "The YouTube result could not be saved.");
    }
    await input.onProgress?.(100);
    return { videoId, videoUrl: `https://www.youtube.com/watch?v=${videoId}`, status };
  } catch (error) {
    const message = error instanceof HttpError ? error.message : "YouTube could not publish this video. Check the connection and retry.";
    const { error: saveError } = await input.admin
      .from("post_targets")
      .update({
        status: "failed",
        upload_status: "failed",
        error_message: message,
        ...(videoId ? { video_id: videoId, video_url: `https://www.youtube.com/watch?v=${videoId}` } : {}),
      })
      .eq("post_id", input.postId)
      .eq("social_account_id", input.accountId)
      .eq("user_id", input.userId);
    if (saveError) console.error("Could not save YouTube publishing error.", saveError.message);
    const { error: postError } = await input.admin
      .from("posts")
      .update({ status: "failed", scheduled_at_utc: null })
      .eq("id", input.postId)
      .eq("user_id", input.userId);
    if (postError) console.error("Could not save YouTube post failure status.", postError.message);
    throw error;
  }
}

export async function findYoutubeVideoStatus(
  supabase: SupabaseClient,
  userId: string,
  id: string,
  accountId?: string,
) {
  if (accountId) {
    const byTarget = await supabase
      .from("post_targets")
      .select("post_id, social_account_id, status, upload_status, upload_progress, video_id, video_url, scheduled_publication_at, error_message")
      .eq("user_id", userId)
      .eq("post_id", id)
      .eq("social_account_id", accountId)
      .maybeSingle();
    if (byTarget.error) {
      console.error("Could not load YouTube publishing status.", byTarget.error.message);
      throw new HttpError(500, "YOUTUBE_STATUS_LOAD_FAILED", "The YouTube status could not be loaded.");
    }
    if (byTarget.data) return byTarget.data;
  }

  const byVideo = await supabase
    .from("post_targets")
    .select("post_id, social_account_id, status, upload_status, upload_progress, video_id, video_url, scheduled_publication_at, error_message")
    .eq("user_id", userId)
    .eq("video_id", id)
    .maybeSingle();
  if (byVideo.error) {
    console.error("Could not load YouTube publishing status.", byVideo.error.message);
    throw new HttpError(500, "YOUTUBE_STATUS_LOAD_FAILED", "The YouTube status could not be loaded.");
  }
  if (!byVideo.data) throw new HttpError(404, "YOUTUBE_VIDEO_NOT_FOUND", "YouTube video not found.");
  return byVideo.data;
}

export function youtubeErrorRedirect(code: string, appRedirectUri = config.youtubeAppRedirectUri) {
  const redirect = new URL(appRedirectUri);
  redirect.searchParams.set("error", code);
  return redirect.toString();
}

export function youtubeSuccessRedirect(appRedirectUri = config.youtubeAppRedirectUri) {
  const redirect = new URL(appRedirectUri);
  redirect.searchParams.set("connected", "1");
  return redirect.toString();
}

export function decodeYoutubeRefreshToken(encrypted: string) {
  return decryptRefreshToken(encrypted);
}

export function encodeYoutubeRefreshToken(token: string) {
  return encryptRefreshToken(token);
}

