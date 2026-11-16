import { Redirect } from "expo-router";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { useProfileContext } from "@/context/ProfileContext";
import { useTerms } from "@/context/TermsContext";
import { termsDestination } from "@/utils/terms";
import { declineTerms } from "@/services/terms";
import { COLORS } from "@/constants/colors";

export default function Index() {
  const { user, profile, loading, error, refresh } = useProfileContext();
  const access = useTerms();
  if (loading || access.loading) return <View style={styles.center}><ActivityIndicator color={COLORS.sharedBlue} /><Text style={styles.text}>Checking Terms acceptance…</Text>{user && <Pressable accessibilityRole="button" onPress={() => void declineTerms().catch(() => access.retry())}><Text style={styles.link}>Return to login</Text></Pressable>}</View>;
  if (access.error || (user && (error || !profile))) return <View style={styles.center}>
    <Text style={styles.text}>{access.error || "Your profile could not be loaded. Please retry."}</Text>
    <Pressable accessibilityRole="button" onPress={() => { access.retry(); void refresh().catch(() => undefined); }}><Text style={styles.link}>Retry</Text></Pressable>
    <Pressable accessibilityRole="button" onPress={() => void declineTerms().catch(() => access.retry())}><Text style={styles.link}>Return to login</Text></Pressable>
  </View>;
  return <Redirect href={termsDestination(Boolean(user), access.data, Boolean(profile?.onboardingCompleted))} />;
}
const styles = StyleSheet.create({ center: { flex: 1, justifyContent: "center", alignItems: "center", padding: 24, backgroundColor: COLORS.background, gap: 16 }, text: { color: COLORS.white, textAlign: "center" }, link: { color: COLORS.sharedBlue, padding: 12 } });
