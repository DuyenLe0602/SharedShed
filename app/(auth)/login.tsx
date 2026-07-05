import { Link, router } from "expo-router";
import { StyleSheet, Text, View } from "react-native";

import CustomButton from "@/components/CustomButton";
import CustomInput from "@/components/CustomInput";
import Logo from "@/components/Logo";

import { COLORS } from "@/constants/colors";

export default function LoginScreen() {
  return (
    <View style={styles.container}>

      <Logo />

      <Text style={styles.subtitle}>
        Neighborhood Tool & Equipment Library
      </Text>

      <CustomInput
        placeholder="Email"
        keyboardType="email-address"
        autoCapitalize="none"
      />

      <CustomInput
        placeholder="Password"
        secureTextEntry
      />

      <CustomButton
        title="Log In"
        onPress={() => router.replace("/(tabs)/home")}
      />

      <Link href="/(auth)/signup" asChild>
        <Text style={styles.signup}>
          Create Account
        </Text>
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