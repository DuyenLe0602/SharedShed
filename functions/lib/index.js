"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.completeLenderDropoff = exports.assignLockerAndCreateDropoffPasscode = void 0;
const crypto_1 = require("crypto");
const app_1 = require("firebase-admin/app");
const firestore_1 = require("firebase-admin/firestore");
const https_1 = require("firebase-functions/v2/https");
(0, app_1.initializeApp)();
const db = (0, firestore_1.getFirestore)();
const PASSCODE_VALID_HOURS = 24;
const MAX_PASSCODE_ATTEMPTS = 10;
/*
 * Generate a cryptographically secure
 * six-digit numeric passcode.
 */
function generateSixDigitCode() {
    return (0, crypto_1.randomInt)(100000, 1000000).toString();
}
/*
 * Create a unique passcode from the trusted backend.
 *
 * The six-digit code is also used as the
 * Firestore document ID.
 */
async function createPasscode(reservationId, userUid, lockerId, purpose) {
    for (let attempt = 0; attempt < MAX_PASSCODE_ATTEMPTS; attempt++) {
        const code = generateSixDigitCode();
        const passcodeRef = db
            .collection("passcodes")
            .doc(code);
        const validFrom = firestore_1.Timestamp.now();
        const expiresAt = firestore_1.Timestamp.fromMillis(validFrom.toMillis() +
            PASSCODE_VALID_HOURS *
                60 *
                60 *
                1000);
        try {
            /*
             * create() fails automatically if a document
             * with this passcode already exists.
             *
             * That prevents duplicate passcodes from
             * overwriting each other.
             */
            await passcodeRef.create({
                passcodeId: code,
                reservationId,
                userUid,
                lockerId,
                code,
                purpose,
                status: "active",
                validFrom,
                expiresAt,
                createdAt: firestore_1.FieldValue.serverTimestamp(),
                usedAt: null,
            });
            return code;
        }
        catch (error) {
            if (attempt ===
                MAX_PASSCODE_ATTEMPTS - 1) {
                throw new https_1.HttpsError("internal", "Unable to generate a unique passcode.");
            }
        }
    }
    throw new https_1.HttpsError("internal", "Unable to generate a unique passcode.");
}
/*
 * Assign an available locker and generate
 * the lender's drop-off passcode.
 *
 * This callable function should be called after
 * a Smart Locker reservation has been approved.
 */
exports.assignLockerAndCreateDropoffPasscode = (0, https_1.onCall)(async (request) => {
    /*
     * Authentication check.
     */
    if (!request.auth) {
        throw new https_1.HttpsError("unauthenticated", "You must be signed in.");
    }
    /*
     * Save the authenticated UID in a local constant.
     *
     * This also prevents TypeScript from thinking
     * request.auth could become undefined inside
     * nested callbacks.
     */
    const callerUid = request.auth.uid;
    const reservationId = request.data?.reservationId;
    if (typeof reservationId !==
        "string" ||
        reservationId.trim() === "") {
        throw new https_1.HttpsError("invalid-argument", "Reservation ID is required.");
    }
    const reservationRef = db
        .collection("reservations")
        .doc(reservationId);
    /*
     * Check the reservation before searching
     * for a locker.
     */
    const initialReservationSnapshot = await reservationRef.get();
    if (!initialReservationSnapshot.exists) {
        throw new https_1.HttpsError("not-found", "Reservation was not found.");
    }
    const initialReservation = initialReservationSnapshot.data();
    if (!initialReservation) {
        throw new https_1.HttpsError("not-found", "Reservation was not found.");
    }
    /*
     * Only the lender/owner can begin the
     * Smart Locker assignment process.
     */
    if (initialReservation.ownerUid !==
        callerUid) {
        throw new https_1.HttpsError("permission-denied", "Only the listing owner can assign a locker.");
    }
    /*
     * Locker assignment is only used for
     * Smart Locker reservations.
     */
    if (initialReservation.pickupMethod !==
        "smart_locker") {
        throw new https_1.HttpsError("failed-precondition", "This reservation does not use Smart Locker pickup.");
    }
    /*
     * The reservation has to already be approved.
     */
    if (initialReservation.status !==
        "approved") {
        throw new https_1.HttpsError("failed-precondition", "The reservation must be approved before assigning a locker.");
    }
    /*
     * If a locker has already been assigned,
     * reuse it instead of assigning another locker.
     */
    if (typeof initialReservation.lockerId ===
        "string" &&
        initialReservation.lockerId) {
        const existingPasscodes = await db
            .collection("passcodes")
            .where("reservationId", "==", reservationId)
            .where("purpose", "==", "lender_dropoff")
            .where("status", "==", "active")
            .limit(1)
            .get();
        if (!existingPasscodes.empty) {
            const existingPasscode = existingPasscodes.docs[0]
                .data();
            return {
                lockerId: initialReservation.lockerId,
                passcode: existingPasscode.code,
            };
        }
        const passcode = await createPasscode(reservationId, initialReservation.ownerUid, initialReservation.lockerId, "lender_dropoff");
        return {
            lockerId: initialReservation.lockerId,
            passcode,
        };
    }
    /*
     * Find available locker candidates.
     */
    const availableSnapshot = await db
        .collection("lockers")
        .where("status", "==", "available")
        .limit(4)
        .get();
    if (availableSnapshot.empty) {
        throw new https_1.HttpsError("resource-exhausted", "No Smart Lockers are currently available.");
    }
    let assignedLockerId = null;
    let ownerUid = null;
    /*
     * Try available lockers one at a time.
     *
     * Firestore transactions protect against two
     * reservations claiming the same locker.
     */
    for (const lockerDocument of availableSnapshot.docs) {
        try {
            const result = await db.runTransaction(async (transaction) => {
                /*
                 * Read both documents before writing.
                 */
                const reservationSnapshot = await transaction.get(reservationRef);
                const lockerSnapshot = await transaction.get(lockerDocument.ref);
                if (!reservationSnapshot.exists) {
                    throw new https_1.HttpsError("not-found", "Reservation was not found.");
                }
                const reservation = reservationSnapshot.data();
                if (!reservation) {
                    throw new https_1.HttpsError("not-found", "Reservation was not found.");
                }
                /*
                 * Verify ownership again inside
                 * the transaction.
                 */
                if (reservation.ownerUid !==
                    callerUid) {
                    throw new https_1.HttpsError("permission-denied", "Only the listing owner can assign a locker.");
                }
                if (reservation.pickupMethod !==
                    "smart_locker") {
                    throw new https_1.HttpsError("failed-precondition", "This reservation does not use Smart Locker pickup.");
                }
                if (reservation.status !==
                    "approved") {
                    throw new https_1.HttpsError("failed-precondition", "The reservation must be approved before assigning a locker.");
                }
                /*
                 * Another call may already have assigned
                 * a locker while this function was running.
                 */
                if (typeof reservation.lockerId ===
                    "string" &&
                    reservation.lockerId) {
                    return {
                        lockerId: reservation.lockerId,
                        ownerUid: reservation.ownerUid,
                        alreadyAssigned: true,
                    };
                }
                if (!lockerSnapshot.exists) {
                    throw new Error("Locker was not found.");
                }
                const locker = lockerSnapshot.data();
                if (!locker) {
                    throw new Error("Locker was not found.");
                }
                /*
                 * Re-check the locker inside
                 * the transaction.
                 */
                if (locker.status !==
                    "available" ||
                    locker.currentReservationId !==
                        null) {
                    throw new Error("Locker is no longer available.");
                }
                /*
                 * Claim the locker.
                 */
                transaction.update(lockerDocument.ref, {
                    status: "reserved",
                    currentReservationId: reservationId,
                    currentUserUid: reservation.ownerUid,
                });
                /*
                 * Attach the locker to the reservation.
                 */
                transaction.update(reservationRef, {
                    lockerId: lockerDocument.id,
                    updatedAt: firestore_1.FieldValue.serverTimestamp(),
                });
                return {
                    lockerId: lockerDocument.id,
                    ownerUid: reservation.ownerUid,
                    alreadyAssigned: false,
                };
            });
            assignedLockerId =
                result.lockerId;
            ownerUid =
                result.ownerUid;
            /*
             * Successfully got a locker,
             * so stop checking candidates.
             */
            break;
        }
        catch (error) {
            /*
             * Authentication, authorization, or invalid
             * reservation-state errors should immediately
             * stop the function.
             */
            if (error instanceof
                https_1.HttpsError) {
                throw error;
            }
            /*
             * Otherwise this locker may simply have been
             * claimed by another transaction.
             *
             * Continue to the next available candidate.
             */
        }
    }
    if (!assignedLockerId ||
        !ownerUid) {
        throw new https_1.HttpsError("resource-exhausted", "No Smart Lockers are currently available.");
    }
    /*
     * Before generating another passcode, check whether
     * an active lender drop-off passcode already exists.
     *
     * This helps protect against repeated button presses.
     */
    const existingPasscodes = await db
        .collection("passcodes")
        .where("reservationId", "==", reservationId)
        .where("purpose", "==", "lender_dropoff")
        .where("status", "==", "active")
        .limit(1)
        .get();
    if (!existingPasscodes.empty) {
        const existingPasscode = existingPasscodes.docs[0]
            .data();
        return {
            lockerId: assignedLockerId,
            passcode: existingPasscode.code,
        };
    }
    /*
     * Generate the lender's first 24-hour
     * drop-off passcode.
     */
    const passcode = await createPasscode(reservationId, ownerUid, assignedLockerId, "lender_dropoff");
    return {
        lockerId: assignedLockerId,
        passcode,
    };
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
    if (firestore_1.Timestamp.now().toMillis() >
        expiresAt.toMillis()) {
        await lenderPasscodeDocument.ref.update({
            status: "expired",
        });
        throw new https_1.HttpsError("deadline-exceeded", "The lender drop-off passcode has expired.");
    }
    /*
     * Check whether a borrower pickup code
     * somehow already exists before creating one.
     */
    const existingBorrowerPasscodes = await db
        .collection("passcodes")
        .where("reservationId", "==", reservationId)
        .where("purpose", "==", "borrower_pickup")
        .where("status", "==", "active")
        .limit(1)
        .get();
    if (!existingBorrowerPasscodes.empty) {
        throw new https_1.HttpsError("already-exists", "A borrower pickup passcode already exists.");
    }
    /*
     * Create the borrower's fresh 24-hour
     * pickup passcode.
     */
    const borrowerPasscode = await createPasscode(reservationId, borrowerUid, lockerId, "borrower_pickup");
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
    return {
        success: true,
        lockerId,
        status: "ready_for_pickup",
        borrowerPasscodeCreated: Boolean(borrowerPasscode),
    };
});
//# sourceMappingURL=index.js.map