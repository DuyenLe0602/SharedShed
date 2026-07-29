import { auth, db } from "@/lib/firebase";
import type { Listing } from "@/types/listing";
import { addDoc, collection, doc, runTransaction, serverTimestamp, updateDoc } from "firebase/firestore";

function conversationIdFor(listingId: string, borrowerUid: string, ownerUid: string) {
  return `${listingId}_${borrowerUid}_${ownerUid}`;
}

export async function getOrCreateListingConversation(listing: Listing) {
  const user = auth.currentUser;
  if (!user) throw new Error("You must be signed in to message an owner.");
  if (user.uid === listing.ownerUid) throw new Error("You cannot message yourself about your own listing.");
  const conversationId = conversationIdFor(listing.listingId, user.uid, listing.ownerUid);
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
  if (!cleanText || cleanText.length > 2000) throw new Error("Messages must be between 1 and 2,000 characters.");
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
}
