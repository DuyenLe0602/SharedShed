import { getFunctions, httpsCallable } from "firebase/functions";
import { Platform } from "react-native";
import * as WebBrowser from "expo-web-browser";

/** Stripe-hosted Checkout works in Expo Go without native Stripe SDKs. */
export async function payForReservation(reservationId: string) {
  const callable = httpsCallable<{ reservationId: string }, { url: string }>(getFunctions(), "createStripeCheckout");
  const { data } = await callable({ reservationId });
  if (!data.url?.startsWith("https://checkout.stripe.com/")) throw new Error("Invalid Stripe checkout URL.");
  if (Platform.OS === "web") {
    // Navigate the same tab on web to avoid popup blockers after the Firebase request.
    window.location.assign(data.url);
  } else {
    await WebBrowser.openBrowserAsync(data.url);
    // Returning from the browser does not prove payment. Firestore webhook data does.
  }
}

export async function reportReservationDamage(reservationId: string, reason: string) {
  const callable = httpsCallable<{ reservationId: string; reason: string }, { status: "disputed" }>(getFunctions(), "reportDepositIssue");
  await callable({ reservationId, reason });
}

export function describeDeposit(status?: string) {
  switch (status) {
    case "pending": return "Deposit awaiting payment";
    case "held": return "Deposit charged; refundable on return";
    case "disputed": return "Deposit pending SharedShed admin review";
    case "refunding": return "Deposit refund processing";
    case "refunded": return "Security deposit refunded";
    case "retained": return "Security deposit retained after review";
    default: return null;
  }
}
