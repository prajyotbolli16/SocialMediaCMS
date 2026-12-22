import { useRouter } from "expo-router";
import {
  ArrowRight,
  Bell,
  BriefcaseBusiness,
  Camera,
  CalendarDays,
  ChartNoAxesColumn,
  Check,
  ChevronRight,
  Clock3,
  FileText,
  House,
  PenLine,
  Plus,
  Search,
  Sparkles,
  TriangleAlert,
  Video,
  WandSparkles,
} from "lucide-react-native";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Animated,
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { dashboardTheme as palette, dashboardSpacing } from "../../constants/dashboardTheme";
import { loadDashboardData } from "../../services/dashboard";
import type {
  DashboardActivity,
  DashboardData,
  DashboardPost,
  DashboardStats,
} from "../../types/dashboard";

type IconComponent = typeof Plus;

const actions: {
  title: string;
  description: string;
  icon: IconComponent;
  route: string;
  dark?: boolean;
}[] = [
  {
    title: "Create Post",
    description: "Bring your next idea to life.",
    icon: PenLine,
    route: "create",
    dark: true,
  },
  {
    title: "AI Caption Generator",
    description: "Find the words that connect.",
    icon: WandSparkles,
    route: "ai-caption",
  },
  {
    title: "Schedule Post",
    description: "Plan what's coming next.",
    icon: CalendarDays,
    route: "schedule",
  },
];

const statisticCards: {
  label: string;
  key: keyof DashboardStats;
  icon: IconComponent;
}[] = [
  { label: "Total Posts", key: "totalPosts", icon: FileText },
  { label: "Published Posts", key: "publishedPosts", icon: Check },
  { label: "Scheduled Posts", key: "scheduledPosts", icon: Clock3 },
  { label: "Draft Posts", key: "draftPosts", icon: PenLine },
];

function getInitials(name: string): string {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0] ?? "")
    .join("")
    .toUpperCase();
}

function PlatformMark({ platform }: { platform: DashboardPost["platform"] }) {
  const Icon =
    platform === "Instagram"
      ? Camera
      : platform === "TikTok"
        ? Sparkles
        : platform === "YouTube"
          ? Video
        : BriefcaseBusiness;
  return (
    <View style={styles.platformMark}>
      <Icon color={palette.charcoal} size={16} />
    </View>
  );
}

function SectionTitle({
  title,
  action,
  onPress,
}: {
  title: string;
  action?: string;
  onPress?: () => void;
}) {
  return (
    <View style={styles.sectionTitleRow}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {action ? (
        <Pressable
          accessibilityRole="button"
          onPress={onPress}
          style={styles.sectionAction}
        >
          <Text style={styles.sectionActionText}>{action}</Text>
          <ChevronRight color={palette.secondaryText} size={15} />
        </Pressable>
      ) : null}
    </View>
  );
}

function QuickActionCard({
  title,
  description,
  icon: Icon,
  dark,
  onPress,
}: {
  title: string;
  description: string;
  icon: IconComponent;
  dark?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [
        styles.actionCard,
        dark ? styles.actionCardDark : styles.actionCardLight,
        pressed && styles.pressed,
      ]}
    >
      <View style={[styles.actionIcon, dark && styles.actionIconDark]}>
        <Icon color={dark ? palette.charcoal : palette.text} size={19} />
      </View>
      <Text style={[styles.actionTitle, dark && styles.actionTitleDark]}>
        {title}
      </Text>
      <Text
        style={[styles.actionDescription, dark && styles.actionDescriptionDark]}
      >
        {description}
      </Text>
      <View style={[styles.actionArrow, dark && styles.actionArrowDark]}>
        <ArrowRight color={palette.charcoal} size={16} />
      </View>
    </Pressable>
  );
}

function StatCard({
  label,
  value,
  icon: Icon,
}: {
  label: string;
  value: number;
  icon: IconComponent;
}) {
  return (
    <View style={styles.statCard}>
      <View style={styles.statIcon}>
        <Icon color={palette.charcoal} size={17} />
      </View>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

function PostCard({ post }: { post: DashboardPost }) {
  return (
    <View style={styles.postCard}>
      <View style={styles.postTimeline}>
        <View style={styles.timelineDot} />
        <View style={styles.timelineLine} />
      </View>
      <View style={styles.postContent}>
        <View style={styles.postTopLine}>
          <View style={styles.postPlatform}>
            <PlatformMark platform={post.platform} />
            <Text style={styles.platformName}>{post.platform}</Text>
          </View>
          <View style={styles.statusPill}>
            <View style={styles.statusDot} />
            <Text style={styles.statusText}>{post.status}</Text>
          </View>
        </View>
        <Text numberOfLines={2} style={styles.postTitle}>
          {post.title}
        </Text>
        <View style={styles.postMeta}>
          <Text style={styles.postMetaText}>{post.date}</Text>
          <View style={styles.metaSeparator} />
          <Text style={styles.postMetaText}>{post.time}</Text>
        </View>
      </View>
    </View>
  );
}

function ActivityIcon({ kind }: { kind: DashboardActivity["kind"] }) {
  const Icon =
    kind === "published"
      ? Check
      : kind === "draft"
        ? FileText
        : kind === "scheduled"
          ? CalendarDays
          : kind === "failed"
            ? TriangleAlert
            : Sparkles;
  return (
    <View style={styles.activityIcon}>
      <Icon color={palette.charcoal} size={16} />
    </View>
  );
}

function ActivityRow({ activity }: { activity: DashboardActivity }) {
  return (
    <View style={styles.activityRow}>
      <ActivityIcon kind={activity.kind} />
      <View style={styles.activityCopy}>
        <Text style={styles.activityTitle}>{activity.title}</Text>
        <Text numberOfLines={1} style={styles.activityDetail}>
          {activity.detail}
        </Text>
      </View>
      <Text style={styles.activityTime}>{activity.time}</Text>
    </View>
  );
}

function BottomNavigation({
  onNavigate,
  userName,
}: {
  onNavigate: (destination: string) => void;
  userName: string;
}) {
  return (
    <SafeAreaView edges={["bottom"]} style={styles.bottomSafeArea}>
      <View style={styles.bottomBar}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Home"
          onPress={() => onNavigate("dashboard")}
          style={styles.navItem}
        >
          <House color={palette.charcoal} size={19} strokeWidth={2.5} />
          <Text style={styles.navLabelActive}>Home</Text>
          <View style={styles.activeDot} />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Posts"
          onPress={() => onNavigate("posts")}
          style={styles.navItem}
        >
          <FileText color={palette.muted} size={19} />
          <Text style={styles.navLabel}>Posts</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Create post"
          onPress={() => onNavigate("create")}
          style={styles.createNavItem}
        >
          <View style={styles.createNavButton}>
            <Plus color={palette.surface} size={23} />
          </View>
          <Text style={styles.navLabel}>Create</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Analytics"
          onPress={() => onNavigate("analytics")}
          style={styles.navItem}
        >
          <ChartNoAxesColumn color={palette.muted} size={19} />
          <Text style={styles.navLabel}>Analytics</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Profile"
          onPress={() => onNavigate("profile")}
          style={styles.navItem}
        >
          <View style={styles.navAvatar}>
            <Text style={styles.navAvatarText}>{getInitials(userName)}</Text>
          </View>
          <Text style={styles.navLabel}>Profile</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

export default function DashboardScreen() {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const [query, setQuery] = useState("");
  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const fadeIn = useRef(new Animated.Value(0)).current;

  const load = useCallback(async () => {
    setErrorMessage(null);
    try {
      setDashboard(await loadDashboardData());
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : "Could not load dashboard.",
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void load();
    Animated.timing(fadeIn, {
      toValue: 1,
      duration: 420,
      useNativeDriver: true,
    }).start();
  }, [fadeIn, load]);

  const filteredPosts = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    const posts = dashboard?.posts ?? [];
    if (!normalizedQuery) return posts;
    return posts.filter((post) =>
      `${post.title} ${post.platform} ${post.status}`
        .toLowerCase()
        .includes(normalizedQuery),
    );
  }, [dashboard?.posts, query]);

  const filteredActivity = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    const activityItems = dashboard?.activity ?? [];
    if (!normalizedQuery) return activityItems;
    return activityItems.filter((activity) =>
      `${activity.title} ${activity.detail}`
        .toLowerCase()
        .includes(normalizedQuery),
    );
  }, [dashboard?.activity, query]);

  const navigate = (destination: string) => {
    if (destination === "dashboard") {
      router.replace("/dashboard");
      return;
    }
    if (destination === "create") {
      router.push("/create");
      return;
    }
    if (destination === "posts") {
      router.push("/posts");
      return;
    }
    if (destination === "profile") {
      router.push("/profile");
      return;
    }
    if (destination === "notifications") {
      router.push("/notifications");
      return;
    }
    router.push({ pathname: "/[destination]", params: { destination } });
  };

  const onRefresh = () => {
    setRefreshing(true);
    void load();
  };

  const compact = width < 360;
  const userName = dashboard?.userName ?? "Creator";
  const firstName = userName.split(/\s+/)[0] || userName;
  const avatarUrl = dashboard?.avatarUrl;

  return (
    <SafeAreaView style={styles.safeArea} edges={["top", "left", "right"]}>
      <Animated.View style={[styles.screen, { opacity: fadeIn }]}>
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={palette.charcoal}
            />
          }
        >
          <View style={styles.header}>
            <View style={styles.headerText}>
              <Text style={styles.greeting}>Hey, {firstName}!</Text>
              <Text style={[styles.headline, compact && styles.headlineCompact]}>
                Manage your social{"\n"}media smarter.
              </Text>
            </View>
            <View style={styles.headerActions}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Notifications"
                onPress={() => navigate("notifications")}
                style={styles.notificationButton}
              >
                <Bell color={palette.text} size={19} />
                {dashboard?.activity.length ? <View style={styles.notificationDot} /> : null}
              </Pressable>
              <View style={styles.avatar}>
                {avatarUrl ? (
                  <Image source={{ uri: avatarUrl }} style={styles.avatarImage} />
                ) : (
                  <Text style={styles.avatarText}>{getInitials(userName)}</Text>
                )}
              </View>
            </View>
          </View>

          <View style={styles.searchBar}>
            <Search color={palette.secondaryText} size={19} />
            <TextInput
              accessibilityLabel="Search your posts and drafts"
              onChangeText={setQuery}
              placeholder="Search your posts, drafts..."
              placeholderTextColor={palette.muted}
              returnKeyType="search"
              style={styles.searchInput}
              value={query}
            />
            {query ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Clear search"
                onPress={() => setQuery("")}
                hitSlop={8}
              >
                <Text style={styles.clearSearch}>Clear</Text>
              </Pressable>
            ) : null}
          </View>

          <View style={styles.section}>
            <SectionTitle title="Quick actions" />
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.actionList}
            >
              {actions.map((action) => (
                <QuickActionCard
                  key={action.route}
                  title={action.title}
                  description={action.description}
                  icon={action.icon}
                  dark={action.dark}
                  onPress={() => navigate(action.route)}
                />
              ))}
            </ScrollView>
          </View>

          <View style={styles.section}>
            <SectionTitle title="Post analytics" />
            {loading ? (
              <View style={styles.stateCard}>
                <ActivityIndicator color={palette.charcoal} />
                <Text style={styles.stateText}>Loading your overview...</Text>
              </View>
            ) : errorMessage ? (
              <View style={styles.stateCard}>
                <Text style={styles.errorTitle}>We couldn’t load your stats</Text>
                <Text style={styles.stateText}>{errorMessage}</Text>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    setLoading(true);
                    void load();
                  }}
                  style={styles.retryButton}
                >
                  <Text style={styles.retryText}>Try again</Text>
                </Pressable>
              </View>
            ) : dashboard ? (
              <>
                <View style={styles.sourceRow}>
                  <Text style={styles.sourceLabel}>Your account overview</Text>
                </View>
                <View style={styles.statsGrid}>
                  {statisticCards.map((card) => (
                    <StatCard
                      key={card.key}
                      label={card.label}
                      value={dashboard.stats[card.key]}
                      icon={card.icon}
                    />
                  ))}
                </View>
              </>
            ) : null}
          </View>

          <View style={styles.section}>
            <SectionTitle
              title="Upcoming Posts"
              action="View all"
              onPress={() => navigate("posts")}
            />
            {filteredPosts.length ? (
              <View>
                {filteredPosts.map((post) => (
                  <PostCard key={post.id} post={post} />
                ))}
              </View>
            ) : (
              <Text style={styles.emptyText}>
                {query ? `No upcoming posts match “${query}”.` : "You have no upcoming scheduled posts."}
              </Text>
            )}
          </View>

          <View style={[styles.section, styles.activitySection]}>
            <SectionTitle title="Recent Activity" />
            {filteredActivity.length ? (
              <View style={styles.activityCard}>
                {filteredActivity.map((activity, index) => (
                  <View key={activity.id}>
                    <ActivityRow activity={activity} />
                    {index < filteredActivity.length - 1 ? (
                      <View style={styles.activitySeparator} />
                    ) : null}
                  </View>
                ))}
              </View>
            ) : (
              <Text style={styles.emptyText}>
                {query ? `No recent activity matches “${query}”.` : "Your recent post activity will appear here."}
              </Text>
            )}
          </View>

          <View style={styles.bottomSpace} />
        </ScrollView>
        <BottomNavigation onNavigate={navigate} userName={userName} />
      </Animated.View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: palette.background },
  screen: { flex: 1 },
  scrollContent: { paddingTop: 15, paddingBottom: 10 },
  header: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    paddingHorizontal: dashboardSpacing.page,
  },
  headerText: { flex: 1, paddingRight: 10 },
  greeting: { color: palette.secondaryText, fontSize: 14, fontWeight: "500" },
  headline: {
    marginTop: 8,
    color: palette.text,
    fontSize: 26,
    lineHeight: 31,
    fontWeight: "700",
    letterSpacing: -0.65,
  },
  headlineCompact: { fontSize: 23, lineHeight: 28 },
  headerActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginTop: 4,
  },
  notificationButton: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: palette.surface,
    justifyContent: "center",
    alignItems: "center",
    position: "relative",
  },
  notificationDot: {
    position: "absolute",
    right: 10,
    top: 9,
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: palette.charcoal,
    borderWidth: 1,
    borderColor: palette.surface,
  },
  avatar: {
    width: 43,
    height: 43,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#DCE1E8",
    overflow: "hidden",
  },
  avatarImage: { width: "100%", height: "100%" },
  avatarText: { color: palette.charcoal, fontSize: 13, fontWeight: "700" },
  searchBar: {
    height: 52,
    marginTop: 21,
    marginHorizontal: dashboardSpacing.page,
    paddingHorizontal: 15,
    borderRadius: 17,
    backgroundColor: palette.surface,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderWidth: 1,
    borderColor: "#F0F0F1",
  },
  searchInput: {
    flex: 1,
    color: palette.text,
    fontSize: 13,
    paddingVertical: 0,
  },
  clearSearch: { color: palette.secondaryText, fontSize: 12, fontWeight: "600" },
  section: { marginTop: dashboardSpacing.section },
  sectionTitleRow: {
    minHeight: 25,
    paddingHorizontal: dashboardSpacing.page,
    marginBottom: 13,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  sectionTitle: {
    color: palette.text,
    fontSize: 18,
    lineHeight: 23,
    fontWeight: "700",
    letterSpacing: -0.25,
  },
  sectionAction: { flexDirection: "row", alignItems: "center", gap: 1 },
  sectionActionText: {
    color: palette.secondaryText,
    fontSize: 12,
    fontWeight: "500",
  },
  actionList: {
    paddingHorizontal: dashboardSpacing.page,
    gap: 12,
    paddingBottom: 2,
  },
  actionCard: {
    width: 188,
    height: 174,
    padding: 16,
    borderRadius: 24,
    justifyContent: "flex-start",
  },
  actionCardDark: { backgroundColor: palette.charcoal },
  actionCardLight: { backgroundColor: palette.surface },
  actionIcon: {
    width: 37,
    height: 37,
    borderRadius: 19,
    backgroundColor: palette.soft,
    alignItems: "center",
    justifyContent: "center",
  },
  actionIconDark: { backgroundColor: palette.surface },
  actionTitle: {
    marginTop: 14,
    color: palette.text,
    fontSize: 15,
    fontWeight: "700",
  },
  actionTitleDark: { color: palette.surface },
  actionDescription: {
    marginTop: 6,
    color: palette.secondaryText,
    fontSize: 12,
    lineHeight: 17,
    maxWidth: 142,
  },
  actionDescriptionDark: { color: "#C3C3C7" },
  actionArrow: {
    width: 31,
    height: 31,
    borderRadius: 16,
    backgroundColor: palette.soft,
    alignItems: "center",
    justifyContent: "center",
    position: "absolute",
    right: 14,
    bottom: 13,
  },
  actionArrowDark: { backgroundColor: palette.surface },
  pressed: { opacity: 0.82, transform: [{ scale: 0.985 }] },
  sourceRow: {
    paddingHorizontal: dashboardSpacing.page,
    marginTop: -7,
    marginBottom: 10,
  },
  sourceLabel: { color: palette.secondaryText, fontSize: 11 },
  statsGrid: {
    paddingHorizontal: dashboardSpacing.page,
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 11,
  },
  statCard: {
    width: "48%",
    minHeight: 114,
    padding: 14,
    borderRadius: 19,
    backgroundColor: palette.surface,
    borderWidth: 1,
    borderColor: "#F0F0F1",
  },
  statIcon: {
    width: 31,
    height: 31,
    borderRadius: 11,
    backgroundColor: palette.soft,
    alignItems: "center",
    justifyContent: "center",
  },
  statValue: {
    marginTop: 9,
    color: palette.text,
    fontSize: 23,
    fontWeight: "700",
    letterSpacing: -0.4,
  },
  statLabel: { marginTop: 2, color: palette.secondaryText, fontSize: 11 },
  stateCard: {
    marginHorizontal: dashboardSpacing.page,
    padding: 19,
    minHeight: 106,
    borderRadius: 19,
    backgroundColor: palette.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  stateText: {
    marginTop: 9,
    color: palette.secondaryText,
    fontSize: 12,
    textAlign: "center",
    lineHeight: 18,
  },
  errorTitle: { color: palette.text, fontSize: 14, fontWeight: "700" },
  retryButton: {
    marginTop: 11,
    paddingHorizontal: 15,
    paddingVertical: 8,
    borderRadius: 14,
    backgroundColor: palette.charcoal,
  },
  retryText: { color: palette.surface, fontSize: 12, fontWeight: "600" },
  previewLabel: {
    marginTop: -6,
    marginBottom: 8,
    paddingHorizontal: dashboardSpacing.page,
  },
  previewLabelText: {
    color: palette.muted,
    fontSize: 9,
    fontWeight: "700",
    letterSpacing: 1.2,
  },
  postCard: {
    flexDirection: "row",
    minHeight: 111,
    paddingRight: dashboardSpacing.page,
  },
  postTimeline: { width: 47, alignItems: "center", paddingTop: 18 },
  timelineDot: {
    width: 11,
    height: 11,
    borderRadius: 6,
    backgroundColor: palette.charcoal,
    borderWidth: 3,
    borderColor: "#D9D9DC",
    zIndex: 1,
  },
  timelineLine: {
    position: "absolute",
    top: 29,
    bottom: 0,
    width: 1,
    backgroundColor: "#D9D9DC",
  },
  postContent: {
    flex: 1,
    paddingHorizontal: 14,
    paddingVertical: 13,
    marginBottom: 8,
    borderRadius: 19,
    backgroundColor: palette.surface,
    borderWidth: 1,
    borderColor: "#F0F0F1",
  },
  postTopLine: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  postPlatform: { flexDirection: "row", alignItems: "center", gap: 7 },
  platformMark: {
    width: 25,
    height: 25,
    borderRadius: 9,
    backgroundColor: palette.soft,
    alignItems: "center",
    justifyContent: "center",
  },
  platformName: { color: palette.text, fontSize: 11, fontWeight: "600" },
  statusPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: palette.successSoft,
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  statusDot: {
    width: 5,
    height: 5,
    borderRadius: 3,
    backgroundColor: palette.success,
  },
  statusText: { color: palette.success, fontSize: 9, fontWeight: "600" },
  postTitle: {
    marginTop: 9,
    color: palette.text,
    fontSize: 12,
    lineHeight: 17,
    fontWeight: "600",
  },
  postMeta: { flexDirection: "row", alignItems: "center", gap: 7, marginTop: 7 },
  postMetaText: { color: palette.secondaryText, fontSize: 10 },
  metaSeparator: {
    width: 3,
    height: 3,
    borderRadius: 2,
    backgroundColor: palette.muted,
  },
  emptyText: {
    marginHorizontal: dashboardSpacing.page,
    paddingVertical: 23,
    color: palette.secondaryText,
    fontSize: 13,
    textAlign: "center",
    borderRadius: 17,
    backgroundColor: palette.surface,
  },
  activitySection: { marginTop: 25 },
  activityCard: {
    marginHorizontal: dashboardSpacing.page,
    paddingHorizontal: 13,
    borderRadius: 20,
    backgroundColor: palette.surface,
    borderWidth: 1,
    borderColor: "#F0F0F1",
  },
  activityRow: {
    minHeight: 67,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  activityIcon: {
    width: 32,
    height: 32,
    borderRadius: 11,
    backgroundColor: palette.soft,
    alignItems: "center",
    justifyContent: "center",
  },
  activityCopy: { flex: 1, minWidth: 0 },
  activityTitle: { color: palette.text, fontSize: 11, fontWeight: "600" },
  activityDetail: { marginTop: 4, color: palette.secondaryText, fontSize: 10 },
  activityTime: { color: palette.muted, fontSize: 9 },
  activitySeparator: {
    height: 1,
    marginLeft: 42,
    backgroundColor: palette.border,
  },
  bottomSpace: { height: 20 },
  bottomSafeArea: {
    backgroundColor: "#FFFFFF",
    borderTopWidth: 1,
    borderTopColor: palette.border,
  },
  bottomBar: {
    minHeight: 63,
    paddingHorizontal: 20,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  navItem: {
    flex: 1,
    minWidth: 0,
    height: 62,
    alignItems: "center",
    justifyContent: "center",
    position: "relative",
    gap: 3,
  },
  navLabel: { color: palette.muted, fontSize: 9, fontWeight: "500" },
  navLabelActive: { color: palette.charcoal, fontSize: 9, fontWeight: "700" },
  activeDot: {
    position: "absolute",
    bottom: 5,
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: palette.charcoal,
  },
  createNavItem: {
    flex: 1,
    minWidth: 0,
    height: 62,
    alignItems: "center",
    justifyContent: "center",
    gap: 2,
  },
  createNavButton: {
    width: 46,
    height: 46,
    marginHorizontal: 5,
    borderRadius: 23,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: palette.charcoal,
    borderWidth: 4,
    borderColor: "#E3E5E8",
  },
  navAvatar: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: palette.soft,
  },
  navAvatarText: { color: palette.charcoal, fontSize: 8, fontWeight: "700" },
});
