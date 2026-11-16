import { createContext, useCallback, useContext, useEffect, useMemo, useState, type PropsWithChildren } from "react";
import { doc, onSnapshot } from "firebase/firestore";
import { db, firebaseEnvironment } from "@/lib/firebase";
import { useProfileContext } from "@/context/ProfileContext";
import { hasAcceptedTerms, termsErrorMessage } from "@/utils/terms";
import type { TermsAcceptance } from "@/types/terms";

type Value = { data: TermsAcceptance | null; loading: boolean; error: string | null; accepted: boolean; retry: () => void };
const Context = createContext<Value | null>(null);
export function TermsProvider({ children }: PropsWithChildren) {
  const { user } = useProfileContext();
  const uid = user?.uid ?? null;
  const [generation, reconnect] = useState(0);
  const [state, setState] = useState<{ uid: string | null; data: TermsAcceptance | null; loading: boolean; error: string | null }>({ uid: null, data: null, loading: false, error: null });
  const [previousUid, setPreviousUid] = useState(uid);
  if (previousUid !== uid) {
    setPreviousUid(uid);
    setState({ uid, data: null, loading: Boolean(uid), error: null });
  }
  useEffect(() => {
    if (!uid) return;
    let live = true;
    const stop = onSnapshot(doc(db, "termsAcceptances", uid), { includeMetadataChanges: true }, snapshot => {
      if (!live) return;
      setState({ uid, data: snapshot.exists() ? snapshot.data() as TermsAcceptance : null,
        loading: snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites, error: null });
    }, cause => {
      if (!live) return;
      // Log the failure category, never UID, token, document contents or raw errors.
      console.warn("[Terms] Verification failed", { code: cause.code, mode: firebaseEnvironment.mode });
      setState({ uid, data: null, loading: false, error: termsErrorMessage(cause.code, firebaseEnvironment.mode === "emulator") });
    });
    return () => { live = false; stop(); };
  }, [uid, generation]);
  const current = uid && state.uid === uid ? state : { uid, data: null, loading: Boolean(uid), error: null };
  const retry = useCallback(() => { setState({ uid, data: null, loading: Boolean(uid), error: null }); reconnect(value => value + 1); }, [uid]);
  const value = useMemo(() => ({ data: current.data, loading: current.loading, error: current.error,
    accepted: hasAcceptedTerms(current.data), retry }), [current.data, current.loading, current.error, retry]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
export function useTerms() {
  const value = useContext(Context);
  if (!value) throw new Error("TermsProvider is required.");
  return value;
}
