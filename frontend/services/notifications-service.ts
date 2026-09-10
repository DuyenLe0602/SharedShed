import { auth, db } from "@/lib/firebase";
import type { AppNotification, NotificationType } from "@/types/notifications";
import {
  addDoc,
  collection,
  onSnapshot,
  query,
  serverTimestamp,
  type Unsubscribe,
} from "firebase/firestore";

type CreateNotificationInput = {
  userId: string;
  type: NotificationType;
  title: string;
  body: string;

  conversationId?: string;
  reservationId?: string;
  listingId?: string;
  relatedUserId?: string;
};

export async function createNotification(input: CreateNotificationInput) {
  const notificationsRef = collection(
    db,
    "users",
    input.userId,
    "notifications",
  );

  const docRef = await addDoc(notificationsRef, {
    userId: input.userId,
    type: input.type,
    title: input.title,
    body: input.body,
    read: false,
    createdAt: serverTimestamp(),

    conversationId: input.conversationId ?? null,
    reservationId: input.reservationId ?? null,
    listingId: input.listingId ?? null,
    relatedUserId: input.relatedUserId ?? null,
  });

  return docRef.id;
}

export function subscribeToNotifications(
  onData: (notifications: AppNotification[]) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  const user = auth.currentUser;

  if (!user) {
    throw new Error("You must be sing in to view your notifications");
  }

  const notificationsRef = collection(db, "users", user.uid, "notifications");

  const notificationsQuery = query(notificationsRef);

  return onSnapshot(
    notificationsQuery,
    (snapshot) => {
      const notifications = snapshot.docs.map(
        (item) =>
          ({
            notificationId: item.id,
            ...item.data(),
          }) as AppNotification,
      );

      notifications.sort(
        (a, b) =>
          (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0),
      );

      onData(notifications);
    },

    (error) => onError(error),
  );
}
