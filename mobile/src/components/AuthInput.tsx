import { useState } from "react";
import {
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type KeyboardTypeOptions,
  type TextInputProps,
} from "react-native";
import { theme } from "../constants/theme";

type AuthInputProps = {
  label: string;
  placeholder: string;
  value: string;
  onChangeText: (value: string) => void;
  error?: string;
  secure?: boolean;
  keyboardType?: KeyboardTypeOptions;
  autoCapitalize?: TextInputProps["autoCapitalize"];
  textContentType?: TextInputProps["textContentType"];
  editable?: boolean;
  returnKeyType?: TextInputProps["returnKeyType"];
  onSubmitEditing?: TextInputProps["onSubmitEditing"];
};

export function AuthInput({
  label,
  placeholder,
  value,
  onChangeText,
  error,
  secure = false,
  keyboardType = "default",
  autoCapitalize = "none",
  textContentType,
  editable = true,
  returnKeyType = "next",
  onSubmitEditing,
}: AuthInputProps) {
  const [passwordVisible, setPasswordVisible] = useState(false);

  return (
    <View style={styles.container}>
      <Text style={styles.label}>{label}</Text>
      <View style={[styles.field, error ? styles.fieldError : null]}>
        <TextInput
          accessibilityLabel={label}
          autoCapitalize={autoCapitalize}
          autoCorrect={false}
          editable={editable}
          keyboardType={keyboardType}
          onSubmitEditing={onSubmitEditing}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor={theme.colors.secondaryText}
          returnKeyType={returnKeyType}
          secureTextEntry={secure && !passwordVisible}
          style={styles.input}
          textContentType={textContentType}
          value={value}
        />
        {secure ? (
          <Pressable
            accessibilityLabel={passwordVisible ? "Hide password" : "Show password"}
            accessibilityRole="button"
            hitSlop={10}
            onPress={() => setPasswordVisible((visible) => !visible)}
            style={styles.visibilityButton}
          >
            <Text style={styles.visibilityText}>{passwordVisible ? "HIDE" : "SHOW"}</Text>
          </Pressable>
        ) : null}
      </View>
      {error ? <Text style={styles.errorText}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginBottom: 17,
  },
  label: {
    color: theme.colors.primary,
    fontSize: 13,
    fontWeight: "600",
    marginBottom: 8,
  },
  field: {
    alignItems: "center",
    backgroundColor: theme.colors.white,
    borderColor: theme.colors.inputBorder,
    borderRadius: theme.radius.input,
    borderWidth: 1,
    flexDirection: "row",
    minHeight: 56,
    paddingHorizontal: 16,
  },
  fieldError: {
    borderColor: theme.colors.primary,
  },
  input: {
    color: theme.colors.primary,
    flex: 1,
    fontSize: 15,
    minHeight: 54,
    paddingVertical: 0,
  },
  visibilityButton: {
    marginLeft: 10,
    paddingVertical: 8,
  },
  visibilityText: {
    color: theme.colors.secondaryText,
    fontSize: 10,
    fontWeight: "700",
    letterSpacing: 0.7,
  },
  errorText: {
    color: theme.colors.primary,
    fontSize: 12,
    marginTop: 6,
  },
});
