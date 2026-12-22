import {
  File as ExpoFile,
  UploadType,
  type UploadResult,
} from "expo-file-system";
import { Platform } from "react-native";

import type { CloudinarySignature, CloudinaryUploadResult } from "../types";

export type CloudinaryUploadSource = {
  uri: string;
  fileName: string;
  mimeType: string;
  webFile?: Blob;
};

type NativeUploadPart = {
  uri: string;
  name: string;
  type: string;
};

const resourceTypes: Record<string, "image" | "video"> = {
  "image/jpeg": "image",
  "image/png": "image",
  "image/webp": "image",
  "video/mp4": "video",
  "video/quicktime": "video",
  "video/webm": "video",
};

function isBlob(value: unknown): value is Blob {
  return typeof Blob !== "undefined" && value instanceof Blob;
}

function validateUploadConfiguration(
  mimeType: string,
  authorization: CloudinarySignature,
) {
  const expectedResourceType = resourceTypes[mimeType.toLowerCase()];
  if (!expectedResourceType) {
    throw new Error(`Unsupported media type: ${mimeType || "missing MIME type"}.`);
  }
  if (
    !/^[a-zA-Z0-9_-]+$/.test(authorization.cloud_name) ||
    !/^[a-zA-Z0-9_-]+$/.test(authorization.api_key) ||
    authorization.resource_type !== expectedResourceType ||
    !authorization.upload_preset.trim() ||
    !authorization.public_id.trim() ||
    !authorization.filename_override.trim() ||
    !/^[a-f0-9]{40,128}$/i.test(authorization.signature) ||
    !Number.isSafeInteger(authorization.timestamp)
  ) {
    throw new Error("Cloudinary upload configuration is invalid. Request a new upload authorization.");
  }
  return `https://api.cloudinary.com/v1_1/${encodeURIComponent(authorization.cloud_name)}/${expectedResourceType}/upload`;
}

async function prepareBrowserFile(
  source: CloudinaryUploadSource,
): Promise<Blob> {
  let blob: Blob;
  if (source.webFile !== undefined) {
    if (!isBlob(source.webFile)) {
      throw new Error("The browser picker did not provide a valid File or Blob.");
    }
    blob = source.webFile;
  } else {
    if (!source.uri.startsWith("blob:")) {
      throw new Error("The browser picker did not provide a file object or a readable blob URL.");
    }
    try {
      const response = await fetch(source.uri);
      if (!response.ok) {
        throw new Error(`Browser file conversion returned HTTP ${response.status}.`);
      }
      blob = await response.blob();
    } catch (error) {
      const detail = error instanceof Error ? error.message : "unknown browser file error";
      throw new Error(`Could not read the selected browser file: ${detail}`);
    }
  }

  if (!blob.size) {
    throw new Error("The selected browser file is empty or unavailable.");
  }
  if (blob.type && blob.type.toLowerCase() !== source.mimeType.toLowerCase()) {
    throw new Error("The selected file's MIME type does not match its picker metadata.");
  }
  return blob.type ? blob : new Blob([blob], { type: source.mimeType });
}

function prepareNativeFile(source: CloudinaryUploadSource): ExpoFile {
  if (!/^(file|content|ph):\/\//i.test(source.uri)) {
    throw new Error("The selected native media URI is not a readable local file.");
  }
  let file: ExpoFile;
  try {
    file = new ExpoFile(source.uri);
    if (!file.exists || !file.size) {
      throw new Error("The selected native media file is empty or unavailable.");
    }
  } catch (error) {
    const detail = error instanceof Error ? error.message : "unknown native file error";
    throw new Error(`Could not prepare the selected native file: ${detail}`);
  }
  return file;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function parseCloudinaryResponse(status: number, body: string): CloudinaryUploadResult {
  let payload: unknown;
  try {
    payload = JSON.parse(body);
  } catch {
    if (status < 200 || status >= 300) {
      throw new Error(`Cloudinary returned HTTP ${status} with an unreadable error response.`);
    }
    throw new Error("Cloudinary returned an unreadable upload response.");
  }
  if (status < 200 || status >= 300) {
    const message =
      isRecord(payload) &&
      isRecord(payload.error) &&
      typeof payload.error.message === "string"
        ? payload.error.message
        : "Cloudinary could not upload this file.";
    throw new Error(`Cloudinary returned HTTP ${status}: ${message}`);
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
    throw new Error("Cloudinary returned incomplete media information.");
  }
  if (payload.resource_type !== "image" && payload.resource_type !== "video") {
    throw new Error("Cloudinary returned an unsupported media type.");
  }
  return {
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
  };
}

function uploadParameters(authorization: CloudinarySignature) {
  return {
    api_key: authorization.api_key,
    timestamp: String(authorization.timestamp),
    public_id: authorization.public_id,
    upload_preset: authorization.upload_preset,
    filename_override: authorization.filename_override,
    overwrite: String(authorization.overwrite),
    unique_filename: String(authorization.unique_filename),
    signature: authorization.signature,
  };
}

function uploadWeb(
  source: CloudinaryUploadSource,
  authorization: CloudinarySignature,
  uploadUrl: string,
  blob: Blob,
  onProgress: (progress: number) => void,
): Promise<CloudinaryUploadResult> {
  return new Promise((resolve, reject) => {
    const form = new FormData();
    form.append("file", blob, source.fileName);
    for (const [key, value] of Object.entries(uploadParameters(authorization))) {
      form.append(key, value);
    }

    const xhr = new XMLHttpRequest();
    const timeoutMs = source.mimeType.startsWith("video/") ? 15 * 60_000 : 120_000;
    xhr.open("POST", uploadUrl);
    xhr.timeout = timeoutMs;
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) {
        onProgress(Math.min(99, Math.round((event.loaded / event.total) * 100)));
      }
    };
    xhr.onerror = (event) => {
      console.warn("Browser Cloudinary upload failed before an HTTP response.", {
        event_type: event.type,
        status: xhr.status,
        ready_state: xhr.readyState,
        resource_type: authorization.resource_type,
      });
      reject(
        new Error(
          `Browser upload failed before an HTTP response (status ${xhr.status || 0}, event ${event.type}).`,
        ),
      );
    };
    xhr.ontimeout = () => reject(new Error("Cloudinary upload timed out. The selected file is still available to retry."));
    xhr.onabort = () => reject(new Error("Cloudinary upload was cancelled."));
    xhr.onload = () => {
      try {
        const result = parseCloudinaryResponse(xhr.status, xhr.responseText);
        onProgress(100);
        resolve(result);
      } catch (error) {
        reject(error);
      }
    };
    xhr.send(form);
  });
}

async function uploadNative(
  source: CloudinaryUploadSource,
  authorization: CloudinarySignature,
  uploadUrl: string,
  file: ExpoFile,
  onProgress: (progress: number) => void,
): Promise<CloudinaryUploadResult> {
  const timeoutMs = source.mimeType.startsWith("video/") ? 15 * 60_000 : 120_000;
  const controller = new AbortController();
  let timedOut = false;
  const timeout = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  let response: UploadResult;
  try {
    response = await file.upload(uploadUrl, {
      uploadType: UploadType.MULTIPART,
      fieldName: "file",
      mimeType: source.mimeType,
      parameters: uploadParameters(authorization),
      signal: controller.signal,
      onProgress: ({ bytesSent, totalBytes }) => {
        if (totalBytes > 0) {
          onProgress(Math.min(99, Math.round((bytesSent / totalBytes) * 100)));
        }
      },
    });
  } catch (error) {
    const detail = error instanceof Error ? error.message : "Unknown native upload failure.";
    const safeDetail = detail.split(source.uri).join("[selected file]").slice(0, 300);
    console.warn("Native Cloudinary upload failed.", {
      error_name: error instanceof Error ? error.name : "UnknownError",
      error_message: safeDetail,
      resource_type: authorization.resource_type,
      timed_out: timedOut,
    });
    if (timedOut) {
      throw new Error("Native Cloudinary upload timed out. The selected file is still available to retry.");
    }
    throw new Error(`Native upload failed: ${safeDetail}`);
  } finally {
    clearTimeout(timeout);
  }

  const result = parseCloudinaryResponse(response.status, response.body);
  onProgress(100);
  return result;
}

export async function uploadToCloudinary(
  source: CloudinaryUploadSource,
  authorization: CloudinarySignature,
  onProgress: (progress: number) => void,
): Promise<CloudinaryUploadResult> {
  const uploadUrl = validateUploadConfiguration(source.mimeType, authorization);
  if (!source.fileName.trim()) {
    throw new Error("The selected media has no valid filename.");
  }

  if (Platform.OS === "web") {
    const blob = await prepareBrowserFile(source);
    return uploadWeb(source, authorization, uploadUrl, blob, onProgress);
  }

  const file = prepareNativeFile(source);
  return uploadNative(source, authorization, uploadUrl, file, onProgress);
}
