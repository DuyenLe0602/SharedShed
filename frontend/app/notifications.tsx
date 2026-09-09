import { COLORS } from "@/constants/colors";
import { StyleSheet, Text, View } from "react-native";

export default function NotificationsScreen() {
  return (
    <View style={styles.container}>
      <Text style={styles.title}>Notifications</Text>
      <Text style={styles.subtitle}>Your notifications will appear here.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
    padding: 24,
    paddingTop: 62,
  },

  title: {
    color: COLORS.white,
    fontSize: 30,
    fontWeight: "800",
  },

  subtitle: {
    color: COLORS.subtitle,
    fontSize: 15,
    marginTop: 8,
  },
});
