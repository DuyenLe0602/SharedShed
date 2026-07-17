import { COLORS } from "@/constants/colors";
import { StyleSheet, Text } from "react-native";

export default function Logo() {
  return (
    <Text style={styles.title}>
      <Text style={styles.shared}>Shared</Text>
      <Text style={styles.shed}>Shed</Text>
    </Text>
  );
}

const styles = StyleSheet.create({
  title: {
    fontSize: 42,
    fontWeight: "bold",
    textAlign: "center",
    marginBottom: 8,
  },

  shared: {
    color: COLORS.sharedBlue,
  },

  shed: {
    color: COLORS.shedYellow,
  },
});