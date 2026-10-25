import { HttpsError } from "firebase-functions/v2/https";

export type LockerFit = "standard" | "large";
export const DAY_MS = 24 * 60 * 60 * 1000;
export const LOCKER_SPECIFICATIONS = {
  locker_1: { sizeClass: "large", width: 13.3, height: 39.3, depth: 18 },
  locker_2: { sizeClass: "standard", width: 13.3, height: 15.7, depth: 18 },
  locker_3: { sizeClass: "standard", width: 13.3, height: 15.4, depth: 18 },
  locker_4: { sizeClass: "standard", width: 13.3, height: 15.4, depth: 18 },
} as const;

export function isFit(value: unknown): value is LockerFit {
  return value === "standard" || value === "large";
}
export function physicalSize(id: string): LockerFit | undefined {
  return LOCKER_SPECIFICATIONS[id as keyof typeof LOCKER_SPECIFICATIONS]?.sizeClass;
}
export function requireEnabled(data: FirebaseFirestore.DocumentData | undefined) {
  if (data?.enabled !== true || data.policyVersion !== 2) {
    throw new HttpsError("unavailable", "Smart Locker setup is temporarily unavailable.", { reason: "locker_maintenance" });
  }
}
export function precondition(reason: string): never {
  throw new HttpsError("failed-precondition", "Locker access needs checking before continuing.", { reason });
}
