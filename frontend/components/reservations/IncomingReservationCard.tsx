import { COLORS } from "@/constants/colors";
import { useListing } from "@/hooks/useListing";
import { getActivePasscodeForPurpose } from "@/services/passcode-service";
import ReservationReview from "@/components/reviews/ReservationReview";
import ReviewSummary from "@/components/reviews/ReviewSummary";
import {
  confirmLenderDropoff,
  confirmLenderRetrieval,
  respondToReservation,
  updateReservationStatus,
} from "@/services/reservation-service";
import type { Passcode } from "@/types/passcode";
import type { Reservation } from "@/types/reservation";
import { Image } from "expo-image";
import { useEffect, useState } from "react";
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
  const { listing, loading, error } = useListing(
    reservation.listingId,
  );

  const [processing, setProcessing] = useState<
    "approved" | "declined" | null
  >(null);

  const [lendingOut, setLendingOut] = useState(false);

  const [confirmingDropoff, setConfirmingDropoff] =
    useState(false);

  const [confirmingRetrieval, setConfirmingRetrieval] =
    useState(false);

  const [lenderPasscode, setLenderPasscode] =
    useState<Passcode | null>(null);

  const [passcodeLoading, setPasscodeLoading] =
    useState(false);

  const [passcodeError, setPasscodeError] =
    useState<string | null>(null);

  const reservationUpdatedAt = reservation.updatedAt?.toMillis();

  /*
   * Load the lender's passcode for the
   * current Smart Locker stage.
   *
   * approved:
   * lender_dropoff
   *
   * ready_for_retrieval:
   * lender_retrieval
   */
  useEffect(() => {
    let active = true;

    async function loadLenderPasscode() {
      const needsDropoffCode =
        reservation.pickupMethod === "smart_locker" &&
        reservation.status === "approved";

      const needsRetrievalCode =
        reservation.pickupMethod === "smart_locker" &&
        reservation.status === "ready_for_retrieval";

      if (
        (!needsDropoffCode && !needsRetrievalCode) ||
        !reservation.lockerId
      ) {
        if (active) {
          setLenderPasscode(null);
          setPasscodeError(null);
          setPasscodeLoading(false);
        }

        return;
      }

      setPasscodeLoading(true);
      setPasscodeError(null);

      try {
        const purpose =
          reservation.status === "approved"
            ? "lender_dropoff"
            : "lender_retrieval";

        const passcode =
          await getActivePasscodeForPurpose(
            reservation.reservationId,
            purpose,
          );

        if (active) {
          setLenderPasscode(passcode);
        }
      } catch (cause) {
        console.error(
          "Could not load lender passcode:",
          cause,
        );

        if (active) {
          setLenderPasscode(null);

          setPasscodeError(
            cause instanceof Error
              ? cause.message
              : "Could not load locker passcode.",
          );
        }
      } finally {
        if (active) {
          setPasscodeLoading(false);
        }
      }
    }

    void loadLenderPasscode();

    return () => {
      active = false;
    };
  }, [
    reservation.reservationId,
    reservation.pickupMethod,
    reservation.status,
    reservation.lockerId,
    reservationUpdatedAt,
  ]);

  const handleResponse = async (
    decision: "approved" | "declined",
  ) => {
    const actionText =
      decision === "approved" ? "approve" : "decline";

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
      `${
        decision === "approved" ? "Approve" : "Decline"
      } request`,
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

  /*
   * Lender confirms the initial Smart Locker
   * drop-off.
   *
   * Backend:
   * - marks lender_dropoff code used
   * - creates borrower_pickup code when its pickup window is open
   * - changes status to ready_for_pickup
   */
  const handleConfirmDropoff = async () => {
    setConfirmingDropoff(true);

    try {
      await confirmLenderDropoff(
        reservation.reservationId,
      );

      setLenderPasscode(null);

      if (Platform.OS !== "web") {
        Alert.alert(
          "Drop-off confirmed",
          "The item is in the Smart Locker. The borrower can view pickup instructions in their reservation.",
        );
      }
    } catch (cause) {
      const message =
        cause instanceof Error
          ? cause.message
          : "Please try again.";

      console.error(
        "Could not confirm drop-off:",
        cause,
      );

      if (Platform.OS !== "web") {
        Alert.alert(
          "Could not confirm drop-off",
          message,
        );
      }
    } finally {
      setConfirmingDropoff(false);
    }
  };

  /*
   * Normal in-person lending flow.
   */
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

      console.error(
        "Could not lend out item:",
        cause,
      );

      if (Platform.OS !== "web") {
        Alert.alert(
          "Could not lend out item",
          message,
        );
      }
    } finally {
      setLendingOut(false);
    }
  };

  /*
   * Lender confirms they removed the returned
   * item from the Smart Locker.
   *
   * Backend:
   * - marks lender_retrieval code used
   * - releases the locker
   * - changes reservation to completed
   */
  const handleConfirmRetrieval = async () => {
    setConfirmingRetrieval(true);

    try {
      await confirmLenderRetrieval(
        reservation.reservationId,
      );

      setLenderPasscode(null);

      if (Platform.OS !== "web") {
        Alert.alert(
          "Item retrieved",
          "The reservation is now complete.",
        );
      }
    } catch (cause) {
      const message =
        cause instanceof Error
          ? cause.message
          : "Please try again.";

      console.error(
        "Could not confirm retrieval:",
        cause,
      );

      if (Platform.OS !== "web") {
        Alert.alert(
          "Could not confirm retrieval",
          message,
        );
      }
    } finally {
      setConfirmingRetrieval(false);
    }
  };

  if (loading) {
    return (
      <View style={styles.card}>
        <ActivityIndicator
          color={COLORS.sharedBlue}
          size="small"
        />
      </View>
    );
  }

  if (!listing || error) {
    return (
      <View style={styles.card}>
        <Text style={styles.error}>
          {error ||
            "This listing could not be loaded."}
        </Text>

        <Text style={styles.fallbackId}>
          Listing ID: {reservation.listingId}
        </Text>
      </View>
    );
  }

  const showInitialDropoff =
    reservation.pickupMethod === "smart_locker" &&
    reservation.status === "approved" &&
    Boolean(reservation.lockerId) &&
    lenderPasscode?.purpose === "lender_dropoff" &&
    lenderPasscode.lockerId === reservation.lockerId;

  const showFinalRetrieval =
    reservation.pickupMethod === "smart_locker" &&
    reservation.status === "ready_for_retrieval";

  return (
    <View style={styles.card}>
      <View style={styles.topRow}>
        <Image
          source={{
            uri: listing.imageUrls?.[0],
          }}
          style={styles.image}
          contentFit="cover"
        />

        <View style={styles.mainInfo}>
          <Text style={styles.title}>
            {listing.title}
          </Text>

          <Text style={styles.ownerLabel}>
            Incoming request
          </Text>

          <Text style={styles.status}>
            {formatStatus(reservation.status)}
          </Text>
        </View>
      </View>

      <View style={styles.divider} />

      <ReviewSummary uid={reservation.borrowerUid} label="Borrower" />

      <Text style={styles.label}>
        Requested dates
      </Text>

      <Text style={styles.value}>
        {reservation.startDate} –{" "}
        {reservation.endDate}
      </Text>

      <View style={styles.priceRow}>
        <View>
          <Text style={styles.label}>
            Daily rate
          </Text>

          <Text style={styles.value}>
            $
            {reservation.ratePerDaySnapshot.toFixed(
              2,
            )}
          </Text>
        </View>

        <View>
          <Text style={styles.label}>
            Deposit
          </Text>

          <Text style={styles.value}>
            {reservation.depositSnapshot === null
              ? "No deposit"
              : `$${reservation.depositSnapshot.toFixed(
                  2,
                )}`}
          </Text>
        </View>
      </View>

      {/* Initial lender Smart Locker drop-off */}
      {reservation.pickupMethod === "smart_locker" &&
        reservation.status === "approved" && !showInitialDropoff && (
          <Text style={styles.statusMessage}>
            {passcodeError ?? "Smart Locker assignment and drop-off passcode will be available 24 hours before the reservation."}
          </Text>
        )}
      {showInitialDropoff && (
        <>
          <View style={styles.lockerSection}>
            <Text style={styles.lockerSectionTitle}>
              Smart Locker Drop-Off
            </Text>

            <Text style={styles.label}>
              Assigned locker
            </Text>

            <Text style={styles.lockerValue}>
              {formatLockerId(
                reservation.lockerId,
              )}
            </Text>

            <View style={styles.passcodeDivider} />

            <Text style={styles.label}>
              Lender drop-off code
            </Text>

            <PasscodeDisplay
              passcode={lenderPasscode}
              loading={passcodeLoading}
              error={passcodeError}
              unavailableMessage="Drop-off passcode will be available 24 hours before the reservation."
            />
          </View>

          <Pressable
            style={[
              styles.confirmButton,
              (confirmingDropoff ||
                !lenderPasscode) &&
                styles.disabledButton,
            ]}
            disabled={
              confirmingDropoff ||
              !lenderPasscode
            }
            onPress={() =>
              void handleConfirmDropoff()
            }
          >
            {confirmingDropoff ? (
              <ActivityIndicator
                color={COLORS.buttonText}
                size="small"
              />
            ) : (
              <Text style={styles.confirmButtonText}>
                Confirm Drop-Off
              </Text>
            )}
          </Pressable>
        </>
      )}

      {/* Lender waits while borrower picks item up */}
      {reservation.pickupMethod === "smart_locker" &&
        reservation.status === "ready_for_pickup" && (
          <Text style={styles.statusMessage}>
            The item is in the Smart Locker. Waiting
            for the borrower to pick it up.
          </Text>
        )}

      {/* Lender waits while borrower has item */}
      {reservation.pickupMethod === "smart_locker" &&
        reservation.status === "checked_out" && (
          <Text style={styles.statusMessage}>
            The borrower currently has this item.
          </Text>
        )}

      {/* Borrower has started Smart Locker return */}
      {reservation.pickupMethod === "smart_locker" &&
        reservation.status === "ready_to_return" && (
          <Text style={styles.statusMessage}>
            The borrower is returning the item to a
            Smart Locker.
          </Text>
        )}

      {/* Final lender Smart Locker retrieval */}
      {showFinalRetrieval && (
        <>
          <View style={styles.lockerSection}>
            <Text style={styles.lockerSectionTitle}>
              Item Ready for Retrieval
            </Text>

            <Text style={styles.statusMessageInside}>
              The borrower returned your item. Use
              the code below to retrieve it.
            </Text>

            <Text style={styles.label}>
              Assigned locker
            </Text>

            <Text style={styles.lockerValue}>
              {formatLockerId(
                reservation.lockerId,
              )}
            </Text>

            <View style={styles.passcodeDivider} />

            <Text style={styles.label}>
              Lender retrieval code
            </Text>

            <PasscodeDisplay
              passcode={lenderPasscode}
              loading={passcodeLoading}
              error={passcodeError}
            />
          </View>

          <Pressable
            style={[
              styles.confirmButton,
              (confirmingRetrieval ||
                !lenderPasscode) &&
                styles.disabledButton,
            ]}
            disabled={
              confirmingRetrieval ||
              !lenderPasscode
            }
            onPress={() =>
              void handleConfirmRetrieval()
            }
          >
            {confirmingRetrieval ? (
              <ActivityIndicator
                color={COLORS.buttonText}
                size="small"
              />
            ) : (
              <Text style={styles.confirmButtonText}>
                Confirm Picked Up
              </Text>
            )}
          </Pressable>
        </>
      )}

      {reservation.status === "pending" && (
        <View style={styles.actions}>
          <Pressable
            style={[
              styles.actionButton,
              styles.declineButton,
              processing !== null &&
                styles.disabledButton,
            ]}
            disabled={processing !== null}
            onPress={() =>
              void handleResponse("declined")
            }
          >
            {processing === "declined" ? (
              <ActivityIndicator
                size="small"
                color={COLORS.white}
              />
            ) : (
              <Text style={styles.declineText}>
                Decline
              </Text>
            )}
          </Pressable>

          <Pressable
            style={[
              styles.actionButton,
              styles.approveButton,
              processing !== null &&
                styles.disabledButton,
            ]}
            disabled={processing !== null}
            onPress={() =>
              void handleResponse("approved")
            }
          >
            {processing === "approved" ? (
              <ActivityIndicator
                size="small"
                color={COLORS.background}
              />
            ) : (
              <Text style={styles.approveText}>
                Approve
              </Text>
            )}
          </Pressable>
        </View>
      )}

      {/* Normal in-person lending */}
      {reservation.status === "approved" &&
        reservation.pickupMethod ===
          "in_person" && (
          <Pressable
            style={styles.lendOutButton}
            disabled={lendingOut}
            onPress={() =>
              void handleLendOut()
            }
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

      {/* Keep existing in-person return flow */}
      {reservation.pickupMethod === "in_person" &&
        reservation.status === "ready_to_return" && (
          <Pressable
            style={styles.confirmButton}
            onPress={() =>
              void updateReservationStatus(
                reservation.reservationId,
                "completed",
              )
            }
          >
            <Text style={styles.confirmButtonText}>
              Confirm Return
            </Text>
          </Pressable>
        )}

      {reservation.status === "completed" && (
        <Text style={styles.completedMessage}>
          Reservation completed.
        </Text>
      )}
      <ReservationReview reservation={reservation} role="lender" />
    </View>
  );
}

type PasscodeDisplayProps = {
  passcode: Passcode | null;
  loading: boolean;
  error: string | null;
  unavailableMessage?: string;
};

function PasscodeDisplay({
  passcode,
  loading,
  error,
  unavailableMessage = "Passcode is being prepared.",
}: PasscodeDisplayProps) {
  if (loading) {
    return (
      <ActivityIndicator
        color={COLORS.sharedBlue}
        size="small"
        style={styles.passcodeLoader}
      />
    );
  }

  if (error) {
    return (
      <Text style={styles.passcodeError}>
        {error}
      </Text>
    );
  }

  if (!passcode) {
    return (
      <Text style={styles.passcodeError}>
        {unavailableMessage}
      </Text>
    );
  }

  return (
    <>
      <Text style={styles.passcode}>
        {passcode.code}
      </Text>

      <Text style={styles.expiration}>
        Expires{" "}
        {formatExpiration(
          passcode.expiresAt.toDate(),
        )}
      </Text>
    </>
  );
}

function formatStatus(
  status: Reservation["status"],
) {
  switch (status) {
    case "pending":
      return "Pending";

    case "approved":
      return "Approved";

    case "ready_for_pickup":
      return "Ready for Pickup";

    case "declined":
      return "Declined";

    case "checked_out":
      return "Checked Out";

    case "ready_to_return":
      return "Ready to Return";

    case "ready_for_retrieval":
      return "Ready for Retrieval";

    case "completed":
      return "Completed";

    case "cancelled":
      return "Cancelled";

    default:
      return status;
  }
}

function formatLockerId(
  lockerId: string | null,
) {
  if (!lockerId) {
    return "Assigning locker...";
  }

  const match = lockerId.match(
    /^locker_(\d+)$/,
  );

  if (match) {
    return `Locker ${match[1]}`;
  }

  return lockerId;
}

function formatExpiration(date: Date) {
  return date.toLocaleString([], {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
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

  lockerSection: {
    backgroundColor: COLORS.inputBackground,
    borderColor: COLORS.divider,
    borderWidth: 1,
    borderRadius: 12,
    padding: 15,
    marginTop: 18,
  },

  lockerSectionTitle: {
    color: COLORS.sharedBlue,
    fontSize: 16,
    fontWeight: "800",
    marginBottom: 13,
  },

  lockerValue: {
    color: COLORS.white,
    fontSize: 18,
    fontWeight: "800",
    marginTop: 4,
  },

  passcodeDivider: {
    height: 1,
    backgroundColor: COLORS.divider,
    marginVertical: 14,
  },

  passcode: {
    color: COLORS.shedYellow,
    fontSize: 30,
    fontWeight: "900",
    letterSpacing: 5,
    marginTop: 6,
  },

  expiration: {
    color: COLORS.subtitle,
    fontSize: 12,
    marginTop: 7,
  },

  passcodeLoader: {
    alignSelf: "flex-start",
    marginTop: 10,
  },

  passcodeError: {
    color: COLORS.subtitle,
    fontSize: 13,
    marginTop: 7,
  },

  statusMessage: {
    color: COLORS.subtitle,
    fontSize: 14,
    lineHeight: 20,
    marginTop: 18,
  },

  statusMessageInside: {
    color: COLORS.subtitle,
    fontSize: 13,
    lineHeight: 19,
    marginBottom: 14,
  },

  completedMessage: {
    color: COLORS.success,
    fontSize: 14,
    fontWeight: "700",
    marginTop: 18,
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

  confirmButton: {
    backgroundColor: COLORS.sharedBlue,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 12,
    marginTop: 14,
  },

  confirmButtonText: {
    color: COLORS.buttonText,
    fontSize: 14,
    fontWeight: "800",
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
});
