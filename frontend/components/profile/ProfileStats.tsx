import { StyleSheet, Text, View } from "react-native";
import { COLORS } from "@/constants/colors";

export default function ProfileStats({ rating, reviewCount, reviewsLoading, reviewsError, activeListings }: {
  rating: number | null; reviewCount: number; reviewsLoading: boolean; reviewsError: string | null; activeListings: number | null;
}) {
  return (
    <View style={styles.container}>
      <View style={styles.stat}>
        <Text style={styles.value}>{reviewsLoading || reviewsError || rating === null ? "—" : `${rating.toFixed(1)} ★`}</Text>
        <Text style={styles.label}>{reviewsLoading ? "Loading reviews…" : reviewsError ? "Reviews unavailable" : `(${reviewCount} ${reviewCount === 1 ? "review" : "reviews"})`}</Text>
      </View>
      <View style={styles.divider} />
      <View style={styles.stat}><Text style={styles.value}>{activeListings ?? "—"}</Text><Text style={styles.label}>Active listings</Text></View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flexDirection: "row", marginHorizontal: 24, marginTop: 28, paddingVertical: 18, backgroundColor: COLORS.cardBackground, borderRadius: 18, borderWidth: 1, borderColor: COLORS.divider },
  stat: { flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 8 },
  value: { color: COLORS.shedYellow, fontSize: 21, fontWeight: "800" },
  label: { color: COLORS.subtitle, fontSize: 13, marginTop: 5, textAlign: "center" },
  divider: { width: 1, backgroundColor: COLORS.divider },
});
