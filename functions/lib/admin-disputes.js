"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.getAdminDispute = exports.resolveAdminDispute = exports.listAdminDisputes = void 0;
const firestore_1 = require("firebase-admin/firestore");
const https_1 = require("firebase-functions/v2/https");
const resolutionOptions = [
    "no_action",
    "full_refund",
    "partial_refund",
    "deposit_deduction",
];
/**
 * Check whether a caller has administrator privileges.
 */
function requireAdmin(auth) {
    if (!auth) {
        throw new https_1.HttpsError("unauthenticated", "You must be signed in.");
    }
    if (auth.token.admin !== true) {
        throw new https_1.HttpsError("permission-denied", "Administrator access is required.");
    }
}
/**
 * Retrieve disputes awaiting administrator review.
 */
exports.listAdminDisputes = (0, https_1.onCall)(async (request) => {
    requireAdmin(request.auth);
    const snapshot = await (0, firestore_1.getFirestore)()
        .collection("disputes")
        .where("status", "==", "under_review")
        .limit(50)
        .get();
    return {
        disputes: snapshot.docs.map((doc) => {
            const data = doc.data();
            return {
                disputeId: doc.id,
                reservationId: data.reservationId,
                listingId: data.listingId,
                reason: data.reason,
                description: data.description,
                status: data.status,
                createdByUid: data.createdByUid,
                lenderUid: data.lenderUid,
                borrowerUid: data.borrowerUid,
            };
        }),
    };
});
/**
 * Allow an administrator to record a final
 * dispute resolution.
 *
 * This function does not process payments,
 * deposits, or refunds.
 */
exports.resolveAdminDispute = (0, https_1.onCall)(async (request) => {
    requireAdmin(request.auth);
    const disputeId = request.data?.disputeId;
    const resolution = request.data?.resolution;
    const resolutionNotes = request.data?.resolutionNotes;
    if (typeof disputeId !== "string" ||
        !disputeId.trim() ||
        disputeId.includes("/")) {
        throw new https_1.HttpsError("invalid-argument", "A valid dispute ID is required.");
    }
    if (!resolutionOptions.includes(resolution)) {
        throw new https_1.HttpsError("invalid-argument", "Invalid dispute resolution.");
    }
    if (typeof resolutionNotes !== "string" ||
        resolutionNotes.trim().length < 10 ||
        resolutionNotes.trim().length > 2000) {
        throw new https_1.HttpsError("invalid-argument", "Resolution notes must contain 10 to 2000 characters.");
    }
    const db = (0, firestore_1.getFirestore)();
    const disputeRef = db.collection("disputes").doc(disputeId);
    await db.runTransaction(async (transaction) => {
        const snapshot = await transaction.get(disputeRef);
        if (!snapshot.exists) {
            throw new https_1.HttpsError("not-found", "This dispute does not exist.");
        }
        const dispute = snapshot.data();
        if (dispute?.lenderUid === request.auth.uid ||
            dispute?.borrowerUid === request.auth.uid) {
            throw new https_1.HttpsError("permission-denied", "You cannot resolve a dispute involving your own account.");
        }
        if (dispute?.status !== "under_review") {
            throw new https_1.HttpsError("failed-precondition", "This dispute is not awaiting administrator review.");
        }
        transaction.update(disputeRef, {
            status: "resolved",
            resolution,
            resolutionNotes: resolutionNotes.trim(),
            reviewedByUid: request.auth.uid,
            resolvedAt: firestore_1.FieldValue.serverTimestamp(),
            updatedAt: firestore_1.FieldValue.serverTimestamp(),
        });
    });
    return {
        success: true,
        disputeId,
        status: "resolved",
    };
});
/**
 * Retrieve the complete details of one dispute
 * for administrator review.
 */
exports.getAdminDispute = (0, https_1.onCall)(async (request) => {
    requireAdmin(request.auth);
    const disputeId = request.data?.disputeId;
    if (typeof disputeId !== "string" ||
        !disputeId.trim() ||
        disputeId.includes("/")) {
        throw new https_1.HttpsError("invalid-argument", "A valid dispute ID is required.");
    }
    const snapshot = await (0, firestore_1.getFirestore)()
        .collection("disputes")
        .doc(disputeId)
        .get();
    if (!snapshot.exists) {
        throw new https_1.HttpsError("not-found", "This dispute does not exist.");
    }
    const data = snapshot.data();
    return {
        dispute: {
            disputeId: snapshot.id,
            reservationId: data.reservationId,
            listingId: data.listingId,
            lenderUid: data.lenderUid,
            borrowerUid: data.borrowerUid,
            createdByUid: data.createdByUid,
            reason: data.reason,
            description: data.description,
            status: data.status,
            evidencePaths: data.evidencePaths ?? [],
            response: data.response ?? null,
            responseEvidenceUrls: data.responseEvidenceUrls ?? [],
            reviewedByUid: data.reviewedByUid ?? null,
            resolution: data.resolution ?? null,
            resolutionNotes: data.resolutionNotes ?? null,
        },
    };
});
//# sourceMappingURL=admin-disputes.js.map