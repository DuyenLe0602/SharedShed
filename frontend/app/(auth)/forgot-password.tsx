import CustomButton from "@/components/CustomButton";
import CustomInput from "@/components/CustomInput";
import Logo from "@/components/Logo";
import { COLORS } from "@/constants/colors";
import { getPasswordResetErrorMessage, requestPasswordReset } from "@/services/auth";
import { isValidEmail } from "@/utils/auth-validation";
import { router } from "expo-router";
import { useRef, useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

export default function ForgotPasswordScreen() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const inFlight = useRef(false);

  const submit = async () => {
    if (inFlight.current || submitted) return;
    if (!isValidEmail(email)) {
      setError("Enter a valid email address.");
      return;
    }
    inFlight.current = true;
    setError("");
    setSending(true);
    try {
      await requestPasswordReset(email);
      setSubmitted(true);
    } catch (cause) {
      setError(getPasswordResetErrorMessage(cause));
    } finally {
      inFlight.current = false;
      setSending(false);
    }
  };

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        <Logo />
        {submitted ? (
          <View style={styles.confirmation} accessibilityLiveRegion="polite">
            <Text style={styles.title}>Check your email</Text>
            <Text style={styles.copy} accessibilityRole="alert">
              If an account exists for that email address, you’ll receive a password reset link. Check your inbox and spam folder.
            </Text>
          </View>
        ) : (
          <>
            <Text style={styles.title}>Reset your password</Text>
            <Text style={styles.copy}>Enter the email address you used to create your SharedShed account.</Text>
            <CustomInput
              accessibilityLabel="Email address" placeholder="Email" keyboardType="email-address"
              autoCapitalize="none" autoCorrect={false} autoComplete="email" textContentType="emailAddress"
              value={email} editable={!sending} invalid={Boolean(error) && !isValidEmail(email)}
              onChangeText={value => { setEmail(value); setError(""); }}
              onSubmitEditing={() => void submit()} returnKeyType="send"
            />
            {error ? <Text style={styles.error} accessibilityRole="alert">{error}</Text> : null}
            <CustomButton title="Send reset link" onPress={() => void submit()} loading={sending} disabled={sending} />
          </>
        )}
        <Pressable accessibilityRole="link" style={styles.back} onPress={() => router.replace("/(auth)/login")}>
          <Text style={styles.backText}>Back to log in</Text>
        </Pressable>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.background },
  container: { flexGrow: 1, justifyContent: "center", padding: 24, paddingVertical: 48 },
  title: { color: COLORS.white, fontSize: 25, fontWeight: "700", textAlign: "center", marginBottom: 12 },
  copy: { color: COLORS.subtitle, fontSize: 16, lineHeight: 24, textAlign: "center", marginBottom: 24 },
  confirmation: { paddingTop: 8 },
  error: { color: COLORS.danger, fontSize: 14, marginBottom: 12 },
  back: { alignSelf: "center", paddingVertical: 14, paddingHorizontal: 16, marginTop: 16 },
  backText: { color: COLORS.sharedBlue, fontSize: 16, fontWeight: "600" },
});
