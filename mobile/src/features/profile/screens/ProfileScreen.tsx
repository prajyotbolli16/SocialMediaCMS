import type { User } from "@supabase/supabase-js";
import { useRouter } from "expo-router";
import { ArrowLeft, CalendarDays, Fingerprint, Mail, ShieldCheck } from "lucide-react-native";
import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { dashboardSpacing, dashboardTheme as palette } from "../../../constants/dashboardTheme";
import { getSupabaseClient } from "../../../services/supabase";

function getDisplayName(user: User) {
  for (const key of ["full_name", "name", "display_name"]) {
    const value = user.user_metadata[key];
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return user.email ?? "User";
}

function getProvider(user: User) {
  const provider = user.app_metadata.provider;
  return typeof provider === "string" ? provider : "email";
}

function formatDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Unavailable" : date.toLocaleDateString();
}

export default function ProfileScreen() {
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [signingOut, setSigningOut] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const loadUser = async () => {
      try {
        const { data, error: authError } = await getSupabaseClient().auth.getUser();
        if (authError) throw authError;
        if (!data.user) throw new Error("Sign in to view your account details.");
        if (active) setUser(data.user);
      } catch (loadError) {
        if (active) {
          setError(loadError instanceof Error ? loadError.message : "Account details could not be loaded.");
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void loadUser();
    return () => {
      active = false;
    };
  }, []);

  const signOut = async () => {
    setSigningOut(true);
    setError(null);
    try {
      const { error: authError } = await getSupabaseClient().auth.signOut();
      if (authError) throw authError;
      router.replace("/(auth)/login");
    } catch (signOutError) {
      setError(signOutError instanceof Error ? signOutError.message : "Could not sign out.");
    } finally {
      setSigningOut(false);
    }
  };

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
        <View>
          <Text style={styles.title}>User</Text>
          <Text style={styles.subtitle}>Your account details</Text>
        </View>
      </View>

      <View style={styles.content}>
        {loading ? (
          <View style={styles.stateCard}>
            <ActivityIndicator color={palette.charcoal} />
            <Text style={styles.bodyText}>Loading account details…</Text>
          </View>
        ) : user ? (
          <>
            <View style={styles.identityCard}>
              <View style={styles.avatar}>
                <Text style={styles.avatarText}>{getDisplayName(user).slice(0, 1).toUpperCase()}</Text>
              </View>
              <Text style={styles.name}>{getDisplayName(user)}</Text>
              <Text style={styles.email}>{user.email ?? "No email address"}</Text>
            </View>

            <View style={styles.detailsCard}>
              <DetailRow icon={Mail} label="Email" value={user.email ?? "Unavailable"} />
              <DetailRow
                icon={ShieldCheck}
                label="Email status"
                value={user.email_confirmed_at ? "Verified" : "Confirmation pending"}
              />
              <DetailRow icon={Fingerprint} label="Sign-in method" value={getProvider(user)} />
              <DetailRow icon={CalendarDays} label="Account created" value={formatDate(user.created_at)} />
              <DetailRow icon={Fingerprint} label="User ID" value={user.id} selectable />
            </View>

            <Text style={styles.securityNote}>
              Passwords and access tokens are never displayed here. Supabase Auth manages your sign-in credentials securely.
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ busy: signingOut }}
              disabled={signingOut}
              onPress={() => void signOut()}
              style={styles.signOutButton}
            >
              {signingOut ? (
                <ActivityIndicator color={palette.surface} />
              ) : (
                <Text style={styles.signOutText}>Sign out</Text>
              )}
            </Pressable>
          </>
        ) : (
          <View style={styles.stateCard}>
            <Text style={styles.stateTitle}>Account unavailable</Text>
            <Text style={styles.bodyText}>{error ?? "Sign in to view your account details."}</Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => router.replace("/(auth)/login")}
              style={styles.signOutButton}
            >
              <Text style={styles.signOutText}>Go to login</Text>
            </Pressable>
          </View>
        )}
        {error && user ? <Text style={styles.errorText}>{error}</Text> : null}
      </View>
    </SafeAreaView>
  );
}

function DetailRow({
  icon: Icon,
  label,
  value,
  selectable = false,
}: {
  icon: typeof Mail;
  label: string;
  value: string;
  selectable?: boolean;
}) {
  return (
    <View style={styles.detailRow}>
      <View style={styles.detailIcon}>
        <Icon color={palette.secondaryText} size={16} />
      </View>
      <View style={styles.detailCopy}>
        <Text style={styles.detailLabel}>{label}</Text>
        <Text selectable={selectable} style={styles.detailValue}>
          {value}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: palette.background },
  header: {
    minHeight: 68,
    paddingHorizontal: dashboardSpacing.page,
    flexDirection: "row",
    alignItems: "center",
    gap: 13,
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
  title: { color: palette.text, fontSize: 19, fontWeight: "700" },
  subtitle: { marginTop: 3, color: palette.secondaryText, fontSize: 11 },
  content: { flex: 1, gap: 14, padding: dashboardSpacing.page },
  identityCard: {
    alignItems: "center",
    gap: 7,
    padding: 22,
    borderRadius: 20,
    backgroundColor: palette.surface,
  },
  avatar: {
    width: 64,
    height: 64,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 4,
    borderRadius: 32,
    backgroundColor: palette.charcoal,
  },
  avatarText: { color: palette.surface, fontSize: 24, fontWeight: "700" },
  name: { color: palette.text, fontSize: 18, fontWeight: "700" },
  email: { color: palette.secondaryText, fontSize: 12 },
  detailsCard: { paddingHorizontal: 15, borderRadius: 18, backgroundColor: palette.surface },
  detailRow: {
    minHeight: 60,
    flexDirection: "row",
    alignItems: "center",
    gap: 11,
    borderBottomWidth: 1,
    borderBottomColor: palette.border,
  },
  detailIcon: {
    width: 32,
    height: 32,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 11,
    backgroundColor: palette.background,
  },
  detailCopy: { flex: 1, gap: 3 },
  detailLabel: { color: palette.secondaryText, fontSize: 10 },
  detailValue: { color: palette.text, fontSize: 12, fontWeight: "600" },
  securityNote: { color: palette.secondaryText, fontSize: 11, lineHeight: 16 },
  signOutButton: {
    minHeight: 46,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 16,
    backgroundColor: palette.charcoal,
  },
  signOutText: { color: palette.surface, fontSize: 13, fontWeight: "700" },
  stateCard: {
    alignItems: "center",
    gap: 12,
    padding: 22,
    borderRadius: 18,
    backgroundColor: palette.surface,
  },
  stateTitle: { color: palette.text, fontSize: 15, fontWeight: "700" },
  bodyText: { color: palette.secondaryText, fontSize: 12, lineHeight: 18, textAlign: "center" },
  errorText: { color: "#8E3F39", fontSize: 12, lineHeight: 17 },
});
