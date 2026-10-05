"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.NoAvailableLockerError = void 0;
exports.getPickupWindow = getPickupWindow;
exports.ensureInitialPasscode = ensureInitialPasscode;
const crypto_1 = require("crypto");
const firestore_1 = require("firebase-admin/firestore");
const DAY_MS = 24 * 60 * 60 * 1000;
const chicagoDate = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Chicago",
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit",
    hourCycle: "h23",
});
// Reservations contain calendar dates, not instants. Convert local midnight
// explicitly so the Functions server's timezone cannot shift the pickup day.
function chicagoMidnight(calendarDate) {
    let instant = calendarDate;
    for (let attempt = 0; attempt < 3; attempt++) {
        const parts = Object.fromEntries(chicagoDate.formatToParts(instant)
            .map(({ type, value }) => [type, value]));
        const local = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), Number(parts.hour), Number(parts.minute), Number(parts.second));
        instant += calendarDate - local;
    }
    return instant;
}
function getPickupWindow(startDate) {
    const date = Date.parse(`${startDate}T00:00:00Z`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate) || !Number.isFinite(date)
        || new Date(date).toISOString().slice(0, 10) !== startDate) {
        throw new Error("Reservation startDate must be a valid YYYY-MM-DD date.");
    }
    return {
        availableAt: chicagoMidnight(date) - DAY_MS,
        expiresAt: chicagoMidnight(date + DAY_MS),
    };
}
class NoAvailableLockerError extends Error {
    constructor() {
        super("No Smart Lockers are currently available.");
        this.name = "NoAvailableLockerError";
    }
}
exports.NoAvailableLockerError = NoAvailableLockerError;
// Assign an initial locker and its code together, or issue the borrower code
// after drop-off. Transaction retries protect the reservation and locker.
async function ensureInitialPasscode(db, reservationId, purpose, now = firestore_1.Timestamp.now()) {
    for (let attempt = 0; attempt < 10; attempt++) {
        const code = (0, crypto_1.randomInt)(100000, 1000000).toString();
        const result = await db.runTransaction(async (transaction) => {
            const reservationRef = db.collection("reservations").doc(reservationId);
            const snapshot = await transaction.get(reservationRef);
            const reservation = snapshot.data();
            const expectedStatus = purpose === "lender_dropoff" ? "approved" : "ready_for_pickup";
            if (!reservation || reservation.pickupMethod !== "smart_locker"
                || reservation.status !== expectedStatus) {
                return { code: null };
            }
            const userUid = purpose === "lender_dropoff" ? reservation.ownerUid : reservation.borrowerUid;
            if (typeof userUid !== "string" || !userUid) {
                throw new Error("The reservation is missing its locker participant.");
            }
            const window = getPickupWindow(reservation.startDate);
            const codes = await transaction.get(db.collection("passcodes")
                .where("reservationId", "==", reservationId));
            const activeCodes = codes.docs.filter(doc => doc.data().purpose === purpose
                && doc.data().status === "active");
            const currentTime = now.toMillis();
            const open = currentTime >= window.availableAt && currentTime < window.expiresAt;
            // Retire old codes with approval-relative expiry, including early codes
            // from the previous implementation. Replacement only happens in-window.
            if (!open) {
                for (const doc of activeCodes)
                    transaction.update(doc.ref, {
                        status: currentTime < window.availableAt ? "cancelled" : "expired",
                    });
                if (activeCodes.length)
                    transaction.update(reservationRef, {
                        updatedAt: firestore_1.FieldValue.serverTimestamp(),
                    });
                return { code: null };
            }
            let lockerId = reservation.lockerId ?? null;
            let newLockerRef;
            if (lockerId !== null && typeof lockerId !== "string") {
                throw new Error("The reservation has an invalid locker ID.");
            }
            if (!lockerId) {
                if (purpose !== "lender_dropoff") {
                    throw new Error("Borrower pickup requires an assigned locker and lender drop-off.");
                }
                const available = await transaction.get(db.collection("lockers")
                    .where("status", "==", "available"));
                const candidate = available.docs.find(doc => doc.data().currentReservationId === null);
                if (!candidate)
                    throw new NoAvailableLockerError();
                newLockerRef = candidate.ref;
                lockerId = candidate.id;
            }
            else {
                const locker = await transaction.get(db.collection("lockers").doc(lockerId));
                if (locker.data()?.currentReservationId !== reservationId
                    || locker.data()?.status !== (purpose === "lender_dropoff" ? "reserved" : "occupied")) {
                    throw new Error("The assigned locker does not match this reservation stage.");
                }
            }
            const existing = activeCodes.find(doc => {
                const data = doc.data();
                return !newLockerRef && data.userUid === userUid && data.lockerId === lockerId
                    && data.validFrom instanceof firestore_1.Timestamp && data.validFrom.toMillis() <= currentTime
                    && data.validFrom.toMillis() >= window.availableAt
                    && data.expiresAt instanceof firestore_1.Timestamp && data.expiresAt.toMillis() === window.expiresAt;
            });
            if (existing)
                return { code: existing.id };
            const passcodeRef = db.collection("passcodes").doc(code);
            if ((await transaction.get(passcodeRef)).exists)
                return { collision: true };
            if (newLockerRef)
                transaction.update(newLockerRef, {
                    status: "reserved", currentReservationId: reservationId, currentUserUid: userUid,
                });
            for (const doc of activeCodes)
                transaction.update(doc.ref, { status: "cancelled" });
            transaction.create(passcodeRef, {
                passcodeId: code, reservationId, userUid, lockerId,
                code, purpose, status: "active", validFrom: now,
                expiresAt: firestore_1.Timestamp.fromMillis(window.expiresAt),
                createdAt: firestore_1.FieldValue.serverTimestamp(), usedAt: null,
            });
            // Reservation listeners refresh their passcode when this changes.
            transaction.update(reservationRef, {
                ...(newLockerRef ? { lockerId } : {}), updatedAt: firestore_1.FieldValue.serverTimestamp(),
            });
            return { code };
        });
        if (!result.collision)
            return result.code ?? null;
    }
    throw new Error("Unable to generate a unique passcode.");
}
//# sourceMappingURL=initial-passcode.js.map