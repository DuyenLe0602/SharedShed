import { COLORS } from "@/constants/colors";
import { useListing } from "@/hooks/useListing";
import { respondToReservation, updateReservationStatus } from "@/services/reservation-service";
import type { Reservation } from "@/types/reservation";
import { Image } from "expo-image";
import { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";

type IncomingReservationCardProps = {
  reservation: Reservation;
};


export default function IncomingReservationCard({
  reservation,
}: IncomingReservationCardProps) {
  const { listing, loading, error } = useListing(reservation.listingId);

  const [processing, setProcessing] = useState<"approved" | "declined" | null>(
    null,
  );

  const [lendingOut, setLendingOut] = useState(false);
  const [confirmingReturn, setConfirmingReturn] = useState(false);

  const handleResponse = async (
    decision: "approved" | "declined",
  ) => {
    const actionText =
      decision === "approved" ? "approve" : "decline";

    // Allows web to approve and deny requests for testing
    // Does not go through standard checks, for testing only
    if (Platform.OS === "web") {
      setProcessing(decision);

      try {
        await respondToReservation(
          reservation.reservationId,
          decision,
        );
      } catch (cause) {
        console.error(
          "Could not update request:",
          cause,
        );
      } finally {
        setProcessing(null);
      }

      return;
    }

    Alert.alert(
      `${decision === "approved" ? "Approve" : "Decline"} request`,
      `Are you sure you want to ${actionText} this reservation request?`,
      [
        {
          text: "Cancel",
          style: "cancel",
        },
        {
          text:
            decision === "approved"
              ? "Approve"
              : "Decline",
          style:
            decision === "declined"
              ? "destructive"
              : "default",
          onPress: async () => {
            setProcessing(decision);

            try {
              await respondToReservation(
                reservation.reservationId,
                decision,
              );

              Alert.alert(
                decision === "approved"
                  ? "Request approved"
                  : "Request declined",
                decision === "approved"
                  ? "The requested dates will remain unavailable."
                  : "The requested dates are available again.",
              );
            } catch (cause) {
              Alert.alert(
                "Could not update request",
                cause instanceof Error
                  ? cause.message
                  : "Please try again.",
              );
            } finally {
              setProcessing(null);
            }
          },
        },
      ],
    );
  };

  const handleLendOut = async () => {
    setLendingOut(true);

    try {
      await updateReservationStatus(
        reservation.reservationId,
        "checked_out",
      );
    } catch (cause) {
      const message =
        cause instanceof Error
          ? cause.message
          : "Please try again.";

      console.error("Could not lend out item:", cause);

      if (Platform.OS !== "web") {
        Alert.alert("Could not lend out item", message);
      }
    } finally {
      setLendingOut(false);
    }
  };

  const handleConfirmReturn = async () => {
    setConfirmingReturn(true);

    try {
      await updateReservationStatus(
        reservation.reservationId,
        "completed",
      );
    } catch (cause) {
      const message =
        cause instanceof Error
          ? cause.message
          : "Please try again.";

      console.error("Could not confirm return:", cause);

      if (Platform.OS !== "web") {
        Alert.alert("Could not confirm return", message);
      }
    } finally {
      setConfirmingReturn(false);
    }
  };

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

      {reservation.status === "pending" && (
        <View style={styles.actions}>
          <Pressable
            style={[
              styles.actionButton,
              styles.declineButton,
              processing !== null && styles.disabledButton,
            ]}
            disabled={processing !== null}
            onPress={() => void handleResponse("declined")}
          >
            {processing === "declined" ? (
              <ActivityIndicator size="small" color={COLORS.white} />
            ) : (
              <Text style={styles.declineText}>Decline</Text>
            )}
          </Pressable>

          <Pressable
            style={[
              styles.actionButton,
              styles.approveButton,
              processing !== null && styles.disabledButton,
            ]}
            disabled={processing !== null}
            onPress={() => void handleResponse("approved")}
          >
            {processing === "approved" ? (
              <ActivityIndicator size="small" color={COLORS.background} />
            ) : (
              <Text style={styles.approveText}>Approve</Text>
            )}
          </Pressable>
        </View>
      )}
      {reservation.status === "approved" && (
        <Pressable
          style={styles.lendOutButton}
          disabled={lendingOut}
          onPress={() => void handleLendOut()}
        >
          {lendingOut ? (
            <ActivityIndicator
              color={COLORS.buttonText}
              size="small"
            />
          ) : (
            <Text style={styles.lendOutButtonText}>
              Lend Out
            </Text>
          )}
        </Pressable>
      )}
      {reservation.status === "ready_to_return" && (
        <Pressable
          style={styles.confirmReturnButton}
          disabled={confirmingReturn}
          onPress={() => void handleConfirmReturn()}
        >
          {confirmingReturn ? (
            <ActivityIndicator
              color={COLORS.buttonText}
              size="small"
            />
          ) : (
            <Text style={styles.confirmReturnButtonText}>
              Confirm Return
            </Text>
          )}
        </Pressable>
      )}

    </View>
  );
}

function formatStatus(status: Reservation["status"]) {
  switch (status) {
    case "pending":
      return "Pending";

    case "approved":
      return "Approved";

    case "declined":
      return "Declined";

    case "checked_out":
      return "Checked Out";

    case "ready_to_return":
      return "Ready to Return";

    case "completed":
      return "Completed";

    case "cancelled":
      return "Cancelled";

    default:
      return status;
  }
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

  actions: {
    flexDirection: "row",
    gap: 12,
    marginTop: 20,
  },

  actionButton: {
    flex: 1,
    minHeight: 46,
    borderRadius: 11,
    justifyContent: "center",
    alignItems: "center",
  },

  declineButton: {
    borderWidth: 1,
    borderColor: COLORS.divider,
    backgroundColor: COLORS.mutedBackground,
  },

  approveButton: {
    backgroundColor: COLORS.shedYellow,
  },

  declineText: {
    color: COLORS.white,
    fontSize: 15,
    fontWeight: "800",
  },

  approveText: {
    color: COLORS.background,
    fontSize: 15,
    fontWeight: "800",
  },

  disabledButton: {
    opacity: 0.6,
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

  lendOutButton: {
    backgroundColor: COLORS.sharedBlue,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 12,
    marginTop: 14,
  },

  lendOutButtonText: {
    color: COLORS.buttonText,
    fontSize: 14,
    fontWeight: "800",
  },

  confirmReturnButton: {
    backgroundColor: COLORS.sharedBlue,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 12,
    marginTop: 14,
  },

  confirmReturnButtonText: {
    color: COLORS.buttonText,
    fontSize: 14,
    fontWeight: "800",
  },
});
