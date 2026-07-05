import { COLORS } from "@/constants/colors";
import { StyleSheet, Text, View } from "react-native";

export default function BrowseScreen() {
  return (
    <View style={styles.container}>
      <Text style={styles.title}>Browse Tools</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
    justifyContent: "center",
    alignItems: "center",
  },

  title: {
    color: COLORS.white,
    fontSize: 30,
    fontWeight: "bold",
  },
});