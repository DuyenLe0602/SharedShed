import { auth, db } from "@/lib/firebase";

import { createNotification } from "@/services/notifications-service";

import type { Listing, UnavailableDateRange } from "@/types/listing";

import type {
  PickupMethod,
  Reservation,
  ReservationStatus,
} from "@/types/reservation";

import {
  collection,
  doc,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  updateDoc,
  where,
  type Unsubscribe,
} from "firebase/firestore";

import { getFunctions, httpsCallable } from "firebase/functions";

type LockerAssignmentResult = {
  lockerId: string;
  passcode: string;
};

/** Messages are selected from known codes; server messages/details stay out of the UI. */
export function lockerSetupErrorMessage(cause: unknown): string {
  const rawCode = typeof cause === "object" && cause !== null && "code" in cause ? cause.code : "";
  const code = typeof rawCode === "string" ? rawCode.replace(/^functions\//, "") : "";
  const reason = (cause as { details?: { reason?: string } } | null)?.details?.reason;
  const reasons: Record<string, string> = {
    no_standard_locker: "No standard lockers are currently available. Standard items use Lockers 2–4. Your reservation is preserved; retry when one is available.",
    no_large_locker: "The large locker (Locker 1) is currently unavailable. Your reservation is preserved; retry when it is available.",
    fit_confirmation_required: "The lender must confirm this item’s locker size before a locker can be assigned.",
    locker_configuration_required: "Compatible locker configuration needs checking. Your reservation is preserved; contact support.",
    immutable_fit: "The locker size for this reservation cannot be changed. Contact support if it was recorded incorrectly.",
    assignment_size_mismatch: "The assigned locker does not match this item’s recorded size. Have the existing handoff checked; it will not be moved automatically.",
    legacy_deadline_review_required: "The original pickup deadline could not be verified. Contact support to recover access safely.",
    legacy_workflow_review_required: "This older locker workflow needs a support review before it can continue.",
    payment_required: "Stripe must confirm your rental fee and deposit before pickup. Complete payment and wait for confirmation before recovering your pickup code.",
    access_expired: "Locker access has expired. Use access recovery before confirming the handoff.",
    locker_maintenance: "Smart Locker access is temporarily unavailable during maintenance. Your reservation is preserved.",
  };
  if (["failed-precondition", "deadline-exceeded", "resource-exhausted", "unavailable"].includes(code)
      && reason && typeof reasons[reason] === "string") return reasons[reason];
  switch (code) {
    case "resource-exhausted": return "No Smart Lockers are currently available. Your reservation is preserved. Retry when a locker becomes available.";
    case "unauthenticated": return "Please sign in again before retrying locker setup.";
    case "permission-denied": return "Only the lender or borrower authorized for this step can perform this locker action.";
    case "not-found": return "This reservation could not be found. Refresh your reservations.";
    case "failed-precondition": return "Locker setup cannot continue in its current state. Refresh the reservation; if it persists, contact support to check the existing assignment.";
    case "deadline-exceeded": return "Locker access has expired or the request timed out. Refresh the reservation and retry setup.";
    default: return "Smart Locker access is temporarily unavailable. Your reservation is preserved. Please retry later.";
  }
}

/** This recovery call never approves again, sends duplicate notifications, or releases a locker. */
export async function retrySmartLockerSetup(reservationId: string): Promise<LockerAssignmentResult> {
  if (!auth.currentUser) throw new Error("Please sign in again before retrying locker setup.");
  if (!reservationId) throw new Error("Reservation ID is required.");
  const assignLocker = httpsCallable<{ reservationId: string }, LockerAssignmentResult>(
    getFunctions(), "assignLockerAndCreateDropoffPasscode",
  );
  try {
    const result = (await assignLocker({ reservationId })).data;
    if (!result || typeof result.lockerId !== "string" || !result.lockerId
        || typeof result.passcode !== "string" || !/^\d{6}$/.test(result.passcode)) {
      throw new Error("Incomplete locker setup response.");
    }
    return result;
  } catch (cause) {
    throw new Error(lockerSetupErrorMessage(cause));
  }
}

function rangesOverlap(
  startA: string,
  endA: string,
  startB: string,
  endB: string,
) {
  return startA <= endB && endA >= startB;
}

/*
 * Request a listing for a specific date range.
 *
 * The final pickup method is saved on the
 * reservation rather than the listing.
 */
export async function requestListingDates(
  listingId: string,
  startDate: string,
  endDate: string,
  pickupMethod: PickupMethod,
) {
  const user = auth.currentUser;

  if (!user) {
    throw new Error("You must be signed in to request an item.");
  }

  if (!startDate || !endDate || startDate > endDate) {
    throw new Error("Choose a valid start and end date.");
  }

  const listingRef = doc(db, "listings", listingId);

  const reservationRef = doc(collection(db, "reservations"));

  let listingOwnerUid = "";

  try { await runTransaction(db, async (transaction) => {
    const snapshot = await transaction.get(listingRef);

    if (!snapshot.exists()) {
      throw new Error("This listing is no longer available.");
    }

    const listing = {
      ...snapshot.data(),
      listingId: snapshot.id,
    } as Listing;

    listingOwnerUid = listing.ownerUid;

    if (listing.status !== "available") {
      throw new Error("This item is not currently available.");
    }

    if (listing.ownerUid === user.uid) {
      throw new Error("You cannot reserve your own listing.");
    }

    /*
     * Locker-only listings must use
     * Smart Locker pickup.
     */
    if (listing.lockerOnly && pickupMethod !== "smart_locker") {
      throw new Error("This listing requires Smart Locker pickup.");
    }

    if (pickupMethod === "smart_locker" && !["standard", "large"].includes(listing.lockerFit ?? "")) {
      throw new Error(listing.lockerFit === "oversized" ? "This item is too large for Smart Locker pickup. Choose in-person pickup."
        : "The owner must confirm this item’s locker size before Smart Locker pickup can be requested.");
    }
    const ranges = listing.unavailableDateRanges ?? [];

    const hasOverlap = ranges.some((range) =>
      rangesOverlap(startDate, endDate, range.startDate, range.endDate),
    );

    if (hasOverlap) {
      throw new Error(
        "Those dates are no longer available. Choose another range.",
      );
    }

    const blockedRange: UnavailableDateRange = {
      startDate,
      endDate,

      reservationId: reservationRef.id,

      status: "pending",
    };

    /*
     * Create the reservation.
     *
     * lockerId remains null until the
     * owner approves a Smart Locker
     * reservation.
     */
    transaction.set(reservationRef, {
      reservationId: reservationRef.id,

      listingId,

      ownerUid: listing.ownerUid,

      borrowerUid: user.uid,

      startDate,
      endDate,

      status: "pending",

      pickupMethod,
      ...(pickupMethod === "smart_locker" ? { lockerFitSnapshot: listing.lockerFit } : {}),

      lockerId: null,

      // Legacy listings keep the 7fa2114 payload until a deployed owner action
      // explicitly opts this listing into the snapshot-capable rules/schema.
      ...(listing.reservationSnapshotVersion === 1 ? { listingSnapshot: { ...listing, unavailableDateRanges: [] } } : {}),

      ratePerDaySnapshot: listing.ratePerDay,

      depositSnapshot: listing.deposit,

      paymentStatus: "not_required",

      createdAt: serverTimestamp(),

      updatedAt: serverTimestamp(),
    });

    /*
     * Temporarily block these dates while
     * the reservation is pending.
     */
    transaction.update(listingRef, {
      unavailableDateRanges: [...ranges, blockedRange],

      updatedAt: serverTimestamp(),
    });
  }); } catch (cause) {
    if (typeof cause === "object" && cause !== null && "code" in cause && cause.code === "permission-denied") {
      throw new Error("This request could not be saved. Listing availability, pricing, or access may have changed. Reload the listing and confirm the details before trying again.");
    }
    throw cause;
  }

  await createNotification({
    userId: listingOwnerUid,
    type: "reservation_request",
    title: "New reservation request",
    body: "Someone requested your listing.",
    reservationId: reservationRef.id,
    listingId,
    relatedUserId: user.uid,
  });

  return reservationRef.id;
}

/*
 * Subscribe to reservation requests received
 * by the current listing owner.
 */
export function subscribeToIncomingReservations(
  onData: (reservations: Reservation[]) => void,

  onError: (error: Error) => void,
): Unsubscribe {
  const user = auth.currentUser;

  if (!user) {
    throw new Error("You must be signed in to view reservation requests.");
  }

  const reservationQuery = query(
    collection(db, "reservations"),

    where("ownerUid", "==", user.uid),
  );

  return onSnapshot(
    reservationQuery,

    (snapshot) => {
      const reservations = snapshot.docs.map(
        (item) =>
          ({
            reservationId: item.id,

            ...item.data(),
          }) as Reservation,
      );

      reservations.sort(
        (a, b) =>
          (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0),
      );

      onData(reservations);
    },

    (error) => onError(error),
  );
}

/*
 * Approve or decline a reservation.
 *
 * If the reservation is approved and uses
 * Smart Locker pickup:
 *
 * 1. Reservation becomes approved.
 * 2. Cloud Function assigns an available locker.
 * 3. Cloud Function saves lockerId.
 * 4. Cloud Function generates the lender's
 *    first drop-off passcode.
 *
 * In-person reservations do not call the
 * locker Cloud Function.
 */
export async function respondToReservation(
  reservationId: string,
  decision: "approved" | "declined",
) {
  const user = auth.currentUser;

  if (!user) {
    throw new Error("You must be signed in to manage reservation requests.");
  }

  const reservationRef = doc(db, "reservations", reservationId);

  let borrowerUid = "";
  let listingId = "";

  /*
   * Return the reservation's pickup method
   * from the transaction so we know whether
   * to start the Smart Locker workflow.
   */
  const pickupMethod = await runTransaction(
    db,
    async (transaction): Promise<PickupMethod> => {
      const reservationSnapshot = await transaction.get(reservationRef);

      if (!reservationSnapshot.exists()) {
        throw new Error("This reservation no longer exists.");
      }

      const reservation = {
        reservationId: reservationSnapshot.id,

        ...reservationSnapshot.data(),
      } as Reservation;

      borrowerUid = reservation.borrowerUid;
      listingId = reservation.listingId;

      if (reservation.ownerUid !== user.uid) {
        throw new Error("You cannot manage this reservation.");
      }

      if (reservation.status !== "pending") {
        throw new Error("This reservation has already been reviewed.");
      }

      const listingRef = doc(db, "listings", reservation.listingId);

      const listingSnapshot = await transaction.get(listingRef);

      if (!listingSnapshot.exists()) {
        throw new Error("The related listing no longer exists.");
      }

      const listing = {
        ...listingSnapshot.data(),
        listingId: listingSnapshot.id,
      } as Listing;

      const currentRanges = listing.unavailableDateRanges ?? [];

      if (decision === "approved") {
        /*
         * Mark the date range approved.
         */
        const updatedRanges = currentRanges.map((range) =>
          range.reservationId === reservationId
            ? {
                ...range,

                status: "approved" as const,
              }
            : range,
        );

        transaction.update(listingRef, {
          unavailableDateRanges: updatedRanges,

          updatedAt: serverTimestamp(),
        });
      } else {
        /*
         * If declined, release the blocked
         * date range.
         */
        const updatedRanges = currentRanges.filter(
          (range) => range.reservationId !== reservationId,
        );

        transaction.update(listingRef, {
          unavailableDateRanges: updatedRanges,

          updatedAt: serverTimestamp(),
        });
      }

      transaction.update(reservationRef, {
        status: decision,

        updatedAt: serverTimestamp(),
      });

      return reservation.pickupMethod;
    },
  );

  // Approval remains saved if setup fails. Recover through the separate idempotent callable.
  let setupFailure: unknown;
  if (decision === "approved" && pickupMethod === "smart_locker") {
    try {
      await retrySmartLockerSetup(reservationId);
    } catch (cause) {
      setupFailure = cause;
    }
  }

  // Notification delivery must not prevent locker setup or undo approval.
  try {
    await createNotification({
      userId: borrowerUid,
      type:
        decision === "approved" ? "reservation_approved" : "reservation_declined",
      title:
        decision === "approved" ? "Reservation approved" : "Reservation declined",
      body:
        decision === "approved"
          ? pickupMethod === "smart_locker"
            ? "Your reservation is approved. Wait for the lender to confirm drop-off before collecting the item."
            : "Your reservation request was approved."
          : "Your reservation request was declined.",
      reservationId,
      listingId,
      relatedUserId: user.uid,
    });
  } catch (cause) {
    console.error("Reservation updated, but notification delivery failed:", cause);
  }
  if (setupFailure) throw setupFailure;
}

/*
 * Update reservation state.
 *
 * Later we will connect specific locker events
 * to these transitions rather than allowing
 * arbitrary status changes from the UI.
 */
export async function updateReservationStatus(
  reservationId: string,
  status: ReservationStatus,
): Promise<void> {
  const user = auth.currentUser;

  if (!user) {
    throw new Error("You must be signed in to update a reservation.");
  }

  const reservationRef = doc(db, "reservations", reservationId);

  await updateDoc(reservationRef, {
    status,

    updatedAt: serverTimestamp(),
  });
}

/*
 * Subscribe to reservations where the current
 * user is the borrower.
 */
export function subscribeToBorrowingReservations(
  onData: (reservations: Reservation[]) => void,

  onError: (error: Error) => void,
): Unsubscribe {
  const user = auth.currentUser;

  if (!user) {
    throw new Error("You must be signed in to view your reservations.");
  }

  const reservationQuery = query(
    collection(db, "reservations"),

    where("borrowerUid", "==", user.uid),
  );

  return onSnapshot(
    reservationQuery,

    (snapshot) => {
      const reservations = snapshot.docs.map(
        (item) =>
          ({
            reservationId: item.id,

            ...item.data(),
          }) as Reservation,
      );

      reservations.sort(
        (a, b) =>
          (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0),
      );

      onData(reservations);
    },

    (error) => onError(error),
  );
}

type CompleteLenderDropoffResult = {
  success: boolean;
  lockerId: string;
  status: "ready_for_pickup";
  borrowerPasscodeCreated: boolean;
};

/*
 * Confirm that the lender has completed the
 * Smart Locker drop-off.
 *
 * The trusted Cloud Function:
 * - marks the lender drop-off passcode as used
 * - generates the borrower's pickup passcode
 * - changes the reservation to ready_for_pickup
 * - marks the locker as occupied
 */
export async function confirmLenderDropoff(
  reservationId: string,
): Promise<CompleteLenderDropoffResult> {
  const user = auth.currentUser;

  if (!user) {
    throw new Error("You must be signed in to confirm the locker drop-off.");
  }

  if (!reservationId) {
    throw new Error("Reservation ID is required.");
  }

  const functions = getFunctions();

  const completeDropoff = httpsCallable<
    {
      reservationId: string;
    },
    CompleteLenderDropoffResult
  >(functions, "completeLenderDropoff");

  try {
    const result = await completeDropoff({
      reservationId,
    });

    return result.data;
  } catch (cause) {
    throw new Error(lockerSetupErrorMessage(cause));
  }
}

type CompleteBorrowerPickupResult = {
  success: boolean;
  lockerId: string;
  status: "checked_out";
};

type StartBorrowerReturnResult = {
  success: boolean;
  lockerId: string;
  passcode: string;
  status: "ready_to_return";
};

type CompleteBorrowerReturnResult = {
  success: boolean;
  lockerId: string;
  status: "ready_for_retrieval";
  lenderPasscodeCreated: boolean;
};

type CompleteLenderRetrievalResult = {
  success: boolean;
  lockerId: string;
  status: "completed" | "cancelled";
};

/*
 * Confirm that the borrower has picked up
 * the item from the Smart Locker.
 *
 * The trusted Cloud Function:
 * - marks the borrower pickup passcode as used
 * - changes the reservation to checked_out
 * - releases the locker
 */
export async function confirmBorrowerPickup(
  reservationId: string,
): Promise<CompleteBorrowerPickupResult> {
  const user = auth.currentUser;

  if (!user) {
    throw new Error("You must be signed in to confirm pickup.");
  }

  if (!reservationId) {
    throw new Error("Reservation ID is required.");
  }

  const functions = getFunctions();

  const completePickup = httpsCallable<
    {
      reservationId: string;
    },
    CompleteBorrowerPickupResult
  >(functions, "completeBorrowerPickup");

  try {
    const result = await completePickup({
      reservationId,
    });

    return result.data;
  } catch (cause) {
    throw new Error(lockerSetupErrorMessage(cause));
  }
}

/*
 * Start the Smart Locker return process.
 *
 * The trusted Cloud Function:
 * - finds an available locker
 * - assigns it to the reservation
 * - creates the borrower return passcode
 * - changes the reservation to ready_to_return
 */
export async function startSmartLockerReturn(
  reservationId: string,
): Promise<StartBorrowerReturnResult> {
  const user = auth.currentUser;

  if (!user) {
    throw new Error("You must be signed in to start the return.");
  }

  if (!reservationId) {
    throw new Error("Reservation ID is required.");
  }

  const functions = getFunctions();

  const startReturn = httpsCallable<
    {
      reservationId: string;
    },
    StartBorrowerReturnResult
  >(functions, "startBorrowerReturn");

  try {
    const result = await startReturn({
      reservationId,
    });

    return result.data;
  } catch (cause) {
    throw new Error(lockerSetupErrorMessage(cause));
  }
}

/*
 * Confirm that the borrower has returned
 * the item to the Smart Locker.
 *
 * The trusted Cloud Function:
 * - marks the borrower return passcode as used
 * - creates the lender retrieval passcode
 * - changes the reservation to ready_for_retrieval
 * - marks the locker as occupied
 */
export async function confirmBorrowerReturn(
  reservationId: string,
): Promise<CompleteBorrowerReturnResult> {
  const user = auth.currentUser;

  if (!user) {
    throw new Error("You must be signed in to confirm the return.");
  }

  if (!reservationId) {
    throw new Error("Reservation ID is required.");
  }

  const functions = getFunctions();

  const completeReturn = httpsCallable<
    {
      reservationId: string;
    },
    CompleteBorrowerReturnResult
  >(functions, "completeBorrowerReturn");

  try {
    const result = await completeReturn({
      reservationId,
    });

    return result.data;
  } catch (cause) {
    throw new Error(lockerSetupErrorMessage(cause));
  }
}

/*
 * Confirm that the lender has retrieved
 * the returned item from the Smart Locker.
 *
 * This is the final Smart Locker step.
 *
 * The trusted Cloud Function:
 * - marks the lender retrieval passcode as used
 * - releases the locker
 * - changes the reservation to completed
 */
export async function confirmLenderRetrieval(
  reservationId: string,
): Promise<CompleteLenderRetrievalResult> {
  const user = auth.currentUser;

  if (!user) {
    throw new Error("You must be signed in to confirm retrieval.");
  }

  if (!reservationId) {
    throw new Error("Reservation ID is required.");
  }

  const functions = getFunctions();

  const completeRetrieval = httpsCallable<
    {
      reservationId: string;
    },
    CompleteLenderRetrievalResult
  >(functions, "completeLenderRetrieval");

  try {
    const result = await completeRetrieval({
      reservationId,
    });

    return result.data;
  } catch (cause) {
    throw new Error(lockerSetupErrorMessage(cause));
  }
}

/** Recovery preserves the existing physical association and never re-approves. */
export async function recoverSmartLockerAccess(reservationId: string, confirmedFit?: "standard" | "large") {
  if (!auth.currentUser) throw new Error("Please sign in to recover locker access.");
  try {
    const call = httpsCallable<object, { success: boolean }>(getFunctions(), "recoverLockerAccess");
    const result = (await call({ reservationId, ...(confirmedFit ? { confirmedFit } : {}) })).data;
    if (result?.success !== true) throw new Error("Unconfirmed locker recovery.");
  } catch (cause) { throw new Error(lockerSetupErrorMessage(cause)); }
}
