import { COLORS } from "@/constants/colors";
import type { ReactNode } from "react";
import { StyleSheet, TextInput, TextInputProps, View } from "react-native";

type Props = TextInputProps & { rightElement?: ReactNode; invalid?: boolean };

export default function CustomInput({ rightElement, invalid, style, ...props }: Props) {
  return (
    <View style={[styles.container, invalid && styles.invalid]}>
      <TextInput {...props} placeholderTextColor="#888" style={[styles.input, style]} />
      {rightElement && <View style={styles.right}>{rightElement}</View>}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flexDirection: "row", alignItems: "center", backgroundColor: COLORS.inputBackground, borderWidth: 1, borderColor: COLORS.inputBorder, borderRadius: 12, marginBottom: 16 },
  invalid: { borderColor: COLORS.danger },
  input: {
    flex: 1,
    padding: 16,
    color: COLORS.white,
    fontSize: 16,
  },
  right: { paddingRight: 15 },
});
