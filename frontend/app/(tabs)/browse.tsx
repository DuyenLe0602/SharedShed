import { COLORS } from "@/constants/colors";
import { CATALOG_CATEGORIES, CatalogCategory, CatalogItem, getCatalogItems } from "@/lib/catalog";
import Ionicons from "@expo/vector-icons/Ionicons";
import { Href, router } from "expo-router";
import { useMemo, useState } from "react";
import { FlatList, Image, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";

export default function BrowseScreen() {
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<CatalogCategory>("All");
  const items = useMemo(() => getCatalogItems(), []);
  const filteredItems = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      const matchesCategory = selectedCategory === "All" || item.category === selectedCategory;
      const matchesSearch = !query || item.title.toLowerCase().includes(query) || item.category.toLowerCase().includes(query);
      return matchesCategory && matchesSearch;
    });
  }, [items, searchQuery, selectedCategory]);

  const renderItem = ({ item }: { item: CatalogItem }) => (
    <Pressable accessibilityLabel={`View details for ${item.title}`} accessibilityRole="button" onPress={() => router.push({ pathname: "/item/[id]", params: { id: item.id } } as unknown as Href)} style={({ pressed }) => [styles.card, pressed && styles.cardPressed]}>
      <Image source={{ uri: item.imageUrl }} style={styles.itemImage} />
      <View style={styles.cardContent}>
        <View style={styles.cardHeader}>
          <Text numberOfLines={1} style={styles.itemTitle}>{item.title}</Text>
          <View style={[styles.availabilityBadge, item.availability === "Available" ? styles.availableBadge : styles.unavailableBadge]}>
            <Text style={[styles.availabilityText, item.availability === "Available" ? styles.availableText : styles.unavailableText]}>{item.availability}</Text>
          </View>
        </View>
        <Text style={styles.category}>{item.category}</Text>
        <Text style={styles.condition}>Condition: {item.condition}</Text>
      </View>
      <Ionicons name="chevron-forward" size={20} color={COLORS.subtitle} />
    </Pressable>
  );

  return <View style={styles.container}>
    <FlatList
      data={filteredItems}
      keyExtractor={(item) => item.id}
      renderItem={renderItem}
      contentContainerStyle={styles.listContent}
      showsVerticalScrollIndicator={false}
      ListHeaderComponent={<>
        <Text style={styles.title}>Browse Items</Text>
        <Text style={styles.subtitle}>Find useful things shared by your community.</Text>
        <View style={styles.searchContainer}>
          <Ionicons name="search" size={20} color={COLORS.subtitle} />
          <TextInput accessibilityLabel="Search items" autoCapitalize="none" autoCorrect={false} clearButtonMode="while-editing" onChangeText={setSearchQuery} placeholder="Search items or categories" placeholderTextColor={COLORS.subtitle} returnKeyType="search" style={styles.searchInput} value={searchQuery} />
        </View>
        <ScrollView contentContainerStyle={styles.chipList} horizontal showsHorizontalScrollIndicator={false}>
          {CATALOG_CATEGORIES.map((category) => {
            const isSelected = category === selectedCategory;
            return <Pressable accessibilityRole="button" accessibilityState={{ selected: isSelected }} key={category} onPress={() => setSelectedCategory(category)} style={[styles.chip, isSelected && styles.chipSelected]}>
              <Text style={[styles.chipText, isSelected && styles.chipTextSelected]}>{category}</Text>
            </Pressable>;
          })}
        </ScrollView>
        <Text style={styles.resultsText}>{filteredItems.length} {filteredItems.length === 1 ? "item" : "items"}</Text>
      </>}
      ListEmptyComponent={<Text style={styles.emptyText}>No shared items match your search.</Text>}
    />
  </View>;
}

const styles = StyleSheet.create({
  container: { backgroundColor: COLORS.background, flex: 1 },
  listContent: { padding: 24, paddingBottom: 32, paddingTop: 64 },
  title: { color: COLORS.white, fontSize: 30, fontWeight: "bold" },
  subtitle: { color: COLORS.subtitle, fontSize: 16, lineHeight: 22, marginTop: 8 },
  searchContainer: { alignItems: "center", backgroundColor: COLORS.inputBackground, borderColor: COLORS.inputBorder, borderRadius: 12, borderWidth: 1, flexDirection: "row", marginTop: 24, paddingHorizontal: 14 },
  searchInput: { color: COLORS.white, flex: 1, fontSize: 16, paddingHorizontal: 10, paddingVertical: 14 },
  chipList: { gap: 10, paddingVertical: 18 },
  chip: { borderColor: COLORS.inputBorder, borderRadius: 18, borderWidth: 1, paddingHorizontal: 14, paddingVertical: 8 },
  chipSelected: { backgroundColor: COLORS.sharedBlue, borderColor: COLORS.sharedBlue },
  chipText: { color: COLORS.subtitle, fontSize: 14, fontWeight: "600" },
  chipTextSelected: { color: COLORS.buttonText },
  resultsText: { color: COLORS.subtitle, fontSize: 14, marginBottom: 12 },
  card: { alignItems: "center", backgroundColor: COLORS.inputBackground, borderColor: COLORS.inputBorder, borderRadius: 16, borderWidth: 1, flexDirection: "row", marginBottom: 12, overflow: "hidden", paddingRight: 12 },
  cardPressed: { opacity: 0.78 },
  itemImage: { height: 100, width: 100 },
  cardContent: { flex: 1, paddingHorizontal: 14, paddingVertical: 12 },
  cardHeader: { alignItems: "flex-start", flexDirection: "row", gap: 8, justifyContent: "space-between" },
  itemTitle: { color: COLORS.white, flex: 1, fontSize: 16, fontWeight: "700" },
  category: { color: COLORS.sharedBlue, fontSize: 14, marginTop: 7 },
  condition: { color: COLORS.subtitle, fontSize: 13, marginTop: 5 },
  availabilityBadge: { borderRadius: 10, paddingHorizontal: 7, paddingVertical: 3 },
  availableBadge: { backgroundColor: "#183A25" },
  unavailableBadge: { backgroundColor: "#3A2020" },
  availabilityText: { fontSize: 10, fontWeight: "700" },
  availableText: { color: COLORS.success },
  unavailableText: { color: COLORS.danger },
  emptyText: { color: COLORS.subtitle, fontSize: 16, paddingTop: 32, textAlign: "center" },
});
