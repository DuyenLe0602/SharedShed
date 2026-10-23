"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.completeLenderDropoff = exports.assignLockerAndCreateDropoffPasscode = void 0;
const app_1 = require("firebase-admin/app");
const firestore_1 = require("firebase-admin/firestore");
const logger_1 = require("firebase-functions/logger");
const https_1 = require("firebase-functions/v2/https");
const locker_setup_1 = require("./locker-setup");
(0, app_1.initializeApp)();
const db = (0, firestore_1.getFirestore)();
async function runLockerAction(request, stage) {
    if (!request.auth)
        throw new https_1.HttpsError("unauthenticated", "You must be signed in.");
    const reservationId = request.data?.reservationId;
    if (typeof reservationId !== "string" || !reservationId.trim() || reservationId.includes("/")) {
        throw new https_1.HttpsError("invalid-argument", "A valid reservation ID is required.");
    }
    try {
        return await (0, locker_setup_1.setupLockerStage)(db, reservationId, request.auth.uid, stage);
    }
    catch (cause) {
        if (cause instanceof https_1.HttpsError)
            throw cause;
        // Log the operation and SDK error code, never passcodes or document contents.
        (0, logger_1.error)("Smart Locker operation failed", {
            stage,
            errorCode: typeof cause === "object" && cause !== null && "code" in cause ? cause.code : "unknown",
        });
        throw new https_1.HttpsError("unavailable", "Smart Locker setup is temporarily unavailable. Please try again later.");
    }
}
exports.assignLockerAndCreateDropoffPasscode = (0, https_1.onCall)(async (request) => runLockerAction(request, "dropoff"));
exports.completeLenderDropoff = (0, https_1.onCall)(async (request) => {
    const result = await runLockerAction(request, "pickup");
    return {
        success: true, lockerId: result.lockerId,
        status: "ready_for_pickup", borrowerPasscodeCreated: true,
    };
});
//# sourceMappingURL=index.js.map