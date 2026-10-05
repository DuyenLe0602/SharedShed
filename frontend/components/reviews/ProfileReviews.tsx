import { COLORS } from "@/constants/colors";
import { getUserProfile } from "@/services/user-profile";
import type { Review } from "@/types/review";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";

export default function ProfileReviews({ reviews, loading, error }: {
  reviews: Review[]; loading: boolean; error: string | null;
}) {
  return (
    <View style={styles.section}>
      <Text style={styles.title}>Reviews</Text>
      {loading ? <ActivityIndicator color={COLORS.sharedBlue} />
        : error ? <Text style={styles.error}>Could not load reviews: {error}</Text>
        : !reviews.length ? <Text style={styles.meta}>No reviews yet.</Text>
        : reviews.map(review => <ReviewRow key={review.reviewId} review={review} />)}
    </View>
  );
}

function ReviewRow({ review }: { review: Review }) {
  const [reviewer, setReviewer] = useState<{ uid: string; name: string } | null>(null);
  const displayName = reviewer?.uid === review.reviewerUid ? reviewer.name : "SharedShed member";
  useEffect(() => {
    let cancelled = false;
    void getUserProfile(review.reviewerUid).then(profile => {
      if (!cancelled && profile) setReviewer({ uid: review.reviewerUid, name: profile.displayName });
    }).catch(() => { /* Retain the fallback if the reviewer profile is unavailable. */ });
    return () => { cancelled = true; };
  }, [review.reviewerUid]);

  return (
    <View style={styles.row}>
      <Pressable onPress={() => router.push({ pathname: "/profile/[uid]", params: { uid: review.reviewerUid } })}
        accessibilityRole="button" accessibilityLabel={`View ${displayName}'s profile`}>
        <Text style={styles.name}>{displayName}</Text>
      </Pressable>
      <Text style={styles.stars} accessibilityLabel={`${review.rating} of 5 stars`}>{"★".repeat(review.rating)}{"☆".repeat(5 - review.rating)}</Text>
      {review.comment ? <Text style={styles.comment}>{review.comment}</Text> : null}
      <Text style={styles.meta}>{review.createdAt?.toDate().toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" }) ?? "Just now"}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { marginHorizontal: 24, marginTop: 28 },
  title: { color: COLORS.white, fontSize: 20, fontWeight: "800", marginBottom: 12 },
  row: { padding: 16, marginBottom: 10, borderRadius: 14, borderWidth: 1, borderColor: COLORS.divider, backgroundColor: COLORS.cardBackground },
  name: { color: COLORS.sharedBlue, fontSize: 15, fontWeight: "700" },
  stars: { color: COLORS.shedYellow, marginTop: 6, fontSize: 18 },
  comment: { color: COLORS.white, marginTop: 8, lineHeight: 21 },
  meta: { color: COLORS.subtitle, fontSize: 12, marginTop: 8 },
  error: { color: COLORS.danger },
});
