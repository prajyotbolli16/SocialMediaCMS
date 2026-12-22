const portValue = Number(process.env.PORT ?? 4000);
const publicBackendUrl = process.env.PUBLIC_BACKEND_URL?.trim().replace(/\/+$/, "") ?? "";
const configuredGoogleRedirectUri =
  process.env.GOOGLE_REDIRECT_URI?.trim() || process.env.YOUTUBE_REDIRECT_URI?.trim() || "";

export const config = {
  port: Number.isInteger(portValue) && portValue > 0 ? portValue : 4000,
  corsOrigins: (process.env.CORS_ORIGIN ?? "http://localhost:8081")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean),
  publicBackendUrl,
  supabaseUrl: process.env.SUPABASE_URL?.trim() ?? "",
  supabaseAnonKey: process.env.SUPABASE_ANON_KEY?.trim() ?? "",
  supabaseServiceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ?? "",
  cloudinaryCloudName: process.env.CLOUDINARY_CLOUD_NAME?.trim() ?? "",
  cloudinaryApiKey: process.env.CLOUDINARY_API_KEY?.trim() ?? "",
  cloudinaryApiSecret: process.env.CLOUDINARY_API_SECRET?.trim() ?? "",
  cloudinaryImagePreset: process.env.CLOUDINARY_IMAGE_UPLOAD_PRESET?.trim() ?? "",
  cloudinaryVideoPreset: process.env.CLOUDINARY_VIDEO_UPLOAD_PRESET?.trim() ?? "",
  youtubeClientId: process.env.YOUTUBE_CLIENT_ID?.trim() ?? "",
  youtubeClientSecret: process.env.YOUTUBE_CLIENT_SECRET?.trim() ?? "",
  youtubeRedirectUri:
    configuredGoogleRedirectUri ||
    (publicBackendUrl ? `${publicBackendUrl}/api/youtube/callback` : ""),
  youtubeAppRedirectUri:
    process.env.YOUTUBE_APP_REDIRECT_URI?.trim() ?? "socialmediacms://create",
  youtubeTokenEncryptionKey: process.env.YOUTUBE_TOKEN_ENCRYPTION_KEY?.trim() ?? "",
  aiProvider: process.env.AI_PROVIDER?.trim().toLowerCase() ?? "",
  aiApiKey: process.env.AI_API_KEY?.trim() ?? "",
  aiModel:
    process.env.AI_MODEL?.trim() ||
    (process.env.AI_PROVIDER?.trim().toLowerCase() === "gemini"
      ? "gemini-2.0-flash"
      : "gpt-4o-mini"),
};

export function assertRuntimeConfig() {
  const missing = [
    ["SUPABASE_URL", config.supabaseUrl],
    ["SUPABASE_ANON_KEY", config.supabaseAnonKey],
    ["SUPABASE_SERVICE_ROLE_KEY", config.supabaseServiceRoleKey],
    ["CLOUDINARY_CLOUD_NAME", config.cloudinaryCloudName],
    ["CLOUDINARY_API_KEY", config.cloudinaryApiKey],
    ["CLOUDINARY_API_SECRET", config.cloudinaryApiSecret],
    ["CLOUDINARY_IMAGE_UPLOAD_PRESET", config.cloudinaryImagePreset],
    ["CLOUDINARY_VIDEO_UPLOAD_PRESET", config.cloudinaryVideoPreset],
  ]
    .filter(([, value]) => !value)
    .map(([name]) => name);

  if (missing.length) {
    throw new Error(`Missing required server configuration: ${missing.join(", ")}.`);
  }
}
