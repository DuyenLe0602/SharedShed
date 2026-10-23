import { Timestamp } from "firebase/firestore";

export type NotificationType =
  | "new_message"
  | "reservation_request"
  | "reservation_approved"
  | "reservation_declined"
  | "review_received";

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
