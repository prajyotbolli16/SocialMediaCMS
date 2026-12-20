import { useState } from "react";
import { useRouter } from "expo-router";
import {
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { AuthInput } from "../../src/components/AuthInput";
import { AuthLayout } from "../../src/components/AuthLayout";
import { PrimaryButton } from "../../src/components/PrimaryButton";
import { theme } from "../../src/constants/theme";
import { getSupabaseClient } from "../../src/services/supabase";
import {
  validateLogin,
  type FormErrors,
  type LoginFormValues,
} from "../../src/utils/validation";

const initialValues: LoginFormValues = { email: "", password: "" };

export default function LoginScreen() {
  const router = useRouter();
  const [values, setValues] = useState(initialValues);
  const [errors, setErrors] = useState<FormErrors<LoginFormValues>>({});
  const [feedback, setFeedback] = useState("");
  const [loading, setLoading] = useState(false);

  function updateField(field: keyof LoginFormValues, value: string) {
    setValues((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({ ...current, [field]: undefined }));
    setFeedback("");
  }

  async function handleSubmit() {
    const nextErrors = validateLogin(values);
    setErrors(nextErrors);
    setFeedback("");

    if (Object.keys(nextErrors).length > 0) return;

    setLoading(true);
    try {
      const { error } = await getSupabaseClient().auth.signInWithPassword({
        email: values.email.trim(),
        password: values.password,
      });
      if (error) throw error;
      router.replace("/dashboard");
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : "Could not sign in.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthLayout
      footerHref="/(auth)/register"
      footerLink="Register"
      footerPrompt="Don't have an account?"
      subtitle="Sign in to manage your social media content."
      title="Welcome Back!"
    >
      <View>
        <AuthInput
          autoCapitalize="none"
          error={errors.email}
          keyboardType="email-address"
          label="Email address"
          onChangeText={(value) => updateField("email", value)}
          placeholder="name@example.com"
          textContentType="emailAddress"
          value={values.email}
        />
        <AuthInput
          error={errors.password}
          label="Password"
          onChangeText={(value) => updateField("password", value)}
          placeholder="Enter your password"
          secure
          textContentType="password"
          value={values.password}
        />

        <Pressable
          accessibilityRole="button"
          hitSlop={8}
          onPress={() => setFeedback("Password recovery will be available when the API is connected.")}
          style={styles.forgotButton}
        >
          <Text style={styles.forgotText}>Forgot Password?</Text>
        </Pressable>

        <PrimaryButton label="Login" loading={loading} onPress={handleSubmit} />
        {feedback ? (
          <Text accessibilityLiveRegion="polite" style={styles.feedback}>
            {feedback}
          </Text>
        ) : null}
      </View>
    </AuthLayout>
  );
}

const styles = StyleSheet.create({
  forgotButton: {
    alignSelf: "flex-end",
    marginBottom: 18,
    marginTop: -4,
    paddingVertical: 6,
  },
  forgotText: {
    color: theme.colors.primary,
    fontSize: 13,
    fontWeight: "600",
  },
  feedback: {
    color: theme.colors.secondaryText,
    fontSize: 12,
    lineHeight: 18,
    marginTop: 14,
    textAlign: "center",
  },
});
