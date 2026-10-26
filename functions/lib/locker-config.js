"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.LOCKER_SPECIFICATIONS = exports.DAY_MS = void 0;
exports.isFit = isFit;
exports.physicalSize = physicalSize;
exports.requireEnabled = requireEnabled;
exports.precondition = precondition;
const https_1 = require("firebase-functions/v2/https");
exports.DAY_MS = 24 * 60 * 60 * 1000;
exports.LOCKER_SPECIFICATIONS = {
    locker_1: { sizeClass: "large", width: 13.3, height: 39.3, depth: 18 },
    locker_2: { sizeClass: "standard", width: 13.3, height: 15.7, depth: 18 },
    locker_3: { sizeClass: "standard", width: 13.3, height: 15.4, depth: 18 },
    locker_4: { sizeClass: "standard", width: 13.3, height: 15.4, depth: 18 },
};
function isFit(value) {
    return value === "standard" || value === "large";
}
function physicalSize(id) {
    return exports.LOCKER_SPECIFICATIONS[id]?.sizeClass;
}
function requireEnabled(data) {
    if (data?.enabled !== true || data.policyVersion !== 2) {
        throw new https_1.HttpsError("unavailable", "Smart Locker setup is temporarily unavailable.", { reason: "locker_maintenance" });
    }
}
function precondition(reason) {
    throw new https_1.HttpsError("failed-precondition", "Locker access needs checking before continuing.", { reason });
}
//# sourceMappingURL=locker-config.js.map