import { COLORS } from "@/constants/colors";
import { StyleSheet, TextInput, TextInputProps } from "react-native";

export default function CustomInput(props: TextInputProps) {
  return (
    <TextInput
      {...props}
      placeholderTextColor="#888"
      style={styles.input}
    />
  );
}

const styles = StyleSheet.create({
  input: {
    backgroundColor: COLORS.inputBackground,
    borderWidth: 1,
    borderColor: COLORS.inputBorder,
    padding: 16,
    borderRadius: 12,
    marginBottom: 16,
    color: COLORS.white,
    fontSize: 16,
  },
});