import { useProfileContext } from "@/context/ProfileContext";
import { subscribeToIncomingReservations } from "@/services/reservation-service";
import type { Reservation } from "@/types/reservation";
import { useEffect, useState } from "react";

export function useIncomingReservations() {
  const { user, loading: authLoading } = useProfileContext();

  const [reservations, setReservations] = useState<Reservation[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    // Firebase is still restoring the persisted login.
    if (authLoading) {
      setLoading(true);
      return;
    }

    // Auth has finished and there is no signed-in user.
    if (!user) {
      setReservations([]);
      setError(null);
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);

    try {
      return subscribeToIncomingReservations(
        (next) => {
          setReservations(next);
          setError(null);
          setLoading(false);
        },
        (cause) => {
          setError(
            cause.message || "Could not load reservation requests.",
          );
          setLoading(false);
        },
      );
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Could not load reservation requests.",
      );
      setLoading(false);
    }
  }, [authLoading, user]);

  return { reservations, loading, error };
}