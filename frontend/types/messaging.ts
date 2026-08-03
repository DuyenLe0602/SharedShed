import type { Timestamp } from "firebase/firestore";

export type Conversation = {
  conversationId: string;
  listingId: string;
  listingTitle: string;
  listingImageUrl: string | null;
  participantUids: string[];
  ownerUid: string;
  borrowerUid: string;
  lastMessageText: string | null;
  lastMessageAt: Timestamp | null;
  createdAt: Timestamp;
  updatedAt: Timestamp;
};

export type ChatMessage = {
  messageId: string;
  conversationId: string;
  senderUid: string;
  type: "text" | "image";
  text: string | null;
  imageUrl: string | null;
  createdAt: Timestamp | null;
  readBy: string[];
};
