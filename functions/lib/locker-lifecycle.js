"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.lockerAction = lockerAction;
exports.processLockerExpiry = processLockerExpiry;
exports.processDueLockerWorkflows = processDueLockerWorkflows;
const node_crypto_1 = require("node:crypto");
const firestore_1 = require("firebase-admin/firestore");
const https_1 = require("firebase-functions/v2/https");
const logger_1 = require("firebase-functions/logger");
const locker_config_1 = require("./locker-config");
const time = (value) => value instanceof firestore_1.Timestamp ? value.toMillis() : NaN;
const stamp = () => firestore_1.FieldValue.serverTimestamp();
function usable(doc, uid, lockerId, now) {
    const code = doc.data();
    return /^\d{6}$/.test(doc.id) && code.code === doc.id && code.passcodeId === doc.id
        && code.userUid === uid && code.lockerId === lockerId && code.status === "active"
        && code.usedAt === null && time(code.validFrom) <= now && time(code.expiresAt) > now;
}
function newest(codes) {
    return [...codes].sort((a, b) => time(b.data().validFrom) - time(a.data().validFrom) || a.id.localeCompare(b.id))[0];
}
function retire(tx, codes, keep, now) {
    for (const doc of codes)
        if (doc.id !== keep)
            tx.update(doc.ref, {
                status: time(doc.data().expiresAt) <= now ? "expired" : "cancelled",
            });
}
function notify(tx, db, r, id, uid, event, generation, body) {
    const notificationId = `locker-${id}-${event}-${generation}`;
    tx.create(db.doc(`users/${uid}/notifications/${notificationId}`), {
        userId: uid, type: event, title: "Smart Locker update", body, read: false,
        reservationId: id, listingId: r.listingId, createdAt: stamp(),
    });
}
function stage(r) {
    switch (r.status) {
        case "approved": return "lender_dropoff";
        case "ready_for_pickup": return "borrower_pickup";
        case "ready_to_return": return "borrower_return";
        case "ready_for_retrieval": return "lender_retrieval";
        case "cancelled": return r.lockerRecoveryState === "lender_retrieval_required" ? "lender_retrieval" : null;
        default: return null;
    }
}
/** Every stage serializes on the reservation and workflow; all reads precede writes. */
async function lockerAction(db, id, uid, action, options = {}) {
    for (let attempt = 0; attempt < 10; attempt++) {
        const candidate = options.newCode?.() ?? (0, node_crypto_1.randomInt)(100000, 1000000).toString();
        const outcome = await db.runTransaction(async (tx) => {
            (0, locker_config_1.requireEnabled)((await tx.get(db.doc("lockerConfiguration/current"))).data());
            const reservationRef = db.doc(`reservations/${id}`);
            const workflowRef = db.doc(`lockerWorkflows/${id}`);
            const r = (await tx.get(reservationRef)).data();
            if (!r)
                throw new https_1.HttpsError("not-found", "Reservation was not found.");
            if (r.pickupMethod !== "smart_locker")
                (0, locker_config_1.precondition)("not_smart_locker");
            if (options.expectedStage && r.status !== options.expectedStage)
                return { success: true, skipped: true };
            const borrowerAction = ["pickup", "startReturn", "return"].includes(action)
                || (action === "recover" && ["ready_for_pickup", "ready_to_return"].includes(r.status) && options.confirmedFit === undefined);
            if ((borrowerAction ? r.borrowerUid : r.ownerUid) !== uid) {
                throw new https_1.HttpsError("permission-denied", borrowerAction ? "Only the borrower can perform this action." : "Only the lender can perform this action.");
            }
            if (typeof r.borrowerUid !== "string" || !r.borrowerUid || typeof r.ownerUid !== "string" || !r.ownerUid)
                (0, locker_config_1.precondition)("participant_missing");
            // A stored PIN or a disabled button is not payment authorization. The scheduler
            // may renew/close unpaid access internally, but can never return its PIN to a caller.
            const needsPayment = action === "pickup" || (action === "recover" && r.status === "ready_for_pickup");
            if (needsPayment && !options.systemExpiry && (r.paymentStatus !== "paid" || r.paymentReviewRequired === true
                || typeof r.stripePaymentIntentId !== "string" || !/^pi_[A-Za-z0-9_]+$/.test(r.stripePaymentIntentId))) {
                throw new https_1.HttpsError("failed-precondition", "Stripe must confirm payment before borrower pickup or pickup-code recovery.", { reason: "payment_required" });
            }
            const existing = (await tx.get(workflowRef)).data();
            if (existing && existing.version !== 2)
                (0, locker_config_1.precondition)("workflow_version");
            const w = existing ?? { version: 2, generation: 0, receipts: {} };
            if (!Number.isSafeInteger(w.generation) || w.generation < 0)
                (0, locker_config_1.precondition)("workflow_version");
            // Receipts acknowledge completed operations without touching a now-reused locker.
            const receipt = action !== "recover" ? w.receipts?.[action] : undefined;
            const validateReceipt = (action === "dropoff" && r.status === "ready_for_pickup")
                || (action === "return" && r.status === "ready_for_retrieval");
            if (receipt && !validateReceipt)
                return receipt;
            const oldPickup = (await tx.get(db.doc(`pickupWorkflows/${id}`))).data();
            if (oldPickup && !existing)
                (0, locker_config_1.precondition)("legacy_workflow_review_required");
            const codeDocs = await tx.get(db.collection("passcodes").where("reservationId", "==", id));
            const active = codeDocs.docs.filter(doc => doc.data().status === "active");
            if (active.length > 100)
                (0, locker_config_1.precondition)("duplicate_code_review_required");
            const now = options.nowMs ?? Date.now();
            if (r.lockerFitSnapshot !== undefined && !(0, locker_config_1.isFit)(r.lockerFitSnapshot))
                (0, locker_config_1.precondition)("invalid_fit_snapshot");
            let fit = r.lockerFitSnapshot ?? w.confirmedFit;
            if (options.confirmedFit !== undefined) {
                if (!["approved", "checked_out"].includes(r.status))
                    (0, locker_config_1.precondition)("wrong_stage");
                if (!(0, locker_config_1.isFit)(options.confirmedFit))
                    throw new https_1.HttpsError("invalid-argument", "Choose standard or large.");
                if ((0, locker_config_1.isFit)(fit) && fit !== options.confirmedFit)
                    (0, locker_config_1.precondition)("immutable_fit");
                fit = options.confirmedFit;
            }
            let purpose = stage(r);
            const unassigned = r.lockerId === null || r.lockerId === undefined;
            const allocation = (action === "setup" && r.status === "approved" && unassigned)
                || (action === "startReturn" && r.status === "checked_out")
                || (action === "recover" && r.status === "approved" && unassigned && options.confirmedFit !== undefined);
            if (action === "setup" && r.status !== "approved")
                (0, locker_config_1.precondition)("wrong_stage");
            if (action === "dropoff" && r.status !== "approved" && !receipt)
                (0, locker_config_1.precondition)("wrong_stage");
            if (action === "pickup" && r.status !== "ready_for_pickup")
                (0, locker_config_1.precondition)("wrong_stage");
            if (action === "startReturn" && !["checked_out", "ready_to_return"].includes(r.status))
                (0, locker_config_1.precondition)("wrong_stage");
            if (action === "return" && r.status !== "ready_to_return" && !receipt)
                (0, locker_config_1.precondition)("wrong_stage");
            if (action === "retrieval" && purpose !== "lender_retrieval")
                (0, locker_config_1.precondition)("wrong_stage");
            if (action === "startReturn")
                purpose = "borrower_return";
            // Lender can confirm fit while the borrower has the item, without allocating.
            if (action === "recover" && options.confirmedFit !== undefined && r.status === "checked_out") {
                tx.set(workflowRef, { ...w, confirmedFit: fit, fitConfirmedAt: stamp(), fitConfirmedBy: uid, nextActionAt: null });
                tx.update(reservationRef, { lockerFitConfirmed: fit, updatedAt: stamp() });
                return { success: true, status: r.status, lockerId: r.lockerId ?? null };
            }
            if (!purpose)
                (0, locker_config_1.precondition)("wrong_stage");
            let lockerId = r.lockerId;
            let locker;
            if (allocation) {
                if (!(0, locker_config_1.isFit)(fit))
                    (0, locker_config_1.precondition)("fit_confirmation_required");
                // Four canonical documents avoid an index and cannot select unknown hardware IDs.
                const pool = await tx.getAll(...[1, 2, 3, 4].map(n => db.doc(`lockers/locker_${n}`)));
                if (pool.some(doc => doc.data()?.currentReservationId === id))
                    (0, locker_config_1.precondition)("assignment_review_required");
                const found = pool.find(doc => {
                    const data = doc.data();
                    return (0, locker_config_1.physicalSize)(doc.id) === fit && data?.sizeClass === fit && data.configurationVersion === 2
                        && data.status === "available" && data.currentReservationId === null && data.currentUserUid === null;
                });
                if (!found) {
                    if (pool.some(doc => (0, locker_config_1.physicalSize)(doc.id) === fit
                        && (doc.data()?.sizeClass !== fit || doc.data()?.configurationVersion !== 2)))
                        (0, locker_config_1.precondition)("locker_configuration_required");
                    throw new https_1.HttpsError("resource-exhausted", "No compatible Smart Locker is available.", {
                        reason: fit === "large" ? "no_large_locker" : "no_standard_locker",
                    });
                }
                lockerId = found.id;
                locker = found.data();
            }
            else {
                if (typeof lockerId !== "string" || !(0, locker_config_1.physicalSize)(lockerId))
                    (0, locker_config_1.precondition)("assignment_review_required");
                locker = (await tx.get(db.doc(`lockers/${lockerId}`))).data();
                const expected = ["borrower_pickup", "lender_retrieval"].includes(purpose) ? "occupied" : "reserved";
                if (!locker || locker.currentReservationId !== id || locker.status !== expected)
                    (0, locker_config_1.precondition)("assignment_review_required");
                const expectedUser = ["lender_dropoff", "lender_retrieval"].includes(purpose) ? r.ownerUid : r.borrowerUid;
                if (locker.currentUserUid !== expectedUser)
                    (0, locker_config_1.precondition)("assignment_review_required");
                if ((0, locker_config_1.isFit)(fit) && (0, locker_config_1.physicalSize)(lockerId) !== fit)
                    (0, locker_config_1.precondition)("assignment_size_mismatch");
                if (locker.sizeClass !== undefined && locker.sizeClass !== (0, locker_config_1.physicalSize)(lockerId))
                    (0, locker_config_1.precondition)("configuration_mismatch");
            }
            const lockerRef = db.doc(`lockers/${lockerId}`);
            const byPurpose = (p) => active.filter(doc => doc.data().purpose === p);
            const matching = byPurpose(purpose).filter(doc => usable(doc, purpose === "lender_dropoff" || purpose === "lender_retrieval" ? r.ownerUid : r.borrowerUid, lockerId, now));
            const current = w.stage === purpose && w.activeCodeId
                ? matching.find(doc => doc.id === w.activeCodeId) : newest(matching);
            if (receipt) {
                if (!current)
                    throw new https_1.HttpsError("deadline-exceeded", "Locker access needs recovery.", { reason: "access_expired" });
                return receipt;
            }
            const complete = ["dropoff", "pickup", "return", "retrieval"].includes(action);
            if (complete && !current)
                throw new https_1.HttpsError("deadline-exceeded", "Locker access has expired. Recover access before confirming the handoff.", { reason: "access_expired" });
            let target = purpose;
            let nextStatus = r.status;
            let release = false;
            let expires = now + locker_config_1.DAY_MS;
            let renewalCount = w.renewalCount ?? 0;
            let firstDeadline = time(w.firstDeadline);
            let finalDeadline = time(w.finalDeadline);
            let cancelPickup = false;
            if (action === "dropoff") {
                target = "borrower_pickup";
                nextStatus = "ready_for_pickup";
                firstDeadline = now + locker_config_1.DAY_MS;
                finalDeadline = now + 2 * locker_config_1.DAY_MS;
                renewalCount = 0;
            }
            if (action === "pickup") {
                target = null;
                nextStatus = "checked_out";
                release = true;
            }
            if (action === "startReturn")
                nextStatus = "ready_to_return";
            if (action === "return") {
                target = "lender_retrieval";
                nextStatus = "ready_for_retrieval";
            }
            if (action === "retrieval") {
                target = null;
                nextStatus = r.status === "cancelled" ? "cancelled" : "completed";
                release = true;
            }
            if (purpose === "borrower_pickup" && action === "recover") {
                // Only exact rolling-window legacy codes establish a reliable deadline.
                if (!Number.isFinite(firstDeadline) || !Number.isFinite(finalDeadline)) {
                    const history = codeDocs.docs.filter(doc => doc.data().purpose === purpose);
                    const legacy = history.length === 1 ? newest(history.filter(doc => doc.data().purpose === purpose
                        && doc.data().userUid === r.borrowerUid && doc.data().lockerId === lockerId
                        && ["active", "expired"].includes(doc.data().status)
                        && time(doc.data().expiresAt) - time(doc.data().validFrom) === locker_config_1.DAY_MS)) : undefined;
                    if (!legacy)
                        (0, locker_config_1.precondition)("legacy_deadline_review_required");
                    firstDeadline = time(legacy.data().expiresAt);
                    finalDeadline = firstDeadline + locker_config_1.DAY_MS;
                    renewalCount = 0;
                }
                if (finalDeadline !== firstDeadline + locker_config_1.DAY_MS || ![0, 1].includes(renewalCount))
                    (0, locker_config_1.precondition)("pickup_deadline_review_required");
                if (now >= finalDeadline) {
                    target = "lender_retrieval";
                    nextStatus = "cancelled";
                    cancelPickup = true;
                }
                else if (now >= firstDeadline) {
                    expires = finalDeadline;
                    renewalCount = 1;
                }
                else if (!current)
                    (0, locker_config_1.precondition)("pickup_deadline_review_required");
            }
            const targetUid = target === "lender_dropoff" || target === "lender_retrieval" ? r.ownerUid : r.borrowerUid;
            const reusable = target ? newest(byPurpose(target).filter(doc => usable(doc, targetUid, lockerId, now))) : undefined;
            // A code from an older inconsistent stage cannot silently replace a new pickup deadline.
            const keep = !complete && !cancelPickup ? (target === purpose ? current : reusable) : undefined;
            const newRef = db.doc(`passcodes/${candidate}`);
            if (target && !keep && (await tx.get(newRef)).exists)
                return null;
            // Keep booking dates blocked while an uncollected item still occupies the
            // locker. Once cancelled-item retrieval is confirmed, release only its own
            // date block; a missing historical listing must not prevent safe retrieval.
            const listingRef = release && r.status === "cancelled" && typeof r.listingId === "string" && !r.listingId.includes("/")
                ? db.doc(`listings/${r.listingId}`) : null;
            const listing = listingRef ? (await tx.get(listingRef)).data() : undefined;
            const generation = w.generation + (target && !keep ? 1 : 0);
            const next = { ...w, version: 2, stage: target ?? (release && action === "pickup" ? "checked_out" : "resolved"),
                lockerId, generation, activeCodeId: target ? keep?.id ?? candidate : null,
                nextActionAt: target ? (keep?.data().expiresAt ?? firestore_1.Timestamp.fromMillis(expires)) : null,
                receipts: { ...(w.receipts ?? {}) }, updatedAt: stamp(),
            };
            delete next.reviewReason;
            if ((0, locker_config_1.isFit)(fit) && options.confirmedFit !== undefined)
                Object.assign(next, { confirmedFit: fit, fitConfirmedAt: stamp(), fitConfirmedBy: uid });
            if (target === "borrower_pickup")
                Object.assign(next, {
                    firstDeadline: firestore_1.Timestamp.fromMillis(firstDeadline), finalDeadline: firestore_1.Timestamp.fromMillis(finalDeadline), renewalCount,
                });
            else {
                next.firstDeadline = null;
                next.finalDeadline = null;
                next.renewalCount = 0;
            }
            retire(tx, active, keep?.id ?? null, now);
            if (target && !keep)
                tx.create(newRef, {
                    passcodeId: candidate, reservationId: id, userUid: targetUid, lockerId, code: candidate, purpose: target,
                    status: "active", validFrom: firestore_1.Timestamp.fromMillis(now), expiresAt: firestore_1.Timestamp.fromMillis(expires), createdAt: stamp(), usedAt: null,
                });
            if (complete && current)
                tx.update(current.ref, { status: "used", usedAt: stamp() });
            const patch = { lockerId, status: nextStatus, updatedAt: stamp(), lockerRecoveryState: release ? "resolved" : firestore_1.FieldValue.delete() };
            if (options.confirmedFit !== undefined)
                patch.lockerFitConfirmed = fit;
            if (cancelPickup) {
                patch.cancellationReason = "borrower_pickup_expired";
                patch.lockerRecoveryState = "lender_retrieval_required";
                next.cancelledPickup = true;
            }
            else if (r.status === "cancelled" && !release)
                patch.lockerRecoveryState = "lender_retrieval_required";
            const result = { success: true, lockerId, status: nextStatus,
                ...(action === "dropoff" ? { borrowerPasscodeCreated: true } : {}),
                ...(action === "return" ? { lenderPasscodeCreated: true } : {}),
                ...(!complete && target && targetUid === uid && !options.systemExpiry ? { passcode: keep?.id ?? candidate } : {}),
            };
            if (complete)
                next.receipts[action] = result;
            if (release)
                tx.update(lockerRef, { status: "available", currentReservationId: null, currentUserUid: null });
            else
                tx.update(lockerRef, { status: ["borrower_pickup", "lender_retrieval"].includes(target) ? "occupied" : "reserved", currentReservationId: id, currentUserUid: targetUid });
            tx.update(reservationRef, patch);
            if (listingRef && listing?.ownerUid === r.ownerUid && Array.isArray(listing.unavailableDateRanges)) {
                tx.update(listingRef, { unavailableDateRanges: listing.unavailableDateRanges.filter((range) => range.reservationId !== id), updatedAt: stamp() });
            }
            tx.set(workflowRef, next);
            if (action === "dropoff")
                notify(tx, db, r, id, r.borrowerUid, "borrower_pickup_ready", generation, "Your item is ready. Collect it within 24 hours using your pickup code.");
            if (target === "borrower_pickup" && renewalCount === 1 && !keep)
                notify(tx, db, r, id, r.borrowerUid, "borrower_pickup_renewed", generation, "Your pickup code has been renewed. Collect the item before the final pickup deadline shown in Reservations.");
            if (action === "return" || cancelPickup)
                notify(tx, db, r, id, r.ownerUid, "lender_retrieval_ready", generation, cancelPickup ? "The borrower missed the final pickup window. Borrowing is cancelled; retrieve your item using your lender code." : "Your item has been returned. Use your lender code to retrieve it.");
            if (cancelPickup)
                notify(tx, db, r, id, r.borrowerUid, "borrower_pickup_cancelled", generation, "The final pickup window was missed. Your borrowing reservation is cancelled; the lender will retrieve the item.");
            return result;
        });
        if (outcome)
            return outcome;
    }
    throw new https_1.HttpsError("unavailable", "Locker access could not be prepared. Please retry later.");
}
/** Called by the scheduler. Expiry alone never releases a physical compartment. */
async function processLockerExpiry(db, id, nowMs = Date.now()) {
    // Pickup renewal/cancellation uses exactly the same transaction as explicit recovery.
    const r = (await db.doc(`reservations/${id}`).get()).data();
    if (!r)
        return;
    if (r.status === "ready_for_pickup") {
        try {
            await lockerAction(db, id, r.borrowerUid, "recover", { nowMs, expectedStage: "ready_for_pickup", systemExpiry: true });
        }
        catch (cause) {
            if (!(cause instanceof https_1.HttpsError) || !["failed-precondition", "deadline-exceeded"].includes(cause.code))
                throw cause;
            await markReview(db, id, nowMs);
        }
        return;
    }
    await markReview(db, id, nowMs);
}
async function markReview(db, id, now) {
    await db.runTransaction(async (tx) => {
        (0, locker_config_1.requireEnabled)((await tx.get(db.doc("lockerConfiguration/current"))).data());
        const rr = db.doc(`reservations/${id}`), wr = db.doc(`lockerWorkflows/${id}`);
        const r = (await tx.get(rr)).data(), w = (await tx.get(wr)).data();
        if (!r || !w || w.version !== 2 || !Number.isFinite(time(w.nextActionAt)) || time(w.nextActionAt) > now)
            return;
        const code = w.activeCodeId ? await tx.get(db.doc(`passcodes/${w.activeCodeId}`)) : null;
        const locker = r.lockerId ? (await tx.get(db.doc(`lockers/${r.lockerId}`))).data() : null;
        if (code?.exists && code.data()?.reservationId === id && code.data()?.lockerId === r.lockerId
            && code.data()?.status === "active" && time(code.data()?.expiresAt) <= now)
            tx.update(code.ref, { status: "expired" });
        tx.update(wr, { nextActionAt: null, reviewReason: "expired_or_interrupted_access", updatedAt: stamp() });
        // Never replace a cancelled retrieval obligation with a generic review flag.
        if (r.status !== "cancelled")
            tx.update(rr, { lockerRecoveryState: "review_required", updatedAt: stamp() });
        if (locker?.currentReservationId === id)
            notify(tx, db, r, id, ["approved", "ready_for_retrieval", "cancelled"].includes(r.status) ? r.ownerUid : r.borrowerUid, "locker_access_expired", w.generation, "Locker access needs recovery. Open Reservations to review the item’s current state; the locker has not been released.");
    });
}
/** One due-work query; no calendar dates and no automatic legacy assignment. */
async function processDueLockerWorkflows(db, nowMs = Date.now()) {
    const configuration = (await db.doc("lockerConfiguration/current").get()).data();
    if (configuration?.enabled !== true || configuration.policyVersion !== 2)
        return { processed: 0 };
    const due = await db.collection("lockerWorkflows").where("nextActionAt", "<=", firestore_1.Timestamp.fromMillis(nowMs)).limit(100).get();
    let failed = 0;
    for (const doc of due.docs) {
        try {
            await processLockerExpiry(db, doc.id, nowMs);
        }
        catch (cause) {
            failed++;
            (0, logger_1.error)("Smart Locker expiry failed", { reservationId: doc.id,
                errorCode: cause instanceof https_1.HttpsError ? cause.code : "infrastructure_failure" });
        }
    }
    // Finish independent work before requesting a scheduler retry. Successful
    // transitions are idempotent and do not produce duplicate notifications.
    if (failed)
        throw new Error(`${failed} Smart Locker expiry operations need retry.`);
    return { processed: due.size };
}
//# sourceMappingURL=locker-lifecycle.js.map