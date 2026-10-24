import { subscribeToReservationListing, type ReservationListingState } from "@/services/reservation-listing-service";
import type { Reservation } from "@/types/reservation";
import { useEffect, useState } from "react";

/** Agreed transaction details take precedence over the owner's current listing. */
export function useReservationListing(reservation: Reservation) {
  const key = `${reservation.reservationId}/${reservation.listingId}`;
  const [saved, setSaved] = useState<{ key: string; state: ReservationListingState } | null>(null);
  useEffect(() => {
    return subscribeToReservationListing(reservation, state => setSaved({ key, state }));
  }, [key, reservation]);
  return saved?.key === key ? saved.state : {
    listing: null, loading: true, notice: "Loading item details. Reservation information remains available.", source: "unavailable" as const,
  };
}
