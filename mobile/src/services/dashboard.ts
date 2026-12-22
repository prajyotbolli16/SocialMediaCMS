import type { User } from "@supabase/supabase-js";

import { loadPosts } from "../features/create/services/create";
import type { DraftPost } from "../features/create/types";
import { apiRequest } from "./api";
import { getSupabaseClient } from "./supabase";
import type {
  DashboardActivity,
  DashboardData,
  DashboardPost,
  DashboardStats,
} from "../types/dashboard";

function getUserName(user: User) {
  for (const key of ["full_name", "name", "display_name"]) {
    const value = user.user_metadata[key];
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return user.email ?? "Creator";
}

function formatRelativeTime(value: string) {
  const timestamp = new Date(value).getTime();
  if (!Number.isFinite(timestamp)) return "Recently";
  const elapsedMinutes = Math.max(0, Math.floor((Date.now() - timestamp) / 60_000));
  if (elapsedMinutes < 1) return "Just now";
  if (elapsedMinutes < 60) return `${elapsedMinutes} min ago`;
  const elapsedHours = Math.floor(elapsedMinutes / 60);
  if (elapsedHours < 24) return `${elapsedHours} hr ago`;
  const elapsedDays = Math.floor(elapsedHours / 24);
  return elapsedDays === 1 ? "Yesterday" : `${elapsedDays} days ago`;
}

function platformLabel(post: DraftPost) {
  const platform = post.post_targets[0]?.social_accounts?.platform;
  if (platform === "instagram") return "Instagram";
  if (platform === "linkedin") return "LinkedIn";
  if (platform === "tiktok") return "TikTok";
  if (platform === "youtube") return "YouTube";
  return "No account";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function parseStats(payload: unknown): DashboardStats {
  const root = isRecord(payload) ? payload : null;
  const data = root && isRecord(root.data) ? root.data : null;
  const summary = data && isRecord(data.summary) ? data.summary : null;
  if (!summary) {
    throw new Error("Dashboard analytics returned an unexpected response.");
  }

  const readCount = (key: keyof DashboardStats) => {
    const count = summary[key];
    if (typeof count !== "number" || !Number.isInteger(count) || count < 0) {
      throw new Error(`Dashboard analytics returned an invalid ${key} value.`);
    }
    return count;
  };
  return {
    totalPosts: readCount("totalPosts"),
    publishedPosts: readCount("publishedPosts"),
    scheduledPosts: readCount("scheduledPosts"),
    draftPosts: readCount("draftPosts"),
  };
}

function getUpcomingPosts(posts: DraftPost[]): DashboardPost[] {
  return posts
    .filter((post) => post.status === "scheduled" && post.scheduled_at_utc)
    .sort(
      (left, right) =>
        new Date(left.scheduled_at_utc!).getTime() -
        new Date(right.scheduled_at_utc!).getTime(),
    )
    .slice(0, 3)
    .map((post) => {
      const scheduledAt = new Date(post.scheduled_at_utc!);
      return {
        id: post.id,
        title: post.caption.trim() || "Untitled post",
        platform: platformLabel(post),
        date: scheduledAt.toLocaleDateString(),
        time: scheduledAt.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }),
        status: "Scheduled" as const,
      };
    });
}

function getRecentActivity(posts: DraftPost[]): DashboardActivity[] {
  return [...posts]
    .sort((left, right) => new Date(right.updated_at).getTime() - new Date(left.updated_at).getTime())
    .slice(0, 4)
    .map((post) => {
      const status = post.status === "published" ? "published" : post.status;
      const title =
        status === "published"
          ? "Post published"
          : status === "scheduled"
            ? "Post scheduled"
            : status === "publishing"
              ? "Post is publishing"
              : status === "partial"
                ? "Post partially published"
                : status === "cancelled"
                  ? "Post cancelled"
            : status === "failed"
              ? "Post failed"
              : status === "draft"
                ? "Draft updated"
                : `Post ${status}`;
      const kind =
        status === "published"
          ? "published"
          : status === "scheduled"
            ? "scheduled"
            : status === "draft"
              ? "draft"
              : "failed";
      return {
        id: post.id,
        title,
        detail: `${post.caption.trim() || "Untitled post"} · ${platformLabel(post)}`,
        time: formatRelativeTime(post.updated_at),
        kind,
      };
    });
}

export async function loadDashboardData(): Promise<DashboardData> {
  const [posts, analytics, { data, error }] = await Promise.all([
    loadPosts(),
    apiRequest("/api/analytics/summary"),
    getSupabaseClient().auth.getUser(),
  ]);
  if (error) throw new Error(`Could not load your account details: ${error.message}`);
  if (!data.user) throw new Error("Sign in to view your dashboard.");

  const avatar = data.user.user_metadata.avatar_url ?? data.user.user_metadata.picture;
  return {
    userName: getUserName(data.user),
    avatarUrl: typeof avatar === "string" ? avatar : null,
    stats: parseStats(analytics),
    posts: getUpcomingPosts(posts),
    activity: getRecentActivity(posts),
  };
}
