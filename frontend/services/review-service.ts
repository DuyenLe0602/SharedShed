import { auth, db } from "@/lib/firebase";
import { createNotification } from "@/services/notifications-service";
import type { Reservation } from "@/types/reservation";
import { MAX_REVIEW_COMMENT_LENGTH, type Review, type ReviewerRole } from "@/types/review";
import {
  collection, doc, onSnapshot, query, runTransaction, serverTimestamp, where,
  type Unsubscribe,
} from "firebase/firestore";

export function reviewDocumentId(reservationId: string, reviewerUid: string) {
  return `${reservationId}_${reviewerUid}`;
}

export function summarizeReviews(reviews: Pick<Review, "rating">[]) {
  return {
    averageRating: reviews.length
      ? reviews.reduce((sum, review) => sum + review.rating, 0) / reviews.length
      : null,
    reviewCount: reviews.length,
  };
}

export function subscribeToUserReviews(
  uid: string,
  onData: (reviews: Review[]) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  return onSnapshot(query(collection(db, "reviews"), where("revieweeUid", "==", uid)), snapshot => {
    const reviews = snapshot.docs.map(item => ({ reviewId: item.id, ...item.data() }) as Review);
    reviews.sort((a, b) => (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0));
    onData(reviews);
  }, onError);
}

export function subscribeToReservationReview(
  reservationId: string,
  reviewerUid: string,
  onData: (review: Review | null) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  return onSnapshot(doc(db, "reviews", reviewDocumentId(reservationId, reviewerUid)), snapshot => {
    onData(snapshot.exists() ? { reviewId: snapshot.id, ...snapshot.data() } as Review : null);
  }, onError);
}

export async function submitReview(reservationId: string, rating: number, comment = "") {
  const reviewerUid = auth.currentUser?.uid;
  if (!reviewerUid) throw new Error("You must be signed in to leave a review.");
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    throw new Error("Choose a rating from 1 to 5 stars.");
  }
  const cleanComment = comment.trim();
  if (cleanComment.length > MAX_REVIEW_COMMENT_LENGTH) {
    throw new Error(`Comments must be ${MAX_REVIEW_COMMENT_LENGTH} characters or fewer.`);
  }
  const reviewId = reviewDocumentId(reservationId, reviewerUid);
  const saved = await runTransaction(db, async transaction => {
    const reservationSnapshot = await transaction.get(doc(db, "reservations", reservationId));
    const reviewRef = doc(db, "reviews", reviewId);
    const existing = await transaction.get(reviewRef);
    if (!reservationSnapshot.exists()) throw new Error("This reservation no longer exists.");
    const reservation = reservationSnapshot.data() as Reservation;
    if (reservation.status !== "completed") throw new Error("Reviews unlock after the reservation is completed.");
    let reviewerRole: ReviewerRole;
    let revieweeUid: string;
    if (reviewerUid === reservation.borrowerUid) {
      reviewerRole = "borrower";
      revieweeUid = reservation.ownerUid;
    } else if (reviewerUid === reservation.ownerUid) {
      reviewerRole = "lender";
      revieweeUid = reservation.borrowerUid;
    } else {
      throw new Error("Only participants can review this reservation.");
    }
    if (reviewerUid === revieweeUid) throw new Error("You cannot review yourself.");
    if (existing.exists()) throw new Error("You have already reviewed this reservation.");
    transaction.set(reviewRef, {
      reservationId, reviewerUid, revieweeUid, reviewerRole, rating,
      ...(cleanComment ? { comment: cleanComment } : {}),
      createdAt: serverTimestamp(),
    });
    return { revieweeUid, listingId: reservation.listingId };
  });

  // A notification is best effort; the saved review remains successful.
  try {
    await createNotification({
      userId: saved.revieweeUid,
      type: "review_received",
      title: "New review received",
      body: `You received a new ${rating}-star review.`,
      reservationId,
      listingId: saved.listingId,
      relatedUserId: reviewerUid,
    }, `review_${reviewId}`);
  } catch (error) {
    console.warn("Review saved, but its notification could not be sent.", error);
  }
  return reviewId;
}
