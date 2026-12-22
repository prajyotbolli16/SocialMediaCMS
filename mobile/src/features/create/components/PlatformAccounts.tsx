import { BriefcaseBusiness, Camera, Check, Music2, Plus, Video } from "lucide-react-native";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";

import { dashboardTheme as palette } from "../../../constants/dashboardTheme";
import type { Platform, SocialAccount } from "../types";

type Props = {
  accounts: SocialAccount[];
  selectedIds: string[];
  connecting: boolean;
  youtubeConnecting: boolean;
  disabled?: boolean;
  onToggle: (id: string) => void;
  onConnectDemo: () => void;
  onConnectYoutube: () => void;
  onDisconnectYoutube: (id: string) => void;
};

function PlatformIcon({ platform }: { platform: Platform }) {
  const Icon =
    platform === "instagram"
      ? Camera
      : platform === "linkedin"
        ? BriefcaseBusiness
        : platform === "tiktok"
          ? Music2
          : Video;
  return <Icon color={palette.charcoal} size={18} />;
}

export function PlatformAccounts({
  accounts,
  selectedIds,
  connecting,
  youtubeConnecting,
  disabled,
  onToggle,
  onConnectDemo,
  onConnectYoutube,
  onDisconnectYoutube,
}: Props) {
  return (
    <View style={styles.section}>
      <View style={styles.heading}>
        <View>
          <Text style={styles.title}>Connected accounts</Text>
          <Text style={styles.subtitle}>Connect or disconnect channels and choose where to publish</Text>
        </View>
        <View style={styles.connectActions}>
          <Pressable
            accessibilityRole="button"
            disabled={youtubeConnecting || disabled}
            onPress={onConnectYoutube}
            style={styles.demoButton}
          >
            {youtubeConnecting ? (
              <ActivityIndicator size="small" color={palette.charcoal} />
            ) : (
              <>
                <Video color={palette.charcoal} size={15} />
                <Text style={styles.demoText}>Connect YouTube</Text>
              </>
            )}
          </Pressable>
          {accounts.length === 0 ? (
            <Pressable
              accessibilityRole="button"
              disabled={connecting || disabled}
              onPress={onConnectDemo}
              style={styles.demoButton}
            >
              {connecting ? (
                <ActivityIndicator size="small" color={palette.charcoal} />
              ) : (
                <>
                  <Plus color={palette.charcoal} size={15} />
                  <Text style={styles.demoText}>Demo accounts</Text>
                </>
              )}
            </Pressable>
          ) : null}
        </View>
      </View>
      {accounts.length === 0 ? (
        <View style={styles.empty}>
          <Text style={styles.emptyTitle}>No accounts connected yet</Text>
          <Text style={styles.emptyCopy}>
            Connect your YouTube channel or add development demo accounts.
          </Text>
        </View>
      ) : (
        <View style={styles.accountList}>
          {accounts.map((account) => {
            const selected = selectedIds.includes(account.id);
            return (
              <View
                key={account.id}
                style={[styles.accountRow, selected && styles.accountSelected]}
              >
                <Pressable
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: selected }}
                  disabled={disabled}
                  onPress={() => onToggle(account.id)}
                  style={({ pressed }) => [styles.accountMain, pressed && styles.pressed]}
                >
                  <View style={styles.platformIcon}>
                    <PlatformIcon platform={account.platform} />
                  </View>
                  <View style={styles.accountText}>
                    <Text style={styles.accountName}>{account.display_name}</Text>
                    <Text style={styles.accountHandle}>
                      {account.platform[0].toUpperCase() + account.platform.slice(1)} · {account.handle}
                      {account.platform === "youtube" ? " · Connected" : account.is_mock ? " · Demo" : ""}
                    </Text>
                  </View>
                  <View style={[styles.checkbox, selected && styles.checkboxSelected]}>
                    {selected ? <Check color={palette.surface} size={14} /> : null}
                  </View>
                </Pressable>
                {account.platform === "youtube" ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Disconnect ${account.display_name}`}
                    disabled={disabled}
                    onPress={() => onDisconnectYoutube(account.id)}
                    style={styles.disconnectButton}
                  >
                    <Text style={styles.disconnectText}>Disconnect</Text>
                  </Pressable>
                ) : null}
              </View>
            );
          })}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: 12 },
  heading: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  connectActions: { flexDirection: "row", alignItems: "center", gap: 6 },
  title: { color: palette.text, fontSize: 18, fontWeight: "700" },
  subtitle: { marginTop: 4, color: palette.secondaryText, fontSize: 12 },
  demoButton: {
    minHeight: 38,
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    borderRadius: 13,
    backgroundColor: palette.surface,
  },
  demoText: { color: palette.text, fontSize: 11, fontWeight: "600" },
  disconnectButton: {
    paddingHorizontal: 7,
    paddingVertical: 6,
    borderRadius: 9,
    backgroundColor: "#F8EDEC",
  },
  disconnectText: { color: "#8E3F39", fontSize: 9, fontWeight: "600" },
  empty: {
    padding: 17,
    borderRadius: 18,
    backgroundColor: palette.surface,
  },
  emptyTitle: { color: palette.text, fontSize: 13, fontWeight: "600" },
  emptyCopy: { marginTop: 5, color: palette.secondaryText, fontSize: 11, lineHeight: 16 },
  accountList: { gap: 8 },
  accountRow: {
    minHeight: 66,
    paddingHorizontal: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderWidth: 1,
    borderColor: palette.border,
    borderRadius: 17,
    backgroundColor: palette.surface,
  },
  accountMain: { flex: 1, minHeight: 64, flexDirection: "row", alignItems: "center", gap: 11 },
  accountSelected: { borderColor: palette.charcoal, backgroundColor: "#FAFAFA" },
  platformIcon: {
    width: 37,
    height: 37,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 13,
    backgroundColor: palette.soft,
  },
  accountText: { flex: 1 },
  accountName: { color: palette.text, fontSize: 12, fontWeight: "700" },
  accountHandle: { marginTop: 4, color: palette.secondaryText, fontSize: 10 },
  checkbox: {
    width: 22,
    height: 22,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#C9C9CD",
    borderRadius: 7,
  },
  checkboxSelected: { borderColor: palette.charcoal, backgroundColor: palette.charcoal },
  pressed: { opacity: 0.82 },
});
