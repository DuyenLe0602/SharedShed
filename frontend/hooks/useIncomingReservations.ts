import { subscribeToIncomingReservations } from "@/services/reservation-service";
import type { Reservation } from "@/types/reservation";
import { useEffect, useState } from "react";

export function useIncomingReservations() {
  const [reservations, setReservations] = useState<Reservation[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    return subscribeToIncomingReservations(
      (next) => {
        setReservations(next);
        setError(null);
        setLoading(false);
      },
      (cause) => {
        setError(cause.message || "Could not load reservation requests.");
        setLoading(false);
      }
    );
  }, []);

  return { reservations, loading, error };
}