import { initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";
import {
  error as logError,
  warn as logWarning,
} from "firebase-functions/logger";
import { setGlobalOptions } from "firebase-functions/v2";
import {
  HttpsError,
  onCall,
  type CallableRequest,
} from "firebase-functions/v2/https";
import { onSchedule } from "firebase-functions/v2/scheduler";
import { manageOwnerListing } from "./listing-management";
import {
  lockerAction,
  processDueLockerWorkflows,
  type LockerAction,
} from "./locker-lifecycle";

// Preserve runtime and IAM-related configuration from main.
setGlobalOptions({
  region: "us-central1",
  preserveExternalChanges: true,
});

initializeApp();
const db = getFirestore();

export const manageListing = onCall(async (request) => {
  if (!request.auth) {
    throw new HttpsError("unauthenticated", "Please sign in.");
  }

  try {
    return await manageOwnerListing(
      db,
      request.auth.uid,
      request.data ?? {},
      getStorage().bucket().name,
    );
  } catch (cause) {
    if (cause instanceof HttpsError) throw cause;

    logError("Listing management failed", {
      errorCode:
        typeof cause === "object" && cause !== null && "code" in cause
          ? cause.code
          : "unknown",
    });

    throw new HttpsError(
      "unavailable",
      "Listing management is temporarily unavailable.",
    );
  }
});

async function runLockerAction(request: CallableRequest, action: LockerAction) {
  if (!request.auth) {
    throw new HttpsError("unauthenticated", "You must be signed in.");
  }

  const reservationId = request.data?.reservationId;

  if (
    typeof reservationId !== "string" ||
    !reservationId.trim() ||
    reservationId.includes("/")
  ) {
    throw new HttpsError(
      "invalid-argument",
      "A valid reservation ID is required.",
    );
  }

  try {
    return await lockerAction(
      db,
      reservationId,
      request.auth.uid,
      action,
      action === "recover" ? { confirmedFit: request.data?.confirmedFit } : {},
    );
  } catch (cause) {
    if (cause instanceof HttpsError) {
      const reason = (cause.details as { reason?: unknown } | undefined)
        ?.reason;

      logWarning("Smart Locker action rejected", {
        action,
        reservationId,
        errorCode: cause.code,
        reason: typeof reason === "string" ? reason : "recognized_failure",
      });

      throw cause;
    }

    logError("Smart Locker operation failed", {
      action,
      reservationId,
      errorCode:
        typeof cause === "object" && cause !== null && "code" in cause
          ? cause.code
          : "unknown",
    });

    throw new HttpsError(
      "unavailable",
      "Smart Locker access is temporarily unavailable. Please try again later.",
    );
  }
}

/**
 * Smart Locker Cloud Functions
 */
export const assignLockerAndCreateDropoffPasscode = onCall((request) =>
  runLockerAction(request, "setup"),
);

export const completeLenderDropoff = onCall((request) =>
  runLockerAction(request, "dropoff"),
);

export const completeBorrowerPickup = onCall((request) =>
  runLockerAction(request, "pickup"),
);

export const startBorrowerReturn = onCall((request) =>
  runLockerAction(request, "startReturn"),
);

export const completeBorrowerReturn = onCall((request) =>
  runLockerAction(request, "return"),
);

export const completeLenderRetrieval = onCall((request) =>
  runLockerAction(request, "retrieval"),
);

export const recoverLockerAccess = onCall({ maxInstances: 20 }, (request) =>
  runLockerAction(request, "recover"),
);

/**
 * Admin Disputes Cloud Functions
 */
export {
  getAdminDispute,
  listAdminDisputes,
  resolveAdminDispute
} from "./admin-disputes";

/**
 * Stripe and Deposit Cloud Functions
 */
export {
  adminResolveDeposit,
  createStripeCheckout,
  expireCheckoutOnReservationCancellation,
  refundOnCompletedReservation,
  reportDepositIssue,
  stripeCheckoutReturn,
  stripePaymentWebhook
} from "./stripe-payments";

/**
 * Scheduled Smart Locker Workflows
 */
export const issueDueInitialPasscodes = onSchedule(
  {
    schedule: "every 5 minutes",
    timeZone: "America/Chicago",
    maxInstances: 1,
    retryCount: 3,
  },
  async () => {
    await processDueLockerWorkflows(db);
  },
);
