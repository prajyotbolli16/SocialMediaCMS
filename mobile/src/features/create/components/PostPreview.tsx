import { VideoView, useVideoPlayer } from "expo-video";
import { BriefcaseBusiness, Camera, ChevronLeft, ChevronRight, Music2, UserRound, Video } from "lucide-react-native";
import { useEffect, useState } from "react";
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import { dashboardTheme as palette } from "../../../constants/dashboardTheme";
import type { ComposerMedia, Platform, SocialAccount } from "../types";

type Props = {
  accounts: SocialAccount[];
  selectedIds: string[];
  media: ComposerMedia[];
  caption: string;
  hashtags: string[];
  platform: Platform;
  onPlatformChange: (platform: Platform) => void;
};

function PreviewMedia({ item }: { item: ComposerMedia }) {
  if (item.mediaType === "image") {
    return <Image source={{ uri: item.uri }} resizeMode="cover" style={styles.previewMedia} />;
  }
  return <PreviewVideo uri={item.uri} />;
}

function PreviewVideo({ uri }: { uri: string }) {
  const player = useVideoPlayer(uri, (instance) => {
    instance.muted = true;
    instance.loop = true;
  });
  return (
    <VideoView
      player={player}
      contentFit="cover"
      nativeControls
      style={styles.previewMedia}
    />
  );
}

function PlatformIcon({ platform }: { platform: Platform }) {
  const Icon =
    platform === "instagram"
      ? Camera
      : platform === "linkedin"
        ? BriefcaseBusiness
        : platform === "tiktok"
          ? Music2
          : Video;
  return <Icon color={palette.charcoal} size={16} />;
}

export function PostPreview({
  accounts,
  selectedIds,
  media,
  caption,
  hashtags,
  platform,
  onPlatformChange,
}: Props) {
  const [mediaIndex, setMediaIndex] = useState(0);
  const selectedAccounts = accounts.filter((account) => selectedIds.includes(account.id));
  const visiblePlatforms = Array.from(new Set(selectedAccounts.map((account) => account.platform)));
  const activeAccount = selectedAccounts.find((account) => account.platform === platform);
  const selectedMedia = media[mediaIndex];

  useEffect(() => {
    if (mediaIndex >= media.length) setMediaIndex(Math.max(0, media.length - 1));
  }, [media.length, mediaIndex]);

  return (
    <View style={styles.section}>
      <View style={styles.heading}>
        <View>
          <Text style={styles.title}>Preview</Text>
          <Text style={styles.subtitle}>Updates as you edit</Text>
        </View>
        <Text style={styles.previewLabel}>LIVE PREVIEW</Text>
      </View>
      {visiblePlatforms.length > 1 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabs}>
          {visiblePlatforms.map((item) => (
            <Pressable
              key={item}
              accessibilityRole="tab"
              accessibilityState={{ selected: item === platform }}
              onPress={() => onPlatformChange(item)}
              style={[styles.tab, item === platform && styles.tabActive]}
            >
              <PlatformIcon platform={item} />
              <Text style={[styles.tabText, item === platform && styles.tabTextActive]}>
                {item[0].toUpperCase() + item.slice(1)}
              </Text>
            </Pressable>
          ))}
        </ScrollView>
      ) : null}
      <View style={styles.postCard}>
        <View style={styles.accountHeader}>
          <View style={styles.accountAvatar}>
            {activeAccount ? (
              <PlatformIcon platform={activeAccount.platform} />
            ) : (
              <UserRound color={palette.charcoal} size={17} />
            )}
          </View>
          <View style={styles.accountDetails}>
            <Text style={styles.accountName}>
              {activeAccount?.display_name ?? "Your social post"}
            </Text>
            <Text style={styles.accountHandle}>
              {activeAccount?.handle ?? "Select an account to preview"}
            </Text>
          </View>
          {activeAccount ? <PlatformIcon platform={activeAccount.platform} /> : null}
        </View>
        {selectedMedia ? (
          <View style={styles.mediaFrame}>
            <PreviewMedia item={selectedMedia} />
            {media.length > 1 ? (
              <>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Previous preview media"
                  onPress={() => setMediaIndex((current) => (current - 1 + media.length) % media.length)}
                  style={[styles.mediaArrow, styles.mediaArrowLeft]}
                >
                  <ChevronLeft color={palette.surface} size={19} />
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Next preview media"
                  onPress={() => setMediaIndex((current) => (current + 1) % media.length)}
                  style={[styles.mediaArrow, styles.mediaArrowRight]}
                >
                  <ChevronRight color={palette.surface} size={19} />
                </Pressable>
                <View style={styles.mediaCount}>
                  <Text style={styles.mediaCountText}>{mediaIndex + 1} / {media.length}</Text>
                </View>
              </>
            ) : null}
          </View>
        ) : (
          <View style={styles.emptyMedia}>
            <Text style={styles.emptyMediaText}>Your selected media appears here</Text>
          </View>
        )}
        <View style={styles.postCopy}>
          <Text style={styles.caption} numberOfLines={5}>
            {caption || "Your caption preview will appear here."}
          </Text>
          {hashtags.length ? (
            <Text numberOfLines={2} style={styles.hashtags}>
              {hashtags.join(" ")}
            </Text>
          ) : null}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: 12 },
  heading: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  title: { color: palette.text, fontSize: 18, fontWeight: "700" },
  subtitle: { marginTop: 4, color: palette.secondaryText, fontSize: 12 },
  previewLabel: { color: palette.secondaryText, fontSize: 9, fontWeight: "700", letterSpacing: 1 },
  tabs: { gap: 7 },
  tab: {
    minHeight: 35,
    paddingHorizontal: 11,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderRadius: 12,
    backgroundColor: palette.surface,
  },
  tabActive: { backgroundColor: "#E8E8EA" },
  tabText: { color: palette.secondaryText, fontSize: 11 },
  tabTextActive: { color: palette.text, fontWeight: "700" },
  postCard: {
    overflow: "hidden",
    borderWidth: 1,
    borderColor: palette.border,
    borderRadius: 21,
    backgroundColor: palette.surface,
  },
  accountHeader: {
    minHeight: 62,
    paddingHorizontal: 13,
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
  },
  accountAvatar: {
    width: 34,
    height: 34,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 17,
    backgroundColor: palette.soft,
  },
  accountDetails: { flex: 1 },
  accountName: { color: palette.text, fontSize: 11, fontWeight: "700" },
  accountHandle: { marginTop: 3, color: palette.secondaryText, fontSize: 10 },
  mediaFrame: { width: "100%", height: 220, backgroundColor: "#ECECEF" },
  previewMedia: { width: "100%", height: "100%" },
  mediaCount: {
    position: "absolute",
    top: 9,
    right: 9,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 10,
    backgroundColor: "rgba(25,25,25,0.72)",
  },
  mediaCountText: { color: palette.surface, fontSize: 9, fontWeight: "600" },
  mediaArrow: {
    position: "absolute",
    top: "45%",
    width: 31,
    height: 31,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 16,
    backgroundColor: "rgba(25,25,25,0.68)",
  },
  mediaArrowLeft: { left: 9 },
  mediaArrowRight: { right: 9 },
  emptyMedia: {
    height: 150,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: palette.soft,
  },
  emptyMediaText: { color: palette.secondaryText, fontSize: 11 },
  postCopy: { padding: 14 },
  caption: { color: palette.text, fontSize: 12, lineHeight: 18 },
  hashtags: { marginTop: 6, color: "#3E647D", fontSize: 11, lineHeight: 16 },
});
