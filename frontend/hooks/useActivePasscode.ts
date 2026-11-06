import { subscribeToActivePasscodeForPurpose } from "@/services/passcode-service";
import type { Passcode, PasscodePurpose } from "@/types/passcode";
import { useMemo, useSyncExternalStore } from "react";

type PasscodeSnapshot = {
  passcode: Passcode | null;
  loading: boolean;
  error: string | null;
};

function createPasscodeStore(connection: {
  reservationId: string; purpose: PasscodePurpose | null; reconnectKey: number; expectedLockerId?: string | null;
}) {
  const { reservationId, purpose } = connection;
  let snapshot: PasscodeSnapshot = {
    passcode: null,
    loading: purpose !== null,
    error: null,
  };

  return {
    getSnapshot: () => snapshot,
    subscribe: (notify: () => void) => {
      if (!purpose) return () => {};

      const onError = () => {
        snapshot = {
          passcode: null,
          loading: false,
          error: "Could not load locker access. Check your connection and try again.",
        };
        notify();
      };

      try {
        return subscribeToActivePasscodeForPurpose(
          reservationId,
          purpose,
          (passcode) => {
            snapshot = { passcode, loading: false, error: null };
            notify();
          },
          onError,
          connection.expectedLockerId,
        );
      } catch {
        onError();
        return () => {};
      }
    },
  };
}

/** Subscribe for a stage's lifetime, including when its code is not created yet. */
export function useActivePasscode(
  reservationId: string,
  purpose: PasscodePurpose | null,
  reconnectKey = 0,
  expectedLockerId?: string | null,
) {
  const store = useMemo(
    () => createPasscodeStore({ reservationId, purpose, reconnectKey, expectedLockerId }),
    [reservationId, purpose, reconnectKey, expectedLockerId],
  );
  return useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
}
