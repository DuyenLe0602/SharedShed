import * as Crypto from "expo-crypto";

import { auth, db } from "@/lib/firebase";

import type {
  Passcode,
  PasscodePurpose,
} from "@/types/passcode";

import {
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  type QuerySnapshot,
  type Unsubscribe,
} from "firebase/firestore";

const PASSCODE_VALID_HOURS = 24;
const MAX_CODE_ATTEMPTS = 10;


/*
 * Generate a random 6-digit numeric passcode.
 */
async function generateSixDigitCode(): Promise<string> {
  const randomBytes =
    await Crypto.getRandomBytesAsync(4);

  const randomNumber =
    (
      (randomBytes[0] << 24) |
      (randomBytes[1] << 16) |
      (randomBytes[2] << 8) |
      randomBytes[3]
    ) >>> 0;

  const code =
    100000 +
    (randomNumber % 900000);

  return code.toString();
}


/*
 * Create a new passcode for one locker stage.
 *
 * The six-digit code is also used as the Firestore
 * document ID.
 *
 * This avoids allowing the mobile app to search
 * through every active passcode in Firestore.
 *
 * If the generated document ID already exists,
 * Firestore rules will prevent it from being
 * overwritten and another code can be attempted.
 */
export async function createPasscode(
  reservationId: string,
  userUid: string,
  lockerId: string,
  purpose: PasscodePurpose,
): Promise<string> {
  if (!reservationId) {
    throw new Error(
      "Reservation ID is required.",
    );
  }

  if (!userUid) {
    throw new Error(
      "User ID is required.",
    );
  }

  if (!lockerId) {
    throw new Error(
      "Locker ID is required.",
    );
  }

  for (
    let attempt = 0;
    attempt < MAX_CODE_ATTEMPTS;
    attempt++
  ) {
    const code =
      await generateSixDigitCode();

    /*
     * Use the passcode itself as the Firestore
     * document ID.
     */
    const passcodeRef = doc(
      db,
      "passcodes",
      code,
    );

    const validFrom =
      Timestamp.now();

    const expiresAt =
      Timestamp.fromMillis(
        validFrom.toMillis() +
          PASSCODE_VALID_HOURS *
            60 *
            60 *
            1000,
      );

    const passcode: Omit<
      Passcode,
      "createdAt"
    > & {
      createdAt:
        ReturnType<
          typeof serverTimestamp
        >;
    } = {
      passcodeId: code,
      reservationId,
      userUid,
      lockerId,
      code,
      purpose,
      status: "active",
      validFrom,
      expiresAt,
      createdAt:
        serverTimestamp(),
      usedAt: null,
    };

    try {
      /*
       * Do not use merge.
       *
       * An existing passcode document must never
       * be overwritten.
       */
      await setDoc(
        passcodeRef,
        passcode,
      );

      return code;
    } catch (error) {
      /*
       * A duplicate document ID or Firestore rule
       * rejection can cause the write to fail.
       *
       * Try another randomly generated code.
       */
      if (
        attempt ===
        MAX_CODE_ATTEMPTS - 1
      ) {
        throw new Error(
          "Unable to create a locker passcode. Please try again.",
        );
      }
    }
  }

  throw new Error(
    "Unable to create a locker passcode.",
  );
}


/*
 * Find the active passcode for one reservation stage.
 *
 * This query is scoped to a reservation that the
 * signed-in user participates in.
 */
function activePasscodeQuery(
  reservationId: string,
  purpose: PasscodePurpose,
) {
  const user = auth.currentUser;

  if (!user) {
    throw new Error(
      "You must be signed in to view a passcode.",
    );
  }

  if (!reservationId) {
    throw new Error(
      "Reservation ID is required.",
    );
  }

  return query(
    collection(db, "passcodes"),

    where(
      "userUid",
      "==",
      user.uid,
    ),

    where(
      "reservationId",
      "==",
      reservationId,
    ),

    where(
      "purpose",
      "==",
      purpose,
    ),

    where(
      "status",
      "==",
      "active",
    ),
  );
}

export async function getActivePasscodeForPurpose(
  reservationId: string,
  purpose: PasscodePurpose,
): Promise<Passcode | null> {
  const snapshot = await getDocs(activePasscodeQuery(reservationId, purpose));
  return selectUsablePasscode(snapshot.docs.map(item => ({ ...item.data(), passcodeId: item.id }) as Passcode));
}

function passcodeTime(value: Passcode["validFrom"] | undefined): number {
  return typeof value?.toMillis === "function" ? value.toMillis() : NaN;
}

function selectUsablePasscode(codes: Passcode[], expectedLockerId?: string | null): Passcode | null {
  // Pickup access must be unambiguous; never choose a "best" code from conflicts.
  if (expectedLockerId !== undefined && (codes.length !== 1
    || !/^locker_[1-4]$/.test(expectedLockerId ?? "")
    || codes[0].lockerId !== expectedLockerId || codes[0].status !== "active"
    || codes[0].usedAt !== null || !/^\d{6}$/.test(codes[0].code)
    || codes[0].code !== codes[0].passcodeId)) return null;
  const now = Date.now();
  return codes.filter(code => passcodeTime(code.validFrom) <= now && passcodeTime(code.expiresAt) > now)
    .sort((a, b) => passcodeTime(b.validFrom) - passcodeTime(a.validFrom) || a.passcodeId.localeCompare(b.passcodeId))[0] ?? null;
}

/** Retire the displayed code at expiration even when Firestore has not changed its status. */
export function subscribeToActivePasscodeForPurpose(
  reservationId: string,
  purpose: PasscodePurpose,
  onData: (passcode: Passcode | null) => void,
  onError: (error: Error) => void,
  expectedLockerId?: string | null,
): Unsubscribe {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stopped = false;
  const accessQuery = activePasscodeQuery(reservationId, purpose);
  const receive = (snapshot: QuerySnapshot) => {
    const verified = expectedLockerId === undefined
      || (snapshot.metadata.fromCache === false && snapshot.metadata.hasPendingWrites === false);
    const codes = snapshot.docs.map(item => ({ ...item.data(), passcodeId: item.id }) as Passcode);
    const refresh = () => {
      if (stopped) return;
      clearTimeout(timer);
      onData(verified ? selectUsablePasscode(codes, expectedLockerId) : null);
      // A consumer may unsubscribe while processing the new code.
      if (stopped) return;
      const now = Date.now();
      const boundaries = codes.flatMap(code => [passcodeTime(code.validFrom), passcodeTime(code.expiresAt)])
        .filter(time => Number.isFinite(time) && time > now);
      if (boundaries.length) timer = setTimeout(refresh, Math.min(Math.min(...boundaries) - now, 2147483647));
    };
    refresh();
  };
  const fail = (cause: Error) => { clearTimeout(timer); onError(cause); };
  const stop = expectedLockerId === undefined ? onSnapshot(accessQuery, receive, fail)
    : onSnapshot(accessQuery, { includeMetadataChanges: true }, receive, fail);
  return () => { stopped = true; clearTimeout(timer); stop(); };
}

/*
 * Check whether a passcode is still valid.
 *
 * If the 24-hour period has passed,
 * mark the passcode as expired.
 */
export async function isPasscodeValid(
  passcodeId: string,
): Promise<boolean> {
  if (!passcodeId) {
    throw new Error(
      "Passcode ID is required.",
    );
  }

  const passcodeRef = doc(
    db,
    "passcodes",
    passcodeId,
  );

  const snapshot =
    await getDoc(passcodeRef);

  if (!snapshot.exists()) {
    return false;
  }

  const passcode =
    snapshot.data() as Passcode;

  if (
    passcode.status !== "active"
  ) {
    return false;
  }

  const now =
    Timestamp.now();

  if (
    now.toMillis() <
    passcode.validFrom.toMillis()
  ) {
    return false;
  }

  if (
    now.toMillis() >
    passcode.expiresAt.toMillis()
  ) {
    await updateDoc(
      passcodeRef,
      {
        status: "expired",
      },
    );

    return false;
  }

  return true;
}


/*
 * Mark a passcode as used after the user
 * successfully completes the locker action.
 *
 * Opening the locker by itself does not consume
 * the passcode. The app confirmation will call
 * this function after the stage is completed.
 */
export async function markPasscodeUsed(
  passcodeId: string,
): Promise<void> {
  if (!passcodeId) {
    throw new Error(
      "Passcode ID is required.",
    );
  }

  const valid =
    await isPasscodeValid(
      passcodeId,
    );

  if (!valid) {
    throw new Error(
      "This passcode is no longer valid.",
    );
  }

  const passcodeRef = doc(
    db,
    "passcodes",
    passcodeId,
  );

  await updateDoc(
    passcodeRef,
    {
      status: "used",
      usedAt:
        serverTimestamp(),
    },
  );
}


/*
 * Cancel an active passcode.
 */
export async function cancelPasscode(
  passcodeId: string,
): Promise<void> {
  if (!passcodeId) {
    throw new Error(
      "Passcode ID is required.",
    );
  }

  const passcodeRef = doc(
    db,
    "passcodes",
    passcodeId,
  );

  const snapshot =
    await getDoc(passcodeRef);

  if (!snapshot.exists()) {
    throw new Error(
      "Passcode was not found.",
    );
  }

  const passcode =
    snapshot.data() as Passcode;

  if (
    passcode.status !== "active"
  ) {
    return;
  }

  await updateDoc(
    passcodeRef,
    {
      status: "cancelled",
      usedAt: null,
    },
  );
}


/*
 * Complete lender drop-off.
 *
 * 1. Find lender's active drop-off code.
 * 2. Verify that it is still valid.
 * 3. Mark it used.
 * 4. Generate a fresh 24-hour borrower pickup code.
 */
export async function completeLenderDropoff(
  reservationId: string,
  borrowerUid: string,
  lockerId: string,
): Promise<string> {
  const lenderPasscode =
    await getActivePasscodeForPurpose(
      reservationId,
      "lender_dropoff",
    );

  if (!lenderPasscode) {
    throw new Error(
      "No active lender drop-off passcode was found.",
    );
  }

  const valid =
    await isPasscodeValid(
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

  const borrowerCode =
    await createPasscode(
      reservationId,
      borrowerUid,
      lockerId,
      "borrower_pickup",
    );

  return borrowerCode;
}


/*
 * Complete borrower pickup.
 *
 * The borrower's pickup code becomes used.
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

  const valid =
    await isPasscodeValid(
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
 * Start borrower return.
 *
 * Generates a fresh 24-hour return code.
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
 * Complete borrower return.
 *
 * 1. Mark borrower's return code used.
 * 2. Generate lender's fresh 24-hour retrieval code.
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

  const valid =
    await isPasscodeValid(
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

  const lenderCode =
    await createPasscode(
      reservationId,
      lenderUid,
      lockerId,
      "lender_retrieval",
    );

  return lenderCode;
}


/*
 * Complete lender retrieval.
 *
 * The lender's final retrieval code becomes used.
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

  const valid =
    await isPasscodeValid(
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
