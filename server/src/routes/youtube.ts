import { Router } from "express";
import { z } from "zod";

import { requestUser } from "../middleware/authenticate.js";
import {
  connectYoutubeAccount,
  consumeYoutubeOAuthState,
  createYoutubeAuthorizationUrl,
  findYoutubeVideoStatus,
  publishYoutubeVideo,
  reserveYoutubeTarget,
  revokeYoutubeAccountToken,
  youtubeErrorRedirect,
  youtubeAppRedirectUriFromState,
  youtubeSuccessRedirect,
} from "../services/youtube.js";
import { createAdminSupabaseClient } from "../services/supabase.js";
import { readPost } from "../services/posts.js";
import { HttpError } from "../utils/errors.js";
import { sendData } from "../utils/http.js";

export const youtubeRouter = Router();
export const youtubeCallbackRouter = Router();

function redirectToYoutubeApp(
  response: Parameters<typeof sendData>[0],
  location: string,
  outcome: "success" | "access_denied" | "connection_failed",
) {
  console.info("YouTube OAuth callback redirect.", {
    status: 303,
    location,
    outcome,
  });
  return response.redirect(303, location);
}

const metadataSchema = z.object({
  post_id: z.string().uuid(),
  account_id: z.string().uuid(),
  media_id: z.string().uuid(),
  title: z.string().trim().min(1).max(100),
  description: z.string().max(5000).default(""),
  tags: z.array(z.string().trim().min(1).max(30)).max(500).default([]),
  category_id: z.string().regex(/^\d{1,3}$/).default("22"),
  visibility: z.enum(["public", "private", "unlisted"]).default("private"),
  made_for_kids: z.boolean().default(false),
});

youtubeRouter.get("/connect", async (request, response, next) => {
  try {
    const { user } = requestUser(request);
    const appRedirectUri = z.string().max(300).optional().parse(request.query.app_redirect_uri);
    const authorizationUrl = await createYoutubeAuthorizationUrl(user.id, appRedirectUri);
    return sendData(response, { authorization_url: authorizationUrl });
  } catch (error) {
    next(error);
  }
});

youtubeCallbackRouter.get("/callback", async (request, response) => {
  let appRedirectUri: string | undefined;
  try {
    const query = z
      .object({
        state: z.string().min(20).max(200),
        code: z.string().optional(),
        error: z.string().optional(),
      })
      .parse(request.query);
    appRedirectUri = youtubeAppRedirectUriFromState(query.state);
    const oauthState = await consumeYoutubeOAuthState(query.state);
    if (query.error || !query.code) {
      redirectToYoutubeApp(
        response,
        youtubeErrorRedirect("access_denied", appRedirectUri),
        "access_denied",
      );
      return;
    }
    await connectYoutubeAccount(oauthState.userId, query.code);
    redirectToYoutubeApp(response, youtubeSuccessRedirect(appRedirectUri), "success");
  } catch (error) {
    console.error("YouTube OAuth callback failed.", {
      error_code: error instanceof HttpError ? error.code : "YOUTUBE_CALLBACK_FAILED",
      error_name: error instanceof Error ? error.name : "UnknownError",
    });
    redirectToYoutubeApp(
      response,
      youtubeErrorRedirect("connection_failed", appRedirectUri),
      "connection_failed",
    );
  }
});

youtubeRouter.get("/accounts", async (request, response, next) => {
  try {
    const { user, supabase } = requestUser(request);
    const { data, error } = await supabase
      .from("social_accounts")
      .select("id, platform, account_id, handle, display_name, youtube_channel_id, youtube_channel_title, is_mock")
      .eq("user_id", user.id)
      .eq("platform", "youtube")
      .order("created_at", { ascending: true });
    if (error) {
      console.error("Could not list YouTube accounts.", error.message);
      throw new HttpError(500, "YOUTUBE_ACCOUNT_LIST_FAILED", "YouTube accounts could not be loaded.");
    }
    return sendData(response, data);
  } catch (error) {
    next(error);
  }
});

youtubeRouter.delete("/accounts/:id", async (request, response, next) => {
  try {
    const id = z.string().uuid().parse(request.params.id);
    const { user, supabase } = requestUser(request);
    const { data: account, error: accountError } = await supabase
      .from("social_accounts")
      .select("id")
      .eq("id", id)
      .eq("user_id", user.id)
      .eq("platform", "youtube")
      .maybeSingle();
    if (accountError) {
      console.error("Could not verify YouTube account ownership.", accountError.message);
      throw new HttpError(500, "YOUTUBE_ACCOUNT_DELETE_FAILED", "The YouTube account could not be disconnected.");
    }
    if (!account) throw new HttpError(404, "YOUTUBE_ACCOUNT_NOT_FOUND", "The YouTube account is not connected.");
    const admin = createAdminSupabaseClient();
    await revokeYoutubeAccountToken(user.id, id);
    const { error } = await admin
      .from("social_accounts")
      .delete()
      .eq("id", id)
      .eq("user_id", user.id)
      .eq("platform", "youtube");
    if (error) {
      console.error("Could not disconnect YouTube account.", error.message);
      throw new HttpError(500, "YOUTUBE_ACCOUNT_DELETE_FAILED", "The YouTube account could not be disconnected.");
    }
    return response.status(204).end();
  } catch (error) {
    next(error);
  }
});

async function beginPublishing(
  request: Parameters<typeof requestUser>[0],
  response: Parameters<typeof sendData>[0],
  next: (error: unknown) => void,
  scheduledAt?: string,
) {
  try {
    const input = metadataSchema.parse(request.body);
    const { user, supabase } = requestUser(request);
    const post = await readPost(supabase, user.id, input.post_id);
    if (post.status !== "draft") {
      throw new HttpError(409, "POST_NOT_PUBLISHABLE", "Only a saved draft can be published to YouTube.");
    }
    const reserved = await reserveYoutubeTarget(
      supabase,
      user.id,
      input.post_id,
      input.account_id,
      input.media_id,
      { ...input, ...(scheduledAt ? { scheduled_at_utc: scheduledAt } : {}) },
    );
    const operation = publishYoutubeVideo({
      admin: reserved.admin,
      media: reserved.media,
      metadata: { ...input, ...(scheduledAt ? { scheduled_at_utc: scheduledAt } : {}) },
      accountId: input.account_id,
      postId: input.post_id,
      userId: user.id,
      onProgress: async (progress) => {
        const { error } = await reserved.admin
          .from("post_targets")
          .update({ upload_progress: progress })
          .eq("post_id", input.post_id)
          .eq("social_account_id", input.account_id)
          .eq("user_id", user.id);
        if (error) {
          console.error("Could not save YouTube upload progress.", error.message);
          throw new HttpError(500, "YOUTUBE_PROGRESS_SAVE_FAILED", "YouTube upload progress could not be saved.");
        }
      },
    });
    void operation.catch((error: unknown) => {
      if (!(error instanceof HttpError)) console.error("YouTube publishing failed.");
    });
    return sendData(response, {
      post_id: input.post_id,
      account_id: input.account_id,
      upload_status: "processing",
      upload_progress: 0,
    }, 202);
  } catch (error) {
    next(error);
  }
}

youtubeRouter.post("/upload", (request, response, next) => {
  void beginPublishing(request, response, next);
});

youtubeRouter.post("/schedule", (request, response, next) => {
  try {
    const scheduledAt = z
      .object({ scheduled_at_utc: z.string().datetime({ offset: true }) })
      .parse(request.body).scheduled_at_utc;
    void beginPublishing(request, response, next, scheduledAt);
  } catch (error) {
    next(error);
  }
});

youtubeRouter.get("/videos/:id", async (request, response, next) => {
  try {
    const id = z.string().min(1).max(100).parse(request.params.id);
    const accountId = request.query.account_id
      ? z.string().uuid().parse(request.query.account_id)
      : undefined;
    const { user, supabase } = requestUser(request);
    return sendData(response, await findYoutubeVideoStatus(supabase, user.id, id, accountId));
  } catch (error) {
    next(error);
  }
});
