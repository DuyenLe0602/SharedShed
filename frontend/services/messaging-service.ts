import { auth, db } from "@/lib/firebase";
import { createNotification } from "@/services/notifications-service";
import type { Listing } from "@/types/listing";
import type { Conversation } from "@/types/messaging";
import {
  addDoc,
  collection,
  doc,
  getDoc,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  updateDoc,
  where,
  type FirestoreError,
} from "firebase/firestore";

function conversationIdFor(
  listingId: string,
  borrowerUid: string,
  ownerUid: string,
) {
  return `${listingId}_${borrowerUid}_${ownerUid}`;
}

export function subscribeToCurrentUserConversations(
  onConversations: (conversations: Conversation[]) => void,
  onError: (error: FirestoreError) => void,
) {
  const user = auth.currentUser;
  if (!user) throw new Error("You must be signed in to view messages.");

  const conversationsQuery = query(
    collection(db, "conversations"),
    where("participantUids", "array-contains", user.uid),
  );

  return onSnapshot(
    conversationsQuery,
    (snapshot) => {
      const conversations = snapshot.docs
        .map(
          (conversation) =>
            ({
              conversationId: conversation.id,
              ...conversation.data(),
            }) as Conversation,
        )
        .sort((left, right) => {
          const leftTime =
            left.lastMessageAt?.toMillis() ?? left.createdAt?.toMillis() ?? 0;
          const rightTime =
            right.lastMessageAt?.toMillis() ?? right.createdAt?.toMillis() ?? 0;
          return rightTime - leftTime;
        });
      onConversations(conversations);
    },
    onError,
  );
}

export async function getOrCreateListingConversation(listing: Listing) {
  const user = auth.currentUser;
  if (!user) throw new Error("You must be signed in to message an owner.");
  if (user.uid === listing.ownerUid)
    throw new Error("You cannot message yourself about your own listing.");
  const conversationId = conversationIdFor(
    listing.listingId,
    user.uid,
    listing.ownerUid,
  );
  const reference = doc(db, "conversations", conversationId);
  await runTransaction(db, async (transaction) => {
    const snapshot = await transaction.get(reference);
    if (snapshot.exists()) return;
    transaction.set(reference, {
      conversationId,
      listingId: listing.listingId,
      listingTitle: listing.title,
      listingImageUrl: listing.imageUrls[0] ?? null,
      participantUids: [user.uid, listing.ownerUid],
      ownerUid: listing.ownerUid,
      borrowerUid: user.uid,
      lastMessageText: null,
      lastMessageAt: null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  });
  return conversationId;
}

export async function sendTextMessage(conversationId: string, text: string) {
  const user = auth.currentUser;
  const cleanText = text.trim();
  if (!user) throw new Error("You must be signed in to send a message.");
  if (!cleanText || cleanText.length > 2000)
    throw new Error("Messages must be between 1 and 2,000 characters.");

  const conversationRef = doc(db, "conversations", conversationId);

  const conversationSnapshot = await getDoc(conversationRef);

  if (!conversationSnapshot.exists()) {
    throw new Error("Conversation not found.");
  }

  const conversation = conversationSnapshot.data() as Conversation;

  const receiverUid =
    conversation.ownerUid === user.uid
      ? conversation.borrowerUid
      : conversation.ownerUid;

  await addDoc(collection(db, "conversations", conversationId, "messages"), {
    conversationId,
    senderUid: user.uid,
    type: "text",
    text: cleanText,
    imageUrl: null,
    createdAt: serverTimestamp(),
    readBy: [user.uid],
  });

  await updateDoc(doc(db, "conversations", conversationId), {
    lastMessageText: cleanText,
    lastMessageAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  await createNotification({
    userId: receiverUid,
    type: "new_message",
    title: "New message",
    body: cleanText,
    conversationId,
    relatedUserId: user.uid,
  });
}
