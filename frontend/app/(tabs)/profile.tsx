import UserProfileScreen from "@/screens/UserProfileScreen";
import { auth } from "@/lib/firebase";
import { router } from "expo-router";
import { signOut } from "firebase/auth";
import { Alert } from "react-native";

export default function ProfileScreen() {
  const handleLogout = async () => {
    try {
      await signOut(auth);
      router.replace("/(auth)/login");
    } catch {
      Alert.alert("Logout failed", "Please try again.");
    }
  };
  return <UserProfileScreen onLogout={handleLogout} />;
}
