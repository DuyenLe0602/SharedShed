import { COLORS } from "@/constants/colors";
import { useListing } from "@/hooks/useListing";
import type { Reservation } from "@/types/reservation";
import { Image } from "expo-image";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";

type IncomingReservationCardProps = {
  reservation: Reservation;
};

export default function IncomingReservationCard({
  reservation,
}: IncomingReservationCardProps) {
  const { listing, loading, error } = useListing(reservation.listingId);

  if (loading) {
    return (
      <View style={styles.card}>
        <ActivityIndicator color={COLORS.sharedBlue} size="small" />
      </View>
    );
  }

  if (!listing || error) {
    return (
      <View style={styles.card}>
        <Text style={styles.error}>
          {error || "This listing could not be loaded."}
        </Text>

        <Text style={styles.fallbackId}>
          Listing ID: {reservation.listingId}
        </Text>
      </View>
    );
  }

  return (
    <View style={styles.card}>
      <View style={styles.topRow}>
        <Image
          source={{ uri: listing.imageUrls?.[0] }}
          style={styles.image}
          contentFit="cover"
        />

        <View style={styles.mainInfo}>
          <Text style={styles.title}>{listing.title}</Text>

          <Text style={styles.ownerLabel}>Incoming request</Text>

          <Text style={styles.status}>{formatStatus(reservation.status)}</Text>
        </View>
      </View>

      <View style={styles.divider} />

      <Text style={styles.label}>Requested dates</Text>

      <Text style={styles.value}>
        {reservation.startDate} – {reservation.endDate}
      </Text>

      <View style={styles.priceRow}>
        <View>
          <Text style={styles.label}>Daily rate</Text>

          <Text style={styles.value}>
            ${reservation.ratePerDaySnapshot.toFixed(2)}
          </Text>
        </View>

        <View>
          <Text style={styles.label}>Deposit</Text>

          <Text style={styles.value}>
            {reservation.depositSnapshot === null
              ? "No deposit"
              : `$${reservation.depositSnapshot.toFixed(2)}`}
          </Text>
        </View>
      </View>
    </View>
  );
}

function formatStatus(status: Reservation["status"]) {
  return status.charAt(0).toUpperCase() + status.slice(1);
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: COLORS.cardBackground,
    borderColor: COLORS.divider,
    borderWidth: 1,
    borderRadius: 14,
    padding: 16,
    marginBottom: 14,
    minHeight: 120,
    justifyContent: "center",
  },

  topRow: {
    flexDirection: "row",
    alignItems: "center",
  },

  image: {
    width: 82,
    height: 82,
    borderRadius: 12,
    backgroundColor: COLORS.mutedBackground,
  },

  mainInfo: {
    flex: 1,
    marginLeft: 14,
  },

  title: {
    color: COLORS.white,
    fontSize: 18,
    fontWeight: "800",
  },

  ownerLabel: {
    color: COLORS.subtitle,
    fontSize: 13,
    marginTop: 5,
  },

  status: {
    color: COLORS.shedYellow,
    fontSize: 14,
    fontWeight: "800",
    marginTop: 6,
  },

  divider: {
    height: 1,
    backgroundColor: COLORS.divider,
    marginVertical: 15,
  },

  label: {
    color: COLORS.subtitle,
    fontSize: 11,
    fontWeight: "700",
    textTransform: "uppercase",
  },

  value: {
    color: COLORS.white,
    fontSize: 15,
    marginTop: 4,
  },

  priceRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 15,
  },

  error: {
    color: COLORS.white,
    textAlign: "center",
  },

  fallbackId: {
    color: COLORS.subtitle,
    fontSize: 11,
    textAlign: "center",
    marginTop: 8,
  },
});
