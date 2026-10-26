import type { Firestore } from "firebase-admin/firestore";
import { lockerAction } from "./locker-lifecycle";

/** Compatibility entrypoint retained for the original setup regression suite. */
export function setupLockerStage(db: Firestore, reservationId: string, callerUid: string, stage: "dropoff" | "pickup") {
  return lockerAction(db, reservationId, callerUid, stage === "dropoff" ? "setup" : "dropoff");
}
