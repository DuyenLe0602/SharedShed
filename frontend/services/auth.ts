import { auth } from "@/lib/firebase";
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
  await sendPasswordResetEmail(auth, email.trim().toLowerCase());
}
