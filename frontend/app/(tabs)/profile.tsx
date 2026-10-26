import UserProfileScreen from "@/screens/UserProfileScreen";
import { auth } from "@/lib/firebase";
import { router } from "expo-router";
import { signOut } from "firebase/auth";
import { Alert, Pressable, Text, View } from "react-native";
import { useEffect, useState } from "react";
import { COLORS } from "@/constants/colors";

export default function ProfileScreen() {
  const [admin, setAdmin] = useState(false);
  useEffect(() => {
    let current = true;
    auth.currentUser?.getIdTokenResult().then(token => { if (current) setAdmin(token.claims.admin === true); }).catch(() => {});
    return () => { current = false; };
  }, []);
  const handleLogout = async () => {
    try {
      await signOut(auth);
      router.replace("/(auth)/login");
    } catch {
      Alert.alert("Logout failed", "Please try again.");
    }
  };
  return <View style={{ flex: 1 }}>
    {admin && <Pressable style={{ padding: 14, backgroundColor: COLORS.cardBackground }} onPress={() => router.push("/admin/deposits")}>
      <Text style={{ color: COLORS.sharedBlue, textAlign: "center" }}>Resolve sandbox deposits (admin)</Text>
    </Pressable>}
    <UserProfileScreen onLogout={handleLogout} />
  </View>;
}
