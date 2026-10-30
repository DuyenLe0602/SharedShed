/** Test-mode Stripe Checkout for SharedShed. No Stripe or card secrets reach the app. */
import { FieldValue, getFirestore, type DocumentReference } from "firebase-admin/firestore";
import { error as logError } from "firebase-functions/logger";
import { defineSecret } from "firebase-functions/params";
import { onDocumentUpdated } from "firebase-functions/v2/firestore";
import { HttpsError, onCall, onRequest } from "firebase-functions/v2/https";
import { createHmac, timingSafeEqual } from "node:crypto";
import { getAuth } from "firebase-admin/auth";
import { checkoutReturnUrl, closeCancelledCheckout, processCollectionEvent, startCheckout, stripeCollectionGateway, validPaymentId } from "./payment-collection";
export { calculateCharge } from "./payment-collection";

const stripeKey = defineSecret("STRIPE_SECRET_KEY");
const webhookSecret = defineSecret("STRIPE_WEBHOOK_SECRET");
const getDb = () => getFirestore();

function validId(id: unknown): id is string {
  return typeof id === "string" && id.length > 0 && id.length <= 120 && !id.includes("/");
}

async function stripePost(path: string, input: URLSearchParams, idempotency: string) {
  const key = stripeKey.value();
  if (!key.startsWith("sk_test_")) throw new Error("Stripe sandbox requires an sk_test_ key.");
  const response = await fetch(`https://api.stripe.com/v1/${path}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/x-www-form-urlencoded", "Idempotency-Key": idempotency },
    body: input.toString(),
  });
  const result: any = await response.json();
  if (!response.ok || result?.error) {
    logError("Stripe test API request failed", { status: response.status, type: result?.error?.type });
    throw new Error("Stripe Sandbox could not process the request.");
  }
  return result;
}

const reservationRef = (id: string) => getDb().collection("reservations").doc(id);

/** Borrower-only entry point; exact parameters and idempotency keys survive process failures. */
export const createStripeCheckout = onCall({ secrets: [stripeKey] }, async request => {
  if (!request.auth) throw new HttpsError("unauthenticated", "Sign in first.");
  const id = request.data?.reservationId;
  if (!validPaymentId(id)) throw new HttpsError("invalid-argument", "A reservation ID is required.");
  try {
    const gateway = stripeCollectionGateway(stripeKey.value());
    const user = await getAuth().getUser(request.auth.uid);
    const project = process.env.GCLOUD_PROJECT || process.env.GCP_PROJECT || "";
    return await startCheckout(getDb(), gateway, id, request.auth.uid, project, checkoutReturnUrl(project),
      user.emailVerified ? user.email : undefined);
  } catch (cause) {
    if (cause instanceof HttpsError) throw cause;
    logError("Checkout needs retry", { reservationId: id, errorCode: "collection_unavailable" });
    throw new HttpsError("unavailable", "Checkout could not be prepared. Retry safely; the same payment attempt will be recovered.");
  }
});

function validStripeSignature(raw: Buffer, signature: string | undefined, secret: string) {
  const parts = (signature || "").split(",").map(part => part.trim());
  const timestamp = parts.find(part => part.startsWith("t="))?.slice(2);
  const candidates = parts.filter(part => part.startsWith("v1=")).map(part => part.slice(3));
  if (!timestamp || !/^\d+$/.test(timestamp) || Math.abs(Date.now() / 1000 - Number(timestamp)) > 300) return false;
  const hash = createHmac("sha256", secret).update(`${timestamp}.${raw.toString("utf8")}`).digest("hex");
  return candidates.some(candidate => /^[a-f\d]{64}$/i.test(candidate) && timingSafeEqual(Buffer.from(candidate, "hex"), Buffer.from(hash, "hex")));
}

/** A signed event plus a fresh Stripe Session/PaymentIntent read confirms collection. */
export const stripePaymentWebhook = onRequest({ secrets: [webhookSecret, stripeKey] }, async (req, res) => {
  if (req.method !== "POST") { res.status(405).send("Method not allowed"); return; }
  if (!req.rawBody || req.rawBody.length > 1000000
    || !validStripeSignature(req.rawBody, req.headers["stripe-signature"] as string | undefined, webhookSecret.value())) {
    res.status(400).send("Invalid signature"); return;
  }
  let event: FirebaseFirestore.DocumentData;
  try { event = JSON.parse(req.rawBody.toString("utf8")); } catch { res.status(400).send("Invalid JSON"); return; }
  try {
    const project = process.env.GCLOUD_PROJECT || process.env.GCP_PROJECT || "";
    await processCollectionEvent(getDb(), stripeCollectionGateway(stripeKey.value()), event, project);
    res.status(200).send("OK");
  } catch {
    logError("Stripe collection event needs retry", { errorCode: "collection_event_unavailable" });
    res.status(500).send("Retry");
  }
});

/** Retried by Eventarc. Closes open sessions only; refund policy belongs to DEP3. */
export const expireCheckoutOnReservationCancellation = onDocumentUpdated({
  document: "reservations/{reservationId}", secrets: [stripeKey], retry: true,
}, async event => {
  const before = event.data?.before.data(), after = event.data?.after.data();
  if (!after || before?.status === after.status || !["cancelled", "declined"].includes(after.status)
    || !after.activePaymentAttemptId) return;
  await closeCancelledCheckout(getDb(), stripeCollectionGateway(stripeKey.value()), event.params.reservationId,
    process.env.GCLOUD_PROJECT || process.env.GCP_PROJECT || "");
});

/** Hosted Checkout needs an HTTPS return URL. Expo Go users reopen their running app manually. */
export const stripeCheckoutReturn = onRequest((req, res) => {
  res.set("Cache-Control", "no-store");
  res.status(200).type("html").send(`<!doctype html><html lang="en"><meta name="viewport" content="width=device-width,initial-scale=1"><title>SharedShed Checkout</title><body style="font-family:sans-serif;margin:3em auto;max-width:35em;padding:1em"><h2>${req.query.result === "success" ? "Payment submitted" : "Checkout canceled"}</h2><p>${req.query.result === "success" ? "Return to SharedShed to see the confirmed payment. The app will update after Stripe verifies payment." : "No payment confirmed. Return to SharedShed to try again."}</p></body></html>`);
});

/** Borrower cannot fabricate a deposit problem; only the owner can report one before final completion. */
export const reportDepositIssue = onCall(async request => {
  if (!request.auth) throw new HttpsError("unauthenticated", "Sign in first.");
  const id = request.data?.reservationId, reason = request.data?.reason;
  if (!validId(id) || typeof reason !== "string" || reason.trim().length < 8 || reason.length > 600) {
    throw new HttpsError("invalid-argument", "Provide a short explanation (8–600 characters).");
  }
  await getDb().runTransaction(async tx => {
    const ref = reservationRef(id), snap = await tx.get(ref), data = snap.data();
    if (!data) throw new HttpsError("not-found", "Reservation not found.");
    if (data.ownerUid !== request.auth!.uid) throw new HttpsError("permission-denied", "Only the owner can report an issue.");
    const overdue = data.status === "checked_out" && typeof data.endDate === "string" && data.endDate < new Date().toISOString().slice(0, 10);
    if (!(overdue || ["ready_to_return", "ready_for_retrieval"].includes(data.status))
      || data.depositStatus !== "held" || !(data.depositAmountCents > 0)) {
      throw new HttpsError("failed-precondition", "The deposit cannot be disputed at this stage.");
    }
    tx.update(ref, {
      depositStatus: "disputed", depositDisputeReason: reason.trim(), depositDisputedAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
  });
  return { status: "disputed" };
});

/** Explicit custom admin claim, not merely an authenticated user. */
export const adminResolveDeposit = onCall({ secrets: [stripeKey] }, async request => {
  if (request.auth?.token.admin !== true) throw new HttpsError("permission-denied", "An admin account is required.");
  const id = request.data?.reservationId, decision = request.data?.decision;
  if (!validId(id) || !["refund", "retain"].includes(decision)) throw new HttpsError("invalid-argument", "Choose refund or retain.");
  const ref = reservationRef(id);
  if (decision === "retain") {
    await getDb().runTransaction(async tx => {
      const snap = await tx.get(ref);
      if (snap.data()?.depositStatus !== "disputed") throw new HttpsError("failed-precondition", "No unresolved dispute.");
      tx.update(ref, { depositStatus: "retained", depositResolvedAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
    });
    return { status: "retained" };
  }
  await refundDeposit(ref, true);
  return { status: "refunded" };
});

async function refundDeposit(ref: DocumentReference, admin: boolean) {
  let intentId = "", amount = 0;
  await getDb().runTransaction(async tx => {
    const snap = await tx.get(ref), data = snap.data();
    if (!data || data.paymentStatus !== "paid" || typeof data.stripePaymentIntentId !== "string") {
      throw new HttpsError("failed-precondition", "The payment is not settled.");
    }
    if (!(data.depositStatus === "held" || (admin && data.depositStatus === "disputed"))) {
      if (data.depositStatus === "refunded") return;
      throw new HttpsError("failed-precondition", "Deposit is unavailable for refund.");
    }
    intentId = data.stripePaymentIntentId;
    amount = data.depositAmountCents;
    if (!(Number.isInteger(amount) && amount >= 0)) throw new HttpsError("failed-precondition", "Invalid deposit amount.");
    tx.update(ref, { depositStatus: "refunding", updatedAt: FieldValue.serverTimestamp() });
  });
  if (!intentId) return; // already refunded
  try {
    if (amount > 0) {
      const refund = await stripePost("refunds", new URLSearchParams({ payment_intent: intentId, amount: String(amount) }), `deposit-refund-${ref.id}`);
      if (typeof refund.id !== "string") throw new Error("Missing refund ID.");
      await ref.update({ stripeRefundId: refund.id, depositStatus: "refunded", depositResolvedAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
    } else {
      await ref.update({ depositStatus: "refunded", depositResolvedAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
    }
  } catch (cause) {
    // Preserve a visible retryable state; never claim refunded after a Stripe error.
    logError("Deposit refund failed; admin retry may be required", { reservationId: ref.id, cause });
    await ref.update({ depositStatus: admin ? "disputed" : "held", updatedAt: FieldValue.serverTimestamp() });
    throw cause;
  }
}

/** Returning an item automatically refunds only an undisputed deposit. */
export const refundOnCompletedReservation = onDocumentUpdated({ document: "reservations/{reservationId}", secrets: [stripeKey] }, async event => {
  const before = event.data?.before.data(), after = event.data?.after.data();
  if (!after || before?.status === "completed" || after.status !== "completed" || after.depositStatus !== "held") return;
  try { await refundDeposit(event.data!.after.ref, false); }
  catch (cause) { logError("Automatic deposit refund needs review", { reservationId: event.params.reservationId, cause }); }
});
