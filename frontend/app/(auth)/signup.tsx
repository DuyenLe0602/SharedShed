import CustomButton from "@/components/CustomButton";
import CustomInput from "@/components/CustomInput";
import Logo from "@/components/Logo";
import PasswordChecklist from "@/components/PasswordChecklist";
import PasswordInput from "@/components/PasswordInput";
import { COLORS } from "@/constants/colors";
import { useProfileContext } from "@/context/ProfileContext";
import { useUsernameAvailability } from "@/hooks/useUsernameAvailability";
import { auth } from "@/lib/firebase";
import { getAuthErrorMessage } from "@/services/auth";
import { createSignupProfile, UsernameTakenError } from "@/services/user-profile";
import { isStrongPassword, isValidDisplayName, isValidEmail, normalizeUsername } from "@/utils/auth-validation";
import { Link, router, type Href } from "expo-router";
import { createUserWithEmailAndPassword } from "firebase/auth";
import { useState } from "react";
import { Alert, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text } from "react-native";

export default function SignUpScreen() {
  const { refresh } = useProfileContext();
  const [displayName, setDisplayName] = useState("");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const usernameCheck = useUsernameAvailability(username);
  const emailValid = isValidEmail(email);
  const passwordValid = isStrongPassword(password);
  const passwordsMatch = confirmPassword.length > 0 && password === confirmPassword;
  const formValid = isValidDisplayName(displayName) && emailValid && passwordValid && passwordsMatch && usernameCheck.available;

  const handleSignUp = async () => {
    if (!formValid || loading) return;
    setLoading(true);
    try {
      console.info("[SignUp] Creating Firebase account…");
      const credential = await createUserWithEmailAndPassword(auth, email.trim().toLowerCase(), password);
      console.info("[SignUp] ✓ Firebase account created");
      console.info("[SignUp] Creating Firestore profile and reserving username…");
      await createSignupProfile(credential.user, displayName, usernameCheck.normalized);
      console.info("[SignUp] ✓ Profile initialization complete");
      console.info("[SignUp] Loading onboarding state into app context…");
      await refresh();
      console.info("[SignUp] ✓ Onboarding state available");
      console.info("[SignUp] Navigating to onboarding…");
      router.replace("/onboarding" as Href);
      console.info("[SignUp] ✓ Navigation requested");
    } catch (error) {
      console.error("[SignUp] ✗ Account creation flow failed", error);
      if (error instanceof UsernameTakenError && auth.currentUser) {
        Alert.alert("Username already taken", "That username was just claimed. Choose another one to finish your profile.");
        router.replace("/onboarding" as Href);
      } else {
        Alert.alert("Unable to create account", getAuthErrorMessage(error, "Unable to create account. Please try again."));
      }
    } finally {
      setLoading(false);
    }
  };

  const usernameMessage = usernameCheck.validationError
    ? usernameCheck.validationError
    : usernameCheck.status === "checking" ? "Checking availability…"
      : usernameCheck.status === "available" ? "Username is available."
        : usernameCheck.status === "taken" ? "Username already taken."
          : usernameCheck.status === "error" ? "Could not check availability." : " ";

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        <Logo />
        <Text style={styles.subtitle}>Create your account</Text>
        <CustomInput placeholder="Display name" autoCapitalize="words" value={displayName} onChangeText={setDisplayName} maxLength={50} />
        <CustomInput placeholder="Username" autoCapitalize="none" autoCorrect={false} value={username} onChangeText={(value) => setUsername(normalizeUsername(value))} maxLength={20} invalid={usernameCheck.status === "taken" || Boolean(username && usernameCheck.validationError)} />
        <Text style={[styles.helper, usernameCheck.status === "available" && styles.success, (usernameCheck.status === "taken" || usernameCheck.validationError) && styles.error]}>{usernameMessage}</Text>
        <CustomInput placeholder="Email" keyboardType="email-address" autoCapitalize="none" autoCorrect={false} value={email} onChangeText={setEmail} invalid={email.length > 0 && !emailValid} />
        {email.length > 0 && !emailValid && <Text style={styles.errorText}>Enter a valid email address.</Text>}
        <PasswordInput placeholder="Password" value={password} onChangeText={setPassword} />
        <PasswordChecklist password={password} />
        <PasswordInput placeholder="Confirm password" value={confirmPassword} onChangeText={setConfirmPassword} invalid={confirmPassword.length > 0 && !passwordsMatch} />
        {confirmPassword.length > 0 && !passwordsMatch && <Text style={styles.errorText}>Passwords do not match.</Text>}
        <CustomButton title="Create Account" onPress={() => void handleSignUp()} disabled={!formValid} loading={loading} />
        <Link href="/(auth)/login" asChild><Text style={styles.login}>Already have an account? Log In</Text></Link>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.background },
  container: { flexGrow: 1, justifyContent: "center", padding: 24, paddingVertical: 48 },
  subtitle: { color: COLORS.subtitle, textAlign: "center", fontSize: 16, marginBottom: 28 },
  helper: { color: COLORS.subtitle, fontSize: 12, marginTop: -10, marginBottom: 13, marginLeft: 3 },
  success: { color: COLORS.success }, error: { color: COLORS.danger },
  errorText: { color: COLORS.danger, fontSize: 12, marginTop: -10, marginBottom: 13, marginLeft: 3 },
  login: { color: COLORS.sharedBlue, textAlign: "center", marginTop: 24, fontSize: 16, fontWeight: "600" },
});
