import { VideoView, useVideoPlayer } from "expo-video";
import { ArrowDown, ArrowUp, Check, ImagePlus, RefreshCw, Trash2 } from "lucide-react-native";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  Image,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { dashboardTheme as palette } from "../../../constants/dashboardTheme";
import { formatDuration, formatFileSize } from "../utils/compatibility";
import type { ComposerMedia } from "../types";

type Props = {
  media: ComposerMedia[];
  adding: boolean;
  disabled?: boolean;
  onAdd: () => void;
  onRemove: (id: string) => void;
  onMove: (id: string, direction: -1 | 1) => void;
  onRetry: (id: string) => void;
};

function MediaVisual({ item }: { item: ComposerMedia }) {
  if (item.mediaType === "image") {
    return <Image source={{ uri: item.uri }} resizeMode="cover" style={styles.mediaVisual} />;
  }
  return <VideoThumbnail uri={item.uri} />;
}

function VideoThumbnail({ uri }: { uri: string }) {
  const player = useVideoPlayer(uri, (instance) => {
    instance.muted = true;
    instance.loop = true;
  });
  return (
    <VideoView
      player={player}
      contentFit="cover"
      nativeControls
      style={styles.mediaVisual}
    />
  );
}

export function MediaSection({
  media,
  adding,
  disabled,
  onAdd,
  onRemove,
  onMove,
  onRetry,
}: Props) {
  return (
    <View style={styles.section}>
      <View style={styles.heading}>
        <View>
          <Text style={styles.title}>Media</Text>
          <Text style={styles.subtitle}>Add up to 10 photos or videos</Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Choose photos or videos"
          accessibilityState={{ disabled: Boolean(disabled || adding), busy: adding }}
          disabled={disabled || adding}
          onPress={onAdd}
          style={({ pressed }) => [styles.addButton, pressed && styles.pressed]}
        >
          {adding ? (
            <ActivityIndicator color={palette.surface} size="small" />
          ) : (
            <>
              <ImagePlus color={palette.surface} size={17} />
              <Text style={styles.addButtonText}>Add media</Text>
            </>
          )}
        </Pressable>
      </View>
      {media.length === 0 ? (
        <Pressable
          accessibilityRole="button"
          disabled={disabled || adding}
          onPress={onAdd}
          style={({ pressed }) => [styles.empty, pressed && styles.pressed]}
        >
          <ImagePlus color={palette.secondaryText} size={22} />
          <Text style={styles.emptyTitle}>Add photos or videos</Text>
          <Text style={styles.emptyDescription}>JPEG, PNG, WebP · MP4, MOV, WebM</Text>
        </Pressable>
      ) : (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.mediaList}
        >
          {media.map((item, index) => {
            const duration = formatDuration(item.durationSeconds);
            return (
              <View key={item.id} style={styles.mediaCard}>
                <MediaVisual item={item} />
                <View style={styles.position}>
                  <Text style={styles.positionText}>{index + 1}</Text>
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Remove ${item.name}`}
                  disabled={disabled}
                  onPress={() => onRemove(item.id)}
                  style={styles.removeButton}
                >
                  <Trash2 color={palette.surface} size={14} />
                </Pressable>
                <View style={styles.fileInfo}>
                  <Text numberOfLines={1} style={styles.fileName}>{item.name}</Text>
                  <Text style={styles.fileMeta}>
                    {item.mimeType.split("/")[1]?.toUpperCase() ?? item.mediaType} ·{" "}
                    {formatFileSize(item.bytes)}
                    {duration ? ` · ${duration}` : ""}
                  </Text>
                </View>
                {item.status === "queued" ? (
                  <View style={styles.uploadOverlay}>
                    <Text style={styles.uploadLabel}>Waiting to upload…</Text>
                  </View>
                ) : item.status === "uploading" || item.status === "registering" ? (
                  <View style={styles.uploadOverlay}>
                    <ActivityIndicator color={palette.surface} />
                    <Text style={styles.uploadLabel}>
                      {item.status === "registering" ? "Verifying…" : `Uploading ${item.progress}%`}
                    </Text>
                    <View style={styles.progressTrack}>
                      <View style={[styles.progressBar, { width: `${item.progress}%` }]} />
                    </View>
                  </View>
                ) : null}
                {item.status === "failed" ? (
                  <View style={styles.failedOverlay}>
                    <Text numberOfLines={2} style={styles.failedText}>
                      {item.error ?? "Upload failed"}
                    </Text>
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => onRetry(item.id)}
                      style={styles.retryButton}
                    >
                      <RefreshCw color={palette.charcoal} size={14} />
                      <Text style={styles.retryText}>Retry</Text>
                    </Pressable>
                  </View>
                ) : item.status === "uploaded" ? (
                  <View style={styles.uploadedBadge}>
                    <Check color={palette.surface} size={13} />
                  </View>
                ) : null}
                <View style={styles.orderControls}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Move ${item.name} earlier`}
                    disabled={disabled || index === 0}
                    onPress={() => onMove(item.id, -1)}
                    style={styles.orderButton}
                  >
                    <ArrowUp color={index === 0 ? palette.muted : palette.surface} size={15} />
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Move ${item.name} later`}
                    disabled={disabled || index === media.length - 1}
                    onPress={() => onMove(item.id, 1)}
                    style={styles.orderButton}
                  >
                    <ArrowDown
                      color={index === media.length - 1 ? palette.muted : palette.surface}
                      size={15}
                    />
                  </Pressable>
                </View>
              </View>
            );
          })}
        </ScrollView>
      )}
      <Text style={styles.limits}>Images up to 20 MB · videos up to 200 MB and 3 minutes</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: 13 },
  heading: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  title: { color: palette.text, fontSize: 18, fontWeight: "700" },
  subtitle: { marginTop: 4, color: palette.secondaryText, fontSize: 12 },
  addButton: {
    minHeight: 42,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
    paddingHorizontal: 13,
    borderRadius: 14,
    backgroundColor: palette.charcoal,
  },
  addButtonText: { color: palette.surface, fontSize: 12, fontWeight: "700" },
  empty: {
    minHeight: 138,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: "#DADADF",
    borderRadius: 20,
    backgroundColor: palette.surface,
  },
  emptyTitle: { marginTop: 10, color: palette.text, fontSize: 14, fontWeight: "600" },
  emptyDescription: { marginTop: 5, color: palette.secondaryText, fontSize: 11 },
  mediaList: { gap: 10, paddingRight: 2 },
  mediaCard: {
    width: 146,
    height: 202,
    overflow: "hidden",
    borderRadius: 18,
    backgroundColor: "#E5E5E8",
  },
  mediaVisual: { width: "100%", height: "100%" },
  position: {
    position: "absolute",
    top: 8,
    left: 8,
    width: 25,
    height: 25,
    borderRadius: 13,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(25,25,25,0.72)",
  },
  positionText: { color: palette.surface, fontSize: 11, fontWeight: "700" },
  removeButton: {
    position: "absolute",
    top: 8,
    right: 8,
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(25,25,25,0.72)",
  },
  fileInfo: {
    position: "absolute",
    right: 0,
    bottom: 0,
    left: 0,
    paddingHorizontal: 9,
    paddingVertical: 8,
    backgroundColor: "rgba(22,22,22,0.82)",
  },
  fileName: { color: palette.surface, fontSize: 10, fontWeight: "600" },
  fileMeta: { marginTop: 3, color: "#D7D7DB", fontSize: 9 },
  uploadOverlay: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 12,
    backgroundColor: "rgba(22,22,22,0.66)",
  },
  uploadLabel: { marginTop: 8, color: palette.surface, fontSize: 11, fontWeight: "600" },
  progressTrack: {
    width: "100%",
    height: 4,
    marginTop: 10,
    borderRadius: 2,
    backgroundColor: "rgba(255,255,255,0.38)",
  },
  progressBar: { height: 4, borderRadius: 2, backgroundColor: palette.surface },
  failedOverlay: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
    padding: 12,
    backgroundColor: "rgba(42,29,29,0.83)",
  },
  failedText: { color: palette.surface, fontSize: 11, lineHeight: 16, textAlign: "center" },
  retryButton: {
    marginTop: 9,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: palette.surface,
  },
  retryText: { color: palette.charcoal, fontSize: 11, fontWeight: "700" },
  uploadedBadge: {
    position: "absolute",
    right: 8,
    bottom: 47,
    width: 23,
    height: 23,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: palette.success,
  },
  orderControls: {
    position: "absolute",
    top: 45,
    right: 8,
    gap: 5,
  },
  orderButton: {
    width: 30,
    height: 30,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 15,
    backgroundColor: "rgba(25,25,25,0.72)",
  },
  limits: { color: palette.secondaryText, fontSize: 10, lineHeight: 15 },
  pressed: { opacity: 0.8 },
});
