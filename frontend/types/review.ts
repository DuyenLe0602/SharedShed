import type { Timestamp } from "firebase/firestore";

export type ReviewerRole = "borrower" | "lender";

export type Review = {
  reviewId: string;
  reservationId: string;
  reviewerUid: string;
  revieweeUid: string;
  reviewerRole: ReviewerRole;
  rating: number;
  comment?: string;
  createdAt: Timestamp;
};

export const MAX_REVIEW_COMMENT_LENGTH = 1000;
