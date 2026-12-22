export type DashboardStats = {
  totalPosts: number;
  publishedPosts: number;
  scheduledPosts: number;
  draftPosts: number;
};

export type DashboardData = {
  userName: string;
  avatarUrl: string | null;
  stats: DashboardStats;
  posts: DashboardPost[];
  activity: DashboardActivity[];
};

export type DashboardPost = {
  id: string;
  title: string;
  platform: "Instagram" | "LinkedIn" | "TikTok" | "YouTube" | "No account";
  date: string;
  time: string;
  status: "Scheduled" | "Ready";
};

export type DashboardActivity = {
  id: string;
  title: string;
  detail: string;
  time: string;
  kind: "published" | "draft" | "scheduled" | "failed" | "ai";
};
