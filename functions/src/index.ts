import { initializeApp } from "firebase-admin/app";
import {
  FieldValue,
  getFirestore,
  Timestamp,
} from "firebase-admin/firestore";

import {
  HttpsError,
  onCall,
} from "firebase-functions/v2/https";
import { onSchedule } from "firebase-functions/v2/scheduler";
import { error as logError, warn as logWarning } from "firebase-functions/logger";
import { ensureInitialPasscode, getPickupWindow, NoAvailableLockerError } from "./initial-passcode";

initializeApp();

const db = getFirestore();

/*
 * Compatibility endpoint for older clients. Approval no longer provisions
 * lockers; only the scheduler assigns them. This callable reads existing setup.
 */
export const assignLockerAndCreateDropoffPasscode = onCall(async request => {
  if (!request.auth) throw new HttpsError("unauthenticated", "You must be signed in.");
  const reservationId = request.data?.reservationId;
  if (typeof reservationId !== "string" || !reservationId.trim()) {
    throw new HttpsError("invalid-argument", "Reservation ID is required.");
  }
  const reservation = (await db.collection("reservations").doc(reservationId).get()).data();
  if (!reservation) throw new HttpsError("not-found", "Reservation was not found.");
  if (reservation.ownerUid !== request.auth.uid) {
    throw new HttpsError("permission-denied", "Only the listing owner can view locker setup.");
  }
  if (reservation.pickupMethod !== "smart_locker" || reservation.status !== "approved") {
    throw new HttpsError("failed-precondition", "An approved Smart Locker reservation is required.");
  }
  const lockerId = reservation.lockerId ?? null;
  const now = Timestamp.now().toMillis();
  const window = getPickupWindow(reservation.startDate);
  if (!lockerId || now < window.availableAt || now >= window.expiresAt) {
    return { lockerId, passcode: null };
  }
  const codes = await db.collection("passcodes").where("reservationId", "==", reservationId).get();
  const existing = codes.docs.find(doc => {
    const data = doc.data();
    return data.purpose === "lender_dropoff" && data.status === "active"
      && data.userUid === request.auth!.uid && data.lockerId === lockerId
      && data.validFrom instanceof Timestamp && data.validFrom.toMillis() <= now
      && data.expiresAt instanceof Timestamp && data.expiresAt.toMillis() > now;
  });
  return { lockerId, passcode: existing?.id ?? null };
});

  export const completeLenderDropoff =
  onCall(async (request) => {
    if (!request.auth) {
      throw new HttpsError(
        "unauthenticated",
        "You must be signed in.",
      );
    }

    const callerUid =
      request.auth.uid;

    const reservationId =
      request.data?.reservationId;

    if (
      typeof reservationId !== "string" ||
      reservationId.trim() === ""
    ) {
      throw new HttpsError(
        "invalid-argument",
        "Reservation ID is required.",
      );
    }

    const reservationRef = db
      .collection("reservations")
      .doc(reservationId);

    const reservationSnapshot =
      await reservationRef.get();

    if (!reservationSnapshot.exists) {
      throw new HttpsError(
        "not-found",
        "Reservation was not found.",
      );
    }

    const reservation =
      reservationSnapshot.data();

    if (!reservation) {
      throw new HttpsError(
        "not-found",
        "Reservation was not found.",
      );
    }

    /*
     * Only the lender can confirm the drop-off.
     */
    if (
      reservation.ownerUid !== callerUid
    ) {
      throw new HttpsError(
        "permission-denied",
        "Only the lender can confirm the drop-off.",
      );
    }

    /*
     * This operation only applies to
     * Smart Locker reservations.
     */
    if (
      reservation.pickupMethod !==
      "smart_locker"
    ) {
      throw new HttpsError(
        "failed-precondition",
        "This reservation does not use Smart Locker pickup.",
      );
    }

    /*
     * The reservation must still be approved
     * and waiting for lender drop-off.
     */
    if (
      reservation.status !== "approved"
    ) {
      throw new HttpsError(
        "failed-precondition",
        "This reservation is not waiting for lender drop-off.",
      );
    }

    const pickupWindow = getPickupWindow(reservation.startDate);
    if (Timestamp.now().toMillis() < pickupWindow.availableAt) {
      throw new HttpsError("failed-precondition",
        "Locker drop-off becomes available 24 hours before the reservation.");
    }
    if (Timestamp.now().toMillis() >= pickupWindow.expiresAt) {
      throw new HttpsError("deadline-exceeded", "The reservation pickup window has ended.");
    }

    const lockerId =
      reservation.lockerId;

    if (
      typeof lockerId !== "string" ||
      !lockerId
    ) {
      throw new HttpsError(
        "failed-precondition",
        "No locker is assigned to this reservation.",
      );
    }

    const borrowerUid =
      reservation.borrowerUid;

    if (
      typeof borrowerUid !== "string" ||
      !borrowerUid
    ) {
      throw new HttpsError(
        "failed-precondition",
        "Borrower information is missing.",
      );
    }

    /*
     * Find the lender's currently active
     * drop-off passcode.
     */
    const lenderPasscodes =
      await db
        .collection("passcodes")
        .where(
          "reservationId",
          "==",
          reservationId,
        )
        .where(
          "purpose",
          "==",
          "lender_dropoff",
        )
        .where(
          "status",
          "==",
          "active",
        )
        .limit(1)
        .get();

    if (lenderPasscodes.empty) {
      throw new HttpsError(
        "failed-precondition",
        "No active lender drop-off passcode was found.",
      );
    }

    const lenderPasscodeDocument =
      lenderPasscodes.docs[0];

    const lenderPasscode =
      lenderPasscodeDocument.data();

    /*
     * Make sure this code actually belongs
     * to the lender making the request.
     */
    if (
      lenderPasscode.userUid !== callerUid
    ) {
      throw new HttpsError(
        "permission-denied",
        "This drop-off passcode does not belong to you.",
      );
    }

    /*
     * Verify the passcode belongs to the
     * assigned locker.
     */
    if (
      lenderPasscode.lockerId !== lockerId
    ) {
      throw new HttpsError(
        "failed-precondition",
        "The passcode does not match the assigned locker.",
      );
    }

    const expiresAt =
      lenderPasscode.expiresAt;

    if (!(expiresAt instanceof Timestamp)) {
      throw new HttpsError(
        "internal",
        "The drop-off passcode has an invalid expiration time.",
      );
    }

    /*
     * Do not allow an expired drop-off code
     * to complete the stage.
     */
    if (
      Timestamp.now().toMillis() >=
      expiresAt.toMillis()
    ) {
      await lenderPasscodeDocument.ref.update({
        status: "expired",
      });

      throw new HttpsError(
        "deadline-exceeded",
        "The lender drop-off passcode has expired.",
      );
    }

    const lockerRef = db
      .collection("lockers")
      .doc(lockerId);

    /*
     * Update the lender passcode, reservation,
     * and locker together.
     */
    const batch = db.batch();

    batch.update(
      lenderPasscodeDocument.ref,
      {
        status: "used",
        usedAt:
          FieldValue.serverTimestamp(),
      },
    );

    batch.update(
      reservationRef,
      {
        status: "ready_for_pickup",
        updatedAt:
          FieldValue.serverTimestamp(),
      },
    );

    batch.update(
      lockerRef,
      {
        status: "occupied",
        currentReservationId:
          reservationId,
        currentUserUid:
          borrowerUid,
      },
    );

    await batch.commit();

    const borrowerPasscode = await ensureInitialPasscode(
      db, reservationId, "borrower_pickup",
    );

    return {
      success: true,
      lockerId,
      status: "ready_for_pickup",
      borrowerPasscodeCreated:
        Boolean(borrowerPasscode),
    };
  });


/*
 * A single scheduler covers both initial locker stages. No per-reservation
 * task queue, client write access, or new reservation status is required.
 */
export const issueDueInitialPasscodes = onSchedule({
  schedule: "every 15 minutes",
  timeZone: "America/Chicago",
  retryCount: 3,
  maxInstances: 1,
}, async () => {
  const reservations = await db.collection("reservations")
    .where("status", "in", ["approved", "ready_for_pickup"])
    .get();
  let failures = 0;
  for (const snapshot of reservations.docs) {
    const reservation = snapshot.data();
    if (reservation.pickupMethod !== "smart_locker") continue;
    try {
      await ensureInitialPasscode(db, snapshot.id,
        reservation.status === "approved" ? "lender_dropoff" : "borrower_pickup");
    } catch (error) {
      if (error instanceof NoAvailableLockerError) {
        logWarning("Smart Locker assignment pending; retrying on the next scheduled run.", {
          reservationId: snapshot.id, reason: error.message,
        });
        continue;
      }
      failures++;
      logError("Could not issue a due initial locker passcode.", {
        reservationId: snapshot.id, error,
      });
    }
  }
  if (failures) throw new Error("Passcode generation failed for " + failures + " reservations.");
});
