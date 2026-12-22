import { createHash, randomUUID, timingSafeEqual } from "node:crypto";

import { config } from "../config/env.js";
import { HttpError } from "../utils/errors.js";

export const MAX_IMAGE_BYTES = 20 * 1024 * 1024;
export const MAX_VIDEO_BYTES = 200 * 1024 * 1024;

const mimeFormats: Record<string, { resourceType: "image" | "video"; formats: string[] }> = {
  "image/jpeg": { resourceType: "image", formats: ["jpg", "jpeg"] },
  "image/png": { resourceType: "image", formats: ["png"] },
  "image/webp": { resourceType: "image", formats: ["webp"] },
  "video/mp4": { resourceType: "video", formats: ["mp4"] },
  "video/quicktime": { resourceType: "video", formats: ["mov"] },
  "video/webm": { resourceType: "video", formats: ["webm"] },
};

function signatureFor(parameters: Record<string, string | number>) {
  const serialized = Object.entries(parameters)
    .filter(([, value]) => value !== "")
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([key, value]) => `${key}=${value}`)
    .join("&");
  return createHash("sha1")
    .update(`${serialized}${config.cloudinaryApiSecret}`)
    .digest("hex");
}

function safeEqualHex(left: string, right: string) {
  if (!/^[a-f0-9]+$/i.test(left) || !/^[a-f0-9]+$/i.test(right)) return false;
  const leftBuffer = Buffer.from(left, "hex");
  const rightBuffer = Buffer.from(right, "hex");
  return leftBuffer.length === rightBuffer.length && timingSafeEqual(leftBuffer, rightBuffer);
}

export function validateUploadRequest(mimeType: string, bytes: number) {
  const media = mimeFormats[mimeType.toLowerCase()];
  if (!media) {
    throw new HttpError(415, "UNSUPPORTED_MEDIA_TYPE", "Choose a supported image or video format.");
  }
  const maxBytes = media.resourceType === "image" ? MAX_IMAGE_BYTES : MAX_VIDEO_BYTES;
  if (!Number.isSafeInteger(bytes) || bytes <= 0 || bytes > maxBytes) {
    throw new HttpError(
      413,
      "MEDIA_SIZE_LIMIT",
      `The selected ${media.resourceType} exceeds the ${Math.floor(maxBytes / 1024 / 1024)} MB limit or has an invalid size.`,
    );
  }
  return media;
}

export function createUploadSignature(
  userId: string,
  mimeType: string,
  bytes: number,
  fileName: string,
  uploadId: string = randomUUID(),
) {
  const media = validateUploadRequest(mimeType, bytes);
  const timestamp = Math.floor(Date.now() / 1000);
  const publicId = `users/${userId}/uploads/${uploadId}`;
  const safeFileName = fileName
    .trim()
    .replace(/[\\/\u0000-\u001f\u007f]/g, "_")
    .slice(0, 255);
  if (!safeFileName) {
    throw new HttpError(400, "INVALID_FILE_NAME", "Choose a file with a valid name.");
  }
  const uploadPreset =
    media.resourceType === "image"
      ? config.cloudinaryImagePreset
      : config.cloudinaryVideoPreset;
  const parameters = {
    filename_override: safeFileName,
    overwrite: "true",
    public_id: publicId,
    timestamp,
    unique_filename: "false",
    upload_preset: uploadPreset,
  };

  return {
    upload_id: uploadId,
    api_key: config.cloudinaryApiKey,
    cloud_name: config.cloudinaryCloudName,
    resource_type: media.resourceType,
    timestamp,
    public_id: publicId,
    upload_preset: uploadPreset,
    filename_override: safeFileName,
    overwrite: true,
    unique_filename: false,
    signature: signatureFor(parameters),
  };
}

export type CloudinaryUploadResult = {
  public_id: string;
  resource_type: "image" | "video";
  secure_url: string;
  format: string;
  bytes: number;
  width: number;
  height: number;
  duration?: number;
  version: number;
  signature: string;
};

export function verifyUploadResult(
  userId: string,
  mimeType: string,
  requestedBytes: number,
  result: CloudinaryUploadResult,
) {
  const expectedMedia = validateUploadRequest(mimeType, requestedBytes);
  const ownedPrefix = `users/${userId}/uploads/`;
  if (
    !result.public_id.startsWith(ownedPrefix) ||
    result.public_id.length <= ownedPrefix.length ||
    result.resource_type !== expectedMedia.resourceType ||
    !expectedMedia.formats.includes(result.format.toLowerCase()) ||
    !Number.isSafeInteger(result.version) ||
    result.version <= 0
  ) {
    throw new HttpError(400, "INVALID_UPLOAD_RESULT", "The uploaded asset does not match its authorization.");
  }

  const expectedSignature = signatureFor({
    public_id: result.public_id,
    version: result.version,
  });
  if (!safeEqualHex(result.signature, expectedSignature)) {
    throw new HttpError(400, "INVALID_UPLOAD_SIGNATURE", "Cloudinary could not verify this upload.");
  }

  const maxBytes =
    expectedMedia.resourceType === "image" ? MAX_IMAGE_BYTES : MAX_VIDEO_BYTES;
  if (
    !Number.isSafeInteger(result.bytes) ||
    result.bytes <= 0 ||
    result.bytes > maxBytes ||
    result.bytes > requestedBytes + 1024
  ) {
    throw new HttpError(400, "INVALID_UPLOAD_SIZE", "The uploaded asset size is invalid.");
  }

  const secureUrl = new URL(result.secure_url);
  const expectedPath = `/${config.cloudinaryCloudName}/${result.resource_type}/upload/v${result.version}/${result.public_id}.${result.format}`;
  if (
    secureUrl.protocol !== "https:" ||
    secureUrl.hostname !== "res.cloudinary.com" ||
    decodeURIComponent(secureUrl.pathname) !== expectedPath ||
    !Number.isSafeInteger(result.width) ||
    result.width <= 0 ||
    !Number.isSafeInteger(result.height) ||
    result.height <= 0 ||
    (result.duration !== undefined &&
      (!Number.isFinite(result.duration) || result.duration <= 0 || result.duration > 180))
  ) {
    throw new HttpError(400, "INVALID_UPLOAD_RESULT", "The Cloudinary upload metadata is invalid.");
  }

  return {
    public_id: result.public_id,
    secure_url: secureUrl.toString(),
    resource_type: result.resource_type,
    format: result.format.toLowerCase(),
    bytes: result.bytes,
    width: result.width,
    height: result.height,
    duration_seconds: result.duration ?? null,
  };
}

export async function deleteCloudinaryAsset(
  publicId: string,
  resourceType: "image" | "video",
) {
  const timestamp = Math.floor(Date.now() / 1000);
  const signature = signatureFor({ public_id: publicId, timestamp });
  const form = new URLSearchParams({
    api_key: config.cloudinaryApiKey,
    public_id: publicId,
    timestamp: String(timestamp),
    signature,
  });
  let response: Response;
  try {
    response = await fetch(
      `https://api.cloudinary.com/v1_1/${encodeURIComponent(config.cloudinaryCloudName)}/${resourceType}/destroy`,
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: form,
        signal: AbortSignal.timeout(15_000),
      },
    );
  } catch {
    throw new HttpError(502, "MEDIA_DELETE_FAILED", "Cloudinary could not remove this media.");
  }
  if (!response.ok) {
    throw new HttpError(502, "MEDIA_DELETE_FAILED", "Cloudinary could not remove this media.");
  }
  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new HttpError(502, "MEDIA_DELETE_FAILED", "Cloudinary returned an invalid response.");
  }
  if (
    typeof payload !== "object" ||
    payload === null ||
    !("result" in payload) ||
    (payload.result !== "ok" && payload.result !== "not found")
  ) {
    throw new HttpError(502, "MEDIA_DELETE_FAILED", "Cloudinary could not remove this media.");
  }
}
