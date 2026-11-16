import { CURRENT_TERMS_VERSION } from "@/constants/terms";
import type { TermsAcceptance } from "@/types/terms";

export function hasAcceptedTerms(data: TermsAcceptance | null, version = CURRENT_TERMS_VERSION) {
  if (data?.acceptedTermsVersion !== version) return false;
  const timestamp = data.acceptedTermsAt;
  if (!timestamp || typeof timestamp.toMillis !== "function") return false;
  try { return Number.isFinite(timestamp.toMillis()); } catch { return false; }
}
export function termsDestination(signedIn: boolean, data: TermsAcceptance | null, onboarded: boolean) {
  if (!signedIn) return "/(auth)/login" as const;
  if (!hasAcceptedTerms(data)) return "/terms" as const;
  return onboarded ? "/(tabs)/home" as const : "/onboarding" as const;
}
export function termsErrorMessage(code: string | undefined, emulator: boolean) {
  if (code === "permission-denied") return emulator
    ? "Local Firebase denied the Terms check. Start this worktree’s emulators with the current rules, then retry."
    : "The current Firebase rules do not authorize this Terms check. Use the local emulators until the acceptance rules are approved and deployed.";
  if (code === "unauthenticated") return "Your sign-in session could not be verified. Return to login and sign in again.";
  return "Terms acceptance could not be verified. Check your connection and retry.";
}
