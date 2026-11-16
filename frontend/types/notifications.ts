import { Timestamp } from "firebase/firestore";

export type NotificationType =
  | "new_message"
  | "reservation_request"
  | "reservation_approved"
  | "reservation_declined"
  | "review_received"
  | "borrower_pickup_ready"
  | "borrower_pickup_renewed"
  | "borrower_pickup_cancelled"
  | "lender_retrieval_ready"
  | "locker_access_expired";

export type AppNotification = {
  notificationId: string;
  userId: string;
  type: NotificationType;
  title: string;
  body: string;
  read: boolean;
  createdAt: Timestamp;

  conversationId?: string;
  reservationId?: string;
  listingId?: string;
  relatedUserId?: string;
};
