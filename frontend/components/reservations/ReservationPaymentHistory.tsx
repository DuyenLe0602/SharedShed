import { COLORS } from "@/constants/colors";
import { formatPaymentCents, subscribeToPaymentHistory, subscribeToPaymentReceipt, type PaymentHistoryEntry } from "@/services/stripe-service";
import { useEffect, useState } from "react";
import { Linking, Pressable, StyleSheet, Text, View } from "react-native";

const labels: Record<string, string> = {
  checkout_created: "Checkout prepared", legacy_checkout_reconciliation: "Previous Checkout being checked",
  checkout_open: "Awaiting payment", checkout_processing: "Stripe confirmation pending", checkout_expired: "Checkout expired; no payment confirmed",
  payment_paid: "Payment confirmed", payment_received_review_required: "Payment received; review required",
  payment_review_required: "Payment reconciliation required", payment_attempt_failed: "Payment attempt failed", payment_verification_failed: "Payment needs review",
};
export default function ReservationPaymentHistory({ reservationId, role }: { reservationId: string; role: "borrower" | "lender" }) {
  const [history, setHistory] = useState<{ id: string; rows: PaymentHistoryEntry[]; error?: boolean } | null>(null);
  const [receipt, setReceipt] = useState<{ id: string; url: string | null; error?: boolean } | null>(null);
  const [openError, setOpenError] = useState(false);
  useEffect(() => subscribeToPaymentHistory(reservationId, rows => setHistory({ id: reservationId, rows }),
    () => setHistory({ id: reservationId, rows: [], error: true })), [reservationId]);
  useEffect(() => role === "borrower" ? subscribeToPaymentReceipt(reservationId, url => setReceipt({ id: reservationId, url }),
    () => setReceipt({ id: reservationId, url: null, error: true })) : undefined, [reservationId, role]);
  const current = history?.id === reservationId ? history : null;
  const ownReceipt = receipt?.id === reservationId ? receipt : null;
  if (!current) return null;
  if (current.error) return <Text accessibilityRole="alert" style={styles.text}>Payment history could not be loaded. Please try again.</Text>;
  if (!current.rows.length) return null;
  return <View style={styles.container}>
    <Text style={styles.title}>Payment history (Stripe Sandbox)</Text>
    {current.rows.map(entry => <View key={entry.id}>
      <Text style={styles.text}>{labels[entry.type] ?? "Payment activity"} · {formatPaymentCents(entry.totalAmountCents)} USD</Text>
      <Text style={styles.text}>Rental {formatPaymentCents(entry.rentalAmountCents)} · Refundable deposit {formatPaymentCents(entry.depositAmountCents)}</Text>
    </View>)}
    {role === "borrower" && ownReceipt?.url && <Pressable accessibilityRole="link" onPress={() => {
      void Linking.openURL(ownReceipt.url!).catch(() => setOpenError(true));
    }}><Text style={styles.link}>View Stripe receipt</Text></Pressable>}
    {(ownReceipt?.error || openError) && <Text accessibilityRole="alert" style={styles.text}>Receipt details are temporarily unavailable.</Text>}
  </View>;
}
const styles = StyleSheet.create({
  container: { gap: 6, marginVertical: 10 }, title: { color: COLORS.white, fontWeight: "600" },
  text: { color: COLORS.subtitle, fontSize: 12 }, link: { color: COLORS.sharedBlue, paddingVertical: 8 },
});
