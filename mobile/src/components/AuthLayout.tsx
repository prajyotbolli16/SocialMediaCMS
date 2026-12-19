import type { ReactNode } from "react";
import { Link } from "expo-router";
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { theme } from "../constants/theme";

type AuthLayoutProps = {
  title: string;
  subtitle: string;
  children: ReactNode;
  footerPrompt: string;
  footerLink: string;
  footerHref: "/(auth)/login" | "/(auth)/register";
};

export function AuthLayout({
  title,
  subtitle,
  children,
  footerPrompt,
  footerLink,
  footerHref,
}: AuthLayoutProps) {
  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        style={styles.keyboardView}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.content}>
            <View style={styles.brand}>
              <View accessibilityLabel="Social Studio logo" style={styles.logo}>
                <View style={styles.logoRow}>
                  <View style={[styles.logoTile, styles.logoTileLarge]} />
                  <View style={[styles.logoTile, styles.logoTileSmall]} />
                </View>
                <View style={styles.logoRow}>
                  <View style={[styles.logoTile, styles.logoTileSmall]} />
                  <View style={[styles.logoTile, styles.logoTileLarge]} />
                </View>
              </View>
              <Text style={styles.brandName}>SOCIAL STUDIO</Text>
            </View>

            <View style={styles.intro}>
              <Text style={styles.title}>{title}</Text>
              <Text style={styles.subtitle}>{subtitle}</Text>
            </View>

            {children}

            <View style={styles.footer}>
              <Text style={styles.footerPrompt}>{footerPrompt}</Text>
              <Link href={footerHref} asChild>
                <Pressable accessibilityRole="link" hitSlop={8}>
                  <Text style={styles.footerLink}>{footerLink}</Text>
                </Pressable>
              </Link>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    backgroundColor: theme.colors.background,
    flex: 1,
  },
  keyboardView: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: "center",
    paddingHorizontal: 26,
    paddingVertical: 28,
  },
  content: {
    alignSelf: "center",
    maxWidth: 440,
    width: "100%",
  },
  brand: {
    alignItems: "center",
    marginBottom: 38,
  },
  logo: {
    alignItems: "center",
    backgroundColor: theme.colors.primary,
    borderRadius: 19,
    height: 58,
    justifyContent: "center",
    marginBottom: 12,
    width: 58,
  },
  logoRow: {
    flexDirection: "row",
    height: 10,
    marginVertical: 2,
    width: 24,
  },
  logoTile: {
    backgroundColor: theme.colors.white,
    borderRadius: 2,
    marginHorizontal: 2,
  },
  logoTileLarge: {
    flex: 1,
  },
  logoTileSmall: {
    flex: 0.6,
    opacity: 0.64,
  },
  brandName: {
    color: theme.colors.secondaryText,
    fontSize: 10,
    fontWeight: "700",
    letterSpacing: 2.2,
  },
  intro: {
    marginBottom: 28,
  },
  title: {
    color: theme.colors.primary,
    fontSize: 30,
    fontWeight: "700",
    letterSpacing: -0.8,
    marginBottom: 9,
  },
  subtitle: {
    color: theme.colors.secondaryText,
    fontSize: 15,
    lineHeight: 22,
  },
  footer: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "center",
    marginTop: 28,
  },
  footerPrompt: {
    color: theme.colors.secondaryText,
    fontSize: 13,
    marginRight: 4,
  },
  footerLink: {
    color: theme.colors.primary,
    fontSize: 13,
    fontWeight: "700",
  },
});
