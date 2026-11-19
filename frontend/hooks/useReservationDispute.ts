import { subscribeToDispute } from "@/services/dispute-service";
import type { Dispute } from "@/types/disputes";
import { useEffect, useState } from "react";

export function useReservationDispute(reservationId: string) {
  const [dispute, setDispute] = useState<Dispute | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!reservationId) {
      setDispute(null);
      setLoading(false);
      setError(null);
      return;
    }

    setLoading(true);
    setError(null);
    setDispute(null);

    const unsubscribe = subscribeToDispute(
      reservationId,
      (data) => {
        setDispute(data);
        setLoading(false);
        setError(null);
      },
      (err) => {
        setError(err.message);
        setLoading(false);
      },
    );

    return unsubscribe;
  }, [reservationId]);

  return {
    dispute,
    loading,
    error,
    hasDispute: dispute !== null,
  };
}
