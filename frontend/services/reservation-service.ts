import { auth, db } from "@/lib/firebase";
import type { Listing, UnavailableDateRange } from "@/types/listing";
import { collection, doc, runTransaction, serverTimestamp } from "firebase/firestore";

function rangesOverlap(startA: string, endA: string, startB: string, endB: string) {
  return startA <= endB && endA >= startB;
}

export async function requestListingDates(listingId: string, startDate: string, endDate: string) {
  const user = auth.currentUser;
  if (!user) throw new Error("You must be signed in to request an item.");
  if (!startDate || !endDate || startDate > endDate) throw new Error("Choose a valid start and end date.");
  const listingRef = doc(db, "listings", listingId);
  const reservationRef = doc(collection(db, "reservations"));
  await runTransaction(db, async (transaction) => {
    const snapshot = await transaction.get(listingRef);
    if (!snapshot.exists()) throw new Error("This listing is no longer available.");
    const listing = { listingId: snapshot.id, ...snapshot.data() } as Listing;
    if (listing.status !== "available") throw new Error("This item is not currently available.");
    if (listing.ownerUid === user.uid) throw new Error("You cannot reserve your own listing.");
    const ranges = listing.unavailableDateRanges ?? [];
    if (ranges.some((range) => rangesOverlap(startDate, endDate, range.startDate, range.endDate))) {
      throw new Error("Those dates are no longer available. Choose another range.");
    }
    const blockedRange: UnavailableDateRange = { startDate, endDate, reservationId: reservationRef.id, status: "pending" };
    transaction.set(reservationRef, {
      reservationId: reservationRef.id,
      listingId,
      ownerUid: listing.ownerUid,
      borrowerUid: user.uid,
      startDate,
      endDate,
      status: "pending",
      ratePerDaySnapshot: listing.ratePerDay,
      depositSnapshot: listing.deposit,
      paymentStatus: "not_required",
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    transaction.update(listingRef, { unavailableDateRanges: [...ranges, blockedRange], updatedAt: serverTimestamp() });
  });
  return reservationRef.id;
}
