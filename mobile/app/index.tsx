import { useEffect } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";

import { getSupabaseClient } from "../src/services/supabase";

export default function Index() {
  const router = useRouter();

  useEffect(() => {
    let active = true;
    const redirect = async () => {
      try {
        const { data, error } = await getSupabaseClient().auth.getSession();
        if (error) throw error;
        if (active) router.replace(data.session ? "/dashboard" : "/(auth)/login");
      } catch {
        if (active) router.replace("/(auth)/login");
      }
    };
    void redirect();
    return () => {
      active = false;
    };
  }, [router]);

  return (
    <View style={styles.loading}>
      <ActivityIndicator color="#252525" />
    </View>
  );
}

const styles = StyleSheet.create({
  loading: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#F7F7F8",
  },
});
