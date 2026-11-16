import { auth, db } from "@/lib/firebase";
import { CURRENT_TERMS_VERSION } from "@/constants/terms";
import { hasAcceptedTerms } from "@/utils/terms";
import type { TermsAcceptance } from "@/types/terms";
import { doc, runTransaction, serverTimestamp } from "firebase/firestore";
import { signOut } from "firebase/auth";

export async function acceptCurrentTerms() {
  const user = auth.currentUser;
  if (!user) throw new Error("Please sign in to accept the terms.");
  await runTransaction(db, async tx => {
    const ref = doc(db, "termsAcceptances", user.uid), snapshot = await tx.get(ref);
    const prior = snapshot.exists() ? snapshot.data() as TermsAcceptance : null;
    if (hasAcceptedTerms(prior)) return; // Keep the original acceptance time.
    tx.set(ref, { acceptedTermsVersion: CURRENT_TERMS_VERSION, acceptedTermsAt: serverTimestamp() });
  });
}
export async function declineTerms() { await signOut(auth); }
