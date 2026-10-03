import { auth, db } from "@/lib/firebase";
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
    type Unsubscribe,
} from "firebase/firestore";

type CreateConditionLogInput = {
  reservationId: string;
  listingId: string;
  stage: ConditionLogStage;
  condition: ConditionRating;
  notes: string;
  photos: ConditionLogPhoto[];
};

function conditionLogDocument(reservationId: string, stage: ConditionLogStage) {
  return doc(db, "reservations", reservationId, "conditionLogs", stage);
}

export async function createConditionLog(
  input: CreateConditionLogInput,
): Promise<void> {
  const user = auth.currentUser;

  if (!user) {
    throw new Error("You must be signed in to create a condition log.");
  }

  const logRef = conditionLogDocument(input.reservationId, input.stage);

  await setDoc(logRef, {
    reservationId: input.reservationId,
    listingId: input.listingId,
    stage: input.stage,
    createdByUid: user.uid,
    condition: input.condition,
    notes: input.notes.trim(),
    photos: input.photos,
    createdAt: serverTimestamp(),
  });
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
