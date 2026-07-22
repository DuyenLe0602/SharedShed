import { COLORS } from "@/constants/colors";
import { getCatalogItemById } from "@/lib/catalog";
import Ionicons from "@expo/vector-icons/Ionicons";
import { router, useLocalSearchParams } from "expo-router";
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

export default function ItemDetailsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const item = getCatalogItemById(id);
  if (!item) return <View style={styles.notFoundContainer}><Text style={styles.notFoundTitle}>Item not found</Text><Pressable onPress={() => router.back()} style={styles.backButton}><Text style={styles.backButtonText}>Back to Browse</Text></Pressable></View>;
  const isAvailable = item.availability === "Available";
  return <ScrollView contentContainerStyle={styles.content} style={styles.container}>
    <Pressable accessibilityRole="button" onPress={() => router.back()} style={styles.backLink}><Ionicons color={COLORS.sharedBlue} name="arrow-back" size={20} /><Text style={styles.backLinkText}>Browse</Text></Pressable>
    <Image source={{ uri: item.imageUrl }} style={styles.image} />
    <View style={styles.details}>
      <Text style={styles.category}>{item.category}</Text><Text style={styles.title}>{item.title}</Text>
      <View style={[styles.statusBadge, isAvailable ? styles.availableBadge : styles.unavailableBadge]}><Text style={[styles.statusText, isAvailable ? styles.availableText : styles.unavailableText]}>{item.availability}</Text></View>
      <View style={styles.divider} /><Text style={styles.label}>Condition</Text><Text style={styles.value}>{item.condition}</Text><Text style={styles.label}>About this item</Text><Text style={styles.description}>{item.description}</Text>
    </View>
  </ScrollView>;
}

const styles = StyleSheet.create({
  container: { backgroundColor: COLORS.background, flex: 1 }, content: { paddingBottom: 40, paddingTop: 56 },
  backLink: { alignItems: "center", flexDirection: "row", gap: 8, marginBottom: 20, marginHorizontal: 24 }, backLinkText: { color: COLORS.sharedBlue, fontSize: 16, fontWeight: "600" },
  image: { height: 280, width: "100%" }, details: { padding: 24 }, category: { color: COLORS.sharedBlue, fontSize: 15, fontWeight: "700", textTransform: "uppercase" }, title: { color: COLORS.white, fontSize: 28, fontWeight: "bold", marginTop: 8 },
  statusBadge: { alignSelf: "flex-start", borderRadius: 12, marginTop: 16, paddingHorizontal: 10, paddingVertical: 5 }, availableBadge: { backgroundColor: "#183A25" }, unavailableBadge: { backgroundColor: "#3A2020" }, statusText: { fontSize: 13, fontWeight: "700" }, availableText: { color: COLORS.success }, unavailableText: { color: COLORS.danger },
  divider: { backgroundColor: COLORS.inputBorder, height: 1, marginVertical: 24 }, label: { color: COLORS.subtitle, fontSize: 14, fontWeight: "600", marginBottom: 6, textTransform: "uppercase" }, value: { color: COLORS.white, fontSize: 17, marginBottom: 24 }, description: { color: COLORS.white, fontSize: 16, lineHeight: 24 },
  notFoundContainer: { alignItems: "center", backgroundColor: COLORS.background, flex: 1, justifyContent: "center", padding: 24 }, notFoundTitle: { color: COLORS.white, fontSize: 24, fontWeight: "bold" }, backButton: { backgroundColor: COLORS.shedYellow, borderRadius: 12, marginTop: 20, paddingHorizontal: 18, paddingVertical: 12 }, backButtonText: { color: COLORS.buttonText, fontSize: 16, fontWeight: "700" },
});
