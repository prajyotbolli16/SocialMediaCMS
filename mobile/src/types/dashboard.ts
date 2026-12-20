export type DashboardStats = {
  totalPosts: number;
  publishedPosts: number;
  scheduledPosts: number;
  draftPosts: number;
};

export type DashboardStatsResult = {
  stats: DashboardStats;
  source: "api" | "preview";
};

export type DashboardPost = {
  id: string;
  title: string;
  platform: "Instagram" | "LinkedIn" | "TikTok";
  date: string;
  time: string;
  status: "Scheduled" | "Ready";
};

export type DashboardActivity = {
  id: string;
  title: string;
  detail: string;
  time: string;
  kind: "published" | "draft" | "scheduled" | "ai";
};
