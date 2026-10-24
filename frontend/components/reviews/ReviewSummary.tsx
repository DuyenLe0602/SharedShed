import { COLORS } from "@/constants/colors";
import { useReviews } from "@/hooks/useReviews";
import { router } from "expo-router";
import { Pressable, StyleSheet, Text } from "react-native";

export default function ReviewSummary({ uid, label }: { uid: string; label?: string }) {
  const { averageRating, reviewCount, loading, error } = useReviews(uid);
  const summary = loading ? "Loading reviews…" : error ? "Reviews unavailable"
    : averageRating === null ? "No reviews yet"
    : `${averageRating.toFixed(1)} ★ · ${reviewCount} ${reviewCount === 1 ? "review" : "reviews"}`;
  return (
    <Pressable onPress={event => {
      event.stopPropagation();
      router.push({ pathname: "/profile/[uid]", params: { uid } });
    }} accessibilityRole="button" accessibilityLabel={`${label ?? "Member"}: ${summary}. View profile and reviews.`}>
      <Text style={styles.summary}>{label ? `${label} · ` : ""}{summary}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  summary: { color: COLORS.shedYellow, fontSize: 13, marginTop: 6, paddingVertical: 4 },
});
