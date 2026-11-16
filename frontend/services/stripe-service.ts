import { db, functions } from "@/lib/firebase";
import { collection, limit, onSnapshot, orderBy, query, type Timestamp } from "firebase/firestore";
import { getFunctions, httpsCallable } from "firebase/functions";
import { Platform } from "react-native";
import * as WebBrowser from "expo-web-browser";

/** Stripe-hosted Checkout works in Expo Go without native Stripe SDKs. */
export async function payForReservation(reservationId: string) {
  const callable = httpsCallable<{ reservationId: string }, { state: "open" | "processing" | "paid"; url?: string }>(functions, "createStripeCheckout");
  const { data } = await callable({ reservationId });
  if (data.state === "processing" || data.state === "paid") return data.state;
  if (!data.url?.startsWith("https://checkout.stripe.com/")) throw new Error("Invalid Stripe checkout URL.");
  if (Platform.OS === "web") {
    // Navigate the same tab on web to avoid popup blockers after the Firebase request.
    window.location.assign(data.url);
  } else {
    await WebBrowser.openBrowserAsync(data.url);
    // Returning from the browser does not prove payment. Firestore webhook data does.
  }
  return "open" as const;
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

export type PaymentHistoryEntry = {
  id: string; type: string; currency: string; totalAmountCents: number;
  rentalAmountCents: number; depositAmountCents: number; createdAt?: Timestamp;
};
export function subscribeToPaymentHistory(reservationId: string, next: (entries: PaymentHistoryEntry[]) => void, error: () => void) {
  return onSnapshot(query(collection(db, "reservations", reservationId, "paymentHistory"), orderBy("createdAt", "desc"), limit(10)),
    snapshot => next(snapshot.docs.map(doc => ({ ...doc.data(), id: doc.id }) as PaymentHistoryEntry)), error);
}
export function subscribeToPaymentReceipt(reservationId: string, next: (url: string | null) => void, error: () => void) {
  return onSnapshot(query(collection(db, "reservations", reservationId, "paymentReceipts"), orderBy("createdAt", "desc"), limit(1)), snapshot => {
    const value = snapshot.docs[0]?.data().receiptUrl;
    try {
      const url = new URL(value);
      next(url.protocol === "https:" && ["pay.stripe.com", "payments.stripe.com"].includes(url.hostname) ? value : null);
    } catch { next(null); }
  }, error);
}
export function formatPaymentCents(value: unknown) {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? `$${(value / 100).toFixed(2)}` : "Not recorded";
}
