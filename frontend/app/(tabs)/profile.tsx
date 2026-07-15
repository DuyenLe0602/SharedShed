import CustomButton from "@/components/CustomButton";
import { COLORS } from "@/constants/colors";
import { auth } from "@/lib/firebase";
import { router } from "expo-router";
import { signOut } from "firebase/auth";
import { Alert, StyleSheet, Text, View } from "react-native";

export default function Screen() {
  const handleLogout = async () => {
    try {
      await signOut(auth);
      router.replace("/(auth)/login");
    } catch (error) {
      console.log("Logout error:", error);
      Alert.alert("Logout failed", "Please try again.");
    }
  };
  return (
    <View style={styles.container}>
      <Text style={styles.title}>Profile</Text>

      <CustomButton title="Log Out" onPress={handleLogout} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
    justifyContent: "center",
    alignItems: "center",
  },
  title: {
    color: COLORS.white,
    fontSize: 28,
    fontWeight: "bold",
    marginBottom: 30,
  },
});
