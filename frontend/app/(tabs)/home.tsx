import CustomButton from "@/components/CustomButton";
import ListingCard from "@/components/listings/ListingCard";
import { COLORS } from "@/constants/colors";
import { LISTING_CATEGORIES, listingCategoryLabel } from "@/constants/listings";
import { useListings } from "@/hooks/useListings";
import {
  getCurrentCoordinates,
  type Coordinates,
} from "@/services/location-service";
import { subscribeToNotifications } from "@/services/notifications-service";
import type { AppNotification } from "@/types/notifications";
import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";

const categories = [
  { value: "all", label: "All" },
  ...LISTING_CATEGORIES,
] as const;

export default function HomeScreen() {
  const { listings, loading, error } = useListings();
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<string>("all");
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [userLocation, setUserLocation] = useState<Coordinates | null>(null);
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState<string | null>(null);

  async function handleUseLocation() {
    setLocating(true);
    setLocationError(null);

    try {
      setUserLocation(await getCurrentCoordinates());
    } catch (error) {
      setLocationError(
        error instanceof Error
          ? error.message
          : "Could not get your location. Please try again.",
      );
    } finally {
      setLocating(false);
    }
  }

  const unreadCount = notifications.filter(
    (notification) => !notification.read,
  ).length;

  useEffect(() => {
    const unsubscribe = subscribeToNotifications(
      (data) => {
        setNotifications(data);
      },
      (error) => {
        console.error("Notification subscription error:", error);
      },
    );

    return unsubscribe;
  }, []);

  const filtered = useMemo(() => {
    const search = searchQuery.trim().toLowerCase();
    return listings.filter(
      (listing) =>
        (selectedCategory === "all" || listing.category === selectedCategory) &&
        (!search ||
          listing.title.toLowerCase().includes(search) ||
          listingCategoryLabel(listing.category)
            .toLowerCase()
            .includes(search) ||
          listing.description.toLowerCase().includes(search)),
    );
  }, [listings, searchQuery, selectedCategory]);

  return (
    <View style={styles.container}>
      <FlatList
        data={filtered}
        keyExtractor={(item) => item.listingId}
        renderItem={({ item }) => (
          <ListingCard
            listing={item}
            onPress={() =>
              router.push({
                pathname: "/item/[id]",
                params: { id: item.listingId },
              })
            }
          />
        )}
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}
        ListHeaderComponent={
          <>
            <View style={styles.headerRow}>
              <Text style={styles.title}>Browse Items</Text>

              <Pressable
                onPress={() => router.push("/notifications")}
                style={styles.notificationButton}
              >
                <Ionicons
                  name="notifications-outline"
                  size={26}
                  color={COLORS.white}
                />

                {unreadCount > 0 && (
                  <View style={styles.notificationBadge}>
                    <Text style={styles.notificationBadgeText}>
                      {unreadCount > 9 ? "9+" : unreadCount}
                    </Text>
                  </View>
                )}
              </Pressable>
            </View>

            <Text style={styles.subtitle}>
              Find useful things shared by your community.
            </Text>

            <CustomButton
              title={userLocation ? "Update my location" : "Use my location"}
              onPress={() => void handleUseLocation()}
              loading={locating}
            />

            {userLocation && (
              <Text style={styles.subtitle}>Your location is ready.</Text>
            )}

            {locationError && (
              <Text style={styles.error}>{locationError}</Text>
            )}

            <View style={styles.search}>
              <Ionicons name="search" size={20} color={COLORS.subtitle} />

              <TextInput
                value={searchQuery}
                onChangeText={setSearchQuery}
                placeholder="Search items or categories"
                placeholderTextColor={COLORS.subtitle}
                style={styles.searchInput}
              />
            </View>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.chips}
            >
              {categories.map((category) => (
                <Pressable
                  key={category.value}
                  onPress={() => setSelectedCategory(category.value)}
                  style={[
                    styles.chip,
                    selectedCategory === category.value && styles.selectedChip,
                  ]}
                >
                  <Text
                    style={[
                      styles.chipText,
                      selectedCategory === category.value &&
                      styles.selectedChipText,
                    ]}
                  >
                    {category.label}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>

            <Text style={styles.count}>
              {filtered.length} {filtered.length === 1 ? "listing" : "listings"}
            </Text>

            {error && <Text style={styles.error}>{error}</Text>}
          </>
        }
        ListEmptyComponent={
          loading ? (
            <ActivityIndicator
              color={COLORS.sharedBlue}
              size="large"
              style={styles.loader}
            />
          ) : (
            <View style={styles.empty}>
              <Ionicons
                name="search-outline"
                size={34}
                color={COLORS.subtitle}
              />
              <Text style={styles.emptyTitle}>No listings found</Text>
              <Text style={styles.emptyText}>
                Try another search or be the first to share an item.
              </Text>
            </View>
          )
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background },
  listContent: { padding: 24, paddingTop: 62, paddingBottom: 40 },
  title: { color: COLORS.white, fontSize: 30, fontWeight: "800" },
  subtitle: { color: COLORS.subtitle, fontSize: 15, marginTop: 7 },
  search: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderColor: COLORS.inputBorder,
    backgroundColor: COLORS.inputBackground,
    borderRadius: 12,
    paddingHorizontal: 14,
    marginTop: 23,
  },
  searchInput: { flex: 1, color: COLORS.white, fontSize: 15, padding: 14 },
  chips: { gap: 9, paddingVertical: 17 },
  chip: {
    borderWidth: 1,
    borderColor: COLORS.inputBorder,
    borderRadius: 18,
    paddingHorizontal: 13,
    paddingVertical: 8,
  },
  selectedChip: {
    backgroundColor: COLORS.sharedBlue,
    borderColor: COLORS.sharedBlue,
  },
  chipText: { color: COLORS.subtitle, fontWeight: "600" },
  selectedChipText: { color: COLORS.buttonText },
  count: { color: COLORS.subtitle, fontSize: 13, marginBottom: 12 },
  error: { color: COLORS.danger, marginBottom: 12 },
  loader: { marginTop: 45 },
  empty: { alignItems: "center", paddingTop: 42 },
  emptyTitle: {
    color: COLORS.white,
    fontSize: 17,
    fontWeight: "700",
    marginTop: 12,
  },
  emptyText: {
    color: COLORS.subtitle,
    textAlign: "center",
    marginTop: 5,
    lineHeight: 20,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },

  notificationButton: {
    padding: 6,
    position: "relative",
  },

  notificationBadge: {
    position: "absolute",
    top: 0,
    right: 0,
    minWidth: 17,
    height: 17,
    borderRadius: 9,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: COLORS.danger,
    paddingHorizontal: 4,
  },

  notificationBadgeText: {
    color: COLORS.white,
    fontSize: 10,
    fontWeight: "700",
  },
});
