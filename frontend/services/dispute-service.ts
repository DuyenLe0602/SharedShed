import { auth, db } from "@/lib/firebase";
import type { Dispute, DisputeReason } from "@/types/disputes";
import {
    doc,
    getDoc,
    onSnapshot,
    serverTimestamp,
    setDoc,
    type Unsubscribe,
} from "firebase/firestore";

type CreateDisputeInput = {
  reservationId: string;
  reason: DisputeReason;
  description: string;
};

function disputeDocument(reservationId: string) {
  return doc(db, "disputes", reservationId);
}

/**
 * Create a dispute associated with a reservation.
 *
 * For the first version, each reservation
 * can have one dispute.
 */
export async function createDispute(
  input: CreateDisputeInput,
): Promise<string> {
  const user = auth.currentUser;

  if (!user) {
    throw new Error("You must be signed in to create a dispute.");
  }

  const description = input.description.trim();

  if (description.length < 10) {
    throw new Error(
      "Please provide at least 10 characters describing the issue.",
    );
  }

  if (description.length > 2000) {
    throw new Error("The dispute description cannot exceed 2000 characters.");
  }

  const reservationRef = doc(db, "reservations", input.reservationId);

  const reservationSnapshot = await getDoc(reservationRef);

  if (!reservationSnapshot.exists()) {
    throw new Error("This reservation no longer exists.");
  }

  const reservation = reservationSnapshot.data();

  const isLender = reservation.ownerUid === user.uid;
  const isBorrower = reservation.borrowerUid === user.uid;

  if (!isLender && !isBorrower) {
    throw new Error("You cannot create a dispute for this reservation.");
  }

  const allowedStatuses = [
    "checked_out",
    "ready_to_return",
    "ready_for_retrieval",
    "completed",
  ];

  const eligible =
    allowedStatuses.includes(reservation.status) ||
    (reservation.status === "ready_for_pickup" &&
      reservation.pickupMethod === "smart_locker");

  if (!eligible) {
    throw new Error("This reservation is not eligible for a dispute yet.");
  }

  const disputeRef = disputeDocument(input.reservationId);

  const existingDispute = await getDoc(disputeRef);

  if (existingDispute.exists()) {
    throw new Error("A dispute has already been opened for this reservation.");
  }

  try {
    await setDoc(disputeRef, {
      disputeId: input.reservationId,
      reservationId: input.reservationId,
      listingId: reservation.listingId,

      lenderUid: reservation.ownerUid,
      borrowerUid: reservation.borrowerUid,
      createdByUid: user.uid,

      reason: input.reason,
      description,
      status: "open",

      evidenceUrls: [],
      response: null,
      responseEvidenceUrls: [],

      reviewedByUid: null,
      resolution: null,
      resolutionNotes: null,
      resolvedAt: null,

      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    } satisfies Omit<Dispute, "createdAt" | "updatedAt"> & {
      createdAt: ReturnType<typeof serverTimestamp>;
      updatedAt: ReturnType<typeof serverTimestamp>;
    });
  } catch (error) {
    console.error("Could not create dispute:", error);

    throw new Error(
      "Could not submit the dispute. It may already exist, " +
        "or your account may not have permission.",
    );
  }

  return disputeRef.id;
}

/**
 * Retrieve a dispute for a reservation.
 */
export async function getDispute(
  reservationId: string,
): Promise<Dispute | null> {
  const snapshot = await getDoc(disputeDocument(reservationId));

  if (!snapshot.exists()) {
    return null;
  }

  return snapshot.data() as Dispute;
}

/**
 * Subscribe to updates for a specific dispute.
 */
export function subscribeToDispute(
  reservationId: string,
  onData: (dispute: Dispute | null) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  return onSnapshot(
    disputeDocument(reservationId),
    (snapshot) => {
      if (!snapshot.exists()) {
        onData(null);
        return;
      }

      onData(snapshot.data() as Dispute);
    },
    (error) => {
      onError(error);
    },
  );
}
