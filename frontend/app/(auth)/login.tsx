import CustomButton from "@/components/CustomButton";
import CustomInput from "@/components/CustomInput";
import Logo from "@/components/Logo";
import PasswordInput from "@/components/PasswordInput";
import { COLORS } from "@/constants/colors";
import { auth } from "@/lib/firebase";
import { getAuthErrorMessage } from "@/services/auth";
import { isValidEmail } from "@/utils/auth-validation";
import { Link, router } from "expo-router";
import { signInWithEmailAndPassword } from "firebase/auth";
import { useState } from "react";
import { Alert, KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, View } from "react-native";

export default function LoginScreen() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [touched, setTouched] = useState(false);
  const emailValid = isValidEmail(email);

  const handleLogin = async () => {
    setTouched(true);
    if (!emailValid || !password) return;
    setLoading(true);
    try {
      await signInWithEmailAndPassword(auth, email.trim().toLowerCase(), password);
      router.replace("/(tabs)/home");
    } catch (error) {
      Alert.alert("Unable to log in", getAuthErrorMessage(error, "Unable to log in. Please try again."));
    } finally {
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <View style={styles.container}>
        <Logo />
        <Text style={styles.subtitle}>Neighborhood Tool & Equipment Library</Text>
        <CustomInput placeholder="Email" keyboardType="email-address" autoCapitalize="none" autoCorrect={false} value={email} onChangeText={setEmail} invalid={touched && !emailValid} />
        {touched && !emailValid && <Text style={styles.error}>Enter a valid email address.</Text>}
        <PasswordInput placeholder="Password" value={password} onChangeText={setPassword} onSubmitEditing={() => void handleLogin()} returnKeyType="done" />
        <Pressable accessibilityRole="link" disabled={loading} onPress={() => router.push("/(auth)/forgot-password")} style={styles.forgot}><Text style={styles.forgotText}>Forgot Password?</Text></Pressable>
        <CustomButton title="Log In" onPress={() => void handleLogin()} loading={loading} disabled={!emailValid || !password} />
        <Link href="/(auth)/signup" asChild><Text style={styles.signup}>Create Account</Text></Link>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.background },
  container: { flex: 1, justifyContent: "center", padding: 24 },
  subtitle: { color: COLORS.subtitle, textAlign: "center", marginBottom: 40, fontSize: 16 },
  error: { color: COLORS.danger, fontSize: 12, marginTop: -10, marginBottom: 13, marginLeft: 3 },
  forgot: { alignSelf: "flex-end", marginTop: -4, marginBottom: 13, paddingVertical: 4 },
  forgotText: { color: COLORS.sharedBlue, fontWeight: "700", fontSize: 14 },
  signup: { color: COLORS.sharedBlue, textAlign: "center", marginTop: 24, fontSize: 16, fontWeight: "600" },
});
