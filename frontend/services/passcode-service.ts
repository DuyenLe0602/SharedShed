import * as Crypto from "expo-crypto";
import { db } from "@/lib/firebase";
import type {
  Passcode,
  PasscodePurpose,
} from "@/types/passcode";

import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from "firebase/firestore";

const PASSCODE_VALID_HOURS = 24;

/*
 * Generate a random 6-digit numeric passcode.
 */
async function generateSixDigitCode(): Promise<string> {
  const randomBytes = await Crypto.getRandomBytesAsync(4);

  const randomNumber =
    ((randomBytes[0] << 24) |
      (randomBytes[1] << 16) |
      (randomBytes[2] << 8) |
      randomBytes[3]) >>> 0;

  const code = 100000 + (randomNumber % 900000);

  return code.toString();
}

/*
 * Check whether a passcode is already active in Firestore.
 */
async function isPasscodeActive(code: string): Promise<boolean> {
  const passcodeQuery = query(
    collection(db, "passcodes"),
    where("code", "==", code),
    where("status", "==", "active"),
  );

  const snapshot = await getDocs(passcodeQuery);

  return !snapshot.empty;
}

/*
 * Generate a unique active passcode.
 */
async function generateUniquePasscode(): Promise<string> {
  const MAX_ATTEMPTS = 10;

  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const code = await generateSixDigitCode();

    const alreadyActive = await isPasscodeActive(code);

    if (!alreadyActive) {
      return code;
    }
  }

  throw new Error(
    "Unable to generate a unique passcode. Please try again.",
  );
}

/*
 * Create a new locker passcode for one reservation stage.
 */
export async function createPasscode(
  reservationId: string,
  userUid: string,
  lockerId: string,
  purpose: PasscodePurpose,
): Promise<string> {
  if (!reservationId) {
    throw new Error("Reservation ID is required.");
  }

  if (!userUid) {
    throw new Error("User ID is required.");
  }

  if (!lockerId) {
    throw new Error("Locker ID is required.");
  }

  const code = await generateUniquePasscode();

  const validFrom = Timestamp.now();

  const expiresAt = Timestamp.fromMillis(
    validFrom.toMillis() +
      PASSCODE_VALID_HOURS * 60 * 60 * 1000,
  );

  const passcodeRef = doc(
    collection(db, "passcodes"),
  );

  const passcode: Omit<
    Passcode,
    "createdAt"
  > & {
    createdAt: ReturnType<typeof serverTimestamp>;
  } = {
    passcodeId: passcodeRef.id,
    reservationId,
    userUid,
    lockerId,
    code,
    purpose,
    status: "active",
    validFrom,
    expiresAt,
    createdAt: serverTimestamp(),
    usedAt: null,
  };

  const batch = writeBatch(db);

  batch.set(passcodeRef, passcode);

  await batch.commit();

  return code;
}

/*
 * Mark a passcode as used after the locker action
 * has been successfully completed.
 */
export async function markPasscodeUsed(
  passcodeId: string,
): Promise<void> {
  if (!passcodeId) {
    throw new Error("Passcode ID is required.");
  }

  const passcodeRef = doc(
    db,
    "passcodes",
    passcodeId,
  );

  await updateDoc(passcodeRef, {
    status: "used",
    usedAt: serverTimestamp(),
  });
}

/*
 * Check whether a passcode is still valid.
 * If it has expired, update its status in Firestore.
 */
export async function isPasscodeValid(
  passcodeId: string,
): Promise<boolean> {
  if (!passcodeId) {
    throw new Error("Passcode ID is required.");
  }

  const passcodeRef = doc(
    db,
    "passcodes",
    passcodeId,
  );

  const snapshot = await getDoc(passcodeRef);

  if (!snapshot.exists()) {
    return false;
  }

  const passcode = snapshot.data() as Passcode;

  if (passcode.status !== "active") {
    return false;
  }

  const now = Timestamp.now();

  if (now.toMillis() > passcode.expiresAt.toMillis()) {
    await updateDoc(passcodeRef, {
      status: "expired",
    });

    return false;
  }

  return true;
}

/*
 * Validate a passcode entered on the locker keypad.
 *
 * Returns the locker information if the code is valid.
 */
export async function validateEnteredPasscode(
  code: string,
): Promise<{
  valid: boolean;
  passcodeId?: string;
  reservationId?: string;
  lockerId?: string;
  purpose?: PasscodePurpose;
}> {
  if (!code) {
    return { valid: false };
  }

  const passcodeQuery = query(
    collection(db, "passcodes"),
    where("code", "==", code),
    where("status", "==", "active"),
  );

  const snapshot = await getDocs(passcodeQuery);

  if (snapshot.empty) {
    return { valid: false };
  }

  const passcodeDocument = snapshot.docs[0];

  const passcode = {
    passcodeId: passcodeDocument.id,
    ...passcodeDocument.data(),
  } as Passcode;

  const now = Timestamp.now();

  if (
    now.toMillis() < passcode.validFrom.toMillis() ||
    now.toMillis() > passcode.expiresAt.toMillis()
  ) {
    if (now.toMillis() > passcode.expiresAt.toMillis()) {
      await updateDoc(
        doc(db, "passcodes", passcode.passcodeId),
        {
          status: "expired",
        },
      );
    }

    return { valid: false };
  }

  return {
    valid: true,
    passcodeId: passcode.passcodeId,
    reservationId: passcode.reservationId,
    lockerId: passcode.lockerId,
    purpose: passcode.purpose,
  };
}

/*
 * Find the active passcode for a reservation stage.
 * when one person finishes their locker step, their code becomes used and the next person gets a new 24-hour code.
 */
async function getActivePasscodeForPurpose(
  reservationId: string,
  purpose: PasscodePurpose,
): Promise<Passcode | null> {
  const passcodeQuery = query(
    collection(db, "passcodes"),
    where("reservationId", "==", reservationId),
    where("purpose", "==", purpose),
    where("status", "==", "active"),
  );

  const snapshot = await getDocs(passcodeQuery);

  if (snapshot.empty) {
    return null;
  }

  const passcodeDocument = snapshot.docs[0];

  return {
    passcodeId: passcodeDocument.id,
    ...passcodeDocument.data(),
  } as Passcode;
}

/*
 * Complete the lender drop-off stage.
 *
 * Marks the lender's code as used and creates
 * a new 24-hour pickup code for the borrower.
 */
export async function completeLenderDropoff(
  reservationId: string,
  borrowerUid: string,
  lockerId: string,
): Promise<string> {
  const lenderPasscode = await getActivePasscodeForPurpose(
    reservationId,
    "lender_dropoff",
  );

  if (!lenderPasscode) {
    throw new Error(
      "No active lender drop-off passcode was found.",
    );
  }

  const valid = await isPasscodeValid(
    lenderPasscode.passcodeId,
  );

  if (!valid) {
    throw new Error(
      "The lender drop-off passcode is no longer valid.",
    );
  }

  await markPasscodeUsed(
    lenderPasscode.passcodeId,
  );

  const borrowerCode = await createPasscode(
    reservationId,
    borrowerUid,
    lockerId,
    "borrower_pickup",
  );

  return borrowerCode;
}

/*
 * Complete the borrower pickup stage.
 */
export async function completeBorrowerPickup(
  reservationId: string,
): Promise<void> {
  const borrowerPasscode =
    await getActivePasscodeForPurpose(
      reservationId,
      "borrower_pickup",
    );

  if (!borrowerPasscode) {
    throw new Error(
      "No active borrower pickup passcode was found.",
    );
  }

  const valid = await isPasscodeValid(
    borrowerPasscode.passcodeId,
  );

  if (!valid) {
    throw new Error(
      "The borrower pickup passcode is no longer valid.",
    );
  }

  await markPasscodeUsed(
    borrowerPasscode.passcodeId,
  );
}

/*
 * Start the borrower return stage.
 *
 * Creates a new 24-hour return passcode for the borrower.
 */
export async function createBorrowerReturnPasscode(
  reservationId: string,
  borrowerUid: string,
  lockerId: string,
): Promise<string> {
  return createPasscode(
    reservationId,
    borrowerUid,
    lockerId,
    "borrower_return",
  );
}


/*
 * Complete the borrower return stage.
 *
 * Marks the borrower's return code as used and creates
 * a new 24-hour retrieval code for the lender.
 */
export async function completeBorrowerReturn(
  reservationId: string,
  lenderUid: string,
  lockerId: string,
): Promise<string> {
  const borrowerReturnPasscode =
    await getActivePasscodeForPurpose(
      reservationId,
      "borrower_return",
    );

  if (!borrowerReturnPasscode) {
    throw new Error(
      "No active borrower return passcode was found.",
    );
  }

  const valid = await isPasscodeValid(
    borrowerReturnPasscode.passcodeId,
  );

  if (!valid) {
    throw new Error(
      "The borrower return passcode is no longer valid.",
    );
  }

  await markPasscodeUsed(
    borrowerReturnPasscode.passcodeId,
  );

  const lenderCode = await createPasscode(
    reservationId,
    lenderUid,
    lockerId,
    "lender_retrieval",
  );

  return lenderCode;
}


/*
 * Complete the lender retrieval stage.
 */
export async function completeLenderRetrieval(
  reservationId: string,
): Promise<void> {
  const lenderRetrievalPasscode =
    await getActivePasscodeForPurpose(
      reservationId,
      "lender_retrieval",
    );

  if (!lenderRetrievalPasscode) {
    throw new Error(
      "No active lender retrieval passcode was found.",
    );
  }

  const valid = await isPasscodeValid(
    lenderRetrievalPasscode.passcodeId,
  );

  if (!valid) {
    throw new Error(
      "The lender retrieval passcode is no longer valid.",
    );
  }

  await markPasscodeUsed(
    lenderRetrievalPasscode.passcodeId,
  );
}