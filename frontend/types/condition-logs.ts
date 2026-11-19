import type { Timestamp } from "firebase/firestore";

export type ConditionLogStage = "before_handoff" | "before_return";

export type ConditionRating = "excellent" | "good" | "fair" | "damaged";

export type ConditionLogPhoto = {
  imageUrl: string;
  capturedAt: Timestamp;
};

export type ConditionLog = {
  reservationId: string;
  listingId: string;

  stage: ConditionLogStage;

  createdByUid: string;

  condition: ConditionRating;

  notes: string;

  photos: ConditionLogPhoto[];

  createdAt: Timestamp;
};
