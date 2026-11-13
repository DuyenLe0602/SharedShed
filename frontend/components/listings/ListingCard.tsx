import ProfileAvatar from "@/components/profile/ProfileAvatar";
import ReviewSummary from "@/components/reviews/ReviewSummary";
import { COLORS } from "@/constants/colors";
import { listingCategoryLabel } from "@/constants/listings";
import type { Listing } from "@/types/listing";
import { formatListingPosted } from "@/utils/format-listing-posted";
import Ionicons from "@expo/vector-icons/Ionicons";
import { Image } from "expo-image";
import {
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";

export default function ListingCard({
  listing,
  onPress,
}: {
  listing: Listing;
  onPress: () => void;
}) {
  return (
    <View style={styles.card}>
      <Pressable
        onPress={onPress}
        style={({ pressed }) => pressed && styles.pressed}
        accessibilityRole="button"
        accessibilityLabel={`View ${listing.title}`}
      >
        <Image
          source={{ uri: listing.imageUrls[0] }}
          style={styles.image}
          contentFit="cover"
          transition={150}
        />

        <View style={[styles.body, styles.primaryBody]}>
          <View style={styles.top}>
            <Text
              style={styles.title}
              numberOfLines={1}
            >
              {listing.title}
            </Text>

            <Text style={styles.price}>
              ${listing.ratePerDay.toFixed(2)}
              <Text style={styles.perDay}>
                /day
              </Text>
            </Text>
          </View>

          <Text style={styles.condition}>
            {listing.condition} ·{" "}
            {listingCategoryLabel(
              listing.category,
            )}
          </Text>

          <Text style={styles.posted}>
            {formatListingPosted(
              listing.createdAt,
            )}
          </Text>

        </View>
      </Pressable>
      {/* Keep the profile/review action outside the listing button on web. */}
      <View style={[styles.body, styles.footer]}>
        <View style={styles.owner}>
          <ProfileAvatar
            photoURL={
              listing.ownerProfilePhoto
            }
            displayName={
              listing.ownerDisplayName
            }
            size={32}
          />

          <View style={styles.ownerCopy}>
            <Text style={styles.username}>
              @{listing.ownerUsername}
            </Text>

            <ReviewSummary uid={listing.ownerUid} />
          </View>
        </View>

        <View style={styles.pickup}>
          <Ionicons
            name={
              listing.lockerOnly
                ? "lock-closed-outline"
                : "location-outline"
            }
            size={15}
            color={COLORS.subtitle}
          />

          <Text style={styles.pickupText}>
            {listing.lockerOnly
              ? "Smart Locker Required"
              : "Pickup Method Chosen at Reservation"}
          </Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor:
      COLORS.cardBackground,
    borderWidth: 1,
    borderColor:
      COLORS.inputBorder,
    borderRadius: 18,
    overflow: "hidden",
    marginBottom: 16,
  },

  pressed: {
    opacity: 0.8,
  },

  image: {
    width: "100%",
    height: 190,
    backgroundColor:
      COLORS.mutedBackground,
  },

  body: {
    padding: 15,
  },

  primaryBody: {
    paddingBottom: 0,
  },

  footer: {
    paddingTop: 0,
  },

  top: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
  },

  title: {
    flex: 1,
    color: COLORS.white,
    fontSize: 18,
    fontWeight: "800",
  },

  price: {
    color: COLORS.shedYellow,
    fontSize: 17,
    fontWeight: "800",
  },

  perDay: {
    color: COLORS.subtitle,
    fontSize: 11,
    fontWeight: "500",
  },

  condition: {
    color: COLORS.sharedBlue,
    fontSize: 13,
    marginTop: 5,
  },

  posted: {
    color: COLORS.subtitle,
    fontSize: 12,
    marginTop: 5,
  },

  owner: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 14,
  },

  ownerCopy: {
    marginLeft: 9,
  },

  username: {
    color: COLORS.white,
    fontSize: 13,
    fontWeight: "700",
  },

  rating: {
    color: COLORS.subtitle,
    fontSize: 11,
    marginTop: 2,
  },

  pickup: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    marginTop: 12,
  },

  pickupText: {
    color: COLORS.subtitle,
    fontSize: 12,
  },
});
