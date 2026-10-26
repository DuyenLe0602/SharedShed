import { initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { error as logError } from "firebase-functions/logger";
import { HttpsError, onCall, type CallableRequest } from "firebase-functions/v2/https";
import { setupLockerStage } from "./locker-setup";
import { manageOwnerListing } from "./listing-management";
import { getStorage } from "firebase-admin/storage";

initializeApp();
const db = getFirestore();

export const manageListing = onCall(async request => {
  if (!request.auth) throw new HttpsError("unauthenticated", "Please sign in.");
  try {
    return await manageOwnerListing(db, request.auth.uid, request.data ?? {}, getStorage().bucket().name);
  } catch (cause) {
    if (cause instanceof HttpsError) throw cause;
    logError("Listing management failed", {
      errorCode: typeof cause === "object" && cause !== null && "code" in cause ? cause.code : "unknown",
    });
    throw new HttpsError("unavailable", "Listing management is temporarily unavailable.");
  }
});

async function runLockerAction(request: CallableRequest, stage: "dropoff" | "pickup") {
  if (!request.auth) throw new HttpsError("unauthenticated", "You must be signed in.");
  const reservationId = request.data?.reservationId;
  if (typeof reservationId !== "string" || !reservationId.trim() || reservationId.includes("/")) {
    throw new HttpsError("invalid-argument", "A valid reservation ID is required.");
  }
  try {
    return await setupLockerStage(db, reservationId, request.auth.uid, stage);
  } catch (cause) {
    if (cause instanceof HttpsError) throw cause;
    // Log the operation and SDK error code, never passcodes or document contents.
    logError("Smart Locker operation failed", {
      stage,
      errorCode: typeof cause === "object" && cause !== null && "code" in cause ? cause.code : "unknown",
    });
    throw new HttpsError("unavailable", "Smart Locker setup is temporarily unavailable. Please try again later.");
  }
}

export const assignLockerAndCreateDropoffPasscode = onCall(async request =>
  runLockerAction(request, "dropoff"));

export const completeLenderDropoff = onCall(async request => {
  const result = await runLockerAction(request, "pickup");
  return {
    success: true, lockerId: result.lockerId,
    status: "ready_for_pickup", borrowerPasscodeCreated: true,
  };
});

// Stripe sandbox uses a hosted payment page; there are no native Stripe UI dependencies.
export {
  createStripeCheckout, stripePaymentWebhook, stripeCheckoutReturn,
  reportDepositIssue, adminResolveDeposit, refundOnCompletedReservation,
} from "./stripe-payments";
