import { COLORS } from "@/constants/colors";
import { auth } from "@/lib/firebase";
import { submitReview, subscribeToReservationReview } from "@/services/review-service";
import type { Reservation } from "@/types/reservation";
import { MAX_REVIEW_COMMENT_LENGTH, type Review, type ReviewerRole } from "@/types/review";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from "react-native";

export default function ReservationReview({ reservation, role }: {
  reservation: Reservation; role: ReviewerRole;
}) {
  const reviewerUid = auth.currentUser?.uid;
  const ownUid = role === "borrower" ? reservation.borrowerUid : reservation.ownerUid;
  const revieweeUid = role === "borrower" ? reservation.ownerUid : reservation.borrowerUid;
  const eligible = reservation.status === "completed" && reviewerUid === ownUid && ownUid !== revieweeUid;
  if (!eligible || !reviewerUid) return null;
  return <ReviewForm key={`${reservation.reservationId}_${reviewerUid}`} reservation={reservation} role={role} reviewerUid={reviewerUid} />;
}

function ReviewForm({ reservation, role, reviewerUid }: {
  reservation: Reservation; role: ReviewerRole; reviewerUid: string;
}) {
  const [reviewState, setReviewState] = useState<{
    attempt: number; review: Review | null; loading: boolean; error: string | null;
  }>({ attempt: 0, review: null, loading: true, error: null });
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [retry, setRetry] = useState(0);
  const submitting = useRef(false);
  const { review } = reviewState;
  const loading = reviewState.loading || reviewState.attempt !== retry;
  const error = reviewState.error ?? submitError;

  useEffect(() => {
    return subscribeToReservationReview(reservation.reservationId, reviewerUid,
      review => setReviewState({ attempt: retry, review, loading: false, error: null }),
      cause => setReviewState({ attempt: retry, review: null, loading: false, error: cause.message }),
    );
  }, [reviewerUid, reservation.reservationId, retry]);

  if (loading) return <ActivityIndicator color={COLORS.sharedBlue} accessibilityLabel="Loading your review" />;
  if (review || submitted) return (
    <View style={styles.section}>
      <Text style={styles.success}>Review submitted · {review?.rating ?? rating} ★</Text>
      <Text style={styles.hint}>Thank you for reviewing your {role === "borrower" ? "lender" : "borrower"}.</Text>
    </View>
  );

  const submit = async () => {
    if (submitting.current || rating < 1) return;
    submitting.current = true;
    setBusy(true);
    setSubmitError(null);
    try {
      await submitReview(reservation.reservationId, rating, comment);
      setSubmitted(true);
    } catch (cause) {
      setSubmitError(cause instanceof Error ? cause.message : "Could not submit your review.");
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  };

  return (
    <View style={styles.section}>
      {error && <Text style={styles.error}>{error}</Text>}
      {!open ? (
        <Pressable style={styles.button} onPress={() => {
          if (reviewState.error) setRetry(value => value + 1);
          else { setSubmitError(null); setOpen(true); }
        }} accessibilityRole="button">
          <Text style={styles.buttonText}>{reviewState.error ? "Retry loading review" : "Leave Review"}</Text>
        </Pressable>
      ) : (
        <>
          <Text style={styles.title}>Review your {role === "borrower" ? "lender" : "borrower"}</Text>
          <View style={styles.stars}>
            {[1, 2, 3, 4, 5].map(star => (
              <Pressable key={star} disabled={busy} onPress={() => setRating(star)}
                accessibilityRole="button" accessibilityLabel={`Rate ${star} ${star === 1 ? "star" : "stars"}`}
                accessibilityState={{ selected: rating === star, disabled: busy }}>
                <Text style={[styles.star, star <= rating && styles.selectedStar]}>{star <= rating ? "★" : "☆"}</Text>
              </Pressable>
            ))}
          </View>
          <Text style={styles.hint}>{rating ? `${rating} of 5 stars selected` : "Choose a star rating"}</Text>
          <TextInput value={comment} onChangeText={setComment} multiline editable={!busy}
            maxLength={MAX_REVIEW_COMMENT_LENGTH} placeholder="Add a comment (optional)"
            placeholderTextColor={COLORS.subtitle} style={styles.input} accessibilityLabel="Optional review comment" />
          <Text style={styles.hint}>{comment.length}/{MAX_REVIEW_COMMENT_LENGTH}</Text>
          <Pressable style={[styles.button, (!rating || busy) && styles.disabled]}
            disabled={!rating || busy} onPress={() => void submit()} accessibilityRole="button">
            {busy ? <ActivityIndicator color={COLORS.buttonText} /> : <Text style={styles.buttonText}>Submit Review</Text>}
          </Pressable>
          <Pressable disabled={busy} onPress={() => { setSubmitError(null); setOpen(false); }} accessibilityRole="button">
            <Text style={styles.cancel}>Cancel</Text>
          </Pressable>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { marginTop: 18, paddingTop: 16, borderTopWidth: 1, borderTopColor: COLORS.divider },
  title: { color: COLORS.white, fontSize: 17, fontWeight: "700" },
  hint: { color: COLORS.subtitle, fontSize: 13, marginVertical: 6 },
  stars: { flexDirection: "row", gap: 12, marginTop: 12 },
  star: { fontSize: 34, color: COLORS.subtitle }, selectedStar: { color: COLORS.shedYellow },
  input: { backgroundColor: COLORS.inputBackground, borderWidth: 1, borderColor: COLORS.inputBorder,
    borderRadius: 10, color: COLORS.white, padding: 12, minHeight: 100, textAlignVertical: "top", marginTop: 8 },
  button: { backgroundColor: COLORS.sharedBlue, borderRadius: 10, padding: 13, alignItems: "center", marginTop: 8 },
  buttonText: { color: COLORS.buttonText, fontWeight: "700" }, disabled: { opacity: 0.5 },
  success: { color: COLORS.shedYellow, fontWeight: "700" }, error: { color: COLORS.danger, marginBottom: 8 },
  cancel: { color: COLORS.subtitle, textAlign: "center", padding: 12 },
});
