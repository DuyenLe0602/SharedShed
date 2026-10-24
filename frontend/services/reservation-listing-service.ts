import { db } from "@/lib/firebase";
import { subscribeToListing } from "@/services/listing-service";
import type { Reservation } from "@/types/reservation";
import { doc, onSnapshot } from "firebase/firestore";

export type ReservationItemDetails = { listingId: string; title: string | null; imageUrls: string[] };
export type ReservationListingState = {
  listing: ReservationItemDetails | null;
  loading: boolean;
  notice: string | null;
  source: "request_snapshot" | "historical_reference" | "current_listing" | "unavailable";
};

function details(value: unknown, reservation: Reservation): ReservationItemDetails | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const data = value as Record<string, unknown>;
  if ((data.listingId !== undefined && data.listingId !== reservation.listingId)
      || (data.ownerUid !== undefined && data.ownerUid !== reservation.ownerUid)) return null;
  const title = typeof data.title === "string" && data.title.trim() ? data.title : null;
  const imageUrls = Array.isArray(data.imageUrls) ? data.imageUrls.filter((url): url is string => typeof url === "string" && !!url) : [];
  return title || imageUrls.length ? { listingId: reservation.listingId, title, imageUrls } : null;
}

/** Optional historical reads must never block status, dates, prices or locker access. */
export function subscribeToReservationListing(reservation: Reservation, onData: (state: ReservationListingState) => void) {
  const embedded = details(reservation.listingSnapshot, reservation);
  if (embedded) {
    onData({ listing: embedded, loading: false, notice: null, source: "request_snapshot" });
    return () => {};
  }
  let current: ReservationItemDetails | null = null;
  let historical: ReservationItemDetails | null = null;
  let liveSettled = false;
  let historySettled = false;
  let liveFailed = false;
  let historyFailed = false;
  let stopped = false;
  const stops: (() => void)[] = [];
  const emit = () => {
    if (stopped) return;
    if (historical) onData({ listing: historical, loading: false, source: "historical_reference",
      notice: "Item information saved before a later listing edit is shown. Original requested details were not recorded; dates and agreed pricing come from your reservation." });
    else if (current) onData({ listing: current, loading: false, source: "current_listing",
      notice: historyFailed
        ? "Historical item details could not be verified. Showing current listing information; dates and agreed pricing come from your reservation."
        : historySettled
          ? "Original item details were not saved. Showing current listing information; dates and agreed pricing come from your reservation."
          : "Showing current item information while historical details load. Dates and agreed pricing come from your reservation." });
    else onData({ listing: null, loading: !liveSettled && !historySettled, source: "unavailable",
      notice: liveFailed || historyFailed
        ? "Item details could not be loaded. Reservation status, dates, agreed pricing, and locker access remain available."
        : liveSettled && historySettled
          ? "Item details are unavailable. Reservation status, dates, agreed pricing, and locker access remain available."
          : "Loading item details. Reservation information remains available." });
  };
  emit();
  try {
    stops.push(subscribeToListing(reservation.listingId, listing => {
      current = details(listing, reservation); liveSettled = true; liveFailed = false; emit();
    }, () => { liveSettled = true; liveFailed = true; emit(); }));
  } catch { liveSettled = true; liveFailed = true; emit(); }
  try {
    stops.push(onSnapshot(doc(db, "reservationListingSnapshots", reservation.reservationId), snapshot => {
      historical = details(snapshot.data()?.listing, reservation); historySettled = true; historyFailed = false; emit();
    }, () => { historySettled = true; historyFailed = true; emit(); }));
  } catch { historySettled = true; historyFailed = true; emit(); }
  return () => { stopped = true; stops.forEach(stop => stop()); };
}
