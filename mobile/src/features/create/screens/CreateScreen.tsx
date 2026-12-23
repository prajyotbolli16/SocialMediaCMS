import DateTimePicker from "@react-native-community/datetimepicker";
import * as ImagePicker from "expo-image-picker";
import {
  ArrowLeft,
  Check,
  Clock3,
  Hash,
  PenLine,
  Plus,
  Sparkles,
  X,
} from "lucide-react-native";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AppState,
  ActivityIndicator,
  Alert,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform as NativePlatform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import Constants from "expo-constants";
import { File } from "expo-file-system";
import * as Linking from "expo-linking";
import * as WebBrowser from "expo-web-browser";
import { useLocalSearchParams, usePreventRemove, useRouter } from "expo-router";

import { dashboardSpacing, dashboardTheme as palette } from "../../../constants/dashboardTheme";
import { MediaSection } from "../components/MediaSection";
import { PlatformAccounts } from "../components/PlatformAccounts";
import { PostPreview } from "../components/PostPreview";
import { YoutubeOptions } from "../components/YoutubeOptions";
import {
  completeMediaUpload,
  connectDemoAccounts,
  disconnectYoutubeAccount,
  generateCaption,
  generateHashtags,
  loadAccounts,
  loadPost,
  publishDraft,
  publishYoutubePost,
  requestYoutubeAuthorization,
  requestUploadSignature,
  saveDraft,
  scheduleDraft,
  uploadToCloudinary,
} from "../services/create";
import type {
  CloudinaryUploadResult,
  ComposerMedia,
  CreatePostPayload,
  DraftPost,
  Platform,
  SocialAccount,
} from "../types";
import { getCompatibilityWarnings } from "../utils/compatibility";
import {
  awaitYoutubeOAuthSession,
  createYoutubeOAuthCallbackGate,
  createYoutubeOAuthRedirectUri,
  isYoutubeOAuthExpoGo,
} from "../services/youtubeOAuth";

WebBrowser.maybeCompleteAuthSession();

const imageLimits = new Set(["image/jpeg", "image/png", "image/webp"]);
const videoLimits = new Set(["video/mp4", "video/quicktime", "video/webm"]);
const maxImageBytes = 20 * 1024 * 1024;
const maxVideoBytes = 200 * 1024 * 1024;
const maxMediaCount = 10;
const tones = ["friendly", "professional", "playful", "inspiring", "concise"] as const;

function getMimeType(asset: ImagePicker.ImagePickerAsset) {
  if (asset.mimeType) return asset.mimeType.toLowerCase();
  const extension = (asset.fileName ?? asset.uri).split(".").pop()?.toLowerCase();
  const byExtension: Record<string, string> = {
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    png: "image/png",
    webp: "image/webp",
    mp4: "video/mp4",
    mov: "video/quicktime",
    webm: "video/webm",
  };
  return extension ? byExtension[extension] ?? "" : "";
}

function toComposerMedia(post: DraftPost): ComposerMedia[] {
  return post.post_media.map(({ media }, index) => ({
    id: `saved-${media.id}-${index}`,
    uri: media.secure_url,
    mediaType: media.resource_type,
    name: `${media.format.toUpperCase()} media ${index + 1}`,
    mimeType:
      media.resource_type === "image"
        ? media.format === "jpg" || media.format === "jpeg"
          ? "image/jpeg"
          : `image/${media.format}`
        : media.format === "mov"
          ? "video/quicktime"
          : `video/${media.format}`,
    bytes: media.bytes,
    width: media.width,
    height: media.height,
    durationSeconds: media.duration_seconds,
    status: "uploaded",
    progress: 100,
    uploaded: media,
  }));
}

function buildPayload(
  caption: string,
  hashtags: string[],
  media: ComposerMedia[],
  selectedAccountIds: string[],
): CreatePostPayload {
  return {
    caption,
    hashtags,
    media_ids: media.flatMap((item) => (item.uploaded ? [item.uploaded.id] : [])),
    account_ids: selectedAccountIds,
  };
}

function getErrorMessage(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}

function getLocalName(
  asset: ImagePicker.ImagePickerAsset,
  mediaType: "image" | "video",
  mimeType: string,
) {
  const extension =
    mimeType === "image/jpeg"
      ? "jpg"
      : mimeType === "video/quicktime"
        ? "mov"
        : mimeType.split("/")[1] || mediaType;
  const name = asset.fileName?.trim();
  if (!name) return `${mediaType}-${Date.now()}.${extension}`;
  if (name.includes(".")) return name;
  return `${name}.${extension}`;
}

function platformLabel(platform: Platform) {
  return platform[0].toUpperCase() + platform.slice(1);
}

export default function CreateScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ postId?: string | string[] }>();
  const requestedPostId = Array.isArray(params.postId) ? params.postId[0] : params.postId;
  const [accounts, setAccounts] = useState<SocialAccount[]>([]);
  const [selectedAccountIds, setSelectedAccountIds] = useState<string[]>([]);
  const [media, setMedia] = useState<ComposerMedia[]>([]);
  const [caption, setCaption] = useState("");
  const [hashtags, setHashtags] = useState<string[]>([]);
  const [hashtagInput, setHashtagInput] = useState("");
  const [topic, setTopic] = useState("");
  const [tone, setTone] = useState<(typeof tones)[number]>("friendly");
  const [activePlatform, setActivePlatform] = useState<Platform>("instagram");
  const draftIdRef = useRef<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const revisionRef = useRef(0);
  const savedRevisionRef = useRef(0);
  const saveInFlightRef = useRef<Promise<string> | null>(null);
  const lastRequestedPostIdRef = useRef(requestedPostId);
  const loadRequestRef = useRef(0);
  const [addingMedia, setAddingMedia] = useState(false);
  const [connectingAccounts, setConnectingAccounts] = useState(false);
  const [connectingYoutube, setConnectingYoutube] = useState(false);
  const [youtubeTitle, setYoutubeTitle] = useState("");
  const [youtubeDescription, setYoutubeDescription] = useState("");
  const [youtubeTags, setYoutubeTags] = useState<string[]>([]);
  const [youtubeCategory, setYoutubeCategory] = useState("22");
  const [youtubeVisibility, setYoutubeVisibility] = useState<"public" | "private" | "unlisted">("private");
  const [youtubeMadeForKids, setYoutubeMadeForKids] = useState(false);
  const [youtubeProgress, setYoutubeProgress] = useState<number | null>(null);
  const [aiTask, setAiTask] = useState<"caption" | "hashtags" | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [scheduleDate, setScheduleDate] = useState(
    () => new Date(Date.now() + 60 * 60 * 1000),
  );
  const [pickerMode, setPickerMode] = useState<"date" | "time">("date");
  const [scheduleLoading, setScheduleLoading] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  const mountedRef = useRef(true);
  const accountsRefreshRef = useRef<Promise<SocialAccount[]> | null>(null);
  const youtubeOAuthActiveRef = useRef(false);
  const appWasInactiveRef = useRef(false);

  const selectedAccounts = useMemo(
    () => accounts.filter((account) => selectedAccountIds.includes(account.id)),
    [accounts, selectedAccountIds],
  );
  const selectedYoutubeAccounts = selectedAccounts.filter((account) => account.platform === "youtube");
  const warnings = useMemo(
    () =>
      selectedAccounts.flatMap((account) =>
        getCompatibilityWarnings(account.platform, caption, media).map((warning) => ({
          platform: account.platform,
          warning,
        })),
      ),
    [caption, media, selectedAccounts],
  );

  const markDirty = useCallback(() => {
    revisionRef.current += 1;
    setDirty(true);
    setLoadError(null);
  }, []);

  const refreshAccounts = useCallback(() => {
    let request = accountsRefreshRef.current;
    if (!request) {
      request = loadAccounts();
      accountsRefreshRef.current = request;
      const clearRequest = () => {
        if (accountsRefreshRef.current === request) accountsRefreshRef.current = null;
      };
      void request.then(clearRequest, clearRequest);
    }
    return request.then((loadedAccounts) => {
      if (mountedRef.current) setAccounts(loadedAccounts);
      return loadedAccounts;
    });
  }, []);

  const applyDraft = useCallback((post: DraftPost) => {
    draftIdRef.current = post.id;
    setCaption(post.caption);
    setHashtags(post.hashtags);
    setMedia(toComposerMedia(post));
    setYoutubeTitle("");
    setYoutubeDescription("");
    setYoutubeTags([]);
    setYoutubeCategory("22");
    setYoutubeVisibility("private");
    setYoutubeMadeForKids(false);
    setYoutubeProgress(null);
    const accountIds = post.post_targets.map((target) => target.social_account_id);
    setSelectedAccountIds(accountIds);
    const firstPlatform = post.post_targets[0]?.social_accounts?.platform;
    if (firstPlatform) setActivePlatform(firstPlatform);
    revisionRef.current = 0;
    savedRevisionRef.current = 0;
    setDirty(false);
    setLoadError(null);
  }, []);

  const resetComposer = useCallback(
    (replaceRoute = false) => {
      draftIdRef.current = null;
      setCaption("");
      setHashtags([]);
      setMedia([]);
      setSelectedAccountIds([]);
      setYoutubeTitle("");
      setYoutubeDescription("");
      setYoutubeTags([]);
      setYoutubeCategory("22");
      setYoutubeVisibility("private");
      setYoutubeMadeForKids(false);
      setTopic("");
      setHashtagInput("");
      revisionRef.current = 0;
      savedRevisionRef.current = 0;
      setDirty(false);
      setLoadError(null);
      if (replaceRoute) router.replace("/create");
    },
    [router],
  );

  const loadWorkspace = useCallback(async () => {
    const requestId = ++loadRequestRef.current;
    setLoading(true);
    setLoadError(null);
    try {
      if (lastRequestedPostIdRef.current !== requestedPostId) {
        lastRequestedPostIdRef.current = requestedPostId;
        resetComposer();
      }
      const [loadedAccounts, post] = await Promise.all([
        loadAccounts(),
        requestedPostId ? loadPost(requestedPostId) : Promise.resolve(null),
      ]);
      if (!mountedRef.current || requestId !== loadRequestRef.current) return;
      setAccounts(loadedAccounts);
      if (post) {
        if (post.status !== "draft") {
          throw new Error("Only draft posts can be edited. Scheduled posts are available in Posts.");
        }
        applyDraft(post);
      }
    } catch (error) {
      if (mountedRef.current && requestId === loadRequestRef.current) {
        setLoadError(getErrorMessage(error, "Could not load the composer."));
      }
    } finally {
      if (mountedRef.current && requestId === loadRequestRef.current) {
        setLoading(false);
      }
    }
  }, [applyDraft, requestedPostId, resetComposer]);

  useEffect(() => {
    mountedRef.current = true;
    void loadWorkspace();
    return () => {
      mountedRef.current = false;
      loadRequestRef.current += 1;
    };
  }, [loadWorkspace]);

  const handleYoutubeOAuthResult = useCallback((result: "connected" | "error") => {
    if (result === "connected") {
      setLoadError(null);
      void refreshAccounts()
        .then(() => {
          if (mountedRef.current) {
            Alert.alert("YouTube connected", "Your channel is ready to publish videos.");
          }
        })
        .catch((error: unknown) =>
          mountedRef.current &&
          setLoadError(getErrorMessage(error, "The connected channel could not be loaded.")),
        );
    } else {
      setLoadError("YouTube connection was cancelled or could not be completed.");
    }
  }, [refreshAccounts]);
  const youtubeCallbackGate = useMemo(
    () => createYoutubeOAuthCallbackGate(handleYoutubeOAuthResult),
    [handleYoutubeOAuthResult],
  );
  const handleYoutubeCallback = useCallback(
    (url: string) => youtubeCallbackGate.handle(url),
    [youtubeCallbackGate],
  );

  useEffect(() => {
    const subscription = Linking.addEventListener("url", ({ url }) => {
      console.log("OAUTH INCOMING LINKING URL:", url);
      handleYoutubeCallback(url);
    });
    void Linking.getInitialURL()
      .then((url) => {
        console.log("OAUTH INITIAL URL:", url);
        if (url) handleYoutubeCallback(url);
      })
      .catch((error: unknown) => {
        console.warn("OAUTH INITIAL URL ERROR:", error);
        setLoadError("The YouTube connection result could not be opened.");
      });
    return () => subscription.remove();
  }, [handleYoutubeCallback]);

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state !== "active") {
        if (state === "background" || state === "inactive") appWasInactiveRef.current = true;
        return;
      }
      if (!appWasInactiveRef.current) return;
      appWasInactiveRef.current = false;
      void Linking.getInitialURL()
        .then((url) => {
          console.log("OAUTH RESUME INITIAL URL:", url);
          if (url) handleYoutubeCallback(url);
        })
        .catch((error: unknown) => {
          console.warn("OAUTH RESUME INITIAL URL ERROR:", error);
        });
      if (!youtubeOAuthActiveRef.current) return;
      void refreshAccounts().catch((error: unknown) => {
        if (mountedRef.current) {
          setLoadError(getErrorMessage(error, "Connected accounts could not be refreshed."));
        }
      });
    });
    return () => subscription.remove();
  }, [handleYoutubeCallback, refreshAccounts]);

  const currentPayload = useCallback(
    () => buildPayload(caption, hashtags, media, selectedAccountIds),
    [caption, hashtags, media, selectedAccountIds],
  );
  const currentPayloadRef = useRef(currentPayload());
  currentPayloadRef.current = currentPayload();

  const saveNow = useCallback(async () => {
    if (saveInFlightRef.current) return saveInFlightRef.current;
    if (draftIdRef.current && savedRevisionRef.current === revisionRef.current) {
      return draftIdRef.current;
    }
    setSaving(true);
    const operation = (async () => {
      for (;;) {
        const revision = revisionRef.current;
        const post = await saveDraft(draftIdRef.current, currentPayloadRef.current);
        draftIdRef.current = post.id;
        savedRevisionRef.current = revision;
        if (mountedRef.current) {
          setLoadError(null);
        }
        if (revision === revisionRef.current) {
          if (mountedRef.current) setDirty(false);
          return post.id;
        }
      }
    })();
    saveInFlightRef.current = operation;
    try {
      return await operation;
    } catch (error) {
      if (mountedRef.current) {
        setLoadError(getErrorMessage(error, "Draft could not be saved."));
      }
      throw error;
    } finally {
      if (saveInFlightRef.current === operation) saveInFlightRef.current = null;
      if (mountedRef.current) setSaving(false);
    }
  }, []);

  usePreventRemove(dirty, ({ repeat }) => {
    Alert.alert("Discard unsaved changes?", "Your last manually saved version will remain in Posts.", [
      { text: "Stay", style: "cancel" },
      {
        text: "Discard and leave",
        style: "destructive",
        onPress: () => {
          setDirty(false);
          repeat();
        },
      },
    ]);
  });

  const startNewDraft = () => {
    if (dirty) {
      Alert.alert(
        "Discard unsaved changes?",
        "Your last manually saved version will remain in Posts.",
        [
          { text: "Keep editing", style: "cancel" },
          { text: "Discard", style: "destructive", onPress: resetComposer },
        ],
      );
      return;
    }
    resetComposer(true);
  };

  const updateMediaItem = useCallback((id: string, update: Partial<ComposerMedia>) => {
    setMedia((current) =>
      current.map((item) => (item.id === id ? { ...item, ...update } : item)),
    );
  }, []);

  const uploadMediaItem = useCallback(
    async (item: ComposerMedia) => {
      try {
        let result: CloudinaryUploadResult;
        if (item.cloudinaryResult) {
          result = item.cloudinaryResult;
          updateMediaItem(item.id, { status: "registering", progress: 99, error: undefined });
        } else {
          updateMediaItem(item.id, {
            status: "uploading",
            progress: 0,
            error: undefined,
          });
          const authorization = await requestUploadSignature({
            mime_type: item.mimeType,
            bytes: item.bytes,
            file_name: item.name,
            ...(item.upload_id ? { upload_id: item.upload_id } : {}),
          });
          updateMediaItem(item.id, { upload_id: authorization.upload_id });
          result = await uploadToCloudinary(
            {
              uri: item.uri,
              fileName: item.name,
              mimeType: item.mimeType,
              ...(item.webFile ? { webFile: item.webFile } : {}),
            },
            authorization,
            (progress) => updateMediaItem(item.id, { progress }),
          );
          updateMediaItem(item.id, {
            status: "registering",
            progress: 99,
            cloudinaryResult: result,
          });
        }
        const uploaded = await completeMediaUpload(item.mimeType, item.bytes, result);
        updateMediaItem(item.id, {
          status: "uploaded",
          progress: 100,
          uploaded,
          webFile: undefined,
          upload_id: undefined,
          error: undefined,
        });
        markDirty();
      } catch (error) {
        updateMediaItem(item.id, {
          status: "failed",
          error: getErrorMessage(error, "Upload failed. Please retry."),
        });
      }
    },
    [markDirty, updateMediaItem],
  );

  const addMedia = async () => {
    if (media.length >= maxMediaCount) {
      Alert.alert("Media limit reached", `Choose up to ${maxMediaCount} photos or videos.`);
      return;
    }
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert("Gallery access needed", "Allow photo library access to choose media for your post.");
      return;
    }

    setAddingMedia(true);
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images", "videos"],
        allowsMultipleSelection: true,
        selectionLimit: maxMediaCount - media.length,
        quality: 1,
        videoMaxDuration: 180,
      });
      if (result.canceled) return;

      const accepted: ComposerMedia[] = [];
      const errors: string[] = [];
      for (const asset of result.assets) {
        const mimeType = getMimeType(asset);
        const mediaType = mimeType.startsWith("image/") ? "image" : mimeType.startsWith("video/") ? "video" : null;
        if (!mediaType || (mediaType === "image" ? !imageLimits.has(mimeType) : !videoLimits.has(mimeType))) {
          errors.push(`${asset.fileName ?? "A selected file"} uses an unsupported format.`);
          continue;
        }
        let bytes = 0;
        try {
          bytes =
            NativePlatform.OS === "web"
              ? asset.file?.size ?? asset.fileSize ?? 0
              : new File(asset.uri).size;
        } catch {
          bytes = Number.NaN;
        }
        const maxBytes = mediaType === "image" ? maxImageBytes : maxVideoBytes;
        if (!Number.isFinite(bytes) || bytes <= 0 || bytes > maxBytes) {
          errors.push(`${asset.fileName ?? "A selected file"} is too large or its size could not be read.`);
          continue;
        }
        const durationSeconds =
          mediaType === "video" && typeof asset.duration === "number"
            ? asset.duration / 1000
            : null;
        if (durationSeconds !== null && durationSeconds > 180) {
          errors.push(`${asset.fileName ?? "A selected video"} is longer than 3 minutes.`);
          continue;
        }
        accepted.push({
          id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
          uri: asset.uri,
          mediaType,
          name: getLocalName(asset, mediaType, mimeType),
          mimeType,
          bytes,
          width: asset.width,
          height: asset.height,
          durationSeconds,
          status: "queued",
          progress: 0,
          ...(NativePlatform.OS === "web" && asset.file ? { webFile: asset.file } : {}),
        });
      }

      const allowed = accepted.slice(0, Math.max(0, maxMediaCount - media.length));
      if (accepted.length > allowed.length) {
        errors.push(`Only ${maxMediaCount} media items can be attached to a post.`);
      }
      if (errors.length) Alert.alert("Some media was not added", errors.join("\n"));
      if (allowed.length) {
        setMedia((current) => [...current, ...allowed]);
        markDirty();
        for (const item of allowed) {
          await uploadMediaItem(item);
        }
      }
    } catch (error) {
      Alert.alert("Media picker error", getErrorMessage(error, "Could not select media."));
    } finally {
      setAddingMedia(false);
    }
  };

  const removeMedia = (id: string) => {
    const item = media.find((entry) => entry.id === id);
    if (!item) return;
    Alert.alert("Remove media?", `${item.name} will be removed from this draft.`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Remove",
        style: "destructive",
        onPress: () => {
          setMedia((current) => current.filter((entry) => entry.id !== id));
          markDirty();
        },
      },
    ]);
  };

  const moveMedia = (id: string, direction: -1 | 1) => {
    setMedia((current) => {
      const index = current.findIndex((item) => item.id === id);
      const target = index + direction;
      if (index < 0 || target < 0 || target >= current.length) return current;
      const reordered = [...current];
      [reordered[index], reordered[target]] = [reordered[target], reordered[index]];
      return reordered;
    });
    markDirty();
  };

  const toggleAccount = (id: string) => {
    const account = accounts.find((item) => item.id === id);
    if (account) setActivePlatform(account.platform);
    setSelectedAccountIds((current) =>
      current.includes(id) ? current.filter((selected) => selected !== id) : [...current, id],
    );
    markDirty();
  };

  const connectAccounts = async () => {
    setConnectingAccounts(true);
    setLoadError(null);
    try {
      setAccounts(await connectDemoAccounts());
    } catch (error) {
      setLoadError(getErrorMessage(error, "Demo accounts could not be connected."));
    } finally {
      setConnectingAccounts(false);
    }
  };

  const connectYoutube = async () => {
    setConnectingYoutube(true);
    setLoadError(null);
    youtubeCallbackGate.reset();
    youtubeOAuthActiveRef.current = true;
    try {
      const isExpoGo = isYoutubeOAuthExpoGo({
        appOwnership: Constants.appOwnership,
        expoVersion: Constants.expoVersion,
        expoGoConfig: Constants.expoGoConfig,
      });
      const expoGoInitialUrl = isExpoGo ? await Linking.getInitialURL() : null;
      const defaultRedirectUri = isExpoGo ? null : Linking.createURL("create");
      const redirectUri = createYoutubeOAuthRedirectUri(
        isExpoGo,
        defaultRedirectUri,
        expoGoInitialUrl,
      );
      console.log("OAUTH RUNTIME:", {
        platform: NativePlatform.OS,
        appOwnership: Constants.appOwnership,
        executionEnvironment: Constants.executionEnvironment,
        expoVersion: Constants.expoVersion,
        expoGoConfigPresent: Constants.expoGoConfig !== null,
        expoGoDeveloper: Constants.expoGoConfig?.developer,
        isExpoGo,
      });
      console.log("OAUTH REDIRECT SELECTION:", {
        branch: isExpoGo ? "expo-go" : "installed-native",
        reason: isExpoGo
          ? "Expo Go runtime marker detected; callback uses the current development host"
          : "No Expo Go runtime marker; callback uses Linking.createURL and the app scheme",
      });
      console.log("OAUTH EFFECTIVE REDIRECT URI:", redirectUri);
      console.log("OAUTH EXPO GO INITIAL URL:", expoGoInitialUrl);
      const authorizationUrl = await requestYoutubeAuthorization(redirectUri);
      const outcome = await awaitYoutubeOAuthSession(
        authorizationUrl,
        redirectUri,
        async (url, returnUrl) => {
          const result = await WebBrowser.openAuthSessionAsync(url, returnUrl);
          console.log("OAUTH BROWSER AUTH RESULT TYPE:", result.type);
          return result;
        },
        handleYoutubeCallback,
      );
      if (outcome === "cancelled" && !youtubeCallbackGate.isHandled()) {
        setLoadError("YouTube connection was cancelled or could not be completed.");
      } else if (outcome === "dismissed" && !youtubeCallbackGate.isHandled()) {
        const initialUrl = await Linking.getInitialURL();
        if (initialUrl) handleYoutubeCallback(initialUrl);
        try {
          await refreshAccounts();
        } catch (error) {
          setLoadError(getErrorMessage(error, "Connected accounts could not be refreshed."));
          return;
        }
        if (!youtubeCallbackGate.isHandled()) {
          setLoadError("Browser closed. If your YouTube channel is not listed, try connecting again.");
        }
      } else if (outcome === "failed" && !youtubeCallbackGate.isHandled()) {
        setLoadError("The YouTube browser session ended before returning to the app.");
      }
    } catch (error) {
      setLoadError(getErrorMessage(error, "YouTube authorization could not be started."));
    } finally {
      youtubeOAuthActiveRef.current = false;
      if (mountedRef.current) setConnectingYoutube(false);
    }
  };

  const disconnectYoutube = (accountId: string) => {
    const account = accounts.find((item) => item.id === accountId);
    if (!account) return;
    Alert.alert("Disconnect YouTube?", `${account.display_name} will no longer be available for publishing.`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Disconnect",
        style: "destructive",
        onPress: () => {
          void disconnectYoutubeAccount(accountId)
            .then(() => {
              setAccounts((current) => current.filter((item) => item.id !== accountId));
              setSelectedAccountIds((current) => current.filter((id) => id !== accountId));
            })
            .catch((error: unknown) =>
              setLoadError(getErrorMessage(error, "The YouTube account could not be disconnected.")),
            );
        },
      },
    ]);
  };

  const publishToYoutube = async (postId: string, scheduledAtUtc: string | null) => {
    if (selectedYoutubeAccounts.length !== 1 || selectedAccounts.length !== 1) {
      throw new Error("Select exactly one YouTube channel to publish this video.");
    }
    const videos = media.filter((item) => item.mediaType === "video" && item.uploaded);
    if (videos.length !== 1 || media.some((item) => item.mediaType !== "video")) {
      throw new Error("YouTube publishing requires exactly one uploaded video and no images.");
    }
    if (!youtubeTitle.trim()) throw new Error("Enter a title for your YouTube video.");
    const result = await publishYoutubePost(
      {
        post_id: postId,
        account_id: selectedYoutubeAccounts[0].id,
        media_id: videos[0].uploaded!.id,
        title: youtubeTitle.trim(),
        description: youtubeDescription.trim() || caption,
        tags: youtubeTags,
        category_id: youtubeCategory,
        visibility: youtubeVisibility,
        made_for_kids: youtubeMadeForKids,
      },
      scheduledAtUtc,
      setYoutubeProgress,
    );
    setYoutubeProgress(null);
    if (result.upload_status === "scheduled") {
      const publishTime = result.scheduled_publication_at
        ? new Date(result.scheduled_publication_at).toLocaleString()
        : "your selected time";
      Alert.alert("YouTube video scheduled", `Scheduled for ${publishTime}.`, [
        { text: "Open video", onPress: () => void Linking.openURL(result.video_url) },
        { text: "Done", onPress: () => router.back() },
      ]);
    } else {
      Alert.alert("YouTube video published", "Your video is live on YouTube.", [
        { text: "Open video", onPress: () => void Linking.openURL(result.video_url) },
        { text: "Done", onPress: () => router.back() },
      ]);
    }
  };

  const addHashtag = () => {
    const normalized = hashtagInput.trim().replace(/^#+/, "").replace(/[^A-Za-z0-9_]/g, "");
    if (!normalized) return;
    const hashtag = `#${normalized}`;
    if (!hashtags.some((item) => item.toLowerCase() === hashtag.toLowerCase())) {
      setHashtags((current) => [...current, hashtag].slice(0, 30));
      markDirty();
    }
    setHashtagInput("");
  };

  const runAi = async (task: "caption" | "hashtags") => {
    const promptTopic = topic.trim() || caption.trim();
    if (!promptTopic) {
      setAiError("Add a topic or caption first so AI has something to work with.");
      return;
    }
    setAiTask(task);
    setAiError(null);
    try {
      const input = {
        topic: promptTopic,
        caption,
        tone,
        platform: selectedAccounts[0]?.platform ?? activePlatform,
      };
      if (task === "caption") {
        setCaption(await generateCaption(input));
      } else {
        const suggestions = await generateHashtags(input);
        setHashtags((current) => {
          const merged = [...current];
          for (const suggestion of suggestions) {
            if (!merged.some((item) => item.toLowerCase() === suggestion.toLowerCase())) {
              merged.push(suggestion);
            }
          }
          return merged.slice(0, 30);
        });
      }
      markDirty();
    } catch (error) {
      setAiError(getErrorMessage(error, "AI generation failed. Please try again."));
    } finally {
      setAiTask(null);
    }
  };

  const openSchedule = async () => {
    if (!caption.trim() && media.length === 0) {
      Alert.alert("Add content first", "Write a caption or upload media before scheduling.");
      return;
    }
    if (selectedAccountIds.length === 0) {
      Alert.alert("Choose an account", "Select at least one social account before scheduling.");
      return;
    }
    try {
      const id = await saveNow();
      if (!id) {
        Alert.alert("Could not save draft", "Save the draft before scheduling.");
        return;
      }
      setScheduleDate(new Date(Date.now() + 60 * 60 * 1000));
      setPickerMode("date");
      setScheduleOpen(true);
    } catch (error) {
      Alert.alert("Could not save draft", getErrorMessage(error, "Please retry."));
    }
  };

  const confirmSchedule = async () => {
    if (scheduleDate.getTime() < Date.now() + 5 * 60 * 1000) {
      Alert.alert("Choose a later time", "Scheduled posts must be at least five minutes in the future.");
      return;
    }
    if (selectedYoutubeAccounts.length && youtubeVisibility !== "public") {
      Alert.alert(
        "YouTube scheduled visibility",
        "YouTube makes natively scheduled videos public at their scheduled time. Choose Public visibility to continue.",
      );
      return;
    }
    setScheduleLoading(true);
    try {
      const id = await saveNow();
      if (!id) throw new Error("The draft could not be saved.");
      if (selectedYoutubeAccounts.length) {
        await publishToYoutube(id, scheduleDate.toISOString());
      } else {
        await scheduleDraft(id, scheduleDate.toISOString());
      }
      setScheduleOpen(false);
      if (!selectedYoutubeAccounts.length) {
        Alert.alert(
          "Schedule saved",
          `Saved for ${scheduleDate.toLocaleString()}. Automatic delivery needs a publishing worker, which is not configured yet.`,
          [{ text: "Done", onPress: () => router.back() }],
        );
      }
    } catch (error) {
      setYoutubeProgress(null);
      Alert.alert("Could not schedule post", getErrorMessage(error, "Please try again."));
    } finally {
      setScheduleLoading(false);
    }
  };

  const publishNow = async () => {
    if (!caption.trim() && media.length === 0) {
      Alert.alert("Add content first", "Write a caption or upload media before publishing.");
      return;
    }
    if (!selectedAccountIds.length) {
      Alert.alert("Choose an account", "Select at least one social account before publishing.");
      return;
    }
    setActionLoading(true);
    try {
      const id = await saveNow();
      if (!id) throw new Error("The draft could not be saved.");
      if (selectedYoutubeAccounts.length) {
        await publishToYoutube(id, null);
      } else {
        await publishDraft(id);
        Alert.alert("Post queued", "Your post was sent to the publishing service.");
      }
    } catch (error) {
      setYoutubeProgress(null);
      Alert.alert(
        selectedYoutubeAccounts.length ? "YouTube publishing failed" : "Publishing unavailable",
        getErrorMessage(error, "The post could not be published."),
      );
    } finally {
      setActionLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={["top", "left", "right"]}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={NativePlatform.OS === "ios" ? "padding" : undefined}
        keyboardVerticalOffset={8}
      >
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
            <Text style={styles.headerTitle}>Create post</Text>
            <Text style={styles.headerHint}>Save manually to keep your changes</Text>
          </View>
          <Pressable
            accessibilityRole="button"
            disabled={actionLoading || saving}
            accessibilityLabel="Start a new draft"
            onPress={startNewDraft}
            style={styles.newButton}
          >
            <Plus color={palette.charcoal} size={16} />
          </Pressable>
        </View>

        {loadError ? (
          <View style={styles.errorBanner}>
            <Text style={styles.errorText}>{loadError}</Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                if (dirty) {
                  void saveNow().catch(() => undefined);
                } else {
                  void loadWorkspace();
                }
              }}
            >
              <Text style={styles.retryLoad}>Retry</Text>
            </Pressable>
          </View>
        ) : null}

        <ScrollView
          style={styles.flex}
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {loading ? (
            <View style={styles.loadingCard}>
              <View style={styles.skeletonHeading} />
              <View style={styles.skeletonLine} />
              <View style={styles.skeletonFooter}>
                <View style={styles.skeletonShortLine} />
                <ActivityIndicator color={palette.charcoal} size="small" />
              </View>
              <Text style={styles.loadingText}>Loading composer…</Text>
            </View>
          ) : null}

          <MediaSection
            media={media}
            adding={addingMedia}
            disabled={actionLoading}
            onAdd={() => void addMedia()}
            onRemove={removeMedia}
            onMove={moveMedia}
            onRetry={(id) => {
              const item = media.find((entry) => entry.id === id);
              if (!item) return;
              updateMediaItem(id, { status: "uploading", progress: 0, error: undefined });
              void uploadMediaItem({ ...item, status: "uploading", error: undefined });
            }}
          />

          <View style={styles.editorSection}>
            <View style={styles.sectionHeading}>
              <View>
                <Text style={styles.sectionTitle}>Caption</Text>
                <Text style={styles.sectionSubtitle}>Make your message sound like you</Text>
              </View>
              <PenLine color={palette.secondaryText} size={17} />
            </View>
            <TextInput
              accessibilityLabel="Post caption"
              multiline
              maxLength={5000}
              onChangeText={(value) => {
                setCaption(value);
                markDirty();
              }}
              placeholder="Write a caption that brings your idea to life…"
              placeholderTextColor={palette.muted}
              textAlignVertical="top"
              value={caption}
              editable={!actionLoading}
              style={styles.captionInput}
            />
            <Text style={styles.counter}>
              {caption.length.toLocaleString()} /{" "}
              {activePlatform === "linkedin" ? "3,000" : activePlatform === "youtube" ? "5,000" : "2,200"}
            </Text>

            <Text style={styles.fieldLabel}>Post idea for AI</Text>
            <TextInput
              accessibilityLabel="Topic for AI generation"
              onChangeText={setTopic}
              placeholder="e.g. behind the scenes at our new product launch"
              placeholderTextColor={palette.muted}
              value={topic}
              editable={!actionLoading}
              style={styles.topicInput}
            />

            <Text style={styles.fieldLabel}>Tone</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.toneList}>
              {tones.map((item) => (
                <Pressable
                  key={item}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: tone === item }}
                  disabled={actionLoading}
                  onPress={() => setTone(item)}
                  style={[styles.toneChip, tone === item && styles.toneChipSelected]}
                >
                  <Text style={[styles.toneText, tone === item && styles.toneTextSelected]}>
                    {item[0].toUpperCase() + item.slice(1)}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>

            <View style={styles.aiActions}>
              <Pressable
                accessibilityRole="button"
                disabled={aiTask !== null || actionLoading}
                onPress={() => void runAi("caption")}
                style={styles.aiButton}
              >
                {aiTask === "caption" ? (
                  <ActivityIndicator color={palette.charcoal} size="small" />
                ) : (
                  <Sparkles color={palette.charcoal} size={15} />
                )}
                <Text style={styles.aiButtonText}>Generate caption</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                disabled={aiTask !== null || actionLoading}
                onPress={() => void runAi("hashtags")}
                style={styles.aiButton}
              >
                {aiTask === "hashtags" ? (
                  <ActivityIndicator color={palette.charcoal} size="small" />
                ) : (
                  <Hash color={palette.charcoal} size={15} />
                )}
                <Text style={styles.aiButtonText}>Suggest hashtags</Text>
              </Pressable>
            </View>
            {aiError ? <Text style={styles.inlineError}>{aiError}</Text> : null}

            <View style={styles.hashtagHeading}>
              <Text style={styles.fieldLabel}>Hashtags</Text>
              <Text style={styles.hashtagCount}>{hashtags.length}/30</Text>
            </View>
            <View style={styles.hashtagEntry}>
              <TextInput
                accessibilityLabel="Add a hashtag"
                autoCapitalize="none"
                onChangeText={setHashtagInput}
                onSubmitEditing={addHashtag}
                placeholder="Add a hashtag"
                placeholderTextColor={palette.muted}
                returnKeyType="done"
                value={hashtagInput}
                editable={!actionLoading}
                style={styles.hashtagInput}
              />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Add hashtag"
                disabled={actionLoading}
                onPress={addHashtag}
                style={styles.addHashtagButton}
              >
                <Plus color={palette.surface} size={17} />
              </Pressable>
            </View>
            <View style={styles.hashtagList}>
              {hashtags.map((hashtag) => (
                <View key={hashtag} style={styles.hashtagChip}>
                  <Text style={styles.hashtagText}>{hashtag}</Text>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Remove ${hashtag}`}
                    disabled={actionLoading}
                    hitSlop={6}
                    onPress={() => {
                      setHashtags((current) => current.filter((item) => item !== hashtag));
                      markDirty();
                    }}
                  >
                    <X color={palette.secondaryText} size={13} />
                  </Pressable>
                </View>
              ))}
            </View>
          </View>

          <PlatformAccounts
            accounts={accounts}
            selectedIds={selectedAccountIds}
            connecting={connectingAccounts}
            youtubeConnecting={connectingYoutube}
            disabled={actionLoading}
            onToggle={toggleAccount}
            onConnectDemo={() => void connectAccounts()}
            onConnectYoutube={() => void connectYoutube()}
            onDisconnectYoutube={disconnectYoutube}
          />

          {selectedYoutubeAccounts.length ? (
            <YoutubeOptions
              title={youtubeTitle}
              description={youtubeDescription}
              tags={youtubeTags}
              categoryId={youtubeCategory}
              visibility={youtubeVisibility}
              madeForKids={youtubeMadeForKids}
              disabled={actionLoading}
              onTitleChange={setYoutubeTitle}
              onDescriptionChange={setYoutubeDescription}
              onTagsChange={setYoutubeTags}
              onCategoryChange={setYoutubeCategory}
              onVisibilityChange={setYoutubeVisibility}
              onMadeForKidsChange={setYoutubeMadeForKids}
            />
          ) : null}
          {youtubeProgress !== null ? (
            <Text style={styles.deliveryNote}>
              Uploading to YouTube: {youtubeProgress}% — keep the app open until publishing finishes.
            </Text>
          ) : null}
          {warnings.length ? (
            <View style={styles.warningCard}>
              <Text style={styles.warningTitle}>Check platform compatibility</Text>
              {warnings.map((item, index) => (
                <Text key={`${item.platform}-${index}`} style={styles.warningText}>
                  {platformLabel(item.platform)}: {item.warning}
                </Text>
              ))}
            </View>
          ) : null}

          <PostPreview
            accounts={accounts}
            selectedIds={selectedAccountIds}
            media={media}
            caption={caption}
            hashtags={hashtags}
            platform={activePlatform}
            onPlatformChange={setActivePlatform}
          />

          <View style={styles.bottomActions}>
            <Pressable
              accessibilityRole="button"
              disabled={actionLoading || saving}
              onPress={() =>
                void saveNow().catch((error: unknown) =>
                  Alert.alert("Could not save draft", getErrorMessage(error, "Please retry.")),
                )
              }
              style={styles.secondaryAction}
            >
              {saving ? (
                <ActivityIndicator color={palette.charcoal} size="small" />
              ) : (
                <Check color={palette.charcoal} size={16} />
              )}
              <Text style={styles.secondaryActionText}>{saving ? "Saving…" : "Save draft"}</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              disabled={actionLoading || saving}
              onPress={() => void openSchedule()}
              style={styles.secondaryAction}
            >
              <Clock3 color={palette.charcoal} size={16} />
              <Text style={styles.secondaryActionText}>Schedule</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ busy: actionLoading || saving }}
              disabled={actionLoading || saving}
              onPress={() => void publishNow()}
              style={styles.primaryAction}
            >
              {actionLoading ? (
                <ActivityIndicator color={palette.surface} />
              ) : (
                <Text style={styles.primaryActionText}>Publish now</Text>
              )}
            </Pressable>
          </View>
          <Text style={styles.deliveryNote}>
            {selectedYoutubeAccounts.length
              ? "YouTube videos are uploaded securely from your Cloudinary media library."
              : "Publishing is disabled until a social platform connector is configured."}
          </Text>
        </ScrollView>
      </KeyboardAvoidingView>

      <Modal
        visible={scheduleOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setScheduleOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.scheduleSheet}>
            <View style={styles.modalHeading}>
              <View>
                <Text style={styles.modalTitle}>Schedule post</Text>
                <Text style={styles.modalSubtitle}>Time is converted to UTC when saved</Text>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Close schedule picker"
                onPress={() => setScheduleOpen(false)}
                style={styles.closeModal}
              >
                <X color={palette.text} size={18} />
              </Pressable>
            </View>
            <View style={styles.dateTabs}>
              {(["date", "time"] as const).map((mode) => (
                <Pressable
                  key={mode}
                  onPress={() => setPickerMode(mode)}
                  style={[styles.dateTab, pickerMode === mode && styles.dateTabActive]}
                >
                  <Text style={[styles.dateTabText, pickerMode === mode && styles.dateTabTextActive]}>
                    {mode === "date" ? "Date" : "Time"}
                  </Text>
                </Pressable>
              ))}
            </View>
            <DateTimePicker
              value={scheduleDate}
              mode={pickerMode}
              display={NativePlatform.OS === "ios" ? "spinner" : "default"}
              minimumDate={new Date(Date.now() + 5 * 60 * 1000)}
              onChange={(_event, value) => {
                if (value) setScheduleDate(value);
                if (NativePlatform.OS !== "ios" && value && pickerMode === "date") {
                  setPickerMode("time");
                }
              }}
              style={styles.datePicker}
            />
            <Text style={styles.scheduleSummary}>
              {scheduleDate.toLocaleString()} ({Intl.DateTimeFormat().resolvedOptions().timeZone})
            </Text>
            <Pressable
              accessibilityRole="button"
              disabled={scheduleLoading}
              onPress={() => void confirmSchedule()}
              style={styles.confirmSchedule}
            >
              {scheduleLoading ? (
                <ActivityIndicator color={palette.surface} />
              ) : (
                <Text style={styles.primaryActionText}>Save schedule</Text>
              )}
            </Pressable>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: palette.background },
  flex: { flex: 1 },
  header: {
    minHeight: 62,
    width: "100%",
    maxWidth: 804,
    alignSelf: "center",
    paddingHorizontal: dashboardSpacing.page,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    borderBottomWidth: 1,
    borderBottomColor: palette.border,
  },
  backButton: {
    width: 38,
    height: 38,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 19,
    backgroundColor: palette.surface,
  },
  headerCopy: { flex: 1 },
  headerTitle: { color: palette.text, fontSize: 17, fontWeight: "700" },
  headerHint: { marginTop: 3, color: palette.secondaryText, fontSize: 10 },
  newButton: {
    width: 38,
    height: 38,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 19,
    backgroundColor: palette.surface,
  },
  errorBanner: {
    marginHorizontal: dashboardSpacing.page,
    marginTop: 10,
    padding: 11,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderRadius: 14,
    backgroundColor: "#F8EDEC",
  },
  errorText: { flex: 1, color: "#8E3F39", fontSize: 11, lineHeight: 16 },
  retryLoad: { color: "#8E3F39", fontSize: 11, fontWeight: "700" },
  content: {
    width: "100%",
    maxWidth: 760,
    alignSelf: "center",
    paddingHorizontal: dashboardSpacing.page,
    paddingTop: 19,
    paddingBottom: 42,
    gap: 25,
  },
  loadingCard: {
    minHeight: 110,
    justifyContent: "center",
    gap: 8,
    padding: 14,
    borderRadius: 18,
    backgroundColor: palette.surface,
  },
  skeletonHeading: { width: "42%", height: 12, borderRadius: 6, backgroundColor: "#E6E6E9" },
  skeletonLine: { width: "86%", height: 10, borderRadius: 5, backgroundColor: "#EEEEF0" },
  skeletonFooter: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  skeletonShortLine: { width: "58%", height: 10, borderRadius: 5, backgroundColor: "#EEEEF0" },
  loadingText: { marginTop: 8, color: palette.secondaryText, fontSize: 11 },
  editorSection: { gap: 11 },
  sectionHeading: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  sectionTitle: { color: palette.text, fontSize: 18, fontWeight: "700" },
  sectionSubtitle: { marginTop: 4, color: palette.secondaryText, fontSize: 12 },
  captionInput: {
    minHeight: 142,
    paddingHorizontal: 14,
    paddingTop: 13,
    paddingBottom: 32,
    borderWidth: 1,
    borderColor: palette.border,
    borderRadius: 18,
    backgroundColor: palette.surface,
    color: palette.text,
    fontSize: 14,
    lineHeight: 21,
  },
  counter: { alignSelf: "flex-end", marginTop: -34, marginRight: 12, color: palette.secondaryText, fontSize: 10 },
  fieldLabel: { color: palette.text, fontSize: 12, fontWeight: "700" },
  topicInput: {
    minHeight: 43,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: palette.border,
    borderRadius: 14,
    backgroundColor: palette.surface,
    color: palette.text,
    fontSize: 12,
  },
  toneList: { gap: 7 },
  toneChip: {
    minHeight: 34,
    paddingHorizontal: 12,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 13,
    backgroundColor: palette.surface,
  },
  toneChipSelected: { backgroundColor: palette.charcoal },
  toneText: { color: palette.secondaryText, fontSize: 11 },
  toneTextSelected: { color: palette.surface, fontWeight: "600" },
  aiActions: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  aiButton: {
    minHeight: 40,
    paddingHorizontal: 11,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderWidth: 1,
    borderColor: "#DFDFE2",
    borderRadius: 14,
    backgroundColor: palette.surface,
  },
  aiButtonText: { color: palette.text, fontSize: 11, fontWeight: "600" },
  inlineError: { color: "#A04B45", fontSize: 11, lineHeight: 16 },
  hashtagHeading: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  hashtagCount: { color: palette.secondaryText, fontSize: 10 },
  hashtagEntry: { flexDirection: "row", alignItems: "center", gap: 8 },
  hashtagInput: {
    flex: 1,
    height: 43,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: palette.border,
    borderRadius: 14,
    backgroundColor: palette.surface,
    color: palette.text,
    fontSize: 12,
  },
  addHashtagButton: {
    width: 42,
    height: 42,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 14,
    backgroundColor: palette.charcoal,
  },
  hashtagList: { flexDirection: "row", flexWrap: "wrap", gap: 7 },
  hashtagChip: {
    minHeight: 30,
    paddingHorizontal: 9,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderRadius: 12,
    backgroundColor: "#E9E9EB",
  },
  hashtagText: { color: palette.text, fontSize: 10, fontWeight: "600" },
  warningCard: { padding: 13, borderRadius: 16, backgroundColor: "#FFF4E8", gap: 5 },
  warningTitle: { color: "#83591F", fontSize: 12, fontWeight: "700" },
  warningText: { color: "#83591F", fontSize: 10, lineHeight: 15 },
  bottomActions: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  secondaryAction: {
    minHeight: 44,
    paddingHorizontal: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    borderWidth: 1,
    borderColor: palette.border,
    borderRadius: 15,
    backgroundColor: palette.surface,
  },
  secondaryActionText: { color: palette.text, fontSize: 11, fontWeight: "600" },
  primaryAction: {
    minHeight: 44,
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 16,
    borderRadius: 15,
    backgroundColor: palette.charcoal,
  },
  primaryActionText: { color: palette.surface, fontSize: 12, fontWeight: "700" },
  deliveryNote: { marginTop: -18, color: palette.secondaryText, fontSize: 10, lineHeight: 15 },
  modalBackdrop: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(20,20,20,0.44)" },
  scheduleSheet: {
    padding: 21,
    paddingBottom: 28,
    borderTopLeftRadius: 25,
    borderTopRightRadius: 25,
    backgroundColor: palette.background,
  },
  modalHeading: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  modalTitle: { color: palette.text, fontSize: 19, fontWeight: "700" },
  modalSubtitle: { marginTop: 4, color: palette.secondaryText, fontSize: 11 },
  closeModal: {
    width: 35,
    height: 35,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 18,
    backgroundColor: palette.surface,
  },
  dateTabs: { flexDirection: "row", gap: 8, marginTop: 17 },
  dateTab: {
    minHeight: 36,
    minWidth: 72,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 13,
    backgroundColor: palette.surface,
  },
  dateTabActive: { backgroundColor: "#E3E3E5" },
  dateTabText: { color: palette.secondaryText, fontSize: 11 },
  dateTabTextActive: { color: palette.text, fontWeight: "700" },
  datePicker: { alignSelf: "center", marginVertical: 8 },
  scheduleSummary: { color: palette.secondaryText, fontSize: 11, textAlign: "center" },
  confirmSchedule: {
    minHeight: 48,
    marginTop: 18,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 15,
    backgroundColor: palette.charcoal,
  },
});
