import { ApiError, apiRequest } from "./api";
import { dashboardPreviewStats } from "../data/dashboardPreview";
import type { DashboardStats, DashboardStatsResult } from "../types/dashboard";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function readCount(record: Record<string, unknown>, key: string): number {
  const value = record[key];
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    throw new Error(`Dashboard response contains an invalid ${key} value.`);
  }
  return value;
}

function parseStats(payload: unknown): DashboardStats {
  const root = isRecord(payload) ? payload : null;
  const nested = root && isRecord(root.data) ? root.data : root;
  const stats =
    nested && isRecord(nested.summary) ? nested.summary : nested;

  if (!stats) {
    throw new Error("Dashboard response has an unexpected format.");
  }

  return {
    totalPosts: readCount(stats, "totalPosts"),
    publishedPosts: readCount(stats, "publishedPosts"),
    scheduledPosts: readCount(stats, "scheduledPosts"),
    draftPosts: readCount(stats, "draftPosts"),
  };
}

export async function loadDashboardStats(): Promise<DashboardStatsResult> {
  if (!process.env.EXPO_PUBLIC_API_URL?.trim()) {
    return { stats: dashboardPreviewStats, source: "preview" };
  }

  try {
    const payload = await apiRequest("/api/analytics/summary");
    return { stats: parseStats(payload), source: "api" };
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) {
      return { stats: dashboardPreviewStats, source: "preview" };
    }
    throw error;
  }
}
