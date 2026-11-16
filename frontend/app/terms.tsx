import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import CustomButton from "@/components/CustomButton";
import { COLORS } from "@/constants/colors";
import { CURRENT_TERMS_VERSION, TERMS_SECTIONS } from "@/constants/terms";
import { useProfileContext } from "@/context/ProfileContext";
import { useTerms } from "@/context/TermsContext";
import { acceptCurrentTerms, declineTerms } from "@/services/terms";

export default function TermsScreen() {
  const { user, profile } = useProfileContext();
  const access = useTerms();
  const [checked, setChecked] = useState(false), [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false), [error, setError] = useState("");
  const inFlight = useRef(false);
  const scope = `${user?.uid ?? "signed-out"}:${CURRENT_TERMS_VERSION}`;
  const [previous, setPrevious] = useState({ scope, accepted: access.accepted });
  if (previous.scope !== scope || (!access.loading && previous.accepted !== access.accepted)) {
    const reset = previous.scope !== scope || (previous.accepted && !access.accepted);
    setPrevious({ scope, accepted: access.accepted });
    if (reset) { setChecked(false); setSaved(false); setError(""); }
  }
  useEffect(() => {
    if (saved && access.accepted && !access.loading) {
      router.replace(profile?.onboardingCompleted ? "/(tabs)/home" : "/onboarding");
    }
  }, [saved, access.accepted, access.loading, profile?.onboardingCompleted]);
  const mustAccept = Boolean(user) && !access.accepted;
  const accept = async () => {
    if (!checked || inFlight.current || !mustAccept || access.loading || access.error) return;
    inFlight.current = true; setSaving(true); setError("");
    try { await acceptCurrentTerms(); setSaved(true); }
    catch { setError("Your acceptance could not be saved. You still need to accept before continuing. Check your connection and retry, or decline to return to login."); }
    finally { inFlight.current = false; setSaving(false); }
  };
  const decline = async () => {
    if (inFlight.current) return;
    inFlight.current = true; setSaving(true); setError("");
    try { await declineTerms(); setChecked(false); router.replace("/(auth)/login"); }
    catch { setError("Sign out could not finish. Please try again."); }
    finally { inFlight.current = false; setSaving(false); }
  };
  return <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
    <Text style={styles.brand}>SharedShed</Text>
    <Text style={styles.title}>Terms and Conditions</Text>
    <Text style={styles.version}>University prototype · Version {CURRENT_TERMS_VERSION}</Text>
    <Text style={styles.intro}>Please read the agreement before using SharedShed. Acceptance is required for new and existing accounts.</Text>
    {TERMS_SECTIONS.map(section => <View key={section.title} style={styles.section}>
      <Text style={styles.heading}>{section.title}</Text><Text style={styles.copy}>{section.text}</Text>
    </View>)}
    {user && access.loading ? <ActivityIndicator color={COLORS.sharedBlue} accessibilityLabel="Checking acceptance" /> : null}
    {access.error ? <View><Text style={styles.error} accessibilityRole="alert">{access.error}</Text>
      <Pressable accessibilityRole="button" onPress={access.retry}><Text style={styles.link}>Retry account check</Text></Pressable></View> : null}
    {mustAccept && !access.loading && !access.error ? <View style={styles.agreement}>
      <Pressable accessibilityRole="checkbox" accessibilityLabel="I agree to the SharedShed Terms and Conditions"
        aria-checked={checked} accessibilityState={{ checked, disabled: saving || saved }} disabled={saving || saved}
        onPress={() => setChecked(value => !value)} style={styles.checkRow}>
        <View style={[styles.box, checked && styles.checked]}><Text style={styles.tick}>{checked ? "✓" : ""}</Text></View>
        <Text style={styles.checkLabel}>I have read and agree to version {CURRENT_TERMS_VERSION} of the SharedShed Terms and Conditions.</Text>
      </Pressable>
      <CustomButton title="Continue" onPress={() => void accept()} disabled={!checked || saving || saved} loading={saving || saved} />
      <Pressable accessibilityRole="button" disabled={saving} onPress={() => void decline()} style={styles.back}><Text style={styles.decline}>Decline and return to login</Text></Pressable>
    </View> : null}
    {mustAccept && (access.loading || access.error) && <Pressable accessibilityRole="button" disabled={saving} onPress={() => void decline()} style={styles.back}><Text style={styles.decline}>Decline and return to login</Text></Pressable>}
    {access.accepted ? <Text style={styles.accepted}>You have accepted this version. No new acceptance is required.</Text> : null}
    {(!mustAccept || access.error) && <Pressable accessibilityRole="link" style={styles.back} onPress={() => {
      router.replace(!user ? "/(auth)/login" : profile?.onboardingCompleted ? "/(tabs)/profile" : "/onboarding");
    }}><Text style={styles.link}>{!user ? "Back to login" : "Back to SharedShed"}</Text></Pressable>}
    {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
  </ScrollView>;
}
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.background }, content: { padding: 24, paddingTop: 64, paddingBottom: 48 },
  brand: { color: COLORS.sharedBlue, fontSize: 18, fontWeight: "700" }, title: { color: COLORS.white, fontSize: 30, fontWeight: "800", marginTop: 10 },
  version: { color: COLORS.shedYellow, fontSize: 13, marginTop: 9 }, intro: { color: COLORS.subtitle, lineHeight: 23, marginVertical: 24 },
  section: { borderTopWidth: 1, borderTopColor: COLORS.divider, paddingVertical: 18 }, heading: { color: COLORS.white, fontSize: 18, fontWeight: "700", marginBottom: 10 },
  copy: { color: COLORS.subtitle, fontSize: 15, lineHeight: 24 }, agreement: { marginTop: 20, gap: 10 }, checkRow: { flexDirection: "row", alignItems: "flex-start", gap: 12, paddingVertical: 12 },
  box: { width: 26, height: 26, borderWidth: 2, borderColor: COLORS.sharedBlue, borderRadius: 5, alignItems: "center", justifyContent: "center" }, checked: { backgroundColor: COLORS.shedYellow, borderColor: COLORS.shedYellow },
  tick: { color: COLORS.buttonText, fontWeight: "800", fontSize: 18 }, checkLabel: { flex: 1, color: COLORS.white, fontSize: 15, lineHeight: 23 },
  back: { paddingVertical: 16, alignItems: "center" }, link: { color: COLORS.sharedBlue, fontWeight: "600", paddingVertical: 6 }, decline: { color: COLORS.subtitle },
  accepted: { color: COLORS.success, marginTop: 20, lineHeight: 22 }, error: { color: COLORS.danger, lineHeight: 22, marginVertical: 12 },
});
