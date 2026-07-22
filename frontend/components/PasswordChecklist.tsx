import Ionicons from "@expo/vector-icons/Ionicons";
import { StyleSheet, Text, View } from "react-native";
import { COLORS } from "@/constants/colors";
import { passwordRequirements } from "@/utils/auth-validation";

export default function PasswordChecklist({ password }: { password: string }) {
  return (
    <View style={styles.container}>
      {passwordRequirements.map((requirement) => {
        const met = requirement.test(password);
        return (
          <View key={requirement.key} style={styles.row}>
            <Ionicons name={met ? "checkmark-circle" : "ellipse-outline"} size={16} color={met ? COLORS.success : COLORS.subtitle} />
            <Text style={[styles.text, met && styles.met]}>{requirement.label}</Text>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { marginTop: -5, marginBottom: 16, paddingHorizontal: 3, gap: 6 },
  row: { flexDirection: "row", alignItems: "center", gap: 7 },
  text: { color: COLORS.subtitle, fontSize: 13 },
  met: { color: COLORS.success },
});
