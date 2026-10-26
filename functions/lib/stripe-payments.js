"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.refundOnCompletedReservation = exports.adminResolveDeposit = exports.reportDepositIssue = exports.stripeCheckoutReturn = exports.stripePaymentWebhook = exports.createStripeCheckout = void 0;
exports.calculateCharge = calculateCharge;
/** Test-mode Stripe Checkout for SharedShed. No Stripe or card secrets reach the app. */
const firestore_1 = require("firebase-admin/firestore");
const logger_1 = require("firebase-functions/logger");
const params_1 = require("firebase-functions/params");
const firestore_2 = require("firebase-functions/v2/firestore");
const https_1 = require("firebase-functions/v2/https");
const node_crypto_1 = require("node:crypto");
const stripeKey = (0, params_1.defineSecret)("STRIPE_SECRET_KEY");
const webhookSecret = (0, params_1.defineSecret)("STRIPE_WEBHOOK_SECRET");
const getDb = () => (0, firestore_1.getFirestore)();
const THIRTY_MINUTES = 30 * 60 * 1000;
const DAY = 86400000;
function validId(id) {
    return typeof id === "string" && id.length > 0 && id.length <= 120 && !id.includes("/");
}
/** Inclusive calendar days, priced from reservation snapshots, not client input. */
function calculateCharge(data) {
    const parseDay = (input) => {
        if (typeof input !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(input))
            throw new Error("Invalid reservation date.");
        const day = Date.parse(input + "T00:00:00.000Z");
        if (!Number.isFinite(day) || new Date(day).toISOString().slice(0, 10) !== input)
            throw new Error("Invalid reservation date.");
        return day;
    };
    const start = parseDay(data.startDate), end = parseDay(data.endDate);
    const days = (end - start) / DAY + 1;
    if (!Number.isInteger(days) || days < 1 || days > 365)
        throw new Error("Unsupported rental duration.");
    const rate = data.ratePerDaySnapshot, deposit = data.depositSnapshot ?? 0;
    if (typeof rate !== "number" || typeof deposit !== "number"
        || !Number.isFinite(rate) || !Number.isFinite(deposit) || rate <= 0 || deposit < 0) {
        throw new Error("Missing or invalid reservation pricing.");
    }
    const rateCents = Math.round(rate * 100), depositCents = Math.round(deposit * 100);
    const rentalCents = rateCents * days;
    if (rateCents < 1 || rentalCents + depositCents < 50 || rentalCents + depositCents > 99999999) {
        throw new Error("Amount is outside Stripe Checkout's supported range.");
    }
    return { days, rentalCents, depositCents, totalCents: rentalCents + depositCents };
}
async function stripePost(path, input, idempotency) {
    const key = stripeKey.value();
    if (!key.startsWith("sk_test_"))
        throw new Error("Stripe sandbox requires an sk_test_ key.");
    const response = await fetch(`https://api.stripe.com/v1/${path}`, {
        method: "POST",
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/x-www-form-urlencoded", "Idempotency-Key": idempotency },
        body: input.toString(),
    });
    const result = await response.json();
    if (!response.ok || result?.error) {
        (0, logger_1.error)("Stripe test API request failed", { status: response.status, type: result?.error?.type });
        throw new Error("Stripe Sandbox could not process the request.");
    }
    return result;
}
const reservationRef = (id) => getDb().collection("reservations").doc(id);
/** Borrower starts Checkout just before physical handoff. Only one active session per reservation. */
exports.createStripeCheckout = (0, https_1.onCall)({ secrets: [stripeKey] }, async (request) => {
    if (!request.auth)
        throw new https_1.HttpsError("unauthenticated", "Sign in first.");
    const id = request.data?.reservationId;
    if (!validId(id))
        throw new https_1.HttpsError("invalid-argument", "A reservation ID is required.");
    const ref = reservationRef(id);
    const now = Date.now();
    const lock = (0, node_crypto_1.randomUUID)();
    let reuse = null;
    let charge = null;
    await getDb().runTransaction(async (tx) => {
        const snap = await tx.get(ref);
        const reservation = snap.data();
        if (!reservation)
            throw new https_1.HttpsError("not-found", "Reservation not found.");
        if (reservation.borrowerUid !== request.auth.uid)
            throw new https_1.HttpsError("permission-denied", "Only the borrower can pay.");
        if (!(["approved", "ready_for_pickup"].includes(reservation.status))) {
            throw new https_1.HttpsError("failed-precondition", "Payment is only available before pickup.");
        }
        if (reservation.paymentStatus === "paid" || reservation.paymentStatus === "refunded") {
            throw new https_1.HttpsError("failed-precondition", "This reservation has already been paid.");
        }
        try {
            charge = calculateCharge(reservation);
        }
        catch {
            throw new https_1.HttpsError("failed-precondition", "Reservation pricing needs attention.");
        }
        if (reservation.stripeCheckoutUrl && reservation.stripeCheckoutExpiresAt > now) {
            reuse = reservation.stripeCheckoutUrl;
            return;
        }
        if (reservation.stripeCheckoutLock && reservation.stripeCheckoutLockAt > now - THIRTY_MINUTES) {
            throw new https_1.HttpsError("aborted", "Checkout is being prepared. Retry shortly.");
        }
        tx.update(ref, { stripeCheckoutLock: lock, stripeCheckoutLockAt: now, updatedAt: firestore_1.FieldValue.serverTimestamp() });
    });
    if (reuse)
        return { url: reuse, ...charge };
    const calculated = charge;
    const projectId = process.env.GCLOUD_PROJECT || process.env.GCP_PROJECT;
    if (!projectId)
        throw new https_1.HttpsError("internal", "Firebase project configuration is missing.");
    const returnUrl = `https://us-central1-${projectId}.cloudfunctions.net/stripeCheckoutReturn`;
    const input = new URLSearchParams({
        mode: "payment", "payment_method_types[0]": "card", "client_reference_id": id,
        "success_url": `${returnUrl}?result=success`, "cancel_url": `${returnUrl}?result=cancel`,
        "metadata[reservationId]": id, "payment_intent_data[metadata][reservationId]": id,
        "line_items[0][price_data][currency]": "usd",
        "line_items[0][price_data][unit_amount]": String(calculated.rentalCents),
        "line_items[0][price_data][product_data][name]": `SharedShed rental (${calculated.days} day${calculated.days === 1 ? "" : "s"})`,
        "line_items[0][quantity]": "1",
        "expires_at": String(Math.ceil((now + THIRTY_MINUTES + 60000) / 1000)),
    });
    if (calculated.depositCents > 0) {
        input.set("line_items[1][price_data][currency]", "usd");
        input.set("line_items[1][price_data][unit_amount]", String(calculated.depositCents));
        input.set("line_items[1][price_data][product_data][name]", "Refundable security deposit");
        input.set("line_items[1][quantity]", "1");
    }
    try {
        const session = await stripePost("checkout/sessions", input, `checkout-${id}-${lock}`);
        if (typeof session.id !== "string" || typeof session.url !== "string")
            throw new Error("Missing Checkout URL.");
        await getDb().runTransaction(async (tx) => {
            const snap = await tx.get(ref);
            if (snap.data()?.stripeCheckoutLock !== lock)
                throw new https_1.HttpsError("aborted", "Checkout was replaced.");
            tx.update(ref, {
                paymentStatus: "pending", depositStatus: "pending", stripeCheckoutSessionId: session.id,
                stripeCheckoutUrl: session.url, stripeCheckoutExpiresAt: session.expires_at * 1000,
                rentalAmountCents: calculated.rentalCents, depositAmountCents: calculated.depositCents,
                stripeCheckoutLock: firestore_1.FieldValue.delete(), stripeCheckoutLockAt: firestore_1.FieldValue.delete(),
                updatedAt: firestore_1.FieldValue.serverTimestamp(),
            });
        });
        return { url: session.url, ...calculated };
    }
    catch (cause) {
        await getDb().runTransaction(async (tx) => {
            const snap = await tx.get(ref);
            if (snap.data()?.stripeCheckoutLock === lock)
                tx.update(ref, {
                    stripeCheckoutLock: firestore_1.FieldValue.delete(), stripeCheckoutLockAt: firestore_1.FieldValue.delete(),
                });
        });
        if (cause instanceof https_1.HttpsError)
            throw cause;
        throw new https_1.HttpsError("unavailable", "Checkout could not be started. Retry shortly.");
    }
});
function validStripeSignature(raw, signature, secret) {
    const parts = (signature || "").split(",").map(part => part.trim());
    const timestamp = parts.find(part => part.startsWith("t="))?.slice(2);
    const candidates = parts.filter(part => part.startsWith("v1=")).map(part => part.slice(3));
    if (!timestamp || !/^\d+$/.test(timestamp) || Math.abs(Date.now() / 1000 - Number(timestamp)) > 300)
        return false;
    const hash = (0, node_crypto_1.createHmac)("sha256", secret).update(`${timestamp}.${raw.toString("utf8")}`).digest("hex");
    return candidates.some(candidate => /^[a-f\d]{64}$/i.test(candidate) && (0, node_crypto_1.timingSafeEqual)(Buffer.from(candidate, "hex"), Buffer.from(hash, "hex")));
}
/** Stripe's signed webhook is the ONLY source of truth for a successful payment. */
exports.stripePaymentWebhook = (0, https_1.onRequest)({ secrets: [webhookSecret] }, async (req, res) => {
    if (req.method !== "POST") {
        res.status(405).send("Method not allowed");
        return;
    }
    if (!req.rawBody || !validStripeSignature(req.rawBody, req.headers["stripe-signature"], webhookSecret.value())) {
        res.status(400).send("Invalid signature");
        return;
    }
    let event;
    try {
        event = JSON.parse(req.rawBody.toString("utf8"));
    }
    catch {
        res.status(400).send("Invalid JSON");
        return;
    }
    if (event.type !== "checkout.session.completed" && event.type !== "checkout.session.async_payment_succeeded") {
        res.status(200).send("Ignored");
        return;
    }
    const session = event.data?.object;
    const id = session?.metadata?.reservationId;
    if (!validId(id) || event.livemode !== false || session?.livemode !== false
        || session?.payment_status !== "paid" || typeof session?.payment_intent !== "string") {
        res.status(200).send("Not a paid SharedShed session");
        return;
    }
    try {
        await getDb().runTransaction(async (tx) => {
            const ref = reservationRef(id);
            const snap = await tx.get(ref);
            const data = snap.data();
            if (!data || data.stripeCheckoutSessionId !== session.id || data.paymentStatus === "paid")
                return;
            if (data.paymentStatus !== "pending")
                return;
            const { rentalCents, depositCents, totalCents } = calculateCharge(data);
            if (data.rentalAmountCents !== rentalCents || data.depositAmountCents !== depositCents
                || session.amount_total !== totalCents || session.currency !== "usd") {
                (0, logger_1.error)("Mismatch between paid session and reservation", { reservationId: id });
                return;
            }
            tx.update(ref, {
                paymentStatus: "paid", depositStatus: depositCents > 0 ? "held" : "not_required",
                stripePaymentIntentId: session.payment_intent, ownerEarningsCents: rentalCents,
                paidAt: firestore_1.FieldValue.serverTimestamp(), updatedAt: firestore_1.FieldValue.serverTimestamp(),
                paymentReviewRequired: ["cancelled", "declined"].includes(data.status),
            });
        });
        res.status(200).send("OK");
    }
    catch (cause) {
        (0, logger_1.error)("Stripe webhook failed; Stripe can retry", { reservationId: id, cause });
        res.status(500).send("Retry");
    }
});
/** Hosted Checkout needs an HTTPS return URL. Expo Go users reopen their running app manually. */
exports.stripeCheckoutReturn = (0, https_1.onRequest)((req, res) => {
    res.set("Cache-Control", "no-store");
    res.status(200).type("html").send(`<!doctype html><html lang="en"><meta name="viewport" content="width=device-width,initial-scale=1"><title>SharedShed Checkout</title><body style="font-family:sans-serif;margin:3em auto;max-width:35em;padding:1em"><h2>${req.query.result === "success" ? "Payment submitted" : "Checkout canceled"}</h2><p>${req.query.result === "success" ? "Return to SharedShed to see the confirmed payment. The app will update after Stripe verifies payment." : "No payment confirmed. Return to SharedShed to try again."}</p></body></html>`);
});
/** Borrower cannot fabricate a deposit problem; only the owner can report one before final completion. */
exports.reportDepositIssue = (0, https_1.onCall)(async (request) => {
    if (!request.auth)
        throw new https_1.HttpsError("unauthenticated", "Sign in first.");
    const id = request.data?.reservationId, reason = request.data?.reason;
    if (!validId(id) || typeof reason !== "string" || reason.trim().length < 8 || reason.length > 600) {
        throw new https_1.HttpsError("invalid-argument", "Provide a short explanation (8–600 characters).");
    }
    await getDb().runTransaction(async (tx) => {
        const ref = reservationRef(id), snap = await tx.get(ref), data = snap.data();
        if (!data)
            throw new https_1.HttpsError("not-found", "Reservation not found.");
        if (data.ownerUid !== request.auth.uid)
            throw new https_1.HttpsError("permission-denied", "Only the owner can report an issue.");
        const overdue = data.status === "checked_out" && typeof data.endDate === "string" && data.endDate < new Date().toISOString().slice(0, 10);
        if (!(overdue || ["ready_to_return", "ready_for_retrieval"].includes(data.status))
            || data.depositStatus !== "held" || !(data.depositAmountCents > 0)) {
            throw new https_1.HttpsError("failed-precondition", "The deposit cannot be disputed at this stage.");
        }
        tx.update(ref, {
            depositStatus: "disputed", depositDisputeReason: reason.trim(), depositDisputedAt: firestore_1.FieldValue.serverTimestamp(),
            updatedAt: firestore_1.FieldValue.serverTimestamp(),
        });
    });
    return { status: "disputed" };
});
/** Explicit custom admin claim, not merely an authenticated user. */
exports.adminResolveDeposit = (0, https_1.onCall)({ secrets: [stripeKey] }, async (request) => {
    if (request.auth?.token.admin !== true)
        throw new https_1.HttpsError("permission-denied", "An admin account is required.");
    const id = request.data?.reservationId, decision = request.data?.decision;
    if (!validId(id) || !["refund", "retain"].includes(decision))
        throw new https_1.HttpsError("invalid-argument", "Choose refund or retain.");
    const ref = reservationRef(id);
    if (decision === "retain") {
        await getDb().runTransaction(async (tx) => {
            const snap = await tx.get(ref);
            if (snap.data()?.depositStatus !== "disputed")
                throw new https_1.HttpsError("failed-precondition", "No unresolved dispute.");
            tx.update(ref, { depositStatus: "retained", depositResolvedAt: firestore_1.FieldValue.serverTimestamp(), updatedAt: firestore_1.FieldValue.serverTimestamp() });
        });
        return { status: "retained" };
    }
    await refundDeposit(ref, true);
    return { status: "refunded" };
});
async function refundDeposit(ref, admin) {
    let intentId = "", amount = 0;
    await getDb().runTransaction(async (tx) => {
        const snap = await tx.get(ref), data = snap.data();
        if (!data || data.paymentStatus !== "paid" || typeof data.stripePaymentIntentId !== "string") {
            throw new https_1.HttpsError("failed-precondition", "The payment is not settled.");
        }
        if (!(data.depositStatus === "held" || (admin && data.depositStatus === "disputed"))) {
            if (data.depositStatus === "refunded")
                return;
            throw new https_1.HttpsError("failed-precondition", "Deposit is unavailable for refund.");
        }
        intentId = data.stripePaymentIntentId;
        amount = data.depositAmountCents;
        if (!(Number.isInteger(amount) && amount >= 0))
            throw new https_1.HttpsError("failed-precondition", "Invalid deposit amount.");
        tx.update(ref, { depositStatus: "refunding", updatedAt: firestore_1.FieldValue.serverTimestamp() });
    });
    if (!intentId)
        return; // already refunded
    try {
        if (amount > 0) {
            const refund = await stripePost("refunds", new URLSearchParams({ payment_intent: intentId, amount: String(amount) }), `deposit-refund-${ref.id}`);
            if (typeof refund.id !== "string")
                throw new Error("Missing refund ID.");
            await ref.update({ stripeRefundId: refund.id, depositStatus: "refunded", depositResolvedAt: firestore_1.FieldValue.serverTimestamp(), updatedAt: firestore_1.FieldValue.serverTimestamp() });
        }
        else {
            await ref.update({ depositStatus: "refunded", depositResolvedAt: firestore_1.FieldValue.serverTimestamp(), updatedAt: firestore_1.FieldValue.serverTimestamp() });
        }
    }
    catch (cause) {
        // Preserve a visible retryable state; never claim refunded after a Stripe error.
        (0, logger_1.error)("Deposit refund failed; admin retry may be required", { reservationId: ref.id, cause });
        await ref.update({ depositStatus: admin ? "disputed" : "held", updatedAt: firestore_1.FieldValue.serverTimestamp() });
        throw cause;
    }
}
/** Returning an item automatically refunds only an undisputed deposit. */
exports.refundOnCompletedReservation = (0, firestore_2.onDocumentUpdated)({ document: "reservations/{reservationId}", secrets: [stripeKey] }, async (event) => {
    const before = event.data?.before.data(), after = event.data?.after.data();
    if (!after || before?.status === "completed" || after.status !== "completed" || after.depositStatus !== "held")
        return;
    try {
        await refundDeposit(event.data.after.ref, false);
    }
    catch (cause) {
        (0, logger_1.error)("Automatic deposit refund needs review", { reservationId: event.params.reservationId, cause });
    }
});
//# sourceMappingURL=stripe-payments.js.map