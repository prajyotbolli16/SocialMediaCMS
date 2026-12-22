import { apiRequest } from "../../../services/api";
import type {
  CloudinarySignature,
  CloudinaryUploadResult,
  CreatePostPayload,
  DraftPost,
  SocialAccount,
  UploadedMedia,
} from "../types";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function readData(value: unknown): unknown {
  if (!isRecord(value) || !("data" in value)) {
    throw new Error("The API returned an unexpected response.");
  }
  return value.data;
}

function readString(record: Record<string, unknown>, key: string): string {
  const value = record[key];
  if (typeof value !== "string") throw new Error(`The API response is missing ${key}.`);
  return value;
}

function readNumber(record: Record<string, unknown>, key: string): number {
  const value = record[key];
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new Error(`The API response contains an invalid ${key}.`);
  }
  return value;
}

function isPostStatus(value: string): value is DraftPost["status"] {
  return [
    "draft",
    "scheduled",
    "publishing",
    "published",
    "partial",
    "failed",
    "cancelled",
  ].some((status) => status === value);
}

function parseAccount(value: unknown): SocialAccount {
  if (!isRecord(value)) throw new Error("The API returned an invalid social account.");
  const platform = readString(value, "platform");
  if (
    platform !== "instagram" &&
    platform !== "linkedin" &&
    platform !== "tiktok" &&
    platform !== "youtube"
  ) {
    throw new Error("The API returned an unsupported social platform.");
  }
  if (typeof value.is_mock !== "boolean") {
    throw new Error("The API returned an invalid social account.");
  }
  return {
    id: readString(value, "id"),
    platform,
    account_id: readString(value, "account_id"),
    handle: readString(value, "handle"),
    display_name: readString(value, "display_name"),
    is_mock: value.is_mock,
    ...(typeof value.youtube_channel_id === "string" || value.youtube_channel_id === null
      ? { youtube_channel_id: value.youtube_channel_id }
      : {}),
    ...(typeof value.youtube_channel_title === "string" || value.youtube_channel_title === null
      ? { youtube_channel_title: value.youtube_channel_title }
      : {}),
  };
}

function parseMedia(value: unknown): UploadedMedia {
  if (!isRecord(value)) throw new Error("The API returned invalid media.");
  const resourceType = readString(value, "resource_type");
  if (resourceType !== "image" && resourceType !== "video") {
    throw new Error("The API returned an unsupported media type.");
  }
  const duration = value.duration_seconds;
  if (duration !== null && typeof duration !== "number") {
    throw new Error("The API returned an invalid media duration.");
  }
  return {
    id: readString(value, "id"),
    secure_url: readString(value, "secure_url"),
    resource_type: resourceType,
    format: readString(value, "format"),
    bytes: readNumber(value, "bytes"),
    width: readNumber(value, "width"),
    height: readNumber(value, "height"),
    duration_seconds: duration,
  };
}

function parsePost(value: unknown): DraftPost {
  if (!isRecord(value)) throw new Error("The API returned an invalid post.");
  if (!Array.isArray(value.hashtags) || !Array.isArray(value.post_media) || !Array.isArray(value.post_targets)) {
    throw new Error("The API returned an invalid post.");
  }

  const media = value.post_media.map((link): DraftPost["post_media"][number] => {
    if (!isRecord(link) || !("media" in link)) throw new Error("The API returned invalid post media.");
    const mediaValue = Array.isArray(link.media) ? link.media[0] : link.media;
    if (!mediaValue) throw new Error("The API returned invalid post media.");
    return {
      position: readNumber(link, "position"),
      media: parseMedia(mediaValue),
    };
  });
  const targets = value.post_targets.map((link): DraftPost["post_targets"][number] => {
    if (!isRecord(link)) throw new Error("The API returned invalid post targets.");
    const accountValue = Array.isArray(link.social_accounts)
      ? link.social_accounts[0] ?? null
      : link.social_accounts;
    return {
      status: readString(link, "status"),
      social_account_id: readString(link, "social_account_id"),
      social_accounts: accountValue === null ? null : parseAccount(accountValue),
      ...(typeof link.upload_status === "string" ? { upload_status: link.upload_status } : {}),
      ...(typeof link.upload_progress === "number" ? { upload_progress: link.upload_progress } : {}),
      ...(typeof link.video_url === "string" || link.video_url === null
        ? { video_url: link.video_url }
        : {}),
      ...(typeof link.scheduled_publication_at === "string" || link.scheduled_publication_at === null
        ? { scheduled_publication_at: link.scheduled_publication_at }
        : {}),
      ...(typeof link.error_message === "string" || link.error_message === null
        ? { error_message: link.error_message }
        : {}),
    };
  });

  const scheduledAt = value.scheduled_at_utc;
  const status = readString(value, "status");
  if (scheduledAt !== null && typeof scheduledAt !== "string") {
    throw new Error("The API returned an invalid scheduled time.");
  }
  if (!isPostStatus(status)) throw new Error("The API returned an unsupported post status.");
  if (value.hashtags.some((hashtag) => typeof hashtag !== "string")) {
    throw new Error("The API returned invalid hashtags.");
  }
  return {
    id: readString(value, "id"),
    caption: readString(value, "caption"),
    hashtags: value.hashtags.filter((hashtag): hashtag is string => typeof hashtag === "string"),
    status,
    scheduled_at_utc: scheduledAt,
    updated_at: readString(value, "updated_at"),
    post_media: media.sort((left, right) => left.position - right.position),
    post_targets: targets,
  };
}

function parseAccounts(value: unknown): SocialAccount[] {
  if (!Array.isArray(value)) throw new Error("The API returned an invalid account list.");
  return value.map(parseAccount);
}

export async function loadPosts() {
  const value = readData(await apiRequest("/api/posts?limit=100"));
  if (!Array.isArray(value)) throw new Error("The API returned an invalid post list.");
  return value.map(parsePost);
}

export async function loadPost(id: string) {
  return parsePost(readData(await apiRequest(`/api/posts/${encodeURIComponent(id)}`)));
}

export async function loadAccounts() {
  return parseAccounts(readData(await apiRequest("/api/accounts")));
}

export async function connectDemoAccounts() {
  return parseAccounts(readData(await apiRequest("/api/accounts/mock-connect", { method: "POST" })));
}

export async function saveDraft(id: string | null, payload: CreatePostPayload) {
  const response = await apiRequest(id ? `/api/posts/${id}` : "/api/posts", {
    method: id ? "PATCH" : "POST",
    body: JSON.stringify(payload),
  });
  return parsePost(readData(response));
}

export async function generateCaption(input: {
  topic: string;
  caption: string;
  tone: string;
  platform: string;
}) {
  const result = readData(
    await apiRequest("/api/ai/caption", { method: "POST", body: JSON.stringify(input) }),
  );
  if (!isRecord(result)) throw new Error("The AI service returned an invalid caption.");
  return readString(result, "caption");
}

export async function generateHashtags(input: {
  topic: string;
  caption: string;
  tone: string;
  platform: string;
}) {
  const result = readData(
    await apiRequest("/api/ai/hashtags", { method: "POST", body: JSON.stringify(input) }),
  );
  if (!isRecord(result) || !Array.isArray(result.hashtags)) {
    throw new Error("The AI service returned invalid hashtags.");
  }
  if (result.hashtags.some((hashtag) => typeof hashtag !== "string")) {
    throw new Error("The AI service returned invalid hashtags.");
  }
  return result.hashtags.filter((hashtag): hashtag is string => typeof hashtag === "string");
}

export async function requestUploadSignature(input: {
  mime_type: string;
  bytes: number;
  file_name: string;
  upload_id?: string;
}) {
  const value = readData(
    await apiRequest("/api/media/upload-signature", {
      method: "POST",
      body: JSON.stringify(input),
    }),
  );
  if (!isRecord(value)) throw new Error("The API returned an invalid upload authorization.");
  const resourceType = readString(value, "resource_type");
  if (resourceType !== "image" && resourceType !== "video") {
    throw new Error("The API returned an invalid upload authorization.");
  }
  return {
    upload_id: readString(value, "upload_id"),
    api_key: readString(value, "api_key"),
    cloud_name: readString(value, "cloud_name"),
    resource_type: resourceType,
    timestamp: readNumber(value, "timestamp"),
    public_id: readString(value, "public_id"),
    upload_preset: readString(value, "upload_preset"),
    filename_override: readString(value, "filename_override"),
    overwrite: value.overwrite === true,
    unique_filename: value.unique_filename === true,
    signature: readString(value, "signature"),
  } satisfies CloudinarySignature;
}

export { uploadToCloudinary } from "./cloudinaryUpload";

export async function completeMediaUpload(
  mimeType: string,
  requestedBytes: number,
  result: CloudinaryUploadResult,
) {
  const payload = readData(
    await apiRequest("/api/media/complete", {
      method: "POST",
      body: JSON.stringify({
        mime_type: mimeType,
        requested_bytes: requestedBytes,
        result,
      }),
    }),
  );
  return parseMedia(payload);
}

export async function scheduleDraft(id: string, scheduledAtUtc: string) {
  return apiRequest(`/api/posts/${id}/schedule`, {
    method: "POST",
    body: JSON.stringify({ scheduled_at_utc: scheduledAtUtc }),
  });
}

export async function publishDraft(id: string) {
  return apiRequest(`/api/posts/${id}/publish`, { method: "POST" });
}

export async function requestYoutubeAuthorization(appRedirectUri: string) {
  const value = readData(
    await apiRequest(
      `/api/youtube/connect?app_redirect_uri=${encodeURIComponent(appRedirectUri)}`,
    ),
  );
  if (!isRecord(value)) throw new Error("The API returned an invalid YouTube authorization URL.");
  return readString(value, "authorization_url");
}

export async function disconnectYoutubeAccount(id: string) {
  await apiRequest(`/api/youtube/accounts/${encodeURIComponent(id)}`, { method: "DELETE" });
}

export type YoutubePublishInput = {
  post_id: string;
  account_id: string;
  media_id: string;
  title: string;
  description: string;
  tags: string[];
  category_id: string;
  visibility: "public" | "private" | "unlisted";
  made_for_kids: boolean;
};

export async function publishYoutubePost(
  input: YoutubePublishInput,
  scheduledAtUtc: string | null,
  onProgress: (progress: number) => void,
) {
  const path = scheduledAtUtc ? "/api/youtube/schedule" : "/api/youtube/upload";
  await apiRequest(path, {
    method: "POST",
    body: JSON.stringify({
      ...input,
      ...(scheduledAtUtc ? { scheduled_at_utc: scheduledAtUtc } : {}),
    }),
  });
  for (let attempt = 0; attempt < 900; attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 2000));
    const status = readData(
      await apiRequest(
        `/api/youtube/videos/${encodeURIComponent(input.post_id)}?account_id=${encodeURIComponent(input.account_id)}`,
      ),
    );
    if (!isRecord(status)) throw new Error("The API returned an invalid YouTube publishing status.");
    const uploadStatus = readString(status, "upload_status");
    const progress = readNumber(status, "upload_progress");
    onProgress(progress);
    if (uploadStatus === "failed") {
      const error = status.error_message;
      throw new Error(typeof error === "string" ? error : "YouTube publishing failed.");
    }
    if (uploadStatus === "published" || uploadStatus === "scheduled") {
      return {
        upload_status: uploadStatus,
        video_url: readString(status, "video_url"),
        scheduled_publication_at:
          typeof status.scheduled_publication_at === "string"
            ? status.scheduled_publication_at
            : null,
      };
    }
    if (uploadStatus !== "processing" && uploadStatus !== "pending" && uploadStatus !== "uploaded") {
      throw new Error("The API returned an unsupported YouTube publishing status.");
    }
  }
  throw new Error("YouTube is still processing this video. Check the post status before retrying.");
}

export async function deleteDraft(id: string) {
  return apiRequest(`/api/posts/${id}`, { method: "DELETE" });
}
