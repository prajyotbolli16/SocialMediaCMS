import { useLocalSearchParams, useRouter } from "expo-router";
import { ArrowLeft, ArrowUpRight, Sparkles } from "lucide-react-native";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { dashboardTheme as palette, dashboardSpacing } from "../src/constants/dashboardTheme";

const destinations: Record<string, { title: string; description: string }> = {
  create: {
    title: "Create a post",
    description:
      "Your post composer will live here. Connect it to your draft and publishing workflow when that feature is ready.",
  },
  "ai-caption": {
    title: "AI caption studio",
    description:
      "Your caption generator will live here. Connect it to the AI caption endpoint when that feature is ready.",
  },
  schedule: {
    title: "Schedule a post",
    description:
      "Your scheduling flow will live here. Connect it to the post scheduling API when that feature is ready.",
  },
  posts: {
    title: "Your posts",
    description:
      "Drafts and published posts will appear here once the posts workflow is connected.",
  },
  analytics: {
    title: "Analytics",
    description:
      "Your performance reports will appear here when the analytics experience is ready.",
  },
  profile: {
    title: "Your profile",
    description:
      "Your account details and connected social channels will appear here.",
  },
};

export default function DestinationScreen() {
  const router = useRouter();
  const { destination } = useLocalSearchParams<{ destination: string }>();
  const screen = destinations[destination] ?? destinations.posts;

  return (
    <SafeAreaView style={styles.safeArea} edges={["top", "bottom"]}>
      <View style={styles.header}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Go back"
          onPress={() => router.back()}
          style={styles.backButton}
        >
          <ArrowLeft color={palette.text} size={20} />
        </Pressable>
        <Text style={styles.headerLabel}>SOCIAL STUDIO</Text>
      </View>
      <View style={styles.content}>
        <View style={styles.iconWrap}>
          <Sparkles color={palette.surface} size={25} />
        </View>
        <Text style={styles.title}>{screen.title}</Text>
        <Text style={styles.description}>{screen.description}</Text>
        <View style={styles.note}>
          <ArrowUpRight color={palette.secondaryText} size={17} />
          <Text style={styles.noteText}>Feature not connected yet</Text>
        </View>
        <Pressable
          accessibilityRole="button"
          onPress={() => router.replace("/dashboard")}
          style={styles.homeButton}
        >
          <Text style={styles.homeButtonText}>Back to dashboard</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: palette.background },
  header: {
    height: 56,
    paddingHorizontal: dashboardSpacing.page,
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
  },
  backButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: palette.surface,
  },
  headerLabel: {
    color: palette.secondaryText,
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 1.7,
  },
  content: {
    flex: 1,
    justifyContent: "center",
    alignItems: "flex-start",
    paddingHorizontal: dashboardSpacing.page,
    paddingBottom: 80,
  },
  iconWrap: {
    width: 58,
    height: 58,
    borderRadius: 20,
    backgroundColor: palette.charcoal,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 25,
  },
  title: { color: palette.text, fontSize: 29, fontWeight: "700" },
  description: {
    marginTop: 12,
    maxWidth: 340,
    color: palette.secondaryText,
    fontSize: 15,
    lineHeight: 23,
  },
  note: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 25,
  },
  noteText: { color: palette.secondaryText, fontSize: 13 },
  homeButton: {
    marginTop: 30,
    backgroundColor: palette.charcoal,
    borderRadius: 18,
    paddingHorizontal: 20,
    paddingVertical: 15,
  },
  homeButtonText: { color: palette.surface, fontSize: 14, fontWeight: "600" },
});
