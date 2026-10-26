import { auth, db, storage } from "@/lib/firebase";
import type { Dispute, DisputeReason } from "@/types/disputes";
import {
  collection,
  doc,
  getDoc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
  type Unsubscribe,
} from "firebase/firestore";
import {
  deleteObject,
  ref,
  uploadBytes,
  type StorageReference,
} from "firebase/storage";

type LocalDisputePhoto = {
  uri: string;
  capturedAt: Date;
};

type CreateDisputeInput = {
  reservationId: string;
  reason: DisputeReason;
  description: string;
  photos?: LocalDisputePhoto[];
};

const MAX_PHOTOS = 5;
const MAX_PHOTO_SIZE = 10 * 1024 * 1024;

const validReasons: DisputeReason[] = [
  "item_damaged",
  "item_not_working",
  "missing_parts",
  "item_not_received",
  "item_not_returned",
  "other",
];

function disputeDocument(reservationId: string) {
  return doc(db, "disputes", reservationId);
}

/**
 * Upload optional evidence photos.
 * Each photo receives a unique Storage path.
 */
async function uploadDisputePhotos(
  uid: string,
  reservationId: string,
  photos: LocalDisputePhoto[],
  uploadedRefs: StorageReference[],
): Promise<string[]> {
  const paths: string[] = [];

  for (const photo of photos) {
    const response = await fetch(photo.uri);

    if (!response.ok) {
      throw new Error("One of the evidence photos could not be read.");
    }

    const blob = await response.blob();

    if (blob.size >= MAX_PHOTO_SIZE) {
      throw new Error("Each evidence photo must be smaller than 10 MB.");
    }

    // Generate a unique filename.
    const photoId = doc(collection(db, "disputes")).id;

    const imageRef = ref(
      storage,
      `dispute-evidence/${reservationId}/${uid}/${photoId}.jpg`,
    );

    await uploadBytes(imageRef, blob, {
      contentType: "image/jpeg",
    });

    uploadedRefs.push(imageRef);
    paths.push(imageRef.fullPath);
  }

  return paths;
}

/**
 * Create a dispute associated with a reservation.
 * Only one dispute is allowed per reservation.
 */
export async function createDispute(
  input: CreateDisputeInput,
): Promise<string> {
  const user = auth.currentUser;

  if (!user) {
    throw new Error("You must be signed in to create a dispute.");
  }

  if (!input.reservationId) {
    throw new Error("Reservation ID is required.");
  }

  if (!validReasons.includes(input.reason)) {
    throw new Error("Invalid dispute reason.");
  }

  const description = input.description.trim();
  const photos = input.photos ?? [];

  if (description.length < 10 || description.length > 2000) {
    throw new Error("The description must contain 10 to 2000 characters.");
  }

  if (photos.length > MAX_PHOTOS) {
    throw new Error("You can attach a maximum of 5 evidence photos.");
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

  const uploadedRefs: StorageReference[] = [];
  let documentCreated = false;

  try {
    const evidencePaths = await uploadDisputePhotos(
      user.uid,
      input.reservationId,
      photos,
      uploadedRefs,
    );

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

      evidencePaths,
      response: null,
      responseEvidenceUrls: [],

      reviewedByUid: null,
      resolution: null,
      resolutionNotes: null,
      resolvedAt: null,

      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    documentCreated = true;
  } catch (error) {
    // Do not delete evidence if the dispute may have
    // been saved successfully or by another request.
    if (!documentCreated) {
      try {
        const savedDispute = await getDoc(disputeRef);

        if (!savedDispute.exists()) {
          await Promise.allSettled(
            uploadedRefs.map((imageRef) => deleteObject(imageRef)),
          );
        }
      } catch (checkError) {
        console.error(
          "Could not verify dispute state for cleanup:",
          checkError,
        );
      }
    }

    console.error("Could not create dispute:", error);
    throw error;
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
    (error) => onError(error),
  );
}

type RespondToDisputeInput = {
  reservationId: string;
  response: string;
  photos?: LocalDisputePhoto[];
};

/**
 * Allow the other reservation participant to respond
 * to an open dispute exactly once.
 */
export async function respondToDispute(
  input: RespondToDisputeInput,
): Promise<void> {
  const user = auth.currentUser;

  if (!user) {
    throw new Error("You must be signed in to respond.");
  }

  if (!input.reservationId) {
    throw new Error("Reservation ID is required.");
  }

  const responseText = input.response.trim();
  const photos = input.photos ?? [];

  if (responseText.length < 10 || responseText.length > 2000) {
    throw new Error("Your response must contain 10 to 2000 characters.");
  }

  if (photos.length > MAX_PHOTOS) {
    throw new Error("You can attach a maximum of 5 evidence photos.");
  }

  const disputeRef = disputeDocument(input.reservationId);
  const snapshot = await getDoc(disputeRef);

  if (!snapshot.exists()) {
    throw new Error("This dispute no longer exists.");
  }

  const dispute = snapshot.data() as Dispute;

  const isParticipant =
    user.uid === dispute.lenderUid || user.uid === dispute.borrowerUid;

  if (!isParticipant) {
    throw new Error("You cannot respond to this dispute.");
  }

  if (user.uid === dispute.createdByUid) {
    throw new Error("You cannot respond to a dispute you created.");
  }

  if (dispute.status !== "open" || dispute.response !== null) {
    throw new Error("This dispute is no longer accepting responses.");
  }

  const uploadedRefs: StorageReference[] = [];

  try {
    // Reuse our existing photo upload functionality.
    const responseEvidencePaths = await uploadDisputePhotos(
      user.uid,
      input.reservationId,
      photos,
      uploadedRefs,
    );

    // The Firestore rules will verify that:
    // - the respondent is the other participant
    // - the dispute is still open
    // - no previous response exists
    // - only approved fields are changed
    await updateDoc(disputeRef, {
      response: responseText,

      // Existing field name, containing Storage paths.
      responseEvidenceUrls: responseEvidencePaths,

      status: "under_review",
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    // An interrupted write may have reached Firestore.
    // Only clean up when we can confirm no response
    // has been saved.
    try {
      const latestSnapshot = await getDoc(disputeRef);

      if (
        latestSnapshot.exists() &&
        latestSnapshot.data().response === null &&
        latestSnapshot.data().status === "open"
      ) {
        const results = await Promise.allSettled(
          uploadedRefs.map((imageRef) => deleteObject(imageRef)),
        );

        if (results.some((result) => result.status === "rejected")) {
          console.warn(
            "Some unsubmitted response photos could not be removed.",
          );
        }
      }
    } catch (cleanupError) {
      console.error(
        "Could not verify dispute state for cleanup:",
        cleanupError,
      );
    }

    console.error("Could not respond to dispute:", error);
    throw error;
  }
}
