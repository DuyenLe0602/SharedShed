import ListingCard from "@/components/listings/ListingCard";
import ProfileHeader from "@/components/profile/ProfileHeader";
import ProfileStats from "@/components/profile/ProfileStats";
import ProfileReviews from "@/components/reviews/ProfileReviews";
import { COLORS } from "@/constants/colors";
import { useReviews } from "@/hooks/useReviews";
import { useUserListings } from "@/hooks/useUserListings";
import { useUserProfile } from "@/hooks/useUserProfile";
import { auth } from "@/lib/firebase";
import Ionicons from "@expo/vector-icons/Ionicons";
import { router, type Href } from "expo-router";
import { onAuthStateChanged } from "firebase/auth";
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";

export default function UserProfileScreen({
  uid,
  onLogout,
}: {
  uid?: string;
  onLogout?: () => void;
}) {
  const { profile, loading, error, refresh, isCurrentUser } =
    useUserProfile(uid);
  const reviews = useReviews(profile?.uid);
  const activeListings = useUserListings(uid ?? profile?.uid);

  const [isAdmin, setIsAdmin] = useState(false);

  useEffect(() => {
    let active = true;

    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setIsAdmin(false);

      if (!user) return;

      try {
        const token = await user.getIdTokenResult(true);

        if (active && auth.currentUser?.uid === user.uid) {
          setIsAdmin(token.claims.admin === true);
        }
      } catch (error) {
        console.error("Could not check admin privileges:", error);
        if (active) setIsAdmin(false);
      }
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  if (loading && !profile)
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={COLORS.sharedBlue} />
        <Text style={styles.loading}>Loading profile…</Text>
      </View>
    );
  if (error && !profile)
    return <ErrorState message={error} onRetry={refresh} />;
  if (!profile)
    return (
      <ErrorState
        message="This profile could not be found."
        onRetry={refresh}
      />
    );

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl
          refreshing={loading}
          onRefresh={refresh}
          tintColor={COLORS.sharedBlue}
        />
      }
    >
      <View style={styles.topBar}>
        <View style={styles.topBarTitle}>
          {!isCurrentUser && (
            <Pressable
              onPress={() => router.back()}
              style={styles.backButton}
              accessibilityLabel="Back"
            >
              <Ionicons name="chevron-back" size={25} color={COLORS.white} />
            </Pressable>
          )}
          <Text style={styles.title}>
            {isCurrentUser ? "My Profile" : "Profile"}
          </Text>
        </View>
        {isCurrentUser && (
          <Pressable
            onPress={() => router.push("/profile/edit" as Href)}
            style={styles.iconButton}
            accessibilityLabel="Edit profile"
          >
            <Ionicons name="create-outline" size={23} color={COLORS.white} />
          </Pressable>
        )}
      </View>
      <ProfileHeader profile={profile} />
      <ProfileStats
        rating={reviews.averageRating}
        reviewCount={reviews.reviewCount}
        reviewsLoading={reviews.loading}
        reviewsError={reviews.error}
        activeListings={
          activeListings.loading || activeListings.error
            ? null
            : activeListings.listings.length
        }
      />
      <ProfileReviews
        reviews={reviews.reviews}
        loading={reviews.loading}
        error={reviews.error}
      />
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Listings</Text>
        {isCurrentUser && (
          <Pressable onPress={() => router.push("/profile/listings" as Href)}>
            <Text style={styles.retry}>Manage Listings</Text>
          </Pressable>
        )}
        {activeListings.loading ? (
          <ActivityIndicator
            color={COLORS.sharedBlue}
            accessibilityLabel="Loading listings"
          />
        ) : activeListings.error ? (
          <Text style={styles.error}>
            Could not load listings: {activeListings.error}
          </Text>
        ) : activeListings.listings.length ? (
          activeListings.listings.map((listing) => (
            <ListingCard
              key={listing.listingId}
              listing={listing}
              onPress={() =>
                router.push({
                  pathname: "/item/[id]",
                  params: { id: listing.listingId },
                })
              }
            />
          ))
        ) : (
          <View style={styles.empty}>
            <Ionicons
              name="construct-outline"
              size={30}
              color={COLORS.subtitle}
            />
            <Text style={styles.emptyTitle}>No active listings</Text>
            <Text style={styles.emptyText}>Shared tools will appear here.</Text>
          </View>
        )}
      </View>

      {/* Admin Dashboard — visible only to admins */}
      {isCurrentUser && isAdmin && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Administration</Text>

          <Pressable
            style={styles.adminButton}
            onPress={() => router.push("/admin" as Href)}
            accessibilityRole="button"
            accessibilityLabel="Open Admin Dashboard"
          >
            <Ionicons
              name="shield-checkmark-outline"
              size={24}
              color={COLORS.sharedBlue}
            />

            <View style={{ flex: 1 }}>
              <Text style={styles.adminTitle}>Admin Dashboard</Text>
              <Text style={styles.adminSubtitle}>
                Review and resolve disputes
              </Text>
            </View>

            <Ionicons
              name="chevron-forward"
              size={20}
              color={COLORS.subtitle}
            />
          </Pressable>
        </View>
      )}

      {/* Terms and Conditions — from main */}
      {isCurrentUser && (
        <Pressable
          accessibilityRole="link"
          onPress={() => router.push("/terms" as Href)}
        >
          <Text style={[styles.retry, { marginHorizontal: 24 }]}>
            Terms and Conditions
          </Text>
        </Pressable>
      )}

      {/* Log Out */}
      {isCurrentUser && onLogout && (
        <Pressable onPress={onLogout} style={styles.logout}>
          <Ionicons name="log-out-outline" size={20} color={COLORS.danger} />
          <Text style={styles.logoutText}>Log out</Text>
        </Pressable>
      )}
    </ScrollView>
  );
}

function ErrorState({
  message,
  onRetry,
}: {
  message: string;
  onRetry: () => Promise<void>;
}) {
  return (
    <View style={styles.center}>
      <Ionicons
        name="cloud-offline-outline"
        size={42}
        color={COLORS.subtitle}
      />
      <Text style={styles.error}>{message}</Text>
      <Pressable onPress={() => void onRetry()}>
        <Text style={styles.retry}>Try again</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.background },
  content: { paddingTop: 54, paddingBottom: 40 },
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 24,
    marginBottom: 24,
  },
  topBarTitle: { flexDirection: "row", alignItems: "center", gap: 8 },
  backButton: { marginLeft: -8, padding: 8 },
  title: { color: COLORS.white, fontSize: 28, fontWeight: "800" },
  iconButton: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: COLORS.mutedBackground,
    alignItems: "center",
    justifyContent: "center",
  },
  center: {
    flex: 1,
    backgroundColor: COLORS.background,
    alignItems: "center",
    justifyContent: "center",
    padding: 30,
  },
  loading: { color: COLORS.subtitle, marginTop: 12 },
  error: {
    color: COLORS.white,
    textAlign: "center",
    marginTop: 14,
    lineHeight: 21,
  },
  retry: { color: COLORS.sharedBlue, fontWeight: "700", marginTop: 14 },
  section: { marginHorizontal: 24, marginTop: 32 },
  sectionTitle: {
    color: COLORS.white,
    fontSize: 20,
    fontWeight: "800",
    marginBottom: 13,
  },
  empty: {
    alignItems: "center",
    backgroundColor: COLORS.cardBackground,
    padding: 28,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: COLORS.divider,
  },
  emptyTitle: {
    color: COLORS.white,
    fontWeight: "700",
    fontSize: 16,
    marginTop: 10,
  },
  emptyText: { color: COLORS.subtitle, fontSize: 13, marginTop: 4 },
  logout: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    marginHorizontal: 24,
    marginTop: 28,
    padding: 15,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.divider,
  },
  logoutText: { color: COLORS.danger, fontSize: 15, fontWeight: "700" },
  adminButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    backgroundColor: COLORS.cardBackground,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: COLORS.divider,
    padding: 16,
  },
  adminTitle: {
    color: COLORS.white,
    fontSize: 16,
    fontWeight: "800",
  },
  adminSubtitle: {
    color: COLORS.subtitle,
    fontSize: 13,
    marginTop: 4,
  },
});
