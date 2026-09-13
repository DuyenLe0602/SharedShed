import { auth, db } from "@/lib/firebase";

import type {
  Listing,
  UnavailableDateRange,
} from "@/types/listing";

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

import {
  getFunctions,
  httpsCallable,
} from "firebase/functions";


type LockerAssignmentResult = {
  lockerId: string;
  passcode: string;
};


function rangesOverlap(
  startA: string,
  endA: string,
  startB: string,
  endB: string,
) {
  return (
    startA <= endB &&
    endA >= startB
  );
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
  const user =
    auth.currentUser;

  if (!user) {
    throw new Error(
      "You must be signed in to request an item.",
    );
  }

  if (
    !startDate ||
    !endDate ||
    startDate > endDate
  ) {
    throw new Error(
      "Choose a valid start and end date.",
    );
  }

  const listingRef = doc(
    db,
    "listings",
    listingId,
  );

  const reservationRef = doc(
    collection(
      db,
      "reservations",
    ),
  );

  await runTransaction(
    db,
    async (transaction) => {
      const snapshot =
        await transaction.get(
          listingRef,
        );

      if (!snapshot.exists()) {
        throw new Error(
          "This listing is no longer available.",
        );
      }

      const listing = {
        listingId:
          snapshot.id,

        ...snapshot.data(),
      } as Listing;

      if (
        listing.status !==
        "available"
      ) {
        throw new Error(
          "This item is not currently available.",
        );
      }

      if (
        listing.ownerUid ===
        user.uid
      ) {
        throw new Error(
          "You cannot reserve your own listing.",
        );
      }

      /*
       * Locker-only listings must use
       * Smart Locker pickup.
       */
      if (
        listing.lockerOnly &&
        pickupMethod !==
          "smart_locker"
      ) {
        throw new Error(
          "This listing requires Smart Locker pickup.",
        );
      }

      const ranges =
        listing.unavailableDateRanges ??
        [];

      const hasOverlap =
        ranges.some(
          (range) =>
            rangesOverlap(
              startDate,
              endDate,
              range.startDate,
              range.endDate,
            ),
        );

      if (hasOverlap) {
        throw new Error(
          "Those dates are no longer available. Choose another range.",
        );
      }

      const blockedRange:
        UnavailableDateRange = {
        startDate,
        endDate,

        reservationId:
          reservationRef.id,

        status: "pending",
      };

      /*
       * Create the reservation.
       *
       * lockerId remains null until the
       * owner approves a Smart Locker
       * reservation.
       */
      transaction.set(
        reservationRef,
        {
          reservationId:
            reservationRef.id,

          listingId,

          ownerUid:
            listing.ownerUid,

          borrowerUid:
            user.uid,

          startDate,
          endDate,

          status:
            "pending",

          pickupMethod,

          lockerId:
            null,

          ratePerDaySnapshot:
            listing.ratePerDay,

          depositSnapshot:
            listing.deposit,

          paymentStatus:
            "not_required",

          createdAt:
            serverTimestamp(),

          updatedAt:
            serverTimestamp(),
        },
      );

      /*
       * Temporarily block these dates while
       * the reservation is pending.
       */
      transaction.update(
        listingRef,
        {
          unavailableDateRanges:
            [
              ...ranges,
              blockedRange,
            ],

          updatedAt:
            serverTimestamp(),
        },
      );
    },
  );

  return reservationRef.id;
}


/*
 * Subscribe to reservation requests received
 * by the current listing owner.
 */
export function subscribeToIncomingReservations(
  onData: (
    reservations:
      Reservation[],
  ) => void,

  onError: (
    error: Error,
  ) => void,
): Unsubscribe {
  const user =
    auth.currentUser;

  if (!user) {
    throw new Error(
      "You must be signed in to view reservation requests.",
    );
  }

  const reservationQuery =
    query(
      collection(
        db,
        "reservations",
      ),

      where(
        "ownerUid",
        "==",
        user.uid,
      ),
    );

  return onSnapshot(
    reservationQuery,

    (snapshot) => {
      const reservations =
        snapshot.docs.map(
          (item) =>
            ({
              reservationId:
                item.id,

              ...item.data(),
            }) as Reservation,
        );

      reservations.sort(
        (a, b) =>
          (
            b.createdAt
              ?.toMillis?.() ??
            0
          ) -
          (
            a.createdAt
              ?.toMillis?.() ??
            0
          ),
      );

      onData(
        reservations,
      );
    },

    (error) =>
      onError(error),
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
  decision:
    | "approved"
    | "declined",
) {
  const user =
    auth.currentUser;

  if (!user) {
    throw new Error(
      "You must be signed in to manage reservation requests.",
    );
  }

  const reservationRef = doc(
    db,
    "reservations",
    reservationId,
  );

  /*
   * Return the reservation's pickup method
   * from the transaction so we know whether
   * to start the Smart Locker workflow.
   */
  const pickupMethod =
    await runTransaction(
      db,
      async (
        transaction,
      ): Promise<PickupMethod> => {
        const reservationSnapshot =
          await transaction.get(
            reservationRef,
          );

        if (
          !reservationSnapshot.exists()
        ) {
          throw new Error(
            "This reservation no longer exists.",
          );
        }

        const reservation = {
          reservationId:
            reservationSnapshot.id,

          ...reservationSnapshot.data(),
        } as Reservation;

        if (
          reservation.ownerUid !==
          user.uid
        ) {
          throw new Error(
            "You cannot manage this reservation.",
          );
        }

        if (
          reservation.status !==
          "pending"
        ) {
          throw new Error(
            "This reservation has already been reviewed.",
          );
        }

        const listingRef = doc(
          db,
          "listings",
          reservation.listingId,
        );

        const listingSnapshot =
          await transaction.get(
            listingRef,
          );

        if (
          !listingSnapshot.exists()
        ) {
          throw new Error(
            "The related listing no longer exists.",
          );
        }

        const listing = {
          listingId:
            listingSnapshot.id,

          ...listingSnapshot.data(),
        } as Listing;

        const currentRanges =
          listing.unavailableDateRanges ??
          [];

        if (
          decision ===
          "approved"
        ) {
          /*
           * Mark the date range approved.
           */
          const updatedRanges =
            currentRanges.map(
              (range) =>
                range.reservationId ===
                reservationId
                  ? {
                      ...range,

                      status:
                        "approved" as const,
                    }
                  : range,
            );

          transaction.update(
            listingRef,
            {
              unavailableDateRanges:
                updatedRanges,

              updatedAt:
                serverTimestamp(),
            },
          );
        } else {
          /*
           * If declined, release the blocked
           * date range.
           */
          const updatedRanges =
            currentRanges.filter(
              (range) =>
                range.reservationId !==
                reservationId,
            );

          transaction.update(
            listingRef,
            {
              unavailableDateRanges:
                updatedRanges,

              updatedAt:
                serverTimestamp(),
            },
          );
        }

        transaction.update(
          reservationRef,
          {
            status:
              decision,

            updatedAt:
              serverTimestamp(),
          },
        );

        return reservation.pickupMethod;
      },
    );

  /*
   * Nothing else is required when:
   *
   * - the reservation was declined
   * - the reservation uses in-person pickup
   */
  if (
    decision !== "approved" ||
    pickupMethod !==
      "smart_locker"
  ) {
    return;
  }

  /*
   * Smart Locker reservation.
   *
   * The sensitive locker assignment and passcode
   * generation happens in the trusted backend.
   */
  const functions =
    getFunctions();

  const assignLocker =
    httpsCallable<
      {
        reservationId: string;
      },
      LockerAssignmentResult
    >(
      functions,
      "assignLockerAndCreateDropoffPasscode",
    );

  try {
    await assignLocker({
      reservationId,
    });
  } catch (cause) {
    /*
     * The reservation has already been approved,
     * but locker setup failed.
     *
     * We surface the failure instead of silently
     * pretending the locker setup succeeded.
     */
    if (
      cause instanceof Error
    ) {
      throw new Error(
        `Reservation approved, but Smart Locker setup failed: ${cause.message}`,
      );
    }

    throw new Error(
      "Reservation approved, but Smart Locker setup failed.",
    );
  }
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
  const user =
    auth.currentUser;

  if (!user) {
    throw new Error(
      "You must be signed in to update a reservation.",
    );
  }

  const reservationRef = doc(
    db,
    "reservations",
    reservationId,
  );

  await updateDoc(
    reservationRef,
    {
      status,

      updatedAt:
        serverTimestamp(),
    },
  );
}


/*
 * Subscribe to reservations where the current
 * user is the borrower.
 */
export function subscribeToBorrowingReservations(
  onData: (
    reservations:
      Reservation[],
  ) => void,

  onError: (
    error: Error,
  ) => void,
): Unsubscribe {
  const user =
    auth.currentUser;

  if (!user) {
    throw new Error(
      "You must be signed in to view your reservations.",
    );
  }

  const reservationQuery =
    query(
      collection(
        db,
        "reservations",
      ),

      where(
        "borrowerUid",
        "==",
        user.uid,
      ),
    );

  return onSnapshot(
    reservationQuery,

    (snapshot) => {
      const reservations =
        snapshot.docs.map(
          (item) =>
            ({
              reservationId:
                item.id,

              ...item.data(),
            }) as Reservation,
        );

      reservations.sort(
        (a, b) =>
          (
            b.createdAt
              ?.toMillis?.() ??
            0
          ) -
          (
            a.createdAt
              ?.toMillis?.() ??
            0
          ),
      );

      onData(
        reservations,
      );
    },

    (error) =>
      onError(error),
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
    throw new Error(
      "You must be signed in to confirm the locker drop-off.",
    );
  }

  if (!reservationId) {
    throw new Error(
      "Reservation ID is required.",
    );
  }

  const functions =
    getFunctions();

  const completeDropoff =
    httpsCallable<
      {
        reservationId: string;
      },
      CompleteLenderDropoffResult
    >(
      functions,
      "completeLenderDropoff",
    );

  try {
    const result =
      await completeDropoff({
        reservationId,
      });

    return result.data;
  } catch (cause) {
    if (cause instanceof Error) {
      throw new Error(
        `Could not confirm Smart Locker drop-off: ${cause.message}`,
      );
    }

    throw new Error(
      "Could not confirm Smart Locker drop-off.",
    );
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
  status: "completed";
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
    throw new Error(
      "You must be signed in to confirm pickup.",
    );
  }

  if (!reservationId) {
    throw new Error(
      "Reservation ID is required.",
    );
  }

  const functions =
    getFunctions();

  const completePickup =
    httpsCallable<
      {
        reservationId: string;
      },
      CompleteBorrowerPickupResult
    >(
      functions,
      "completeBorrowerPickup",
    );

  try {
    const result =
      await completePickup({
        reservationId,
      });

    return result.data;
  } catch (cause) {
    if (cause instanceof Error) {
      throw new Error(
        `Could not confirm Smart Locker pickup: ${cause.message}`,
      );
    }

    throw new Error(
      "Could not confirm Smart Locker pickup.",
    );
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
    throw new Error(
      "You must be signed in to start the return.",
    );
  }

  if (!reservationId) {
    throw new Error(
      "Reservation ID is required.",
    );
  }

  const functions =
    getFunctions();

  const startReturn =
    httpsCallable<
      {
        reservationId: string;
      },
      StartBorrowerReturnResult
    >(
      functions,
      "startBorrowerReturn",
    );

  try {
    const result =
      await startReturn({
        reservationId,
      });

    return result.data;
  } catch (cause) {
    if (cause instanceof Error) {
      throw new Error(
        `Could not start Smart Locker return: ${cause.message}`,
      );
    }

    throw new Error(
      "Could not start Smart Locker return.",
    );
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
    throw new Error(
      "You must be signed in to confirm the return.",
    );
  }

  if (!reservationId) {
    throw new Error(
      "Reservation ID is required.",
    );
  }

  const functions =
    getFunctions();

  const completeReturn =
    httpsCallable<
      {
        reservationId: string;
      },
      CompleteBorrowerReturnResult
    >(
      functions,
      "completeBorrowerReturn",
    );

  try {
    const result =
      await completeReturn({
        reservationId,
      });

    return result.data;
  } catch (cause) {
    if (cause instanceof Error) {
      throw new Error(
        `Could not confirm Smart Locker return: ${cause.message}`,
      );
    }

    throw new Error(
      "Could not confirm Smart Locker return.",
    );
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
    throw new Error(
      "You must be signed in to confirm retrieval.",
    );
  }

  if (!reservationId) {
    throw new Error(
      "Reservation ID is required.",
    );
  }

  const functions =
    getFunctions();

  const completeRetrieval =
    httpsCallable<
      {
        reservationId: string;
      },
      CompleteLenderRetrievalResult
    >(
      functions,
      "completeLenderRetrieval",
    );

  try {
    const result =
      await completeRetrieval({
        reservationId,
      });

    return result.data;
  } catch (cause) {
    if (cause instanceof Error) {
      throw new Error(
        `Could not confirm Smart Locker retrieval: ${cause.message}`,
      );
    }

    throw new Error(
      "Could not confirm Smart Locker retrieval.",
    );
  }
}