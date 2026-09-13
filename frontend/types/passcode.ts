import type { Timestamp } from "firebase/firestore";


/* A locker reservation can have four different access stages:
 * 1. Lender drops off the item.
 * 2. Borrower picks up the item.
 * 3. Borrower returns the item.
 * 4. Lender retrieves the returned item.
 */

export type PasscodePurpose =
  | "lender_dropoff"
  | "borrower_pickup"
  | "borrower_return"
  | "lender_retrieval";


/*
 * Current state of a passcode.
 *
 * active:
 *   The passcode can currently be used.
 *
 * used:
 *   The locker transaction was successfully completed.
 *
 * expired:
 *   The 24-hour access period ended.
 *
 * cancelled:
 *   The reservation/passcode was cancelled before use.
 */

export type PasscodeStatus =
  | "active"
  | "used"
  | "expired"
  | "cancelled";


/*
 * Represents one locker passcode stored in Firestore.
 */
export type Passcode = {

  // Firestore document ID for this passcode.
  passcodeId: string;

  // Reservation associated with this passcode.
  reservationId: string;

  // User who is allowed to use this passcode.
  userUid: string;

  // Locker that this passcode opens.
  lockerId: string;

  // Six-digit passcode entered on the locker keypad.
  code: string;

  // Reason this user needs access to the locker.
  purpose: PasscodePurpose;

  // Current state of the passcode.
  status: PasscodeStatus;

  // Beginning of the 24-hour access period.
  validFrom: Timestamp;

  // End of the 24-hour access period.
  expiresAt: Timestamp;

  // Time the passcode was generated.
  createdAt: Timestamp;

  // Time the locker transaction was completed.
  // Null until the passcode has successfully been used.
  usedAt: Timestamp | null;
};