/** Deliberately small sandbox-only admin form; no full admin dashboard. */
import { auth } from "@/lib/firebase";
import { COLORS } from "@/constants/colors";
import { getFunctions, httpsCallable } from "firebase/functions";
import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";

export default function DepositAdminScreen() {
  const [allowed, setAllowed] = useState(false);
  const [checking, setChecking] = useState(true);
  const [id, setId] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  useEffect(() => {
    let mounted = true;
    auth.currentUser?.getIdTokenResult(true).then(token => {
      if (mounted) setAllowed(token.claims.admin === true);
    }).catch(() => {}).finally(() => { if (mounted) setChecking(false); });
    if (!auth.currentUser) setChecking(false);
    return () => { mounted = false; };
  }, []);
  const resolve = async (decision: "refund" | "retain") => {
    if (!id.trim() || busy) return;
    setBusy(true);
    setMessage("");
    try {
      const action = httpsCallable<{ reservationId: string; decision: "refund" | "retain" }, { status: string }>(getFunctions(), "adminResolveDeposit");
      const result = await action({ reservationId: id.trim(), decision });
      setMessage(`Deposit status: ${result.data.status}`);
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : "Could not resolve deposit.");
    } finally { setBusy(false); }
  };
  return <ScrollView contentContainerStyle={styles.container}>
    <Text style={styles.title}>Sandbox deposit resolution</Text>
    {checking ? <ActivityIndicator color={COLORS.sharedBlue} /> : !allowed ?
      <Text style={styles.text}>This screen requires an admin custom claim.</Text> :
      <View style={styles.form}>
        <Text style={styles.text}>Find a disputed reservation in Firebase Console, then enter its reservation ID. Decisions are final for the demo.</Text>
        <TextInput style={styles.input} placeholder="Reservation ID" placeholderTextColor={COLORS.subtitle} value={id} onChangeText={setId} autoCapitalize="none" />
        <Pressable disabled={busy || !id.trim()} style={styles.button} onPress={() => void resolve("refund")}>
          <Text style={styles.buttonText}>Refund full deposit</Text>
        </Pressable>
        <Pressable disabled={busy || !id.trim()} style={styles.button} onPress={() => void resolve("retain")}>
          <Text style={styles.buttonText}>Retain full deposit</Text>
        </Pressable>
        {busy && <ActivityIndicator color={COLORS.sharedBlue} />}
        {!!message && <Text style={styles.text}>{message}</Text>}
      </View>}
  </ScrollView>;
}
const styles = StyleSheet.create({
  container: { flexGrow: 1, backgroundColor: COLORS.background, padding: 22, gap: 18 },
  title: { color: COLORS.white, fontSize: 22, fontWeight: "bold" },
  form: { gap: 16 }, text: { color: COLORS.white },
  input: { color: COLORS.white, borderColor: COLORS.inputBorder, borderWidth: 1, borderRadius: 8, padding: 14 },
  button: { backgroundColor: COLORS.sharedBlue, padding: 14, borderRadius: 8, alignItems: "center" },
  buttonText: { color: COLORS.buttonText, fontWeight: "bold" },
});
