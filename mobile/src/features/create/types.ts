export type Platform = "instagram" | "linkedin" | "tiktok" | "youtube";

export type SocialAccount = {
  id: string;
  platform: Platform;
  account_id: string;
  handle: string;
  display_name: string;
  is_mock: boolean;
  youtube_channel_id?: string | null;
  youtube_channel_title?: string | null;
};

export type UploadedMedia = {
  id: string;
  secure_url: string;
  resource_type: "image" | "video";
  format: string;
  bytes: number;
  width: number;
  height: number;
  duration_seconds: number | null;
};

export type PostMediaLink = {
  position: number;
  media: UploadedMedia;
};

export type PostTargetLink = {
  status: string;
  social_account_id: string;
  social_accounts: SocialAccount | null;
  upload_status?: string;
  upload_progress?: number;
  video_url?: string | null;
  scheduled_publication_at?: string | null;
  error_message?: string | null;
};

export type DraftPost = {
  id: string;
  caption: string;
  hashtags: string[];
  status: "draft" | "scheduled" | "publishing" | "published" | "partial" | "failed" | "cancelled";
  scheduled_at_utc: string | null;
  updated_at: string;
  post_media: PostMediaLink[];
  post_targets: PostTargetLink[];
};

export type CreatePostPayload = {
  caption: string;
  hashtags: string[];
  media_ids: string[];
  account_ids: string[];
};

export type CloudinarySignature = {
  upload_id: string;
  api_key: string;
  cloud_name: string;
  resource_type: "image" | "video";
  timestamp: number;
  public_id: string;
  upload_preset: string;
  filename_override: string;
  overwrite: boolean;
  unique_filename: boolean;
  signature: string;
};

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

export type ComposerMedia = {
  id: string;
  uri: string;
  mediaType: "image" | "video";
  name: string;
  mimeType: string;
  bytes: number;
  width: number;
  height: number;
  durationSeconds: number | null;
  webFile?: Blob;
  upload_id?: string;
  status: "queued" | "uploading" | "registering" | "uploaded" | "failed";
  progress: number;
  uploaded?: UploadedMedia;
  cloudinaryResult?: CloudinaryUploadResult;
  error?: string;
};
