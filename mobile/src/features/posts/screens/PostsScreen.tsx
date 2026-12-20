import { useFocusEffect, useRouter } from "expo-router";
import { ArrowLeft, CalendarDays, ChevronRight, Clock3, FileText, Plus } from "lucide-react-native";
import { useCallback, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { dashboardSpacing, dashboardTheme as palette } from "../../../constants/dashboardTheme";
import { loadPosts } from "../../create/services/create";
import type { DraftPost } from "../../create/types";

type PostFilter = "draft" | "scheduled";

function getPostTitle(post: DraftPost) {
  return post.caption.trim() || "Untitled post";
}

function getPlatforms(post: DraftPost) {
  return [
    ...new Set(
      post.post_targets
        .map((target) => target.social_accounts?.platform)
        .filter((platform): platform is NonNullable<typeof platform> => Boolean(platform)),
    ),
  ];
}

function formatSchedule(value: string | null) {
  if (!value) return "Scheduled time unavailable";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Scheduled time unavailable" : date.toLocaleString();
}

export default function PostsScreen() {
  const router = useRouter();
  const [posts, setPosts] = useState<DraftPost[]>([]);
  const [filter, setFilter] = useState<PostFilter>("draft");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const mountedRef = useRef(true);
  const requestIdRef = useRef(0);

  const load = useCallback(async (refresh = false) => {
    const requestId = ++requestIdRef.current;
    if (refresh) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      const result = await loadPosts();
      if (mountedRef.current && requestId === requestIdRef.current) setPosts(result);
    } catch (loadError) {
      if (mountedRef.current && requestId === requestIdRef.current) {
        setError(loadError instanceof Error ? loadError.message : "Posts could not be loaded.");
      }
    } finally {
      if (mountedRef.current && requestId === requestIdRef.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      mountedRef.current = true;
      void load();
      return () => {
        mountedRef.current = false;
        requestIdRef.current += 1;
      };
    }, [load]),
  );

  const visiblePosts = useMemo(
    () => posts.filter((post) => post.status === filter),
    [filter, posts],
  );
  const draftCount = posts.filter((post) => post.status === "draft").length;
  const scheduledCount = posts.filter((post) => post.status === "scheduled").length;

  const openDraft = (post: DraftPost) => {
    router.push({ pathname: "/create", params: { postId: post.id } });
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={["top", "left", "right"]}>
      <View style={styles.header}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Go back"
          onPress={() => router.back()}
          style={styles.iconButton}
        >
          <ArrowLeft color={palette.text} size={19} />
        </Pressable>
        <View style={styles.headerCopy}>
          <Text style={styles.title}>Posts</Text>
          <Text style={styles.subtitle}>Drafts and scheduled content</Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Create a post"
          onPress={() => router.push("/create")}
          style={styles.iconButton}
        >
          <Plus color={palette.text} size={20} />
        </Pressable>
      </View>

      <View style={styles.filters}>
        {([
          ["draft", "Drafts", draftCount, FileText],
          ["scheduled", "Scheduled", scheduledCount, CalendarDays],
        ] as const).map(([key, label, count, Icon]) => (
          <Pressable
            key={key}
            accessibilityRole="tab"
            accessibilityState={{ selected: filter === key }}
            onPress={() => setFilter(key)}
            style={[styles.filterButton, filter === key && styles.filterButtonActive]}
          >
            <Icon color={filter === key ? palette.surface : palette.secondaryText} size={16} />
            <Text style={[styles.filterLabel, filter === key && styles.filterLabelActive]}>
              {label}
            </Text>
            <Text style={[styles.filterCount, filter === key && styles.filterLabelActive]}>
              {count}
            </Text>
          </Pressable>
        ))}
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void load(true)}
            tintColor={palette.charcoal}
          />
        }
        showsVerticalScrollIndicator={false}
      >
        {loading ? (
          <View style={styles.stateCard}>
            <ActivityIndicator color={palette.charcoal} />
            <Text style={styles.stateText}>Loading posts…</Text>
          </View>
        ) : error ? (
          <View style={styles.stateCard}>
            <Text style={styles.stateTitle}>Posts could not be loaded</Text>
            <Text style={styles.stateText}>{error}</Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => void load()}
              style={styles.retryButton}
            >
              <Text style={styles.retryText}>Try again</Text>
            </Pressable>
          </View>
        ) : visiblePosts.length ? (
          visiblePosts.map((post) => {
            const isDraft = post.status === "draft";
            const platforms = getPlatforms(post);
            return (
              <Pressable
                key={post.id}
                accessibilityRole={isDraft ? "button" : undefined}
                accessibilityLabel={
                  isDraft ? `Edit draft ${getPostTitle(post)}` : `Scheduled post ${getPostTitle(post)}`
                }
                disabled={!isDraft}
                onPress={() => openDraft(post)}
                style={styles.postCard}
              >
                <View style={styles.cardTop}>
                  <View style={[styles.statusIcon, isDraft ? styles.draftIcon : styles.scheduledIcon]}>
                    {isDraft ? (
                      <FileText color={palette.charcoal} size={17} />
                    ) : (
                      <Clock3 color={palette.charcoal} size={17} />
                    )}
                  </View>
                  <View style={styles.cardCopy}>
                    <Text numberOfLines={2} style={styles.postTitle}>
                      {getPostTitle(post)}
                    </Text>
                    <Text style={styles.postStatus}>{isDraft ? "Draft" : "Scheduled"}</Text>
                  </View>
                  {isDraft ? <ChevronRight color={palette.muted} size={18} /> : null}
                </View>
                {post.hashtags.length ? (
                  <Text numberOfLines={2} style={styles.hashtags}>
                    {post.hashtags.join(" ")}
                  </Text>
                ) : null}
                {post.status === "scheduled" ? (
                  <Text style={styles.scheduleText}>
                    {formatSchedule(post.scheduled_at_utc)}
                  </Text>
                ) : null}
                {platforms.length ? (
                  <Text style={styles.platforms}>{platforms.join(" · ")}</Text>
                ) : null}
              </Pressable>
            );
          })
        ) : (
          <View style={styles.emptyCard}>
            <View style={styles.emptyIcon}>
              {filter === "draft" ? (
                <FileText color={palette.charcoal} size={22} />
              ) : (
                <CalendarDays color={palette.charcoal} size={22} />
              )}
            </View>
            <Text style={styles.emptyTitle}>
              {filter === "draft" ? "No drafts yet" : "No scheduled posts"}
            </Text>
            <Text style={styles.stateText}>
              {filter === "draft"
                ? "Save a post manually to find it here."
                : "Posts you schedule will appear here."}
            </Text>
            {filter === "draft" ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => router.push("/create")}
                style={styles.createButton}
              >
                <Plus color={palette.surface} size={17} />
                <Text style={styles.createButtonText}>Create post</Text>
              </Pressable>
            ) : null}
          </View>
        )}
        {filter === "scheduled" && visiblePosts.length ? (
          <Text style={styles.deliveryNote}>
            Scheduled times are saved in UTC. Automatic delivery still requires a publishing worker.
          </Text>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: palette.background },
  header: {
    minHeight: 68,
    paddingHorizontal: dashboardSpacing.page,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    borderBottomWidth: 1,
    borderBottomColor: palette.border,
  },
  iconButton: {
    width: 40,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 20,
    backgroundColor: palette.surface,
  },
  headerCopy: { flex: 1 },
  title: { color: palette.text, fontSize: 19, fontWeight: "700" },
  subtitle: { marginTop: 3, color: palette.secondaryText, fontSize: 11 },
  filters: {
    flexDirection: "row",
    gap: 10,
    paddingHorizontal: dashboardSpacing.page,
    paddingTop: 16,
  },
  filterButton: {
    minHeight: 42,
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
    borderRadius: 14,
    backgroundColor: palette.surface,
  },
  filterButtonActive: { backgroundColor: palette.charcoal },
  filterLabel: { color: palette.secondaryText, fontSize: 12, fontWeight: "600" },
  filterLabelActive: { color: palette.surface },
  filterCount: { color: palette.secondaryText, fontSize: 11 },
  content: {
    flexGrow: 1,
    gap: 12,
    paddingHorizontal: dashboardSpacing.page,
    paddingTop: 17,
    paddingBottom: 36,
  },
  postCard: {
    padding: 15,
    gap: 11,
    borderWidth: 1,
    borderColor: palette.border,
    borderRadius: 18,
    backgroundColor: palette.surface,
  },
  cardTop: { flexDirection: "row", alignItems: "center", gap: 11 },
  statusIcon: {
    width: 38,
    height: 38,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 13,
  },
  draftIcon: { backgroundColor: "#ECECEF" },
  scheduledIcon: { backgroundColor: palette.successSoft },
  cardCopy: { flex: 1, gap: 4 },
  postTitle: { color: palette.text, fontSize: 13, fontWeight: "700", lineHeight: 18 },
  postStatus: { color: palette.secondaryText, fontSize: 10, textTransform: "capitalize" },
  hashtags: { color: palette.secondaryText, fontSize: 11, lineHeight: 16 },
  scheduleText: { color: palette.text, fontSize: 11, fontWeight: "600" },
  platforms: { color: palette.secondaryText, fontSize: 10, textTransform: "capitalize" },
  stateCard: {
    alignItems: "center",
    gap: 10,
    padding: 24,
    borderRadius: 18,
    backgroundColor: palette.surface,
  },
  stateTitle: { color: palette.text, fontSize: 15, fontWeight: "700" },
  stateText: { color: palette.secondaryText, fontSize: 12, lineHeight: 18, textAlign: "center" },
  retryButton: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 14,
    backgroundColor: palette.charcoal,
  },
  retryText: { color: palette.surface, fontSize: 12, fontWeight: "600" },
  emptyCard: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    padding: 24,
    borderRadius: 18,
    backgroundColor: palette.surface,
  },
  emptyIcon: {
    width: 54,
    height: 54,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 18,
    backgroundColor: "#ECECEF",
  },
  emptyTitle: { color: palette.text, fontSize: 16, fontWeight: "700" },
  createButton: {
    minHeight: 42,
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    marginTop: 4,
    paddingHorizontal: 16,
    borderRadius: 14,
    backgroundColor: palette.charcoal,
  },
  createButtonText: { color: palette.surface, fontSize: 12, fontWeight: "600" },
  deliveryNote: {
    paddingHorizontal: 3,
    color: palette.secondaryText,
    fontSize: 11,
    lineHeight: 16,
  },
});
