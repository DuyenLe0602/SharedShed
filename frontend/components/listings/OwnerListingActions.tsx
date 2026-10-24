import CustomButton from "@/components/CustomButton";
import { COLORS } from "@/constants/colors";
import { useProfileContext } from "@/context/ProfileContext";
import { listingRestrictionMessage, manageListing, type OwnerListingAction } from "@/services/listing-management";
import type { Listing } from "@/types/listing";
import { router, type Href } from "expo-router";
import { useState } from "react";
import { Modal, Pressable, StyleSheet, Text, View } from "react-native";

export default function OwnerListingActions({ listing }: { listing: Listing }) {
  const { user } = useProfileContext();
  const [busy, setBusy] = useState<OwnerListingAction | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<{ canDelete: boolean; reason?: string } | null>(null);
  if (user?.uid !== listing.ownerUid || listing.status === "deleted") return null;
  const perform = async (action: OwnerListingAction) => {
    setBusy(action); setError(null);
    try {
      const result = await manageListing(listing, action);
      if (action === "inspect") setConfirmation({ canDelete: Boolean(result.canDelete), reason: result.reason });
      else setConfirmation(null);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not update this listing. Please retry."); }
    finally { setBusy(null); }
  };
  return <View style={styles.actions}>
    <Text style={styles.status}>{listing.status === "available" ? "Available for new requests" : "Removed from availability"}</Text>
    <CustomButton title="Edit Listing" disabled={!!busy} onPress={() => router.push({ pathname: "/listing/[id]/edit", params: { id: listing.listingId } } as Href)} />
    <CustomButton title={listing.status === "available" ? "Remove from Availability" : "Make Available"}
      loading={busy === "pause" || busy === "make_available"} disabled={!!busy}
      onPress={() => void perform(listing.status === "available" ? "pause" : "make_available")} />
    <Text style={styles.help}>Changing availability preserves all existing requests and transactions.</Text>
    <Pressable disabled={!!busy} accessibilityRole="button" onPress={() => void perform("inspect")}><Text style={styles.danger}>{busy === "inspect" ? "Checking transactions…" : "Delete Listing"}</Text></Pressable>
    {error && <Text accessibilityRole="alert" style={styles.danger}>{error}</Text>}
    <Modal transparent visible={confirmation !== null} animationType="fade" onRequestClose={() => { if (!busy) setConfirmation(null); }}>
      <View style={styles.overlay}><View style={styles.dialog}>
        <Text style={styles.title}>{confirmation?.canDelete ? "Delete this listing?" : "Listing cannot be deleted yet"}</Text>
        <Text style={styles.help}>{confirmation?.canDelete
          ? "This permanently removes the listing from browsing. It cannot be made available again. Completed transaction history, reviews, and photos are kept."
          : listingRestrictionMessage(confirmation?.reason)}</Text>
        {confirmation?.canDelete ? <CustomButton title="Confirm Delete Listing" loading={busy === "delete"} disabled={!!busy} onPress={() => void perform("delete")} />
          : <><CustomButton title="Manage Reservations" disabled={!!busy} onPress={() => { setConfirmation(null); router.push("/request"); }} />
            {listing.status === "available" && <CustomButton title="Remove from Availability Instead" disabled={!!busy} onPress={() => void perform("pause")} />}</>}
        {error && <Text accessibilityRole="alert" style={styles.danger}>{error}</Text>}
        <CustomButton title="Keep Listing" disabled={!!busy} onPress={() => setConfirmation(null)} />
      </View></View>
    </Modal>
  </View>;
}

const styles = StyleSheet.create({
  actions: { gap: 8, padding: 16, backgroundColor: COLORS.cardBackground, borderRadius: 16, marginBottom: 20 },
  status: { color: COLORS.sharedBlue, fontWeight: "700" }, help: { color: COLORS.subtitle, lineHeight: 21 },
  danger: { color: COLORS.danger, paddingVertical: 10 }, title: { color: COLORS.white, fontSize: 20, fontWeight: "800" },
  overlay: { flex: 1, justifyContent: "center", backgroundColor: "rgba(0,0,0,0.75)", padding: 24 },
  dialog: { padding: 24, borderRadius: 18, gap: 12, backgroundColor: COLORS.cardBackground },
});
