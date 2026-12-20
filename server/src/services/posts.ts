import type { SupabaseClient } from "@supabase/supabase-js";

import { HttpError } from "../utils/errors.js";

const postSelection =
  "id, user_id, caption, hashtags, status, scheduled_at_utc, platform_settings, created_at, updated_at, post_media(position, media(id, cloudinary_public_id, secure_url, resource_type, format, bytes, width, height, duration_seconds, created_at)), post_targets(status, social_account_id, social_accounts(id, platform, account_id, handle, display_name, is_mock))";

export type PostDraftInput = {
  id?: string;
  caption: string;
  hashtags: string[];
  mediaIds: string[];
  accountIds: string[];
  status: "draft" | "scheduled";
  scheduledAtUtc: string | null;
};

export async function readPost(
  supabase: SupabaseClient,
  userId: string,
  postId: string,
) {
  const { data, error } = await supabase
    .from("posts")
    .select(postSelection)
    .eq("id", postId)
    .eq("user_id", userId)
    .maybeSingle();

  if (error) {
    console.error("Could not read post.", error.message);
    throw new HttpError(500, "POST_READ_FAILED", "The post could not be loaded.");
  }
  if (!data) throw new HttpError(404, "POST_NOT_FOUND", "Post not found.");
  return data;
}

export async function savePost(
  supabase: SupabaseClient,
  userId: string,
  input: PostDraftInput,
) {
  if (input.id) {
    const current = await readPost(supabase, userId, input.id);
    if (current.status !== "draft") {
      throw new HttpError(409, "POST_NOT_EDITABLE", "Only drafts can be edited or scheduled.");
    }
  }

  const { data, error } = await supabase.rpc("save_post", {
    p_post_id: input.id ?? null,
    p_caption: input.caption,
    p_hashtags: input.hashtags,
    p_status: input.status,
    p_scheduled_at_utc: input.scheduledAtUtc,
    p_media_ids: input.mediaIds,
    p_social_account_ids: input.accountIds,
  });

  if (error) {
    if (error.code === "P0002") {
      throw new HttpError(404, "POST_NOT_FOUND", "Post not found.");
    }
    if (error.code === "42501") {
      throw new HttpError(403, "RESOURCE_NOT_OWNED", "One or more selected resources are unavailable.");
    }
    if (error.code === "22023") {
      throw new HttpError(400, "INVALID_POST", "The post contains invalid values.");
    }
    console.error("Could not save post.", error.message);
    throw new HttpError(500, "POST_SAVE_FAILED", "The post could not be saved.");
  }
  if (typeof data !== "string") {
    throw new HttpError(500, "POST_SAVE_FAILED", "The post could not be saved.");
  }

  return readPost(supabase, userId, data);
}
