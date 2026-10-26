"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.issueDueInitialPasscodes = exports.stripePaymentWebhook = exports.stripeCheckoutReturn = exports.reportDepositIssue = exports.refundOnCompletedReservation = exports.createStripeCheckout = exports.adminResolveDeposit = exports.recoverLockerAccess = exports.completeLenderRetrieval = exports.completeBorrowerReturn = exports.startBorrowerReturn = exports.completeBorrowerPickup = exports.completeLenderDropoff = exports.assignLockerAndCreateDropoffPasscode = exports.manageListing = void 0;
const app_1 = require("firebase-admin/app");
const firestore_1 = require("firebase-admin/firestore");
const storage_1 = require("firebase-admin/storage");
const logger_1 = require("firebase-functions/logger");
const https_1 = require("firebase-functions/v2/https");
const scheduler_1 = require("firebase-functions/v2/scheduler");
const listing_management_1 = require("./listing-management");
const locker_lifecycle_1 = require("./locker-lifecycle");
(0, app_1.initializeApp)();
const db = (0, firestore_1.getFirestore)();
exports.manageListing = (0, https_1.onCall)(async (request) => {
    if (!request.auth)
        throw new https_1.HttpsError("unauthenticated", "Please sign in.");
    try {
        return await (0, listing_management_1.manageOwnerListing)(db, request.auth.uid, request.data ?? {}, (0, storage_1.getStorage)().bucket().name);
    }
    catch (cause) {
        if (cause instanceof https_1.HttpsError)
            throw cause;
        (0, logger_1.error)("Listing management failed", {
            errorCode: typeof cause === "object" && cause !== null && "code" in cause ? cause.code : "unknown",
        });
        throw new https_1.HttpsError("unavailable", "Listing management is temporarily unavailable.");
    }
});
async function runLockerAction(request, action) {
    if (!request.auth)
        throw new https_1.HttpsError("unauthenticated", "You must be signed in.");
    const reservationId = request.data?.reservationId;
    if (typeof reservationId !== "string" || !reservationId.trim() || reservationId.includes("/")) {
        throw new https_1.HttpsError("invalid-argument", "A valid reservation ID is required.");
    }
    try {
        return await (0, locker_lifecycle_1.lockerAction)(db, reservationId, request.auth.uid, action, action === "recover" ? { confirmedFit: request.data?.confirmedFit } : {});
    }
    catch (cause) {
        if (cause instanceof https_1.HttpsError) {
            const reason = cause.details?.reason;
            (0, logger_1.warn)("Smart Locker action rejected", {
                action, reservationId, errorCode: cause.code,
                reason: typeof reason === "string" ? reason : "recognized_failure"
            });
            throw cause;
        }
        (0, logger_1.error)("Smart Locker operation failed", {
            action,
            reservationId,
            errorCode: typeof cause === "object" && cause !== null && "code" in cause ? cause.code : "unknown",
        });
        throw new https_1.HttpsError("unavailable", "Smart Locker access is temporarily unavailable. Please try again later.");
    }
}
exports.assignLockerAndCreateDropoffPasscode = (0, https_1.onCall)(request => runLockerAction(request, "setup"));
exports.completeLenderDropoff = (0, https_1.onCall)(request => runLockerAction(request, "dropoff"));
exports.completeBorrowerPickup = (0, https_1.onCall)(request => runLockerAction(request, "pickup"));
exports.startBorrowerReturn = (0, https_1.onCall)(request => runLockerAction(request, "startReturn"));
exports.completeBorrowerReturn = (0, https_1.onCall)(request => runLockerAction(request, "return"));
exports.completeLenderRetrieval = (0, https_1.onCall)(request => runLockerAction(request, "retrieval"));
exports.recoverLockerAccess = (0, https_1.onCall)(request => runLockerAction(request, "recover"));
// Stripe sandbox uses a hosted payment page; there are no native Stripe UI dependencies.
var stripe_payments_1 = require("./stripe-payments");
Object.defineProperty(exports, "adminResolveDeposit", { enumerable: true, get: function () { return stripe_payments_1.adminResolveDeposit; } });
Object.defineProperty(exports, "createStripeCheckout", { enumerable: true, get: function () { return stripe_payments_1.createStripeCheckout; } });
Object.defineProperty(exports, "refundOnCompletedReservation", { enumerable: true, get: function () { return stripe_payments_1.refundOnCompletedReservation; } });
Object.defineProperty(exports, "reportDepositIssue", { enumerable: true, get: function () { return stripe_payments_1.reportDepositIssue; } });
Object.defineProperty(exports, "stripeCheckoutReturn", { enumerable: true, get: function () { return stripe_payments_1.stripeCheckoutReturn; } });
Object.defineProperty(exports, "stripePaymentWebhook", { enumerable: true, get: function () { return stripe_payments_1.stripePaymentWebhook; } });
// Preserve the deployed job identity, replacing its calendar-date writer. The
// default-off configuration must be enabled only after every handler is upgraded.
exports.issueDueInitialPasscodes = (0, scheduler_1.onSchedule)({
    schedule: "every 5 minutes", timeZone: "America/Chicago", maxInstances: 1, retryCount: 3,
}, async () => { await (0, locker_lifecycle_1.processDueLockerWorkflows)(db); });
//# sourceMappingURL=index.js.map