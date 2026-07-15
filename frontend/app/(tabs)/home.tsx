import { StyleSheet, Text, View } from "react-native";

export default function HomeScreen() {
  return (
    <View style={styles.container}>
      <Text style={styles.title}>Welcome back 👋</Text>

      <Text style={styles.subtitle}>
        What would you like to borrow today?
      </Text>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>🔨 Browse Tools</Text>
        <Text style={styles.cardText}>
          Explore tools shared by your community.
        </Text>
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>➕ List a Tool</Text>
        <Text style={styles.cardText}>
          Share your own equipment with others.
        </Text>
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>📦 My Borrowed Items</Text>
        <Text style={styles.cardText}>
          Track current and past borrow requests.
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#000",
    padding: 24,
  },

  title: {
    color: "#89CFF0",
    fontSize: 30,
    fontWeight: "bold",
    marginTop: 40,
  },

  subtitle: {
    color: "#AAA",
    fontSize: 16,
    marginBottom: 30,
  },

  card: {
    backgroundColor: "#1A1A1A",
    borderRadius: 16,
    padding: 20,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: "#333",
  },

  cardTitle: {
    color: "#F6E27A",
    fontWeight: "bold",
    fontSize: 18,
    marginBottom: 8,
  },

  cardText: {
    color: "white",
    lineHeight: 22,
  },
});