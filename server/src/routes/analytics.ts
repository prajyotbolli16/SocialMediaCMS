import { Router } from "express";

import { requestUser } from "../middleware/authenticate.js";
import { HttpError } from "../utils/errors.js";
import { sendData } from "../utils/http.js";

export const analyticsRouter = Router();

analyticsRouter.get("/summary", async (request, response, next) => {
  try {
    const { user, supabase } = requestUser(request);
    const counts = await Promise.all([
      supabase.from("posts").select("id", { count: "exact", head: true }).eq("user_id", user.id),
      supabase
        .from("posts")
        .select("id", { count: "exact", head: true })
        .eq("user_id", user.id)
        .eq("status", "published"),
      supabase
        .from("posts")
        .select("id", { count: "exact", head: true })
        .eq("user_id", user.id)
        .eq("status", "scheduled"),
      supabase
        .from("posts")
        .select("id", { count: "exact", head: true })
        .eq("user_id", user.id)
        .eq("status", "draft"),
    ]);

    if (counts.some(({ error }) => error)) {
      console.error("Could not load dashboard analytics.", counts.find(({ error }) => error)?.error?.message);
      throw new HttpError(500, "ANALYTICS_LOAD_FAILED", "Dashboard analytics could not be loaded.");
    }

    return sendData(response, {
      summary: {
        totalPosts: counts[0].count ?? 0,
        publishedPosts: counts[1].count ?? 0,
        scheduledPosts: counts[2].count ?? 0,
        draftPosts: counts[3].count ?? 0,
      },
    });
  } catch (error) {
    next(error);
  }
});
