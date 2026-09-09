import { db } from "@/lib/firebase";
import type { NotificationType } from "@/types/notifications";
import { addDoc, collection, serverTimestamp } from "firebase/firestore";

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
