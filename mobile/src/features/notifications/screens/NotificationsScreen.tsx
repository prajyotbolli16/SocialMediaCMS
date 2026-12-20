import { useFocusEffect, useRouter } from "expo-router";
import { ArrowLeft, Bell, CalendarDays, Check, FileText, TriangleAlert } from "lucide-react-native";
import { useCallback, useRef, useState } from "react";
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

function getNotification(post: DraftPost) {
  const copy =
    post.status === "failed"
      ? { title: "Post needs attention", detail: "This post could not be published.", icon: TriangleAlert }
      : post.status === "published"
        ? { title: "Post published", detail: "Your post was published successfully.", icon: Check }
        : post.status === "scheduled"
          ? { title: "Post scheduled", detail: "Your scheduled post is ready.", icon: CalendarDays }
          : post.status === "draft"
            ? { title: "Draft updated", detail: "Your draft is saved and ready to edit.", icon: FileText }
            : post.status === "publishing"
              ? { title: "Post is publishing", detail: "Your post is being sent to its accounts.", icon: Bell }
              : post.status === "partial"
                ? { title: "Post partially published", detail: "Some selected accounts need attention.", icon: TriangleAlert }
                : { title: "Post cancelled", detail: "This scheduled post was cancelled.", icon: CalendarDays };

  return {
    ...copy,
    id: post.id,
    caption: post.caption.trim() || "Untitled post",
    updatedAt: new Date(post.updated_at),
  };
}

function formatTime(date: Date) {
  if (Number.isNaN(date.getTime())) return "Recently";
  return date.toLocaleString();
}

export default function NotificationsScreen() {
  const router = useRouter();
  const [posts, setPosts] = useState<DraftPost[]>([]);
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
        setError(loadError instanceof Error ? loadError.message : "Notifications could not be loaded.");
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

  const notifications = [...posts]
    .sort((left, right) => new Date(right.updated_at).getTime() - new Date(left.updated_at).getTime())
    .map(getNotification);

  return (
    <SafeAreaView style={styles.safeArea} edges={["top", "left", "right"]}>
      <View style={styles.header}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Go back"
          onPress={() => router.back()}
          style={styles.backButton}
        >
          <ArrowLeft color={palette.text} size={19} />
        </Pressable>
        <View style={styles.headerCopy}>
          <Text style={styles.title}>Notifications</Text>
          <Text style={styles.subtitle}>Updates about your posts</Text>
        </View>
        <Bell color={palette.text} size={20} />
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
      >
        {loading ? (
          <View style={styles.stateCard}>
            <ActivityIndicator color={palette.charcoal} />
            <Text style={styles.bodyText}>Loading notifications…</Text>
          </View>
        ) : error ? (
          <View style={styles.stateCard}>
            <Text style={styles.stateTitle}>Notifications unavailable</Text>
            <Text style={styles.bodyText}>{error}</Text>
            <Pressable accessibilityRole="button" onPress={() => void load()} style={styles.retryButton}>
              <Text style={styles.retryText}>Try again</Text>
            </Pressable>
          </View>
        ) : notifications.length === 0 ? (
          <View style={styles.stateCard}>
            <View style={styles.emptyIcon}>
              <Bell color={palette.charcoal} size={22} />
            </View>
            <Text style={styles.stateTitle}>No notifications yet</Text>
            <Text style={styles.bodyText}>
              Updates about drafts, scheduled posts, and publishing will appear here.
            </Text>
          </View>
        ) : (
          notifications.map(({ id, title, detail, icon: Icon, caption, updatedAt }) => (
            <View key={id} style={styles.notificationCard}>
              <View style={styles.notificationIcon}>
                <Icon color={palette.charcoal} size={17} />
              </View>
              <View style={styles.notificationCopy}>
                <Text style={styles.notificationTitle}>{title}</Text>
                <Text style={styles.bodyText}>{detail}</Text>
                <Text numberOfLines={2} style={styles.caption}>{caption}</Text>
                <Text style={styles.time}>{formatTime(updatedAt)}</Text>
              </View>
            </View>
          ))
        )}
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
  backButton: {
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
  content: { flexGrow: 1, gap: 12, padding: dashboardSpacing.page },
  stateCard: {
    flex: 1,
    minHeight: 200,
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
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
  stateTitle: { color: palette.text, fontSize: 15, fontWeight: "700", textAlign: "center" },
  bodyText: { color: palette.secondaryText, fontSize: 12, lineHeight: 18 },
  retryButton: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 14,
    backgroundColor: palette.charcoal,
  },
  retryText: { color: palette.surface, fontSize: 12, fontWeight: "600" },
  notificationCard: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
    padding: 15,
    borderRadius: 18,
    backgroundColor: palette.surface,
  },
  notificationIcon: {
    width: 38,
    height: 38,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 13,
    backgroundColor: "#ECECEF",
  },
  notificationCopy: { flex: 1, gap: 5 },
  notificationTitle: { color: palette.text, fontSize: 13, fontWeight: "700" },
  caption: { color: palette.text, fontSize: 12 },
  time: { color: palette.muted, fontSize: 10 },
});
