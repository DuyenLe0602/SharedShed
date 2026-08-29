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

function rangesOverlap(
  startA: string,
  endA: string,
  startB: string,
  endB: string,
) {
  return startA <= endB && endA >= startB;
}

export async function requestListingDates(
  listingId: string,
  startDate: string,
  endDate: string,
  pickupMethod: PickupMethod,
) {
  const user = auth.currentUser;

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
    collection(db, "reservations"),
  );

  await runTransaction(
    db,
    async (transaction) => {
      const snapshot =
        await transaction.get(listingRef);

      if (!snapshot.exists()) {
        throw new Error(
          "This listing is no longer available.",
        );
      }

      const listing = {
        listingId: snapshot.id,
        ...snapshot.data(),
      } as Listing;

      if (listing.status !== "available") {
        throw new Error(
          "This item is not currently available.",
        );
      }

      if (listing.ownerUid === user.uid) {
        throw new Error(
          "You cannot reserve your own listing.",
        );
      }

      /*
       * If the lender marked this listing as locker only,
       * the borrower must use the smart locker.
       */
      if (
        listing.lockerOnly &&
        pickupMethod !== "smart_locker"
      ) {
        throw new Error(
          "This listing requires Smart Locker pickup.",
        );
      }

      const ranges =
        listing.unavailableDateRanges ?? [];

      if (
        ranges.some((range) =>
          rangesOverlap(
            startDate,
            endDate,
            range.startDate,
            range.endDate,
          ),
        )
      ) {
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

      transaction.set(reservationRef, {
        reservationId: reservationRef.id,
        listingId,
        ownerUid: listing.ownerUid,
        borrowerUid: user.uid,
        startDate,
        endDate,
        status: "pending",

        /*
         * Final pickup method for this reservation.
         *
         * smart_locker:
         *   Locker workflow and passcodes will be used.
         *
         * in_person:
         *   No locker or passcodes are required.
         */
        pickupMethod,

        /*
         * Locker is assigned later.
         *
         * In-person reservations will remain null.
         */
        lockerId: null,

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
      });

      transaction.update(listingRef, {
        unavailableDateRanges: [
          ...ranges,
          blockedRange,
        ],

        updatedAt:
          serverTimestamp(),
      });
    },
  );

  return reservationRef.id;
}

export function subscribeToIncomingReservations(
  onData: (
    reservations: Reservation[],
  ) => void,

  onError: (
    error: Error,
  ) => void,
): Unsubscribe {
  const user = auth.currentUser;

  if (!user) {
    throw new Error(
      "You must be signed in to view reservation requests.",
    );
  }

  const reservationQuery = query(
    collection(db, "reservations"),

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
            b.createdAt?.toMillis?.() ??
            0
          ) -
          (
            a.createdAt?.toMillis?.() ??
            0
          ),
      );

      onData(reservations);
    },

    (error) =>
      onError(error),
  );
}

export async function respondToReservation(
  reservationId: string,
  decision: "approved" | "declined",
) {
  const user = auth.currentUser;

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

  await runTransaction(
    db,
    async (transaction) => {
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
        decision === "approved"
      ) {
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
          status: decision,

          updatedAt:
            serverTimestamp(),
        },
      );
    },
  );
}

export async function updateReservationStatus(
  reservationId: string,
  status: ReservationStatus,
): Promise<void> {
  const user = auth.currentUser;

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

export function subscribeToBorrowingReservations(
  onData: (
    reservations: Reservation[],
  ) => void,

  onError: (
    error: Error,
  ) => void,
): Unsubscribe {
  const user = auth.currentUser;

  if (!user) {
    throw new Error(
      "You must be signed in to view your reservations.",
    );
  }

  const reservationQuery = query(
    collection(db, "reservations"),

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
            b.createdAt?.toMillis?.() ??
            0
          ) -
          (
            a.createdAt?.toMillis?.() ??
            0
          ),
      );

      onData(reservations);
    },

    (error) =>
      onError(error),
  );
}