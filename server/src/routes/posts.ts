import { Router } from "express";
import { z } from "zod";

import { requestUser } from "../middleware/authenticate.js";
import { readPost, savePost } from "../services/posts.js";
import { HttpError } from "../utils/errors.js";
import { sendData } from "../utils/http.js";

export const postsRouter = Router();

const postBodySchema = z.object({
  caption: z.string().max(5000).default(""),
  hashtags: z
    .array(z.string().regex(/^#?[A-Za-z0-9_]{1,50}$/))
    .max(30)
    .default([]),
  media_ids: z.array(z.string().uuid()).max(10).default([]),
  account_ids: z.array(z.string().uuid()).max(10).default([]),
});

const postIdSchema = z.string().uuid();

function normalizeHashtags(hashtags: string[]) {
  return hashtags.map((hashtag) => `#${hashtag.replace(/^#+/, "")}`);
}

postsRouter.get("/", async (request, response, next) => {
  try {
    const { user, supabase } = requestUser(request);
    const status = request.query.status
      ? z
          .enum(["draft", "scheduled", "publishing", "published", "partial", "failed", "cancelled"])
          .parse(request.query.status)
      : undefined;
    const limit = z.coerce.number().int().min(1).max(100).default(50).parse(request.query.limit);
    let query = supabase
      .from("posts")
      .select(
        "id, user_id, caption, hashtags, status, scheduled_at_utc, platform_settings, created_at, updated_at, post_media(position, media(id, secure_url, resource_type, format, bytes, width, height, duration_seconds)), post_targets(status, social_account_id, upload_status, upload_progress, video_url, scheduled_publication_at, error_message, social_accounts(id, platform, account_id, handle, display_name, is_mock))",
      )
      .eq("user_id", user.id)
      .order("updated_at", { ascending: false })
      .limit(limit);
    if (status) query = query.eq("status", status);
    const { data, error } = await query;
    if (error) {
      console.error("Could not list posts.", error.message);
      throw new HttpError(500, "POST_LIST_FAILED", "Posts could not be loaded.");
    }
    return sendData(response, data);
  } catch (error) {
    next(error);
  }
});

postsRouter.post("/", async (request, response, next) => {
  try {
    const input = postBodySchema.parse(request.body);
    const { user, supabase } = requestUser(request);
    const post = await savePost(supabase, user.id, {
      caption: input.caption,
      hashtags: normalizeHashtags(input.hashtags),
      mediaIds: input.media_ids,
      accountIds: input.account_ids,
      status: "draft",
      scheduledAtUtc: null,
    });
    return sendData(response, post, 201);
  } catch (error) {
    next(error);
  }
});

postsRouter.get("/:id", async (request, response, next) => {
  try {
    const id = postIdSchema.parse(request.params.id);
    const { user, supabase } = requestUser(request);
    return sendData(response, await readPost(supabase, user.id, id));
  } catch (error) {
    next(error);
  }
});

postsRouter.patch("/:id", async (request, response, next) => {
  try {
    const id = postIdSchema.parse(request.params.id);
    const input = postBodySchema.parse(request.body);
    const { user, supabase } = requestUser(request);
    const post = await savePost(supabase, user.id, {
      id,
      caption: input.caption,
      hashtags: normalizeHashtags(input.hashtags),
      mediaIds: input.media_ids,
      accountIds: input.account_ids,
      status: "draft",
      scheduledAtUtc: null,
    });
    return sendData(response, post);
  } catch (error) {
    next(error);
  }
});

postsRouter.delete("/:id", async (request, response, next) => {
  try {
    const id = postIdSchema.parse(request.params.id);
    const { user, supabase } = requestUser(request);
    const current = await readPost(supabase, user.id, id);
    if (current.status !== "draft" && current.status !== "scheduled") {
      throw new HttpError(409, "POST_NOT_DELETABLE", "This post can no longer be deleted.");
    }
    const { error } = await supabase
      .from("posts")
      .delete()
      .eq("id", id)
      .eq("user_id", user.id);
    if (error) {
      console.error("Could not delete post.", error.message);
      throw new HttpError(500, "POST_DELETE_FAILED", "The post could not be deleted.");
    }
    return response.status(204).end();
  } catch (error) {
    next(error);
  }
});

postsRouter.post("/:id/publish", async (request, response, next) => {
  try {
    const id = postIdSchema.parse(request.params.id);
    const { user, supabase } = requestUser(request);
    const post = await readPost(supabase, user.id, id);
    if (!post.caption.trim() && post.post_media.length === 0) {
      throw new HttpError(400, "EMPTY_POST", "Add a caption or media before publishing.");
    }
    if (post.post_targets.length === 0) {
      throw new HttpError(400, "NO_TARGETS", "Select at least one social account before publishing.");
    }
    throw new HttpError(
      501,
      "PUBLISHING_UNAVAILABLE",
      "Publishing is not available until a social platform publishing connector is configured.",
    );
  } catch (error) {
    next(error);
  }
});

postsRouter.post("/:id/schedule", async (request, response, next) => {
  try {
    const id = postIdSchema.parse(request.params.id);
    const input = z
      .object({ scheduled_at_utc: z.string().datetime({ offset: true }) })
      .parse(request.body);
    const scheduledAt = new Date(input.scheduled_at_utc);
    if (scheduledAt.getTime() < Date.now() + 5 * 60 * 1000) {
      throw new HttpError(400, "INVALID_SCHEDULE_TIME", "Choose a time at least five minutes in the future.");
    }

    const { user, supabase } = requestUser(request);
    const current = await readPost(supabase, user.id, id);
    if (!current.caption.trim() && current.post_media.length === 0) {
      throw new HttpError(400, "EMPTY_POST", "Add a caption or media before scheduling.");
    }
    if (current.post_targets.length === 0) {
      throw new HttpError(400, "NO_TARGETS", "Select at least one social account before scheduling.");
    }
    const post = await savePost(supabase, user.id, {
      id,
      caption: current.caption,
      hashtags: current.hashtags,
      mediaIds: current.post_media.flatMap((item) => item.media.map((media) => media.id)),
      accountIds: current.post_targets.map((item) => item.social_account_id),
      status: "scheduled",
      scheduledAtUtc: scheduledAt.toISOString(),
    });
    return sendData(
      response,
      {
        post,
        delivery: "pending_connector",
        message: "The scheduled time is saved. Automatic delivery requires a publishing worker.",
      },
      202,
    );
  } catch (error) {
    next(error);
  }
});
