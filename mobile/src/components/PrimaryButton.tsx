import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
} from "react-native";
import { theme } from "../constants/theme";

type PrimaryButtonProps = {
  label: string;
  loading: boolean;
  onPress: () => void;
};

export function PrimaryButton({ label, loading, onPress }: PrimaryButtonProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: loading, busy: loading }}
      disabled={loading}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        pressed && !loading ? styles.pressed : null,
        loading ? styles.loading : null,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={theme.colors.white} />
      ) : (
        <Text style={styles.label}>{label}</Text>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    alignItems: "center",
    backgroundColor: theme.colors.primary,
    borderRadius: theme.radius.button,
    justifyContent: "center",
    minHeight: 58,
    marginTop: 8,
    shadowColor: "#000000",
    shadowOffset: { width: 0, height: 7 },
    shadowOpacity: 0.12,
    shadowRadius: 12,
    elevation: 3,
  },
  pressed: {
    opacity: 0.88,
    transform: [{ scale: 0.99 }],
  },
  loading: {
    opacity: 0.82,
  },
  label: {
    color: theme.colors.white,
    fontSize: 15,
    fontWeight: "700",
    letterSpacing: 0.2,
  },
});
