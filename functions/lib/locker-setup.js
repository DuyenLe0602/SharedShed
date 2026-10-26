"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.setupLockerStage = setupLockerStage;
const locker_lifecycle_1 = require("./locker-lifecycle");
/** Compatibility entrypoint retained for the original setup regression suite. */
function setupLockerStage(db, reservationId, callerUid, stage) {
    return (0, locker_lifecycle_1.lockerAction)(db, reservationId, callerUid, stage === "dropoff" ? "setup" : "dropoff");
}
//# sourceMappingURL=locker-setup.js.map