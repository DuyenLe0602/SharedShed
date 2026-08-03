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
  const [publishError, setPublishError] = useState<string | null>(null);
  const publish = async (
    draft: ListingDraft,
    images: LocalListingImage[],
  ) => {
    console.log("[AddListing] Publish pressed", {
      hasProfile: Boolean(profile),
      publishing,
      imageCount: images.length,
    });

    if (!profile) {
      setPublishError(
        "Your profile must finish loading before you can create a listing.",
      );
      return;
    }

    if (publishing) return;

    setPublishError(null);
    setPublishing(true);

    let listingId: string;

    try {
      listingId = await createListing(draft, images, profile);
      console.log("[AddListing] Listing created", listingId);
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : "Please check your connection and try again.";

      console.error("[AddListing] Listing creation failed", error);
      setPublishError(message);

      if (Platform.OS !== "web") {
        Alert.alert("Could not publish listing", message);
      }

      return;
    } finally {
      setPublishing(false);
    }

    try {
      router.navigate("/browse");
    } catch (error) {
      console.error("[AddListing] Navigation failed", error);

      setPublishError(
        `Listing ${listingId} was created, but the Browse screen could not open.`,
      );
    }
  };

  if (!profile) return <View style={styles.center}><Text style={styles.error}>Your profile must finish loading before you can create a listing.</Text></View>;
  return <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === "ios" ? "padding" : undefined}>
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      <Text style={styles.title}>List an Item</Text>

      <Text style={styles.subtitle}>
        Share useful equipment with your community.
      </Text>

      {publishError && (
        <View style={styles.publishError}>
          <Text style={styles.publishErrorText}>{publishError}</Text>
        </View>
      )}

      <ListingForm publishing={publishing} onPublish={publish} />
    </ScrollView>
  </KeyboardAvoidingView>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.background }, content: { paddingHorizontal: 24, paddingTop: 58, paddingBottom: 50 }, title: { color: COLORS.white, fontSize: 30, fontWeight: "800" }, subtitle: { color: COLORS.subtitle, fontSize: 15, marginTop: 7, marginBottom: 26 }, center: { flex: 1, backgroundColor: COLORS.background, alignItems: "center", justifyContent: "center", padding: 24 }, error: { color: COLORS.white, textAlign: "center" },

  publishError: {
    backgroundColor: "#3A1F24",
    borderColor: "#8A3D49",
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    marginBottom: 16,
  },

  publishErrorText: {
    color: COLORS.white,
    fontSize: 13,
    lineHeight: 18,
  },
});
