import { subscribeToUserReviews, summarizeReviews } from "@/services/review-service";
import type { Review } from "@/types/review";
import { useEffect, useState } from "react";

export function useReviews(uid?: string) {
  const [state, setState] = useState<{
    uid?: string; reviews: Review[]; loading: boolean; error: string | null;
  }>({ uid, reviews: [], loading: Boolean(uid), error: null });

  useEffect(() => {
    if (!uid) return;
    return subscribeToUserReviews(uid,
      reviews => setState({ uid, reviews, loading: false, error: null }),
      error => setState({ uid, reviews: [], loading: false, error: error.message }),
    );
  }, [uid]);

  const current = state.uid === uid ? state : {
    reviews: [], loading: Boolean(uid), error: null,
  };
  return { ...current, ...summarizeReviews(current.reviews) };
}
