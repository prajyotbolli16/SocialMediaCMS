import { BriefcaseBusiness, Camera, Check, Music2, Plus } from "lucide-react-native";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";

import { dashboardTheme as palette } from "../../../constants/dashboardTheme";
import type { Platform, SocialAccount } from "../types";

type Props = {
  accounts: SocialAccount[];
  selectedIds: string[];
  connecting: boolean;
  disabled?: boolean;
  onToggle: (id: string) => void;
  onConnectDemo: () => void;
};

function PlatformIcon({ platform }: { platform: Platform }) {
  const Icon = platform === "instagram" ? Camera : platform === "linkedin" ? BriefcaseBusiness : Music2;
  return <Icon color={palette.charcoal} size={18} />;
}

export function PlatformAccounts({
  accounts,
  selectedIds,
  connecting,
  disabled,
  onToggle,
  onConnectDemo,
}: Props) {
  return (
    <View style={styles.section}>
      <View style={styles.heading}>
        <View>
          <Text style={styles.title}>Share to</Text>
          <Text style={styles.subtitle}>Choose one or more connected accounts</Text>
        </View>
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
      {accounts.length === 0 ? (
        <View style={styles.empty}>
          <Text style={styles.emptyTitle}>No accounts connected yet</Text>
          <Text style={styles.emptyCopy}>
            Add development demo accounts to preview platform-specific content.
          </Text>
        </View>
      ) : (
        <View style={styles.accountList}>
          {accounts.map((account) => {
            const selected = selectedIds.includes(account.id);
            return (
              <Pressable
                key={account.id}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: selected }}
                disabled={disabled}
                onPress={() => onToggle(account.id)}
                style={({ pressed }) => [
                  styles.accountRow,
                  selected && styles.accountSelected,
                  pressed && styles.pressed,
                ]}
              >
                <View style={styles.platformIcon}>
                  <PlatformIcon platform={account.platform} />
                </View>
                <View style={styles.accountText}>
                  <Text style={styles.accountName}>{account.display_name}</Text>
                  <Text style={styles.accountHandle}>
                    {account.platform[0].toUpperCase() + account.platform.slice(1)} · {account.handle}
                    {account.is_mock ? " · Demo" : ""}
                  </Text>
                </View>
                <View style={[styles.checkbox, selected && styles.checkboxSelected]}>
                  {selected ? <Check color={palette.surface} size={14} /> : null}
                </View>
              </Pressable>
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
    gap: 11,
    borderWidth: 1,
    borderColor: palette.border,
    borderRadius: 17,
    backgroundColor: palette.surface,
  },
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
