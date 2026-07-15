import { auth } from "@/lib/firebase";
import { Link, router } from "expo-router";
import { signInWithEmailAndPassword } from "firebase/auth";
import { useState } from "react";
import { Alert, StyleSheet, Text, View } from "react-native";

import CustomButton from "@/components/CustomButton";
import CustomInput from "@/components/CustomInput";
import Logo from "@/components/Logo";

import { COLORS } from "@/constants/colors";

export default function LoginScreen() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const handleLogin = async () => {
    if (!email || !password) {
      Alert.alert(
        "Missing information",
        "Please enter your email and password.",
      );
      return;
    }

    try {
      await signInWithEmailAndPassword(auth, email, password);
      router.replace("/(tabs)/home");
    } catch (error) {
      console.log("Login error:", error);
      Alert.alert("Login failed", "Invalid email or password.");
    }
  };

  return (
    <View style={styles.container}>
      <Logo />

      <Text style={styles.subtitle}>Neighborhood Tool & Equipment Library</Text>

      <CustomInput
        placeholder="Email"
        keyboardType="email-address"
        autoCapitalize="none"
        value={email}
        onChangeText={setEmail}
      />

      <CustomInput
        placeholder="Password"
        secureTextEntry
        value={password}
        onChangeText={setPassword}
      />

      <CustomButton title="Log In" onPress={handleLogin} />

      <Link href="/(auth)/signup" asChild>
        <Text style={styles.signup}>Create Account</Text>
      </Link>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: "center",
    padding: 24,
    backgroundColor: COLORS.background,
  },

  subtitle: {
    color: COLORS.subtitle,
    textAlign: "center",
    marginBottom: 40,
    fontSize: 16,
  },

  signup: {
    color: COLORS.sharedBlue,
    textAlign: "center",
    marginTop: 24,
    fontSize: 16,
    fontWeight: "600",
  },
});
