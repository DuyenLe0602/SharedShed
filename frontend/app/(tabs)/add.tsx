import ListingForm from "@/components/listings/ListingForm";
import { COLORS } from "@/constants/colors";
import { useProfileContext } from "@/context/ProfileContext";
import { createListing } from "@/services/listing-service";
import type { ListingDraft, LocalListingImage } from "@/types/listing";
import { router } from "expo-router";
import { useState } from "react";
import { Alert, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from "react-native";

export default function AddListingScreen() {
  const { profile } = useProfileContext();
  const [publishing, setPublishing] = useState(false);
  const publish = async (draft: ListingDraft, images: LocalListingImage[]) => {
    if (!profile || publishing) return;
    setPublishing(true);
    try {
      await createListing(draft, images, profile);
      Alert.alert("Listing published", "Your item is now visible to the SharedShed community.", [{ text: "View Browse", onPress: () => router.replace("/(tabs)/browse") }]);
    } catch (error) {
      Alert.alert("Could not publish listing", error instanceof Error ? error.message : "Please check your connection and try again.");
    } finally {
      setPublishing(false);
    }
  };
  if (!profile) return <View style={styles.center}><Text style={styles.error}>Your profile must finish loading before you can create a listing.</Text></View>;
  return <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === "ios" ? "padding" : undefined}>
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      <Text style={styles.title}>List an Item</Text><Text style={styles.subtitle}>Share useful equipment with your community.</Text>
      <ListingForm publishing={publishing} onPublish={publish} />
    </ScrollView>
  </KeyboardAvoidingView>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.background }, content: { paddingHorizontal: 24, paddingTop: 58, paddingBottom: 50 }, title: { color: COLORS.white, fontSize: 30, fontWeight: "800" }, subtitle: { color: COLORS.subtitle, fontSize: 15, marginTop: 7, marginBottom: 26 }, center: { flex: 1, backgroundColor: COLORS.background, alignItems: "center", justifyContent: "center", padding: 24 }, error: { color: COLORS.white, textAlign: "center" },
});
