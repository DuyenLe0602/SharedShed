import { firebaseEnvironment } from "@/lib/firebase";
import { checkFirebaseEmulators } from "@/lib/firebase-environment";
import { useEffect, useState, type PropsWithChildren } from "react";
import { Pressable, SafeAreaView, StyleSheet, Text, View } from "react-native";

export default function FirebaseEnvironmentGate({ children }: PropsWithChildren) {
  const [state, setState] = useState<"checking" | "ready" | "failed">("checking");
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (firebaseEnvironment.mode !== "emulator") return;
    let mounted = true, checking = false;
    const check = async () => {
      if (checking) return;
      checking = true;
      try { await checkFirebaseEmulators(firebaseEnvironment); if (mounted) setState("ready"); }
      catch (cause) { if (mounted) { setState("failed"); setError(cause instanceof Error ? cause.message : "Local Firebase is unavailable."); } }
      finally { checking = false; }
    };
    void check();
    const interval = setInterval(() => void check(), 15000);
    return () => { mounted = false; clearInterval(interval); };
  }, [retry]);
  if (firebaseEnvironment.mode === "production") return children;
  return <SafeAreaView style={styles.root}>
    <Text accessibilityRole="alert" style={styles.banner}>LOCAL EMULATORS · {firebaseEnvironment.projectId} · {firebaseEnvironment.host}</Text>
    {state === "ready" ? children : <View style={styles.message}>
      <Text style={styles.text}>{state === "checking" ? "Checking local Firebase services…" : error}</Text>
      <Text style={styles.text}>Production fallback is disabled. Start all four emulators before continuing.</Text>
      {state === "failed" && <Pressable accessibilityRole="button" onPress={() => { setState("checking"); setRetry(value => value + 1); }}><Text style={styles.retry}>Retry connection</Text></Pressable>}
    </View>}
  </SafeAreaView>;
}
const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#102329" },
  banner: { backgroundColor: "#ffdf71", color: "#102329", textAlign: "center", padding: 8, fontSize: 12, fontWeight: "700" },
  message: { flex: 1, justifyContent: "center", padding: 24, gap: 14 },
  text: { color: "white", fontSize: 16 }, retry: { color: "#ffdf71", paddingVertical: 12, fontWeight: "700" },
});
