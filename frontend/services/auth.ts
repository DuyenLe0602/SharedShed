import { auth } from "@/lib/firebase";
import { isValidEmail } from "@/utils/auth-validation";
import { FirebaseError } from "firebase/app";
import { sendPasswordResetEmail } from "firebase/auth";

const authMessages: Record<string, string> = {
  "auth/email-already-in-use": "An account already exists for this email address.",
  "auth/invalid-email": "Enter a valid email address.",
  "auth/weak-password": "That password does not meet the security requirements.",
  "auth/wrong-password": "The password you entered is incorrect.",
  "auth/invalid-credential": "The email or password you entered is incorrect.",
  "auth/user-not-found": "No account was found for that email address.",
  "auth/too-many-requests": "Too many attempts. Please wait a moment and try again.",
  "auth/network-request-failed": "Check your internet connection and try again.",
  "auth/user-disabled": "This account has been disabled. Contact support for help.",
};

export function getAuthErrorMessage(error: unknown, fallback = "Unable to complete that request.") {
  if (error instanceof FirebaseError) return authMessages[error.code] ?? fallback;
  return error instanceof Error && error.message ? error.message : fallback;
}

export async function requestPasswordReset(email: string) {
  const normalizedEmail = email.trim().toLowerCase();
  if (!isValidEmail(normalizedEmail)) throw new Error("Enter a valid email address.");
  try {
    await sendPasswordResetEmail(auth, normalizedEmail);
  } catch (error) {
    // Older Firebase configurations may report account existence. Keep the same
    // confirmation for missing or disabled accounts; never look up the address.
    if (error instanceof FirebaseError
      && ["auth/user-not-found", "auth/user-disabled"].includes(error.code)) return;
    throw error;
  }
}

export function getPasswordResetErrorMessage(error: unknown) {
  if (error instanceof FirebaseError) {
    if (error.code === "auth/network-request-failed") return "Check your internet connection and try again.";
    if (error.code === "auth/too-many-requests") return "Too many requests. Please wait a few minutes before trying again.";
    if (error.code === "auth/invalid-email") return "Enter a valid email address.";
  }
  // Do not display raw Firebase messages or the sign-in account-error messages.
  return "Unable to request a reset email right now. Please try again later.";
}
