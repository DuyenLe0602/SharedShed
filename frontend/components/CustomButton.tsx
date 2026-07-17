import { COLORS } from "@/constants/colors";
import { Pressable, StyleSheet, Text } from "react-native";

type Props = {
  title: string;
  onPress: () => void;
};

export default function CustomButton({ title, onPress }: Props) {
  return (
    <Pressable style={styles.button} onPress={onPress}>
      <Text style={styles.text}>{title}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    backgroundColor: COLORS.shedYellow,
    padding: 16,
    borderRadius: 12,
    marginTop: 8,
  },

  text: {
    textAlign: "center",
    fontWeight: "bold",
    fontSize: 16,
    color: COLORS.buttonText,
  },
});