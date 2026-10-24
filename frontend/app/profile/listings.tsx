import CustomButton from "@/components/CustomButton";
import ListingCard from "@/components/listings/ListingCard";
import OwnerListingActions from "@/components/listings/OwnerListingActions";
import { COLORS } from "@/constants/colors";
import { useProfileContext } from "@/context/ProfileContext";
import { subscribeToOwnerListings } from "@/services/listing-management";
import type { Listing } from "@/types/listing";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from "react-native";

export default function ManageListingsScreen() {
  const { user, loading: authLoading } = useProfileContext();
  const [state, setState] = useState<{ uid?: string; listings: Listing[]; error: string | null }>({ listings: [], error: null });
  const [connection, setConnection] = useState(0);
  useEffect(() => {
    if (!user) return;
    return subscribeToOwnerListings(user.uid,
      listings => setState({ uid: user.uid, listings, error: null }),
      () => setState({ uid: user.uid, listings: [], error: "Could not load your listings. Check your connection and retry." }));
  }, [user, connection]);
  const loading = authLoading || (!!user && state.uid !== user.uid);
  return <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
    <CustomButton title="Back to Profile" onPress={() => router.back()} />
    <Text style={styles.title}>Manage Listings</Text>
    {loading ? <ActivityIndicator color={COLORS.sharedBlue} /> : !user ? <Text style={styles.text}>Sign in to manage your listings.</Text>
      : state.error ? <><Text style={styles.error}>{state.error}</Text><CustomButton title="Retry" onPress={() => { setState({ listings: [], error: null }); setConnection(value => value + 1); }} /></>
      : state.listings.length ? state.listings.map(listing => <View key={listing.listingId}>
        <ListingCard listing={listing} onPress={() => router.push({ pathname: "/item/[id]", params: { id: listing.listingId } })} />
        <OwnerListingActions listing={listing} />
      </View>) : <Text style={styles.text}>You have no listings to manage.</Text>}
  </ScrollView>;
}
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.background }, content: { padding: 24, paddingTop: 60, paddingBottom: 60, gap: 16 },
  title: { color: COLORS.white, fontSize: 26, fontWeight: "800" }, text: { color: COLORS.subtitle }, error: { color: COLORS.danger },
});
