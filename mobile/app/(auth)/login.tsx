import { useState } from "react";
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
import {
  validateLogin,
  type FormErrors,
  type LoginFormValues,
} from "../../src/utils/validation";

const initialValues: LoginFormValues = { email: "", password: "" };

export default function LoginScreen() {
  const [values, setValues] = useState(initialValues);
  const [errors, setErrors] = useState<FormErrors<LoginFormValues>>({});
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState("");

  function updateField(field: keyof LoginFormValues, value: string) {
    setValues((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({ ...current, [field]: undefined }));
    setFeedback("");
  }

  function handleSubmit() {
    const nextErrors = validateLogin(values);
    setErrors(nextErrors);
    setFeedback("");

    if (Object.keys(nextErrors).length > 0) return;

    setLoading(true);
    setTimeout(() => {
      setLoading(false);
      setFeedback("Details validated. Sign-in will be available when the API is connected.");
    }, 450);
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
          editable={!loading}
          value={values.email}
        />
        <AuthInput
          error={errors.password}
          label="Password"
          onChangeText={(value) => updateField("password", value)}
          placeholder="Enter your password"
          secure
          textContentType="password"
          editable={!loading}
          value={values.password}
        />

        <Pressable
          accessibilityRole="button"
          disabled={loading}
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
