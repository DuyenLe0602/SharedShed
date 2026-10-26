import type { Listing, LockerFit } from "@/types/listing";
import type { Timestamp } from "firebase/firestore";

export type ReservationStatus =
  | "pending"
  | "approved"
  | "ready_for_pickup"
  | "declined"
  | "checked_out"
  | "ready_to_return"
  | "ready_for_retrieval"
  | "cancelled"
  | "completed";
  
export type PickupMethod =
  | "in_person"
  | "smart_locker";

export type Reservation = {
  reservationId: string;
  listingId: string;
  listingSnapshot?: Listing;
  lockerFitConfirmed?: Exclude<LockerFit, "oversized">;
  lockerFitSnapshot?: Exclude<LockerFit, "oversized">;
  lockerRecoveryState?: "review_required" | "lender_retrieval_required" | "resolved";
  cancellationReason?: string;
  ownerUid: string;
  borrowerUid: string;
  startDate: string;
  endDate: string;
  status: ReservationStatus;

  // Final pickup method for this reservation.
  pickupMethod: PickupMethod;

  // Assigned locker for smart-locker reservations.
  // Null for in-person reservations or before assignment.
  lockerId: string | null;

  ratePerDaySnapshot: number;
  depositSnapshot: number | null;

  paymentStatus:
    | "not_required"
    | "pending"
    | "paid"
    | "refunded";

  // Set only by trusted Cloud Functions; Stripe Sandbox never transfers to an owner.
  depositStatus?: "pending" | "held" | "disputed" | "refunding" | "refunded" | "retained" | "not_required";
  rentalAmountCents?: number;
  depositAmountCents?: number;
  ownerEarningsCents?: number;
  depositDisputeReason?: string;

  createdAt: Timestamp;
  updatedAt: Timestamp;
};