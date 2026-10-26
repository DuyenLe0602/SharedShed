import CustomButton from "@/components/CustomButton";
import OwnerListingActions from "@/components/listings/OwnerListingActions";
import AvailabilityCalendar from "@/components/listings/AvailabilityCalendar";
import ProfileAvatar from "@/components/profile/ProfileAvatar";
import ReviewSummary from "@/components/reviews/ReviewSummary";
import { COLORS } from "@/constants/colors";
import { listingCategoryLabel } from "@/constants/listings";
import { useProfileContext } from "@/context/ProfileContext";
import { useListing } from "@/hooks/useListing";
import { getOrCreateListingConversation } from "@/services/messaging-service";
import { requestListingDates } from "@/services/reservation-service";
import type { PickupMethod } from "@/types/reservation";
import { formatListingPosted } from "@/utils/format-listing-posted";
import Ionicons from "@expo/vector-icons/Ionicons";
import { Image } from "expo-image";
import {
  router,
  useLocalSearchParams,
  type Href,
} from "expo-router";
import { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";

export default function ItemDetailsScreen() {
  const { id } =
    useLocalSearchParams<{ id: string }>();

  const { user } =
    useProfileContext();

  const {
    listing,
    loading,
    error,
  } = useListing(id);

  const [dates, setDates] =
    useState<{
      startDate: string;
      endDate: string;
    } | null>(null);

  const [requesting, setRequesting] =
    useState(false);

  const [openingChat, setOpeningChat] =
    useState(false);

  const [
    selectedPickupMethod,
    setSelectedPickupMethod,
  ] = useState<PickupMethod>(
    "in_person",
  );

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator
          color={COLORS.sharedBlue}
          size="large"
        />
      </View>
    );
  }

  if (!listing || error || listing.status === "deleted") {
    return (
      <View style={styles.center}>
        <Text style={styles.error}>
          {listing?.status === "deleted" ? "This listing has been removed. Transaction history is preserved." : error ||
            "This listing could not be found."}
        </Text>

        <Pressable
          onPress={() =>
            router.back()
          }
        >
          <Text style={styles.backText}>
            Back to Browse
          </Text>
        </Pressable>
      </View>
    );
  }

  const ownListing =
    user?.uid ===
    listing.ownerUid;

  /*
   * Locker-only listings automatically
   * use Smart Locker pickup.
   *
   * Otherwise the borrower can choose.
   */
  const pickupMethod:
    PickupMethod =
    listing.lockerFit === "oversized" ? "in_person" : listing.lockerOnly
      ? "smart_locker"
      : selectedPickupMethod;

  const messageOwner =
    async () => {
      setOpeningChat(true);

      try {
        const conversationId =
          await getOrCreateListingConversation(
            listing,
          );

        router.push({
          pathname:
            "/conversation/[id]",

          params: {
            id: conversationId,
          },
        } as unknown as Href);
      } catch (cause) {
        Alert.alert(
          "Could not open chat",

          cause instanceof Error
            ? cause.message
            : "Please try again.",
        );
      } finally {
        setOpeningChat(false);
      }
    };

  const requestDates =
    async () => {
      if (!dates?.endDate) {
        return Alert.alert(
          "Choose your dates",
          "Select a start date and an end date.",
        );
      }

      setRequesting(true);

      try {
        await requestListingDates(
          listing.listingId,
          dates.startDate,
          dates.endDate,
          pickupMethod,
        );

        setDates(null);

        router.replace(
          "/request",
        );
      } catch (cause) {
        Alert.alert(
          "Dates unavailable",

          cause instanceof Error
            ? cause.message
            : "Choose another date range.",
        );
      } finally {
        setRequesting(false);
      }
    };

  const memberSince =
    listing.ownerMemberSince
      ?.toDate?.()
      .toLocaleDateString(
        undefined,
        {
          month: "long",
          year: "numeric",
        },
      ) ?? "Recently";

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={
        styles.content
      }
    >
      <Pressable
        onPress={() =>
          router.back()
        }
        style={styles.back}
      >
        <Ionicons
          name="arrow-back"
          size={20}
          color={
            COLORS.sharedBlue
          }
        />

        <Text
          style={styles.backText}
        >
          Browse
        </Text>
      </Pressable>

      <Image
        source={{
          uri:
            listing.imageUrls[0],
        }}
        style={styles.hero}
        contentFit="cover"
      />

      <View
        style={styles.details}
      >
        <Text
          style={styles.category}
        >
          {listingCategoryLabel(
            listing.category,
          )}
        </Text>

        <Text
          style={styles.posted}
        >
          {formatListingPosted(
            listing.createdAt,
          )}
        </Text>

        <View
          style={styles.titleRow}
        >
          <Text
            style={styles.title}
          >
            {listing.title}
          </Text>

          <Text
            style={styles.price}
          >
            $
            {listing.ratePerDay.toFixed(
              2,
            )}

            <Text
              style={
                styles.perDay
              }
            >
              {" "}
              / day
            </Text>
          </Text>
        </View>

        <InfoRow
          icon="shield-checkmark-outline"
          label="Condition"
          value={
            listing.condition
          }
        />

        <InfoRow
          icon="location-outline"
          label="Pickup"
          value={
            listing.lockerFit === "oversized" ? "In-person only" : listing.lockerOnly
              ? "Smart Locker Required"
              : "Borrower Choice"
          }
        />

        {listing.deposit !==
          null && (
          <InfoRow
            icon="wallet-outline"
            label="Deposit"
            value={`$${listing.deposit.toFixed(
              2,
            )}`}
          />
        )}

        <Section title="About this item">
          <Text
            style={
              styles.description
            }
          >
            {
              listing.description
            }
          </Text>
        </Section>

        <Section title="Shared by">
          <View
            style={styles.owner}
          >
            <ProfileAvatar
              photoURL={
                listing.ownerProfilePhoto
              }
              displayName={
                listing.ownerDisplayName
              }
              size={58}
            />

            <View
              style={
                styles.ownerCopy
              }
            >
              <Text
                style={
                  styles.ownerName
                }
              >
                {
                  listing.ownerDisplayName
                }
              </Text>

              <Text
                style={
                  styles.username
                }
              >
                @
                {
                  listing.ownerUsername
                }
              </Text>

              <Text
                style={
                  styles.ownerMeta
                }
              >
                Member since{" "}
                {memberSince}
              </Text>

              <ReviewSummary uid={listing.ownerUid} />
            </View>
          </View>
        </Section>

        {!ownListing && listing.status !== "available" && <Text style={styles.ownText}>This listing is currently unavailable for new requests. Existing reservations remain active.</Text>}
        {!ownListing && listing.status === "available" && (
          <>
            {!listing.lockerOnly && (
              <Section title="Pickup Method">
                {!listing.lockerFit && <Text style={styles.lockerNoticeText}>Smart Locker pickup is unavailable until the owner confirms the item’s size.</Text>}
                <PickupOption
                  title="In Person"
                  description="Meet the lender directly to pick up the item."
                  selected={
                    selectedPickupMethod ===
                    "in_person"
                  }
                  onPress={() =>
                    setSelectedPickupMethod(
                      "in_person",
                    )
                  }
                />

                {["standard", "large"].includes(listing.lockerFit ?? "") && (<PickupOption
                  title="Smart Locker"
                  description="Use a temporary passcode to pick up the item from a SharedShed locker."
                  selected={
                    selectedPickupMethod ===
                    "smart_locker"
                  }
                  onPress={() =>
                    setSelectedPickupMethod(
                      "smart_locker",
                    )
                  }
                />)}
              </Section>
            )}

            {listing.lockerOnly && (
              <View
                style={
                  styles.lockerNotice
                }
              >
                <Ionicons
                  name="lock-closed-outline"
                  size={20}
                  color={
                    COLORS.sharedBlue
                  }
                />

                <View
                  style={
                    styles.lockerNoticeCopy
                  }
                >
                  <Text
                    style={
                      styles.lockerNoticeTitle
                    }
                  >
                    Smart Locker
                    Required
                  </Text>

                  <Text
                    style={
                      styles.lockerNoticeText
                    }
                  >
                    The lender
                    requires this
                    item to be
                    exchanged using
                    a SharedShed
                    smart locker.
                  </Text>
                </View>
              </View>
            )}

            <Section title="Availability">
              <AvailabilityCalendar
                unavailableRanges={
                  listing.unavailableDateRanges ??
                  []
                }
                value={dates}
                onChange={
                  setDates
                }
              />

              {listing.lockerOnly && !listing.lockerFit && <Text style={styles.lockerNoticeText}>The owner must confirm this item’s size before new Smart Locker requests can be made.</Text>}
              <CustomButton
                title="Request Selected Dates"
                loading={
                  requesting
                }
                disabled={
                  !dates?.endDate || (pickupMethod === "smart_locker" && !["standard", "large"].includes(listing.lockerFit ?? ""))
                }
                onPress={() =>
                  void requestDates()
                }
              />
            </Section>

            <CustomButton
              title="Message Owner"
              loading={
                openingChat
              }
              onPress={() =>
                void messageOwner()
              }
            />
          </>
        )}

        {ownListing && <OwnerListingActions listing={listing} />}
      </View>
    </ScrollView>
  );
}

function PickupOption({
  title,
  description,
  selected,
  onPress,
}: {
  title: string;
  description: string;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={[
        styles.pickupOption,
        selected &&
          styles.pickupOptionSelected,
      ]}
    >
      <View
        style={[
          styles.radio,
          selected &&
            styles.radioSelected,
        ]}
      >
        {selected && (
          <View
            style={
              styles.radioDot
            }
          />
        )}
      </View>

      <View
        style={
          styles.pickupCopy
        }
      >
        <Text
          style={
            styles.pickupTitle
          }
        >
          {title}
        </Text>

        <Text
          style={
            styles.pickupDescription
          }
        >
          {description}
        </Text>
      </View>
    </Pressable>
  );
}

function InfoRow({
  icon,
  label,
  value,
}: {
  icon: React.ComponentProps<
    typeof Ionicons
  >["name"];
  label: string;
  value: string;
}) {
  return (
    <View
      style={styles.infoRow}
    >
      <Ionicons
        name={icon}
        size={20}
        color={
          COLORS.sharedBlue
        }
      />

      <View>
        <Text
          style={
            styles.infoLabel
          }
        >
          {label}
        </Text>

        <Text
          style={
            styles.infoValue
          }
        >
          {value}
        </Text>
      </View>
    </View>
  );
}

function Section({
  title,
  children,
}: {
  title: string;
  children:
    React.ReactNode;
}) {
  return (
    <View
      style={styles.section}
    >
      <Text
        style={
          styles.sectionTitle
        }
      >
        {title}
      </Text>

      {children}
    </View>
  );
}

const styles =
  StyleSheet.create({
    screen: {
      flex: 1,
      backgroundColor:
        COLORS.background,
    },

    content: {
      paddingTop: 54,
      paddingBottom: 45,
    },

    center: {
      flex: 1,
      backgroundColor:
        COLORS.background,
      alignItems: "center",
      justifyContent:
        "center",
      padding: 24,
    },

    error: {
      color: COLORS.white,
      textAlign: "center",
    },

    back: {
      flexDirection: "row",
      alignItems: "center",
      gap: 7,
      marginHorizontal: 24,
      marginBottom: 18,
    },

    backText: {
      color:
        COLORS.sharedBlue,
      fontWeight: "700",
      marginTop: 14,
    },

    hero: {
      width: "100%",
      height: 310,
      backgroundColor:
        COLORS.mutedBackground,
    },

    details: {
      padding: 24,
    },

    category: {
      color:
        COLORS.sharedBlue,
      fontSize: 13,
      fontWeight: "800",
      textTransform:
        "uppercase",
    },

    posted: {
      color: COLORS.subtitle,
      fontSize: 12,
      marginTop: 5,
    },

    titleRow: {
      flexDirection: "row",
      alignItems:
        "flex-start",
      gap: 15,
      marginTop: 8,
      marginBottom: 22,
    },

    title: {
      flex: 1,
      color: COLORS.white,
      fontSize: 27,
      fontWeight: "800",
    },

    price: {
      color:
        COLORS.shedYellow,
      fontSize: 20,
      fontWeight: "800",
    },

    perDay: {
      color: COLORS.subtitle,
      fontSize: 12,
      fontWeight: "500",
    },

    infoRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 11,
      marginBottom: 15,
    },

    infoLabel: {
      color: COLORS.subtitle,
      fontSize: 11,
      textTransform:
        "uppercase",
    },

    infoValue: {
      color: COLORS.white,
      fontSize: 15,
      marginTop: 2,
    },

    section: {
      borderTopWidth: 1,
      borderTopColor:
        COLORS.divider,
      paddingTop: 22,
      marginTop: 12,
      marginBottom: 20,
    },

    sectionTitle: {
      color: COLORS.white,
      fontSize: 19,
      fontWeight: "800",
      marginBottom: 14,
    },

    description: {
      color: COLORS.white,
      fontSize: 15,
      lineHeight: 23,
    },

    owner: {
      flexDirection: "row",
      alignItems: "center",
    },

    ownerCopy: {
      marginLeft: 13,
    },

    ownerName: {
      color: COLORS.white,
      fontSize: 16,
      fontWeight: "800",
    },

    username: {
      color:
        COLORS.sharedBlue,
      fontSize: 13,
      marginTop: 2,
    },

    ownerMeta: {
      color: COLORS.subtitle,
      fontSize: 12,
      marginTop: 4,
    },

    pickupOption: {
      flexDirection: "row",
      alignItems: "center",
      padding: 16,
      borderWidth: 1,
      borderColor:
        COLORS.divider,
      borderRadius: 12,
      marginBottom: 12,
      backgroundColor:
        COLORS.cardBackground,
    },

    pickupOptionSelected: {
      borderColor:
        COLORS.sharedBlue,
    },

    radio: {
      width: 20,
      height: 20,
      borderWidth: 2,
      borderColor:
        COLORS.subtitle,
      borderRadius: 10,
      justifyContent:
        "center",
      alignItems: "center",
      marginRight: 12,
    },

    radioSelected: {
      borderColor:
        COLORS.sharedBlue,
    },

    radioDot: {
      width: 10,
      height: 10,
      borderRadius: 5,
      backgroundColor:
        COLORS.sharedBlue,
    },

    pickupCopy: {
      flex: 1,
    },

    pickupTitle: {
      color: COLORS.white,
      fontSize: 15,
      fontWeight: "700",
    },

    pickupDescription: {
      color: COLORS.subtitle,
      fontSize: 12,
      lineHeight: 18,
      marginTop: 3,
    },

    lockerNotice: {
      flexDirection: "row",
      alignItems:
        "flex-start",
      gap: 12,
      padding: 15,
      borderRadius: 13,
      borderWidth: 1,
      borderColor:
        COLORS.sharedBlue,
      backgroundColor:
        COLORS.cardBackground,
      marginBottom: 10,
    },

    lockerNoticeCopy: {
      flex: 1,
    },

    lockerNoticeTitle: {
      color: COLORS.white,
      fontWeight: "800",
      fontSize: 15,
    },

    lockerNoticeText: {
      color: COLORS.subtitle,
      marginTop: 3,
      lineHeight: 18,
      fontSize: 12,
    },

    ownNotice: {
      padding: 15,
      borderRadius: 13,
      backgroundColor:
        COLORS.cardBackground,
      borderWidth: 1,
      borderColor:
        COLORS.divider,
    },

    ownText: {
      color: COLORS.subtitle,
      textAlign: "center",
      lineHeight: 19,
    },
  });
