import { db } from "@/lib/firebase";
import type { ChatMessage, Conversation } from "@/types/messaging";
import { collection, doc, onSnapshot, orderBy, query } from "firebase/firestore";
import { useEffect, useState } from "react";

export function useMessages(conversationId?: string) {
  const [conversation, setConversation] = useState<Conversation | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!conversationId) {
      setLoading(false);
      return;
    }
    const unsubscribeConversation = onSnapshot(doc(db, "conversations", conversationId), (snapshot) => {
      setConversation(snapshot.exists() ? ({ conversationId: snapshot.id, ...snapshot.data() } as Conversation) : null);
    }, (cause) => setError(cause.message));
    const messagesQuery = query(collection(db, "conversations", conversationId, "messages"), orderBy("createdAt", "asc"));
    const unsubscribeMessages = onSnapshot(messagesQuery, (snapshot) => {
      setMessages(snapshot.docs.map((message) => ({ messageId: message.id, ...message.data() } as ChatMessage)));
      setError(null);
      setLoading(false);
    }, (cause) => {
      setError(cause.message || "Could not load messages.");
      setLoading(false);
    });
    return () => {
      unsubscribeConversation();
      unsubscribeMessages();
    };
  }, [conversationId]);
  return { conversation, messages, loading, error };
}
