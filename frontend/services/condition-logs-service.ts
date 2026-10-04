import { auth, db, storage } from "@/lib/firebase";
import type {
  ConditionLog,
  ConditionLogPhoto,
  ConditionLogStage,
  ConditionRating,
} from "@/types/condition-logs";
import {
  doc,
  getDoc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  Timestamp,
  type Unsubscribe,
} from "firebase/firestore";
import {
  deleteObject,
  getDownloadURL,
  ref,
  uploadBytes,
} from "firebase/storage";

type LocalConditionPhoto = {
  uri: string;
  capturedAt: Date;
};

type CreateConditionLogInput = {
  reservationId: string;
  listingId: string;
  stage: ConditionLogStage;
  condition: ConditionRating;
  notes: string;
  photos: LocalConditionPhoto[];
};

function conditionLogDocument(reservationId: string, stage: ConditionLogStage) {
  return doc(db, "reservations", reservationId, "conditionLogs", stage);
}

async function uploadConditionPhotos(
  uid: string,
  reservationId: string,
  stage: ConditionLogStage,
  photos: LocalConditionPhoto[],
) {
  const uploadedRefs: ReturnType<typeof ref>[] = [];

  try {
    const uploadedPhotos = await Promise.all(
      photos.map(async (photo, index) => {
        const response = await fetch(photo.uri);

        if (!response.ok) {
          throw new Error("One of the condition photos could not be read.");
        }

        const blob = await response.blob();

        const imageRef = ref(
          storage,
          `condition-logs/${uid}/${reservationId}/${stage}/${index}.jpg`,
        );

        uploadedRefs.push(imageRef);

        await uploadBytes(imageRef, blob, {
          contentType: "image/jpeg",
        });

        const imageUrl = await getDownloadURL(imageRef);

        return {
          imageUrl,
          capturedAt: Timestamp.fromDate(photo.capturedAt),
        } satisfies ConditionLogPhoto;
      }),
    );

    return {
      uploadedPhotos,
      uploadedRefs,
    };
  } catch (error) {
    await Promise.allSettled(
      uploadedRefs.map((imageRef) => deleteObject(imageRef)),
    );

    throw error;
  }
}

export async function createConditionLog(
  input: CreateConditionLogInput,
): Promise<void> {
  const user = auth.currentUser;

  if (!user) {
    throw new Error("You must be signed in to create a condition log.");
  }

  if (input.photos.length < 1 || input.photos.length > 5) {
    throw new Error("Condition logs require between 1 and 5 photos.");
  }

  const logRef = conditionLogDocument(input.reservationId, input.stage);

  const { uploadedPhotos, uploadedRefs } = await uploadConditionPhotos(
    user.uid,
    input.reservationId,
    input.stage,
    input.photos,
  );

  try {
    await setDoc(logRef, {
      reservationId: input.reservationId,
      listingId: input.listingId,
      stage: input.stage,
      createdByUid: user.uid,
      condition: input.condition,
      notes: input.notes.trim(),
      photos: uploadedPhotos,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    await Promise.allSettled(
      uploadedRefs.map((imageRef) => deleteObject(imageRef)),
    );

    throw error;
  }
}

export async function getConditionLog(
  reservationId: string,
  stage: ConditionLogStage,
): Promise<ConditionLog | null> {
  const logRef = conditionLogDocument(reservationId, stage);

  const snapshot = await getDoc(logRef);

  if (!snapshot.exists()) {
    return null;
  }

  return snapshot.data() as ConditionLog;
}

export function subscribeToConditionLog(
  reservationId: string,
  stage: ConditionLogStage,
  onData: (log: ConditionLog | null) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  const logRef = conditionLogDocument(reservationId, stage);

  return onSnapshot(
    logRef,
    (snapshot) => {
      if (!snapshot.exists()) {
        onData(null);
        return;
      }

      onData(snapshot.data() as ConditionLog);
    },
    (error) => {
      onError(error);
    },
  );
}
