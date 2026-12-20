import { useState } from "react";
import { useRouter } from "expo-router";
import { StyleSheet, Text, View } from "react-native";
import { AuthInput } from "../../src/components/AuthInput";
import { AuthLayout } from "../../src/components/AuthLayout";
import { PrimaryButton } from "../../src/components/PrimaryButton";
import { theme } from "../../src/constants/theme";
import { getSupabaseClient } from "../../src/services/supabase";
import {
  validateRegister,
  type FormErrors,
  type RegisterFormValues,
} from "../../src/utils/validation";

const initialValues: RegisterFormValues = {
  fullName: "",
  email: "",
  password: "",
  confirmPassword: "",
};

export default function RegisterScreen() {
  const router = useRouter();
  const [values, setValues] = useState(initialValues);
  const [errors, setErrors] = useState<FormErrors<RegisterFormValues>>({});
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState("");

  function updateField(field: keyof RegisterFormValues, value: string) {
    setValues((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({ ...current, [field]: undefined }));
    setFeedback("");
  }

  async function handleSubmit() {
    const nextErrors = validateRegister(values);
    setErrors(nextErrors);
    setFeedback("");

    if (Object.keys(nextErrors).length > 0) return;

    setLoading(true);
    try {
      const { data, error } = await getSupabaseClient().auth.signUp({
        email: values.email.trim(),
        password: values.password,
        options: { data: { full_name: values.fullName.trim() } },
      });
      if (error) throw error;
      if (data.session) {
        router.replace("/dashboard");
      } else {
        setFeedback("Check your email to confirm your account, then sign in.");
      }
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : "Could not create your account.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthLayout
      footerHref="/(auth)/login"
      footerLink="Login"
      footerPrompt="Already have an account?"
      subtitle="Start managing your social media content smarter."
      title="Create Account"
    >
      <View>
        <AuthInput
          autoCapitalize="words"
          error={errors.fullName}
          label="Full name"
          onChangeText={(value) => updateField("fullName", value)}
          placeholder="Enter your full name"
          textContentType="name"
          editable={!loading}
          value={values.fullName}
        />
        <AuthInput
          error={errors.email}
          keyboardType="email-address"
          label="Email address"
          onChangeText={(value) => updateField("email", value)}
          placeholder="name@example.com"
          textContentType="emailAddress"
          editable={!loading}
          value={values.email}
        />
        <AuthInput
          error={errors.password}
          label="Password"
          onChangeText={(value) => updateField("password", value)}
          placeholder="Create a password"
          secure
          textContentType="newPassword"
          editable={!loading}
          value={values.password}
        />
        <AuthInput
          error={errors.confirmPassword}
          label="Confirm password"
          onChangeText={(value) => updateField("confirmPassword", value)}
          placeholder="Re-enter your password"
          secure
          textContentType="newPassword"
          editable={!loading}
          value={values.confirmPassword}
          returnKeyType="done"
          onSubmitEditing={handleSubmit}
        />

        <PrimaryButton
          label="Create Account"
          loading={loading}
          onPress={handleSubmit}
        />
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
  feedback: {
    color: theme.colors.secondaryText,
    fontSize: 12,
    lineHeight: 18,
    marginTop: 14,
    textAlign: "center",
  },
});
