import { useProfileContext } from "@/context/ProfileContext";
import { subscribeToCurrentUserConversations } from "@/services/messaging-service";
import type { Conversation } from "@/types/messaging";
import { useEffect, useState } from "react";

export function useConversations() {
  const { user, loading: authLoading } = useProfileContext();
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (authLoading) {
      setLoading(true);
      return;
    }

    if (!user) {
      setConversations([]);
      setError(null);
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);

    try {
      return subscribeToCurrentUserConversations(
        (next) => {
          setConversations(next);
          setError(null);
          setLoading(false);
        },
        (cause) => {
          setError(cause.message || "Could not load conversations.");
          setLoading(false);
        },
      );
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load conversations.");
      setLoading(false);
    }
  }, [authLoading, user]);

  return { conversations, loading, error };
}
