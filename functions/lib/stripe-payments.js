"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.refundOnCompletedReservation = exports.adminResolveDeposit = exports.reportDepositIssue = exports.stripeCheckoutReturn = exports.expireCheckoutOnReservationCancellation = exports.stripePaymentWebhook = exports.createStripeCheckout = exports.calculateCharge = void 0;
/** Test-mode Stripe Checkout for SharedShed. No Stripe or card secrets reach the app. */
const firestore_1 = require("firebase-admin/firestore");
const logger_1 = require("firebase-functions/logger");
const params_1 = require("firebase-functions/params");
const firestore_2 = require("firebase-functions/v2/firestore");
const https_1 = require("firebase-functions/v2/https");
const node_crypto_1 = require("node:crypto");
const auth_1 = require("firebase-admin/auth");
const payment_collection_1 = require("./payment-collection");
var payment_collection_2 = require("./payment-collection");
Object.defineProperty(exports, "calculateCharge", { enumerable: true, get: function () { return payment_collection_2.calculateCharge; } });
const stripeKey = (0, params_1.defineSecret)("STRIPE_SECRET_KEY");
const webhookSecret = (0, params_1.defineSecret)("STRIPE_WEBHOOK_SECRET");
const getDb = () => (0, firestore_1.getFirestore)();
function validId(id) {
    return typeof id === "string" && id.length > 0 && id.length <= 120 && !id.includes("/");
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
/** Borrower-only entry point; exact parameters and idempotency keys survive process failures. */
exports.createStripeCheckout = (0, https_1.onCall)({ secrets: [stripeKey] }, async (request) => {
    if (!request.auth)
        throw new https_1.HttpsError("unauthenticated", "Sign in first.");
    const id = request.data?.reservationId;
    if (!(0, payment_collection_1.validPaymentId)(id))
        throw new https_1.HttpsError("invalid-argument", "A reservation ID is required.");
    try {
        const gateway = (0, payment_collection_1.stripeCollectionGateway)(stripeKey.value());
        const user = await (0, auth_1.getAuth)().getUser(request.auth.uid);
        const project = process.env.GCLOUD_PROJECT || process.env.GCP_PROJECT || "";
        return await (0, payment_collection_1.startCheckout)(getDb(), gateway, id, request.auth.uid, project, (0, payment_collection_1.checkoutReturnUrl)(project), user.emailVerified ? user.email : undefined);
    }
    catch (cause) {
        if (cause instanceof https_1.HttpsError)
            throw cause;
        (0, logger_1.error)("Checkout needs retry", { reservationId: id, errorCode: "collection_unavailable" });
        throw new https_1.HttpsError("unavailable", "Checkout could not be prepared. Retry safely; the same payment attempt will be recovered.");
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
/** A signed event plus a fresh Stripe Session/PaymentIntent read confirms collection. */
exports.stripePaymentWebhook = (0, https_1.onRequest)({ secrets: [webhookSecret, stripeKey] }, async (req, res) => {
    if (req.method !== "POST") {
        res.status(405).send("Method not allowed");
        return;
    }
    if (!req.rawBody || req.rawBody.length > 1000000
        || !validStripeSignature(req.rawBody, req.headers["stripe-signature"], webhookSecret.value())) {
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
    try {
        const project = process.env.GCLOUD_PROJECT || process.env.GCP_PROJECT || "";
        await (0, payment_collection_1.processCollectionEvent)(getDb(), (0, payment_collection_1.stripeCollectionGateway)(stripeKey.value()), event, project);
        res.status(200).send("OK");
    }
    catch {
        (0, logger_1.error)("Stripe collection event needs retry", { errorCode: "collection_event_unavailable" });
        res.status(500).send("Retry");
    }
});
/** Retried by Eventarc. Closes open sessions only; refund policy belongs to DEP3. */
exports.expireCheckoutOnReservationCancellation = (0, firestore_2.onDocumentUpdated)({
    document: "reservations/{reservationId}", secrets: [stripeKey], retry: true,
}, async (event) => {
    const before = event.data?.before.data(), after = event.data?.after.data();
    if (!after || before?.status === after.status || !["cancelled", "declined"].includes(after.status)
        || !after.activePaymentAttemptId)
        return;
    await (0, payment_collection_1.closeCancelledCheckout)(getDb(), (0, payment_collection_1.stripeCollectionGateway)(stripeKey.value()), event.params.reservationId, process.env.GCLOUD_PROJECT || process.env.GCP_PROJECT || "");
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