import CustomButton from "@/components/CustomButton";
import CustomInput from "@/components/CustomInput";
import Logo from "@/components/Logo";
import { COLORS } from "@/constants/colors";
import { auth } from "@/lib/firebase";
import { Link, router } from "expo-router";
import { createUserWithEmailAndPassword } from "firebase/auth";
import { useState } from "react";
import { Alert, StyleSheet, Text, View } from "react-native";

export default function SignUpScreen() {
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const handleSignUp = async () => {
    if (!firstName || !lastName || !email || !password || !confirmPassword) {
      Alert.alert("Missing information", "Please fill in all fields.");
      return;
    }

    if (password !== confirmPassword) {
      Alert.alert("Password mismatch", "Passwords do not match.");
      return;
    }

    if (password.length < 6) {
      Alert.alert("Weak password", "Password must be at least 6 characters.");
      return;
    }

    try {
      const userCredential = await createUserWithEmailAndPassword(
        auth,
        email,
        password,
      );

      console.log("User created:", userCredential.user);
      Alert.alert("Success", "Account created successfully!");
      router.replace("/(tabs)/home");
    } catch (error) {
      console.log("Sign up error:", error);
      Alert.alert(
        "Sign up failed",
        "Could not create account. Please try again.",
      );
    }
  };

  return (
    <View style={styles.container}>
      <Logo />

      <Text style={styles.subtitle}>Create your account</Text>

      <CustomInput
        placeholder="First Name"
        autoCapitalize="words"
        value={firstName}
        onChangeText={setFirstName}
      />

      <CustomInput
        placeholder="Last Name"
        autoCapitalize="words"
        value={lastName}
        onChangeText={setLastName}
      />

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

      <CustomInput
        placeholder="Confirm Password"
        secureTextEntry
        value={confirmPassword}
        onChangeText={setConfirmPassword}
      />

      <CustomButton title="Create Account" onPress={handleSignUp} />

      <Link href="/(auth)/login" asChild>
        <Text style={styles.login}>Already have an account? Log In</Text>
      </Link>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: "center",
    backgroundColor: COLORS.background,
    padding: 24,
  },

  subtitle: {
    color: COLORS.subtitle,
    textAlign: "center",
    fontSize: 16,
    marginBottom: 30,
  },

  login: {
    color: COLORS.sharedBlue,
    textAlign: "center",
    marginTop: 24,
    fontSize: 16,
    fontWeight: "600",
  },
});
