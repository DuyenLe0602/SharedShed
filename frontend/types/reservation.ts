import type { Timestamp } from "firebase/firestore";

export type ReservationStatus =
  | "pending"
  | "approved"
  | "declined"
  | "checked_out"
  | "ready_to_return"
  | "cancelled"
  | "completed";

export type Reservation = {
  reservationId: string;
  listingId: string;
  ownerUid: string;
  borrowerUid: string;
  startDate: string;
  endDate: string;
  status: ReservationStatus;
  ratePerDaySnapshot: number;
  depositSnapshot: number | null;
  paymentStatus: "not_required" | "pending" | "paid" | "refunded";
  createdAt: Timestamp;
  updatedAt: Timestamp;
};