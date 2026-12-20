import type {
  DashboardActivity,
  DashboardPost,
  DashboardStats,
} from "../types/dashboard";

export const dashboardPreviewStats: DashboardStats = {
  totalPosts: 48,
  publishedPosts: 26,
  scheduledPosts: 8,
  draftPosts: 14,
};

export const dashboardPreviewPosts: DashboardPost[] = [
  {
    id: "post-1",
    title: "A little behind-the-scenes from our latest launch...",
    platform: "Instagram",
    date: "Today",
    time: "4:30 PM",
    status: "Scheduled",
  },
  {
    id: "post-2",
    title: "Three small ideas that made a big difference this week.",
    platform: "LinkedIn",
    date: "Tomorrow",
    time: "9:15 AM",
    status: "Ready",
  },
];

export const dashboardPreviewActivity: DashboardActivity[] = [
  {
    id: "activity-1",
    title: "Post published successfully",
    detail: "A fresh start for your Monday · Instagram",
    time: "12 min ago",
    kind: "published",
  },
  {
    id: "activity-2",
    title: "New draft created",
    detail: "Product launch teaser",
    time: "1 hr ago",
    kind: "draft",
  },
  {
    id: "activity-3",
    title: "Post scheduled successfully",
    detail: "Behind the scenes · LinkedIn",
    time: "3 hrs ago",
    kind: "scheduled",
  },
  {
    id: "activity-4",
    title: "AI caption generated",
    detail: "Your weekend inspiration post",
    time: "Yesterday",
    kind: "ai",
  },
];
