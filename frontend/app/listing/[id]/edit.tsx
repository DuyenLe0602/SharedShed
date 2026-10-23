import CustomButton from "@/components/CustomButton";
import ListingForm from "@/components/listings/ListingForm";
import { COLORS } from "@/constants/colors";
import { useProfileContext } from "@/context/ProfileContext";
import { useListing } from "@/hooks/useListing";
import { saveListingEdit } from "@/services/listing-management";
import type { Listing } from "@/types/listing";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text } from "react-native";

export default function EditListingScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { listing, loading, error } = useListing(id);
  const { user, loading: authLoading } = useProfileContext();
  if (loading || authLoading) return <ActivityIndicator color={COLORS.sharedBlue} />;
  if (error || !listing || user?.uid !== listing.ownerUid || listing.status === "deleted") return <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
    <Text style={styles.error}>This listing is unavailable for editing.</Text><CustomButton title="Back" onPress={() => router.back()} />
  </ScrollView>;
  return <Editor key={listing.listingId} listing={listing} />;
}
function Editor({ listing }: { listing: Listing }) {
  // Keep the version that populated this form; a background update must not turn
  // stale form contents into an overwrite of another edit.
  const [original] = useState(listing);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === "ios" ? "padding" : undefined}>
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <CustomButton title="Back" disabled={saving} onPress={() => router.back()} />
      <Text style={styles.title}>Edit Listing</Text>
      {error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
      <ListingForm initialListing={original} publishing={saving} onPublish={async (draft, images, blockedDates = []) => {
        setSaving(true); setError(null);
        try { await saveListingEdit(original, draft, images, blockedDates); router.back(); }
        catch (cause) { setError(cause instanceof Error ? cause.message : "Could not save your listing. Please retry."); }
        finally { setSaving(false); }
      }} />
    </ScrollView>
  </KeyboardAvoidingView>;
}
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.background }, content: { padding: 24, paddingTop: 60, paddingBottom: 60, gap: 18 },
  title: { color: COLORS.white, fontSize: 26, fontWeight: "800" }, error: { color: COLORS.danger },
});
