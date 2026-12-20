import { File } from "expo-file-system";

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
  if (platform !== "instagram" && platform !== "linkedin" && platform !== "tiktok") {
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
      social_account_id: readString(link, "social_account_id"),
      social_accounts: accountValue === null ? null : parseAccount(accountValue),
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
    overwrite: value.overwrite === true,
    unique_filename: value.unique_filename === true,
    signature: readString(value, "signature"),
  } satisfies CloudinarySignature;
}

export function uploadToCloudinary(
  uri: string,
  fileName: string,
  mimeType: string,
  authorization: CloudinarySignature,
  onProgress: (progress: number) => void,
) {
  return new Promise<CloudinaryUploadResult>((resolve, reject) => {
    const form = new FormData();
    form.append("file", new File(uri), fileName);
    form.append("api_key", authorization.api_key);
    form.append("timestamp", String(authorization.timestamp));
    form.append("public_id", authorization.public_id);
    form.append("upload_preset", authorization.upload_preset);
    form.append("overwrite", String(authorization.overwrite));
    form.append("unique_filename", String(authorization.unique_filename));
    form.append("signature", authorization.signature);

    const xhr = new XMLHttpRequest();
    xhr.open(
      "POST",
      `https://api.cloudinary.com/v1_1/${encodeURIComponent(authorization.cloud_name)}/${authorization.resource_type}/upload`,
    );
    xhr.timeout = 120_000;
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) {
        onProgress(Math.min(99, Math.round((event.loaded / event.total) * 100)));
      }
    };
    xhr.onerror = () => reject(new Error("Upload interrupted. Check your connection and retry."));
    xhr.ontimeout = () => reject(new Error("Upload timed out. Check your connection and retry."));
    xhr.onabort = () => reject(new Error("Upload was cancelled."));
    xhr.onload = () => {
      let payload: unknown;
      try {
        payload = JSON.parse(xhr.responseText);
      } catch {
        reject(new Error("Cloudinary returned an unreadable upload response."));
        return;
      }
      if (xhr.status < 200 || xhr.status >= 300) {
        const message =
          isRecord(payload) &&
          isRecord(payload.error) &&
          typeof payload.error.message === "string"
            ? payload.error.message
            : "Cloudinary could not upload this file.";
        reject(new Error(message));
        return;
      }
      if (
        !isRecord(payload) ||
        typeof payload.public_id !== "string" ||
        typeof payload.resource_type !== "string" ||
        typeof payload.secure_url !== "string" ||
        typeof payload.format !== "string" ||
        typeof payload.bytes !== "number" ||
        typeof payload.width !== "number" ||
        typeof payload.height !== "number" ||
        typeof payload.version !== "number" ||
        typeof payload.signature !== "string"
      ) {
        reject(new Error("Cloudinary returned incomplete media information."));
        return;
      }
      if (payload.resource_type !== "image" && payload.resource_type !== "video") {
        reject(new Error("Cloudinary returned an unsupported media type."));
        return;
      }
      onProgress(100);
      resolve({
        public_id: payload.public_id,
        resource_type: payload.resource_type,
        secure_url: payload.secure_url,
        format: payload.format,
        bytes: payload.bytes,
        width: payload.width,
        height: payload.height,
        ...(typeof payload.duration === "number" ? { duration: payload.duration } : {}),
        version: payload.version,
        signature: payload.signature,
      });
    };
    xhr.send(form);
  });
}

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

export async function deleteDraft(id: string) {
  return apiRequest(`/api/posts/${id}`, { method: "DELETE" });
}
