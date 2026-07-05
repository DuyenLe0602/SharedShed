import { Link } from "expo-router";
import { StyleSheet, Text, View } from "react-native";

import CustomButton from "@/components/CustomButton";
import CustomInput from "@/components/CustomInput";
import Logo from "@/components/Logo";
import { COLORS } from "@/constants/colors";

export default function SignUpScreen() {
  return (
    <View style={styles.container}>
      <Logo />

      <Text style={styles.subtitle}>Create your account</Text>

      <CustomInput
        placeholder="First Name"
        autoCapitalize="words"
      />

      <CustomInput
        placeholder="Last Name"
        autoCapitalize="words"
      />

      <CustomInput
        placeholder="Email"
        keyboardType="email-address"
        autoCapitalize="none"
      />

      <CustomInput
        placeholder="Password"
        secureTextEntry
      />

      <CustomInput
        placeholder="Confirm Password"
        secureTextEntry
      />

      <CustomButton
        title="Create Account"
        onPress={() => {
          // We'll connect this to Firebase/Supabase later
        }}
      />

      <Link href="/(auth)/login" asChild>
        <Text style={styles.login}>
          Already have an account? Log In
        </Text>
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