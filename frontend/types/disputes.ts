import type { Timestamp } from "firebase/firestore";

export type DisputeReason =
  | "item_damaged"
  | "item_not_working"
  | "missing_parts"
  | "item_not_received"
  | "item_not_returned"
  | "other";

export type DisputeStatus =
  | "open"
  | "awaiting_response"
  | "under_review"
  | "resolved"
  | "closed";

export type DisputeResolution =
  | "no_action"
  | "full_refund"
  | "partial_refund"
  | "deposit_deduction"
  | null;

export interface Dispute {
  disputeId: string;

  reservationId: string;
  listingId: string;

  lenderUid: string;
  borrowerUid: string;
  createdByUid: string;

  reason: DisputeReason;
  description: string;
  status: DisputeStatus;

  // Original condition logs are retrieved
  // using the reservationId.
  evidencePaths: string[];

  // Response from the other participant.
  response: string | null;
  responseEvidenceUrls: string[];

  // Admin review.
  reviewedByUid: string | null;
  resolution: DisputeResolution;
  resolutionNotes: string | null;

  createdAt: Timestamp;
  updatedAt: Timestamp;
  resolvedAt: Timestamp | null;
}
