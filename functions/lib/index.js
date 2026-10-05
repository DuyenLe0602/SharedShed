"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.issueDueInitialPasscodes = exports.completeLenderDropoff = exports.assignLockerAndCreateDropoffPasscode = void 0;
const app_1 = require("firebase-admin/app");
const firestore_1 = require("firebase-admin/firestore");
const https_1 = require("firebase-functions/v2/https");
const scheduler_1 = require("firebase-functions/v2/scheduler");
const logger_1 = require("firebase-functions/logger");
const initial_passcode_1 = require("./initial-passcode");
(0, app_1.initializeApp)();
const db = (0, firestore_1.getFirestore)();
/*
 * Compatibility endpoint for older clients. Approval no longer provisions
 * lockers; only the scheduler assigns them. This callable reads existing setup.
 */
exports.assignLockerAndCreateDropoffPasscode = (0, https_1.onCall)(async (request) => {
    if (!request.auth)
        throw new https_1.HttpsError("unauthenticated", "You must be signed in.");
    const reservationId = request.data?.reservationId;
    if (typeof reservationId !== "string" || !reservationId.trim()) {
        throw new https_1.HttpsError("invalid-argument", "Reservation ID is required.");
    }
    const reservation = (await db.collection("reservations").doc(reservationId).get()).data();
    if (!reservation)
        throw new https_1.HttpsError("not-found", "Reservation was not found.");
    if (reservation.ownerUid !== request.auth.uid) {
        throw new https_1.HttpsError("permission-denied", "Only the listing owner can view locker setup.");
    }
    if (reservation.pickupMethod !== "smart_locker" || reservation.status !== "approved") {
        throw new https_1.HttpsError("failed-precondition", "An approved Smart Locker reservation is required.");
    }
    const lockerId = reservation.lockerId ?? null;
    const now = firestore_1.Timestamp.now().toMillis();
    const window = (0, initial_passcode_1.getPickupWindow)(reservation.startDate);
    if (!lockerId || now < window.availableAt || now >= window.expiresAt) {
        return { lockerId, passcode: null };
    }
    const codes = await db.collection("passcodes").where("reservationId", "==", reservationId).get();
    const existing = codes.docs.find(doc => {
        const data = doc.data();
        return data.purpose === "lender_dropoff" && data.status === "active"
            && data.userUid === request.auth.uid && data.lockerId === lockerId
            && data.validFrom instanceof firestore_1.Timestamp && data.validFrom.toMillis() <= now
            && data.expiresAt instanceof firestore_1.Timestamp && data.expiresAt.toMillis() > now;
    });
    return { lockerId, passcode: existing?.id ?? null };
});
exports.completeLenderDropoff = (0, https_1.onCall)(async (request) => {
    if (!request.auth) {
        throw new https_1.HttpsError("unauthenticated", "You must be signed in.");
    }
    const callerUid = request.auth.uid;
    const reservationId = request.data?.reservationId;
    if (typeof reservationId !== "string" ||
        reservationId.trim() === "") {
        throw new https_1.HttpsError("invalid-argument", "Reservation ID is required.");
    }
    const reservationRef = db
        .collection("reservations")
        .doc(reservationId);
    const reservationSnapshot = await reservationRef.get();
    if (!reservationSnapshot.exists) {
        throw new https_1.HttpsError("not-found", "Reservation was not found.");
    }
    const reservation = reservationSnapshot.data();
    if (!reservation) {
        throw new https_1.HttpsError("not-found", "Reservation was not found.");
    }
    /*
     * Only the lender can confirm the drop-off.
     */
    if (reservation.ownerUid !== callerUid) {
        throw new https_1.HttpsError("permission-denied", "Only the lender can confirm the drop-off.");
    }
    /*
     * This operation only applies to
     * Smart Locker reservations.
     */
    if (reservation.pickupMethod !==
        "smart_locker") {
        throw new https_1.HttpsError("failed-precondition", "This reservation does not use Smart Locker pickup.");
    }
    /*
     * The reservation must still be approved
     * and waiting for lender drop-off.
     */
    if (reservation.status !== "approved") {
        throw new https_1.HttpsError("failed-precondition", "This reservation is not waiting for lender drop-off.");
    }
    const pickupWindow = (0, initial_passcode_1.getPickupWindow)(reservation.startDate);
    if (firestore_1.Timestamp.now().toMillis() < pickupWindow.availableAt) {
        throw new https_1.HttpsError("failed-precondition", "Locker drop-off becomes available 24 hours before the reservation.");
    }
    if (firestore_1.Timestamp.now().toMillis() >= pickupWindow.expiresAt) {
        throw new https_1.HttpsError("deadline-exceeded", "The reservation pickup window has ended.");
    }
    const lockerId = reservation.lockerId;
    if (typeof lockerId !== "string" ||
        !lockerId) {
        throw new https_1.HttpsError("failed-precondition", "No locker is assigned to this reservation.");
    }
    const borrowerUid = reservation.borrowerUid;
    if (typeof borrowerUid !== "string" ||
        !borrowerUid) {
        throw new https_1.HttpsError("failed-precondition", "Borrower information is missing.");
    }
    /*
     * Find the lender's currently active
     * drop-off passcode.
     */
    const lenderPasscodes = await db
        .collection("passcodes")
        .where("reservationId", "==", reservationId)
        .where("purpose", "==", "lender_dropoff")
        .where("status", "==", "active")
        .limit(1)
        .get();
    if (lenderPasscodes.empty) {
        throw new https_1.HttpsError("failed-precondition", "No active lender drop-off passcode was found.");
    }
    const lenderPasscodeDocument = lenderPasscodes.docs[0];
    const lenderPasscode = lenderPasscodeDocument.data();
    /*
     * Make sure this code actually belongs
     * to the lender making the request.
     */
    if (lenderPasscode.userUid !== callerUid) {
        throw new https_1.HttpsError("permission-denied", "This drop-off passcode does not belong to you.");
    }
    /*
     * Verify the passcode belongs to the
     * assigned locker.
     */
    if (lenderPasscode.lockerId !== lockerId) {
        throw new https_1.HttpsError("failed-precondition", "The passcode does not match the assigned locker.");
    }
    const expiresAt = lenderPasscode.expiresAt;
    if (!(expiresAt instanceof firestore_1.Timestamp)) {
        throw new https_1.HttpsError("internal", "The drop-off passcode has an invalid expiration time.");
    }
    /*
     * Do not allow an expired drop-off code
     * to complete the stage.
     */
    if (firestore_1.Timestamp.now().toMillis() >=
        expiresAt.toMillis()) {
        await lenderPasscodeDocument.ref.update({
            status: "expired",
        });
        throw new https_1.HttpsError("deadline-exceeded", "The lender drop-off passcode has expired.");
    }
    const lockerRef = db
        .collection("lockers")
        .doc(lockerId);
    /*
     * Update the lender passcode, reservation,
     * and locker together.
     */
    const batch = db.batch();
    batch.update(lenderPasscodeDocument.ref, {
        status: "used",
        usedAt: firestore_1.FieldValue.serverTimestamp(),
    });
    batch.update(reservationRef, {
        status: "ready_for_pickup",
        updatedAt: firestore_1.FieldValue.serverTimestamp(),
    });
    batch.update(lockerRef, {
        status: "occupied",
        currentReservationId: reservationId,
        currentUserUid: borrowerUid,
    });
    await batch.commit();
    const borrowerPasscode = await (0, initial_passcode_1.ensureInitialPasscode)(db, reservationId, "borrower_pickup");
    return {
        success: true,
        lockerId,
        status: "ready_for_pickup",
        borrowerPasscodeCreated: Boolean(borrowerPasscode),
    };
});
/*
 * A single scheduler covers both initial locker stages. No per-reservation
 * task queue, client write access, or new reservation status is required.
 */
exports.issueDueInitialPasscodes = (0, scheduler_1.onSchedule)({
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
        if (reservation.pickupMethod !== "smart_locker")
            continue;
        try {
            await (0, initial_passcode_1.ensureInitialPasscode)(db, snapshot.id, reservation.status === "approved" ? "lender_dropoff" : "borrower_pickup");
        }
        catch (error) {
            if (error instanceof initial_passcode_1.NoAvailableLockerError) {
                (0, logger_1.warn)("Smart Locker assignment pending; retrying on the next scheduled run.", {
                    reservationId: snapshot.id, reason: error.message,
                });
                continue;
            }
            failures++;
            (0, logger_1.error)("Could not issue a due initial locker passcode.", {
                reservationId: snapshot.id, error,
            });
        }
    }
    if (failures)
        throw new Error("Passcode generation failed for " + failures + " reservations.");
});
//# sourceMappingURL=index.js.map