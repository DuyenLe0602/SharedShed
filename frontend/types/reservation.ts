import type { Listing } from "@/types/listing";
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

  createdAt: Timestamp;
  updatedAt: Timestamp;
};