import { COLORS } from "@/constants/colors";
import { recoverSmartLockerAccess } from "@/services/reservation-service";
import type { Reservation } from "@/types/reservation";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

/** Recovery never claims a physical handoff; confirmations stay separate. */
export default function LockerRecoveryActions({ reservation, role, missingCode, onRecovered }: {
  reservation: Reservation; role: "lender" | "borrower"; missingCode: boolean; onRecovered?: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fitSaved, setFitSaved] = useState(false);
  if (reservation.pickupMethod !== "smart_locker") return null;
  const needsFit = role === "lender" && !fitSaved && !reservation.lockerFitSnapshot && !reservation.lockerFitConfirmed
    && ["approved", "checked_out"].includes(reservation.status);
  const canRecover = missingCode && (role === "borrower"
    ? ["ready_for_pickup", "ready_to_return"].includes(reservation.status)
    : reservation.status === "ready_for_retrieval" || (reservation.status === "cancelled" && reservation.lockerRecoveryState === "lender_retrieval_required"));
  if (!needsFit && !canRecover && !error) return null;
  const recover = async (fit?: "standard" | "large") => {
    setBusy(true); setError(null);
    try {
      await recoverSmartLockerAccess(reservation.reservationId, fit);
      if (fit) setFitSaved(true);
      onRecovered?.();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Locker recovery could not finish."); }
    finally { setBusy(false); }
  };
  return <View style={styles.container}>
    {needsFit && <>
      <Text style={styles.copy}>This older reservation has no recorded locker size. Confirm the item, including accessories, fits. This does not change the original listing or reservation terms.</Text>
      {(["standard", "large"] as const).map(fit => <Pressable key={fit} accessibilityRole="button" disabled={busy}
        onPress={() => void recover(fit)} style={styles.button}>
        <Text style={styles.label}>{busy ? "Saving…" : `Confirm ${fit} locker fit`}</Text>
      </Pressable>)}
    </>}
    {canRecover && <Pressable accessibilityRole="button" disabled={busy} style={styles.button} onPress={() => void recover()}>
      <Text style={styles.label}>{busy ? "Recovering…" : "Recover locker access"}</Text>
    </Pressable>}
    {error && <Text accessibilityRole="alert" style={styles.copy}>{error}</Text>}
  </View>;
}
const styles = StyleSheet.create({
  container: { gap: 8, marginTop: 12 },
  copy: { color: COLORS.subtitle, fontSize: 13, lineHeight: 19 },
  button: { backgroundColor: COLORS.shedYellow, borderRadius: 8, padding: 12 },
  label: { color: COLORS.buttonText, fontWeight: "700", textAlign: "center" },
});
