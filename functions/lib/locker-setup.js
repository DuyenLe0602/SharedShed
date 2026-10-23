"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.setupLockerStage = setupLockerStage;
const crypto_1 = require("crypto");
const firestore_1 = require("firebase-admin/firestore");
const https_1 = require("firebase-functions/v2/https");
const DAY_MS = 24 * 60 * 60 * 1000;
function usableCode(doc, userUid, lockerId, now) {
    const data = doc.data();
    return data.userUid === userUid && data.lockerId === lockerId
        && data.code === doc.id && /^\d{6}$/.test(doc.id)
        && data.validFrom instanceof firestore_1.Timestamp && data.validFrom.toMillis() <= now
        && data.expiresAt instanceof firestore_1.Timestamp && data.expiresAt.toMillis() > now;
}
function retireOtherCodes(transaction, codes, keepId, now) {
    for (const doc of codes) {
        if (doc.id !== keepId)
            transaction.update(doc.ref, {
                status: doc.data().expiresAt instanceof firestore_1.Timestamp && doc.data().expiresAt.toMillis() <= now
                    ? "expired" : "cancelled",
            });
    }
}
/** Reservation and locker reads serialize competing calls; every write commits together. */
async function setupLockerStage(db, reservationId, callerUid, stage) {
    for (let attempt = 0; attempt < 10; attempt++) {
        const candidateCode = (0, crypto_1.randomInt)(100000, 1000000).toString();
        const result = await db.runTransaction(async (transaction) => {
            const reservationRef = db.collection("reservations").doc(reservationId);
            const reservation = (await transaction.get(reservationRef)).data();
            if (!reservation)
                throw new https_1.HttpsError("not-found", "Reservation was not found.");
            if (reservation.ownerUid !== callerUid) {
                throw new https_1.HttpsError("permission-denied", "Only the lender can set up this locker.");
            }
            if (reservation.pickupMethod !== "smart_locker"
                || (reservation.status !== "approved"
                    && !(stage === "pickup" && reservation.status === "ready_for_pickup"))) {
                throw new https_1.HttpsError("failed-precondition", "This reservation is not waiting for this locker action.");
            }
            if (typeof reservation.borrowerUid !== "string" || !reservation.borrowerUid) {
                throw new https_1.HttpsError("failed-precondition", "Reservation participant information is incomplete.");
            }
            // A single equality query avoids a new composite-index dependency.
            const codeSnapshot = await transaction.get(db.collection("passcodes")
                .where("reservationId", "==", reservationId));
            const activeCodes = codeSnapshot.docs.filter(doc => doc.data().status === "active");
            const purpose = stage === "dropoff" ? "lender_dropoff" : "borrower_pickup";
            const codes = activeCodes.filter(doc => doc.data().purpose === purpose);
            const userUid = stage === "dropoff" ? callerUid : reservation.borrowerUid;
            let lockerId = reservation.lockerId;
            let lockerRef;
            let newAssignment = false;
            if (lockerId === null || lockerId === undefined) {
                if (stage !== "dropoff") {
                    throw new https_1.HttpsError("failed-precondition", "A locker must be assigned before drop-off.");
                }
                const available = await transaction.get(db.collection("lockers")
                    .where("status", "==", "available").where("currentReservationId", "==", null).limit(4));
                const candidate = available.docs[0];
                if (!candidate)
                    throw new https_1.HttpsError("resource-exhausted", "No Smart Lockers are currently available.");
                lockerId = candidate.id;
                lockerRef = candidate.ref;
                newAssignment = true;
            }
            else {
                if (typeof lockerId !== "string" || !lockerId) {
                    throw new https_1.HttpsError("failed-precondition", "The existing locker assignment needs checking.");
                }
                lockerRef = db.collection("lockers").doc(lockerId);
                const locker = (await transaction.get(lockerRef)).data();
                const expectedStatus = reservation.status === "ready_for_pickup" ? "occupied" : "reserved";
                if (!locker || locker.currentReservationId !== reservationId || locker.status !== expectedStatus) {
                    // Never free, move, or reclaim a mismatched/occupied locker during setup.
                    throw new https_1.HttpsError("failed-precondition", "The existing locker assignment needs checking.");
                }
            }
            const now = firestore_1.Timestamp.now();
            const nowMs = now.toMillis();
            const reusable = codes.filter(doc => usableCode(doc, userUid, lockerId, nowMs))
                .sort((a, b) => b.data().validFrom.toMillis() - a.data().validFrom.toMillis() || a.id.localeCompare(b.id))[0];
            // A repeated drop-off confirmation must not extend the borrower's pickup window.
            if (reservation.status === "ready_for_pickup" && !reusable) {
                throw new https_1.HttpsError("deadline-exceeded", "The borrower pickup window needs recovery.");
            }
            const lenderCodes = activeCodes.filter(doc => doc.data().purpose === "lender_dropoff");
            const lenderCode = stage === "pickup" && reservation.status === "approved"
                ? lenderCodes.find(doc => usableCode(doc, callerUid, lockerId, nowMs)) : undefined;
            if (stage === "pickup" && reservation.status === "approved" && !lenderCode) {
                throw new https_1.HttpsError("deadline-exceeded", "The lender drop-off code expired. Retry locker setup for a new code.");
            }
            const code = reusable?.id ?? candidateCode;
            const codeRef = db.collection("passcodes").doc(code);
            if (!reusable && (await transaction.get(codeRef)).exists)
                return null;
            // All reads finish before writes. A failed commit cannot strand a locker
            // without its code, or consume a drop-off code without creating pickup access.
            retireOtherCodes(transaction, codes, code, nowMs);
            if (!reusable)
                transaction.create(codeRef, {
                    passcodeId: code, reservationId, userUid, lockerId, code, purpose,
                    status: "active", validFrom: now, expiresAt: firestore_1.Timestamp.fromMillis(nowMs + DAY_MS),
                    createdAt: firestore_1.FieldValue.serverTimestamp(), usedAt: null,
                });
            if (newAssignment)
                transaction.update(lockerRef, {
                    status: "reserved", currentReservationId: reservationId, currentUserUid: callerUid,
                });
            if (lenderCode) {
                retireOtherCodes(transaction, lenderCodes, lenderCode.id, nowMs);
                transaction.update(lenderCode.ref, { status: "used", usedAt: firestore_1.FieldValue.serverTimestamp() });
                transaction.update(lockerRef, { status: "occupied", currentUserUid: userUid });
            }
            transaction.update(reservationRef, {
                lockerId,
                ...(stage === "pickup" ? { status: "ready_for_pickup" } : {}),
                updatedAt: firestore_1.FieldValue.serverTimestamp(),
            });
            return { lockerId: lockerId, passcode: code };
        });
        if (result)
            return result;
    }
    throw new https_1.HttpsError("unavailable", "Locker setup could not finish. Please try again.");
}
//# sourceMappingURL=locker-setup.js.map