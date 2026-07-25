import { COLORS } from "@/constants/colors";
import { useUsernameAvailability } from "@/hooks/useUsernameAvailability";
import type { EditableProfile } from "@/types/user-profile";
import { isValidDisplayName, normalizeUsername } from "@/utils/auth-validation";
import { useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from "react-native";

type Props = { initialValues: EditableProfile; currentUsername: string | null; saving: boolean; submitTitle?: string; onSubmit: (values: EditableProfile) => Promise<void> };

export default function EditProfileForm({ initialValues, currentUsername, saving, submitTitle = "Save changes", onSubmit }: Props) {
  const [values, setValues] = useState(initialValues);
  const set = (field: keyof EditableProfile, value: string) => setValues((current) => ({ ...current, [field]: value }));
  const usernameCheck = useUsernameAvailability(values.username ?? "", currentUsername);
  const valid = isValidDisplayName(values.displayName) && usernameCheck.available;
  const usernameHint = usernameCheck.validationError ?? (
    usernameCheck.status === "checking" ? "Checking availability…" :
      usernameCheck.status === "available" ? "Username is available." :
        usernameCheck.status === "taken" ? "Username already taken." :
          usernameCheck.status === "error" ? "Could not check availability." : "Letters, numbers, periods, and underscores"
  );
  return (
    <View style={styles.form}>
      <Field label="Display name" value={values.displayName} onChangeText={(value) => set("displayName", value)} maxLength={50} autoCapitalize="words" />
      <Field label="Username" value={values.username ?? ""} onChangeText={(value) => set("username", normalizeUsername(value))} maxLength={20} autoCapitalize="none" autoCorrect={false} hint={usernameHint} hintColor={usernameCheck.status === "available" ? COLORS.success : usernameCheck.status === "taken" || usernameCheck.validationError ? COLORS.danger : undefined} />
      <Field label="Bio" value={values.bio} onChangeText={(value) => set("bio", value)} maxLength={300} multiline hint={`${values.bio.length}/300`} />
      <Field label="Location" value={values.location} onChangeText={(value) => set("location", value)} maxLength={80} autoCapitalize="words" placeholder="City, State" />
      <Pressable style={({ pressed }) => [styles.button, pressed && styles.pressed, (saving || !valid) && styles.disabled]} onPress={() => onSubmit({ ...values, username: usernameCheck.normalized })} disabled={saving || !valid}>
        {saving ? <ActivityIndicator color={COLORS.buttonText} /> : <Text style={styles.buttonText}>{submitTitle}</Text>}
      </Pressable>
    </View>
  );
}

function Field({ label, hint, hintColor, ...props }: React.ComponentProps<typeof TextInput> & { label: string; hint?: string; hintColor?: string }) {
  return <View style={styles.field}><Text style={styles.label}>{label}</Text><TextInput {...props} placeholderTextColor="#777" style={[styles.input, props.multiline && styles.multiline]} /><Text style={[styles.hint, hintColor ? { color: hintColor } : null]}>{hint || " "}</Text></View>;
}

const styles = StyleSheet.create({
  form: { paddingHorizontal: 24, paddingBottom: 36 }, field: { marginBottom: 8 },
  label: { color: COLORS.white, fontSize: 14, fontWeight: "700", marginBottom: 8 },
  input: { backgroundColor: COLORS.inputBackground, borderWidth: 1, borderColor: COLORS.inputBorder, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 13, color: COLORS.white, fontSize: 16 },
  multiline: { minHeight: 108, textAlignVertical: "top" }, hint: { color: COLORS.subtitle, fontSize: 12, marginTop: 5 },
  button: { backgroundColor: COLORS.shedYellow, padding: 16, borderRadius: 12, marginTop: 8, minHeight: 52, justifyContent: "center" },
  buttonText: { textAlign: "center", fontWeight: "800", fontSize: 16, color: COLORS.buttonText }, pressed: { opacity: 0.85 }, disabled: { opacity: 0.65 },
});
