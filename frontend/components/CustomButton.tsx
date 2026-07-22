import { COLORS } from "@/constants/colors";
import { ActivityIndicator, Pressable, StyleSheet, Text } from "react-native";

type Props = {
  title: string;
  onPress: () => void;
  disabled?: boolean;
  loading?: boolean;
};

export default function CustomButton({ title, onPress, disabled, loading }: Props) {
  return (
    <Pressable style={({ pressed }) => [styles.button, (disabled || loading) && styles.disabled, pressed && !disabled && styles.pressed]} onPress={onPress} disabled={disabled || loading}>
      {loading ? <ActivityIndicator color={COLORS.buttonText} /> : <Text style={styles.text}>{title}</Text>}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    backgroundColor: COLORS.shedYellow,
    padding: 16,
    borderRadius: 12,
    marginTop: 8,
    minHeight: 52,
    justifyContent: "center",
  },
  disabled: { opacity: 0.45 },
  pressed: { opacity: 0.85 },

  text: {
    textAlign: "center",
    fontWeight: "bold",
    fontSize: 16,
    color: COLORS.buttonText,
  },
});
