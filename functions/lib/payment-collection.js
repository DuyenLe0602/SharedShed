"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.validPaymentId = void 0;
exports.calculateCharge = calculateCharge;
exports.stripeCollectionGateway = stripeCollectionGateway;
exports.checkoutReturnUrl = checkoutReturnUrl;
exports.startCheckout = startCheckout;
exports.processCollectionEvent = processCollectionEvent;
exports.closeCancelledCheckout = closeCancelledCheckout;
/** DEP2 collection only. Refunds continue to use the existing DEP3 implementation. */
const firestore_1 = require("firebase-admin/firestore");
const https_1 = require("firebase-functions/v2/https");
const node_crypto_1 = require("node:crypto");
const stamp = () => firestore_1.FieldValue.serverTimestamp();
const DAY = 86400000;
const MAX_RECOVERY_AGE = 23 * 60 * 60 * 1000; // Never replay a create after Stripe's >=24h idempotency retention.
const payable = (r) => ["approved", "ready_for_pickup"].includes(r.status);
const validPaymentId = (id) => typeof id === "string" && /^[A-Za-z0-9_-]{1,120}$/.test(id);
exports.validPaymentId = validPaymentId;
function fail(message) { throw new https_1.HttpsError("failed-precondition", message); }
/** No floating-point multiplication/rounding of user prices: parse exact decimal cents. */
function calculateCharge(data) {
    const day = (input) => {
        if (typeof input !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(input))
            throw new Error("Invalid reservation date.");
        const ms = Date.parse(input + "T00:00:00.000Z");
        if (!Number.isFinite(ms) || new Date(ms).toISOString().slice(0, 10) !== input)
            throw new Error("Invalid reservation date.");
        return ms;
    };
    const days = (day(data.endDate) - day(data.startDate)) / DAY + 1;
    if (!Number.isSafeInteger(days) || days < 1 || days > 365)
        throw new Error("Unsupported rental duration.");
    const cents = (value, maximum) => {
        if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > maximum)
            throw new Error("Invalid price snapshot.");
        const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(String(value));
        if (!match)
            throw new Error("Price snapshot must contain whole cents.");
        const amount = Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
        if (!Number.isSafeInteger(amount))
            throw new Error("Invalid cents.");
        return amount;
    };
    const rentalCents = cents(data.ratePerDaySnapshot, 10000) * days;
    // Null explicitly means no deposit; a missing snapshot must never silently become zero.
    const depositCents = data.depositSnapshot === null ? 0 : cents(data.depositSnapshot, 100000);
    const totalCents = rentalCents + depositCents;
    if (rentalCents < 1 || !Number.isSafeInteger(totalCents) || totalCents < 50 || totalCents > 99999999)
        throw new Error("Unsupported charge amount.");
    return { days, rentalCents, depositCents, totalCents };
}
const priceSource = (r) => ({ startDate: r.startDate, endDate: r.endDate,
    ratePerDaySnapshot: r.ratePerDaySnapshot, depositSnapshot: r.depositSnapshot });
function samePrice(r, a) { return Object.entries(priceSource(r)).every(([key, value]) => value === a.priceSource?.[key]); }
function history(tx, db, id, key, a, type, extra = {}) {
    tx.create(db.doc(`reservations/${id}/paymentHistory/${key}`), {
        type, attemptId: a.attemptId, currency: "usd", rentalAmountCents: a.rentalCents,
        depositAmountCents: a.depositCents, totalAmountCents: a.totalCents, mode: "test", createdAt: stamp(), ...extra,
    });
}
/** Hard test-key guard on every HTTP operation. Bodies, secrets and raw Stripe errors are never logged. */
function stripeCollectionGateway(key, request = fetch) {
    if (!key.startsWith("sk_test_"))
        fail("Stripe Sandbox test credentials are not configured.");
    const call = async (method, path, input, idempotency) => {
        const response = await request(`https://api.stripe.com/v1/${path}`, {
            method, headers: { Authorization: `Bearer ${key}`, "Stripe-Version": "2025-06-30.basil",
                ...(input ? { "Content-Type": "application/x-www-form-urlencoded" } : {}),
                ...(idempotency ? { "Idempotency-Key": idempotency } : {}) },
            ...(input ? { body: new URLSearchParams(input).toString() } : {}), signal: AbortSignal.timeout(20000),
        });
        const data = await response.json();
        if (!response.ok || data.error)
            throw new Error("Stripe test request unavailable.");
        if (data.livemode !== false)
            throw new Error("Unexpected Stripe mode.");
        return data;
    };
    const sessionPath = (id) => {
        if (!/^cs_test_[A-Za-z0-9_]+$/.test(id))
            fail("Checkout requires test-mode session reconciliation.");
        return `checkout/sessions/${encodeURIComponent(id)}`;
    };
    return {
        create: (input, idempotency) => call("POST", "checkout/sessions", input, idempotency),
        retrieve: id => call("GET", sessionPath(id)),
        expire: (id, idempotency) => call("POST", sessionPath(id) + "/expire", {}, idempotency),
        intent: id => {
            if (!/^pi_[A-Za-z0-9_]+$/.test(id))
                fail("Invalid payment reference.");
            return call("GET", `payment_intents/${encodeURIComponent(id)}?expand%5B%5D=latest_charge`);
        },
    };
}
function checkoutReturnUrl(project) {
    if (!/^(demo-)?[a-z0-9-]+$/.test(project))
        fail("Firebase project configuration is missing.");
    if (process.env.FUNCTIONS_EMULATOR === "true") {
        const value = process.env.SHAREDSHED_CHECKOUT_RETURN_URL;
        if (!value)
            fail("Configure the local Checkout return URL before testing payments.");
        const url = new URL(value);
        if (!["http:", "https:"].includes(url.protocol) || url.username || url.password || url.search || url.hash
            || !url.pathname.endsWith(`/${project}/us-central1/stripeCheckoutReturn`))
            fail("Invalid local Checkout return URL.");
        return url.toString();
    }
    return `https://us-central1-${project}.cloudfunctions.net/stripeCheckoutReturn`;
}
function parameters(r, a, project, returnUrl, email) {
    const input = {
        mode: "payment", "payment_method_types[0]": "card", "payment_intent_data[capture_method]": "automatic", client_reference_id: r.reservationId,
        "adaptive_pricing[enabled]": "false", "automatic_tax[enabled]": "false", allow_promotion_codes: "false",
        success_url: `${returnUrl}?result=success`, cancel_url: `${returnUrl}?result=cancel`,
        "metadata[reservationId]": r.reservationId, "metadata[paymentAttemptId]": a.attemptId, "metadata[firebaseProjectId]": project,
        "payment_intent_data[metadata][reservationId]": r.reservationId,
        "payment_intent_data[metadata][paymentAttemptId]": a.attemptId, "payment_intent_data[metadata][firebaseProjectId]": project,
        "line_items[0][price_data][currency]": "usd", "line_items[0][price_data][unit_amount]": String(a.rentalCents),
        "line_items[0][price_data][product_data][name]": `SharedShed rental (${a.days} days)`, "line_items[0][quantity]": "1",
        expires_at: String(Math.floor(a.createdAtMs / 1000) + 31 * 60),
    };
    if (a.depositCents > 0)
        Object.assign(input, {
            "line_items[1][price_data][currency]": "usd", "line_items[1][price_data][unit_amount]": String(a.depositCents),
            "line_items[1][price_data][product_data][name]": "Refundable security deposit", "line_items[1][quantity]": "1",
        });
    if (email)
        Object.assign(input, { customer_email: email, "payment_intent_data[receipt_email]": email });
    return input;
}
function validateSession(s, a, project) {
    if (!/^cs_test_[A-Za-z0-9_]+$/.test(s.id) || s.livemode !== false || s.mode !== "payment"
        || s.client_reference_id !== a.reservationId || s.metadata?.reservationId !== a.reservationId
        || (!a.legacy && (s.metadata?.paymentAttemptId !== a.attemptId || s.metadata?.firebaseProjectId !== project))
        || (a.sessionId && a.sessionId !== s.id) || s.currency !== "usd" || s.amount_total !== a.totalCents
        || !["open", "complete", "expired"].includes(s.status))
        throw new Error("checkout_mismatch");
}
async function prepare(db, id, uid, project, returnUrl, email) {
    const candidate = (0, node_crypto_1.randomUUID)(), now = Date.now();
    return db.runTransaction(async (tx) => {
        const ref = db.doc(`reservations/${id}`), r = (await tx.get(ref)).data();
        if (!r)
            throw new https_1.HttpsError("not-found", "Reservation not found.");
        if (r.borrowerUid !== uid)
            throw new https_1.HttpsError("permission-denied", "Only the borrower can pay.");
        if (!payable(r))
            fail("Payment is only available for an approved reservation before pickup.");
        if (["paid", "refunded"].includes(r.paymentStatus))
            return { alreadyPaid: true };
        if (!["not_required", "pending"].includes(r.paymentStatus))
            fail("The legacy payment state needs reconciliation.");
        if (r.paymentReviewRequired)
            fail("This payment needs reconciliation before another Checkout can start.");
        let charge;
        try {
            charge = calculateCharge(r);
        }
        catch {
            return fail("The recorded reservation pricing needs attention.");
        }
        if (r.activePaymentAttemptId) {
            if (!(0, exports.validPaymentId)(r.activePaymentAttemptId))
                fail("Payment attempt needs reconciliation.");
            const existing = (await tx.get(ref.collection("paymentAttempts").doc(r.activePaymentAttemptId))).data();
            if (!existing || existing.version !== 2 || !samePrice(r, existing))
                fail("Payment attempt needs reconciliation.");
            if (existing.state !== "expired")
                return existing;
            // Only a Stripe-verified expired session can be replaced. Never use a local timer as proof.
            if (existing.expirationVerified !== true)
                fail("Checkout expiry needs reconciliation.");
        }
        else if (r.stripeCheckoutLock && !r.stripeCheckoutSessionId) {
            fail("An interrupted legacy Checkout needs reconciliation; no replacement was created.");
        }
        const legacy = !r.activePaymentAttemptId && !!r.stripeCheckoutSessionId;
        const a = { version: 2, attemptId: candidate, reservationId: id, borrowerUid: uid, ownerUid: r.ownerUid,
            ...charge, priceSource: priceSource(r), createdAtMs: now, createdAt: stamp(), state: "creating", legacy,
            idempotencyKey: `sharedshed-checkout-${candidate}`, projectId: project,
            ...(legacy ? { sessionId: r.stripeCheckoutSessionId } : {}) };
        if (!legacy)
            a.parameters = parameters({ ...r, reservationId: id }, a, project, returnUrl, email);
        tx.create(ref.collection("paymentAttempts").doc(candidate), a);
        tx.update(ref, { activePaymentAttemptId: candidate, paymentStatus: "pending", paymentCollectionState: "creating",
            depositStatus: charge.depositCents > 0 ? "pending" : "not_required", rentalAmountCents: charge.rentalCents,
            depositAmountCents: charge.depositCents, updatedAt: stamp() });
        history(tx, db, id, `created-${candidate}`, a, legacy ? "legacy_checkout_reconciliation" : "checkout_created");
        return a;
    });
}
async function linkSession(db, a, s, project) {
    validateSession(s, a, project);
    await db.runTransaction(async (tx) => {
        const ref = db.doc(`reservations/${a.reservationId}`), ar = ref.collection("paymentAttempts").doc(a.attemptId);
        const r = (await tx.get(ref)).data(), current = (await tx.get(ar)).data();
        if (!r || !current || !samePrice(r, a) || (current.sessionId && current.sessionId !== s.id))
            fail("Payment association needs reconciliation.");
        tx.update(ar, { sessionId: s.id, updatedAt: stamp() });
        if (r.activePaymentAttemptId === a.attemptId)
            tx.update(ref, { stripeCheckoutSessionId: s.id,
                stripeCheckoutUrl: firestore_1.FieldValue.delete(), stripeCheckoutLock: firestore_1.FieldValue.delete(), stripeCheckoutLockAt: firestore_1.FieldValue.delete(), updatedAt: stamp() });
    });
}
async function paidProof(gateway, a, s) {
    if (s.status !== "complete" || s.payment_status !== "paid" || typeof s.payment_intent !== "string")
        throw new Error("payment_not_settled");
    const pi = await gateway.intent(s.payment_intent), c = pi.latest_charge;
    if (pi.id !== s.payment_intent || pi.livemode !== false || pi.status !== "succeeded" || pi.currency !== "usd"
        || pi.amount !== a.totalCents || pi.amount_received !== a.totalCents || pi.metadata?.reservationId !== a.reservationId
        || (!a.legacy && (pi.metadata?.paymentAttemptId !== a.attemptId || pi.metadata?.firebaseProjectId !== a.projectId))
        || !c || typeof c !== "object" || !/^ch_[A-Za-z0-9_]+$/.test(c.id) || c.livemode !== false
        || c.payment_intent !== pi.id || c.paid !== true || c.captured !== true || c.amount !== a.totalCents || c.currency !== "usd"
        || c.amount_refunded !== 0)
        throw new Error("payment_proof_mismatch");
    return { intentId: pi.id, chargeId: c.id, receiptUrl: typeof c.receipt_url === "string" ? c.receipt_url : null,
        receiptEmailProvided: !!(pi.receipt_email || s.customer_details?.email) };
}
/** Persist one observed Stripe state. Paid is accepted only from the signed webhook path. */
async function reconcile(db, a, s, proof, event, failed = false) {
    return db.runTransaction(async (tx) => {
        const ref = db.doc(`reservations/${a.reservationId}`), ar = ref.collection("paymentAttempts").doc(a.attemptId);
        const r = (await tx.get(ref)).data(), current = (await tx.get(ar)).data();
        const er = event ? db.doc(`stripeWebhookEvents/${event.id}`) : null;
        const seen = er ? await tx.get(er) : null;
        const receipt = proof ? await tx.get(ref.collection("paymentHistory").doc(`paid-${a.attemptId}`)) : null;
        if (seen?.exists)
            return "duplicate";
        if (!r || !current)
            fail("Payment association needs reconciliation.");
        const active = r.activePaymentAttemptId === a.attemptId;
        const alreadyPaid = ["paid", "refunded"].includes(r.paymentStatus);
        if (!proof && !samePrice(r, a))
            fail("Reservation pricing changed; payment reconciliation is required.");
        if (proof) {
            const review = !samePrice(r, a) || !payable(r) || !active || !!r.paymentReviewRequired
                || (alreadyPaid && r.stripePaymentIntentId !== proof.intentId);
            tx.update(ar, { state: "paid", sessionId: s.id, paymentIntentId: proof.intentId, chargeId: proof.chargeId, updatedAt: stamp() });
            if (!alreadyPaid)
                tx.update(ref, {
                    paymentStatus: "paid", depositStatus: a.depositCents > 0 ? "held" : "not_required", paymentCollectionState: review ? "review_required" : "paid",
                    paymentReviewRequired: review, stripeCheckoutSessionId: s.id, stripePaymentIntentId: proof.intentId, stripeChargeId: proof.chargeId,
                    rentalAmountCents: a.rentalCents, depositAmountCents: a.depositCents, ownerEarningsCents: a.rentalCents,
                    paymentVerificationVersion: 2, paidAt: stamp(), updatedAt: stamp(),
                });
            else if (review && r.stripePaymentIntentId !== proof.intentId)
                tx.update(ref, { paymentReviewRequired: true, paymentCollectionState: "review_required", updatedAt: stamp() });
            if (!receipt?.exists) {
                history(tx, db, a.reservationId, `paid-${a.attemptId}`, a, review ? "payment_received_review_required" : "payment_paid", {
                    stripeSessionId: s.id, stripePaymentIntentId: proof.intentId, stripeChargeId: proof.chargeId, stripeEventId: event?.id ?? null,
                    paymentStatus: "paid", depositStatus: a.depositCents > 0 ? "held" : "not_required", receiptEmailProvided: proof.receiptEmailProvided,
                    receiptEmailStatus: "test_mode_manual_verification_required",
                });
                tx.set(ref.collection("paymentReceipts").doc(a.attemptId), { receiptUrl: proof.receiptUrl,
                    stripePaymentIntentId: proof.intentId, stripeChargeId: proof.chargeId, createdAt: stamp(), mode: "test" });
            }
        }
        else if (current.state !== "paid" && !alreadyPaid && !r.paymentReviewRequired && current.state !== "review_required") {
            const state = s.status === "expired" ? "expired" : s.status === "complete" ? "processing" : "open";
            if (current.state !== "expired" && !(current.state === "processing" && state === "open")) {
                tx.update(ar, { state, sessionId: s.id, ...(state === "open" ? { url: s.url, expiresAtMs: s.expires_at * 1000 } : {}),
                    ...(state === "expired" ? { expirationVerified: true } : {}), updatedAt: stamp() });
                if (active)
                    tx.update(ref, { paymentCollectionState: payable(r) || state === "expired" ? state : "review_required",
                        ...(state === "expired" ? { paymentStatus: "not_required" } : {}), updatedAt: stamp() });
                if (current.state !== state)
                    history(tx, db, a.reservationId, `${state}-${a.attemptId}`, a, `checkout_${state}`, { stripeSessionId: s.id });
            }
            if (event && failed)
                history(tx, db, a.reservationId, `failed-${event.id}`, a, "payment_attempt_failed", { stripeSessionId: s.id });
        }
        if (er)
            tx.create(er, { reservationId: a.reservationId, attemptId: a.attemptId, type: event.type,
                eventCreated: event.created, mode: "test", processedAt: stamp() });
        return proof || alreadyPaid ? "paid" : r.paymentReviewRequired || current.state === "review_required" ? "review_required"
            : current.state === "expired" || s.status === "expired" ? "expired"
                : current.state === "processing" || s.status === "complete" ? "processing" : "open";
    });
}
async function flagReview(db, a, event) {
    await db.runTransaction(async (tx) => {
        const ref = db.doc(`reservations/${a.reservationId}`), ar = ref.collection("paymentAttempts").doc(a.attemptId);
        const r = await tx.get(ref), attempt = await tx.get(ar), er = event ? db.doc(`stripeWebhookEvents/${event.id}`) : null;
        const seen = er ? await tx.get(er) : null;
        const historyId = event ? `review-${event.id}` : `review-attempt-${a.attemptId}`;
        const previous = await tx.get(ref.collection("paymentHistory").doc(historyId));
        if (seen?.exists || !r.exists || !attempt.exists)
            return;
        tx.update(ar, { ...(attempt.data()?.state === "paid" ? { reviewRequired: true } : { state: "review_required" }), updatedAt: stamp() });
        tx.update(ref, { paymentReviewRequired: true, paymentCollectionState: "review_required", updatedAt: stamp() });
        if (er) {
            tx.create(er, { reservationId: a.reservationId, attemptId: a.attemptId, type: event.type, result: "review_required", processedAt: stamp() });
        }
        if (!previous.exists)
            history(tx, db, a.reservationId, historyId, a, event ? "payment_verification_failed" : "payment_review_required");
    });
}
async function startCheckout(db, gateway, id, uid, project, returnUrl, email) {
    for (let cycle = 0; cycle < 2; cycle++) {
        const a = await prepare(db, id, uid, project, returnUrl, email);
        if (a.alreadyPaid)
            return { state: "paid" };
        if (a.state === "review_required")
            fail("This Checkout requires payment reconciliation.");
        if (!a.sessionId) {
            if (!Number.isFinite(a.createdAtMs) || Date.now() - a.createdAtMs >= MAX_RECOVERY_AGE) {
                await flagReview(db, a);
                return fail("Interrupted Checkout is too old to retry safely. Reconciliation is required.");
            }
            const created = await gateway.create(a.parameters, a.idempotencyKey);
            try {
                await linkSession(db, a, created, project);
            }
            catch (cause) {
                if (cause instanceof https_1.HttpsError)
                    throw cause;
                // A failed database write must retain the same attempt and key for a later retry.
                throw cause;
            }
            a.sessionId = created.id;
        }
        const s = await gateway.retrieve(a.sessionId);
        try {
            validateSession(s, a, project);
        }
        catch {
            await flagReview(db, a);
            return fail("Checkout details need reconciliation.");
        }
        const latest = (await db.doc(`reservations/${id}`).get()).data();
        if (!latest || !payable(latest)) {
            await closeCancelledCheckout(db, gateway, id, project);
            return fail("This reservation can no longer accept payment.");
        }
        const state = await reconcile(db, a, s);
        if (state === "expired")
            continue;
        if (state === "review_required")
            fail("This Checkout requires payment reconciliation.");
        if (state === "paid" || state === "processing")
            return { state };
        if (typeof s.url !== "string" || !s.url.startsWith("https://checkout.stripe.com/"))
            fail("Checkout URL is unavailable.");
        return { state: "open", url: s.url, ...calculateCharge(latest) };
    }
    return fail("Checkout expired. Please retry to prepare a fresh session.");
}
const supportedEvents = new Set(["checkout.session.completed", "checkout.session.async_payment_succeeded", "checkout.session.expired",
    "checkout.session.async_payment_failed", "payment_intent.payment_failed", "payment_intent.canceled"]);
async function processCollectionEvent(db, gateway, event, project) {
    if (!supportedEvents.has(event.type) || event.livemode !== false || event.account)
        return "ignored";
    if (!(0, exports.validPaymentId)(event.id) || !event.id.startsWith("evt_") || !Number.isSafeInteger(event.created))
        throw new Error("Invalid event envelope.");
    if ((await db.doc(`stripeWebhookEvents/${event.id}`).get()).exists)
        return "duplicate";
    const object = event.data?.object, id = object?.metadata?.reservationId;
    if (!(0, exports.validPaymentId)(id))
        return "ignored";
    const r = (await db.doc(`reservations/${id}`).get()).data();
    if (!r)
        return "ignored";
    let attemptId = object.metadata.paymentAttemptId ?? r.activePaymentAttemptId;
    if (!(0, exports.validPaymentId)(attemptId) && r.stripeCheckoutSessionId) {
        // Adopt only the exact legacy session already linked by the previous backend.
        // No new Stripe session or payable attempt is created by a webhook.
        if (event.type.startsWith("checkout.session.") && object.id !== r.stripeCheckoutSessionId)
            return "ignored";
        const legacyId = `legacy-${(0, node_crypto_1.createHash)("sha256").update(r.stripeCheckoutSessionId).digest("hex").slice(0, 40)}`;
        attemptId = await db.runTransaction(async (tx) => {
            const ref = db.doc(`reservations/${id}`), current = (await tx.get(ref)).data();
            if (!current || current.stripeCheckoutSessionId !== r.stripeCheckoutSessionId)
                throw new Error("Legacy payment association changed.");
            if (current.activePaymentAttemptId)
                return current.activePaymentAttemptId;
            const a = { version: 2, attemptId: legacyId, reservationId: id, borrowerUid: current.borrowerUid, ownerUid: current.ownerUid,
                ...calculateCharge(current), priceSource: priceSource(current), state: "creating", legacy: true, sessionId: r.stripeCheckoutSessionId,
                projectId: project, createdAtMs: Date.now(), createdAt: stamp() };
            tx.create(ref.collection("paymentAttempts").doc(legacyId), a);
            tx.update(ref, { activePaymentAttemptId: legacyId, updatedAt: stamp() });
            history(tx, db, id, `created-${legacyId}`, a, "legacy_checkout_reconciliation");
            return legacyId;
        });
    }
    if (!(0, exports.validPaymentId)(attemptId))
        throw new Error("Payment attempt needs reconciliation.");
    const a = (await db.doc(`reservations/${id}/paymentAttempts/${attemptId}`).get()).data();
    if (!a || a.version !== 2 || a.reservationId !== id)
        throw new Error("Payment attempt is missing.");
    const isSession = event.type.startsWith("checkout.session.");
    if ((isSession && a.sessionId && a.sessionId !== object.id) || (!isSession && !a.sessionId))
        throw new Error("Payment association mismatch.");
    const s = await gateway.retrieve(isSession ? object.id : a.sessionId);
    try {
        validateSession(s, a, project);
    }
    catch {
        await flagReview(db, a, event);
        return "review_required";
    }
    if (s.payment_status === "paid") {
        if (a.state === "paid")
            return reconcile(db, a, s, undefined, event); // Do not reset a later DEP3 refund/dispute.
        let proof;
        // Network errors must retry; proof mismatches are durable review items.
        try {
            proof = await paidProof(gateway, a, s);
        }
        catch (cause) {
            if (cause instanceof Error && ["payment_not_settled", "payment_proof_mismatch"].includes(cause.message)) {
                await flagReview(db, a, event);
                return "review_required";
            }
            throw cause;
        }
        return reconcile(db, a, s, proof, event);
    }
    return reconcile(db, a, s, undefined, event, event.type.endsWith("failed") || event.type.endsWith("canceled"));
}
/** Cancellation changes session payability only. It never initiates or changes a refund. */
async function closeCancelledCheckout(db, gateway, id, project) {
    const ref = db.doc(`reservations/${id}`), r = (await ref.get()).data();
    if (!r || !["cancelled", "declined"].includes(r.status) || !r.activePaymentAttemptId)
        return;
    const a = (await ref.collection("paymentAttempts").doc(r.activePaymentAttemptId).get()).data();
    if (!a)
        return;
    if (!a.sessionId) {
        await flagReview(db, a);
        return;
    }
    let s = await gateway.retrieve(a.sessionId);
    try {
        validateSession(s, a, project);
    }
    catch {
        await flagReview(db, a);
        return;
    }
    if (s.status === "open") {
        try {
            await gateway.expire(s.id, `sharedshed-expire-${a.attemptId}`);
        }
        catch { /* A payment may have completed concurrently; reread Stripe rather than assume expired. */ }
        s = await gateway.retrieve(a.sessionId);
        if (s.status === "open")
            throw new Error("Checkout could not be expired; retry cancellation reconciliation.");
    }
    await reconcile(db, a, s);
    if (s.payment_status === "paid" || s.status === "complete")
        await flagReview(db, a);
}
//# sourceMappingURL=payment-collection.js.map