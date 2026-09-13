import { db } from "@/lib/firebase";

import type { Locker } from "@/types/locker";
import type { Reservation } from "@/types/reservation";

import {
    collection,
    doc,
    getDocs,
    limit,
    query,
    runTransaction,
    serverTimestamp,
    where,
} from "firebase/firestore";

/*
 * Number of available lockers to check when
 * trying to assign one to a reservation.
 *
 * We check more than one in case another
 * reservation claims the first locker at
 * the same time.
 */
const LOCKER_CANDIDATE_LIMIT = 4;


/*
 * Find available locker candidates.
 */
async function getAvailableLockers(): Promise<Locker[]> {
  const lockerQuery = query(
    collection(db, "lockers"),
    where("status", "==", "available"),
    limit(LOCKER_CANDIDATE_LIMIT),
  );

  const snapshot = await getDocs(lockerQuery);

  return snapshot.docs.map(
    (lockerDocument) =>
      ({
        lockerId: lockerDocument.id,
        ...lockerDocument.data(),
      }) as Locker,
  );
}


/*
 * Assign an available locker to a Smart Locker
 * reservation.
 *
 * Flow:
 *
 * available locker
 *      ↓
 * mark locker reserved
 *      ↓
 * connect reservationId
 *      ↓
 * save lockerId in reservation
 *
 * A transaction prevents two reservations from
 * successfully claiming the same locker.
 */
export async function assignLockerToReservation(
  reservationId: string,
): Promise<string> {
  if (!reservationId) {
    throw new Error(
      "Reservation ID is required.",
    );
  }

  const availableLockers =
    await getAvailableLockers();

  if (availableLockers.length === 0) {
    throw new Error(
      "No Smart Lockers are currently available.",
    );
  }

  /*
   * Try each available candidate.
   *
   * Another user may reserve one between our query
   * and transaction, so we continue to the next
   * candidate if that happens.
   */
  for (const locker of availableLockers) {
    try {
      const lockerId =
        await runTransaction(
          db,
          async (transaction) => {
            const reservationRef = doc(
              db,
              "reservations",
              reservationId,
            );

            const lockerRef = doc(
              db,
              "lockers",
              locker.lockerId,
            );

            /*
             * All reads must happen before writes
             * inside a Firestore transaction.
             */
            const reservationSnapshot =
              await transaction.get(
                reservationRef,
              );

            const lockerSnapshot =
              await transaction.get(
                lockerRef,
              );

            if (
              !reservationSnapshot.exists()
            ) {
              throw new Error(
                "Reservation was not found.",
              );
            }

            if (!lockerSnapshot.exists()) {
              throw new Error(
                "Locker was not found.",
              );
            }

            const reservation =
              reservationSnapshot.data() as Reservation;

            const currentLocker =
              lockerSnapshot.data() as Locker;

            /*
             * Locker assignment only applies to
             * Smart Locker reservations.
             */
            if (
              reservation.pickupMethod !==
              "smart_locker"
            ) {
              throw new Error(
                "This reservation does not use Smart Locker pickup.",
              );
            }

            /*
             * If a locker was already assigned,
             * simply return it.
             *
             * This also prevents accidentally
             * assigning multiple lockers.
             */
            if (reservation.lockerId) {
              return reservation.lockerId;
            }

            /*
             * Re-check inside the transaction.
             *
             * The locker may have been claimed after
             * getAvailableLockers() ran.
             */
            if (
              currentLocker.status !==
                "available" ||
              currentLocker.currentReservationId !==
                null
            ) {
              throw new Error(
                "Locker is no longer available.",
              );
            }

            transaction.update(
              lockerRef,
              {
                status: "reserved",
                currentReservationId:
                  reservationId,
                currentUserUid: null,
              },
            );

            transaction.update(
              reservationRef,
              {
                lockerId:
                  locker.lockerId,
                updatedAt:
                  serverTimestamp(),
              },
            );

            return locker.lockerId;
          },
        );

      return lockerId;
    } catch (cause) {
      /*
       * Do not hide reservation configuration errors.
       */
      if (
        cause instanceof Error &&
        (
          cause.message ===
            "Reservation was not found." ||
          cause.message ===
            "This reservation does not use Smart Locker pickup."
        )
      ) {
        throw cause;
      }

      /*
       * Otherwise the selected locker may simply
       * have been claimed. Try another candidate.
       */
    }
  }

  throw new Error(
    "No Smart Lockers are currently available. Please try again.",
  );
}


/*
 * Mark the assigned locker as occupied.
 *
 * We will use this after the lender successfully
 * places the item inside the locker.
 */
export async function markLockerOccupied(
  lockerId: string,
  reservationId: string,
): Promise<void> {
  if (!lockerId) {
    throw new Error(
      "Locker ID is required.",
    );
  }

  if (!reservationId) {
    throw new Error(
      "Reservation ID is required.",
    );
  }

  const lockerRef = doc(
    db,
    "lockers",
    lockerId,
  );

  await runTransaction(
    db,
    async (transaction) => {
      const snapshot =
        await transaction.get(
          lockerRef,
        );

      if (!snapshot.exists()) {
        throw new Error(
          "Locker was not found.",
        );
      }

      const locker =
        snapshot.data() as Locker;

      if (
        locker.currentReservationId !==
        reservationId
      ) {
        throw new Error(
          "This locker is assigned to a different reservation.",
        );
      }

      transaction.update(
        lockerRef,
        {
          status: "occupied",
        },
      );
    },
  );
}


/*
 * Release a locker after the complete pickup/return
 * cycle finishes.
 *
 * The locker becomes available for another
 * reservation.
 */
export async function releaseLocker(
  lockerId: string,
  reservationId: string,
): Promise<void> {
  if (!lockerId) {
    throw new Error(
      "Locker ID is required.",
    );
  }

  if (!reservationId) {
    throw new Error(
      "Reservation ID is required.",
    );
  }

  const lockerRef = doc(
    db,
    "lockers",
    lockerId,
  );

  await runTransaction(
    db,
    async (transaction) => {
      const snapshot =
        await transaction.get(
          lockerRef,
        );

      if (!snapshot.exists()) {
        throw new Error(
          "Locker was not found.",
        );
      }

      const locker =
        snapshot.data() as Locker;

      if (
        locker.currentReservationId !==
        reservationId
      ) {
        throw new Error(
          "This locker is assigned to a different reservation.",
        );
      }

      transaction.update(
        lockerRef,
        {
          status: "available",
          currentReservationId: null,
          currentUserUid: null,
        },
      );
    },
  );
}