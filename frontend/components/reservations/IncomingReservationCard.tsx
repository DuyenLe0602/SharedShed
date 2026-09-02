import { COLORS } from "@/constants/colors";
import { useListing } from "@/hooks/useListing";
import { getActivePasscodeForPurpose } from "@/services/passcode-service";
import {
  confirmLenderDropoff,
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

  const [confirmingReturn, setConfirmingReturn] =
    useState(false);

  const [lenderPasscode, setLenderPasscode] =
    useState<Passcode | null>(null);

  const [passcodeLoading, setPasscodeLoading] =
    useState(false);

  const [passcodeError, setPasscodeError] =
    useState<string | null>(null);

  useEffect(() => {
    let active = true;

    async function loadLenderPasscode() {
      if (
        reservation.pickupMethod !== "smart_locker" ||
        reservation.status !== "approved" ||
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
        const passcode =
          await getActivePasscodeForPurpose(
            reservation.reservationId,
            "lender_dropoff",
          );

        if (active) {
          setLenderPasscode(passcode);
        }
      } catch (cause) {
        console.error(
          "Could not load lender drop-off passcode:",
          cause,
        );

        if (active) {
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
   * Smart Locker lender drop-off.
   *
   * The Cloud Function:
   * - marks lender drop-off code as used
   * - generates borrower pickup code
   * - changes reservation to ready_for_pickup
   * - marks locker occupied
   */
  const handleConfirmDropoff = async () => {
    setConfirmingDropoff(true);

    try {
      await confirmLenderDropoff(
        reservation.reservationId,
      );

      if (Platform.OS !== "web") {
        Alert.alert(
          "Drop-off confirmed",
          "The item is ready for pickup. The borrower now has a new pickup passcode.",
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
   * In-person lending flow.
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

      console.error(
        "Could not confirm return:",
        cause,
      );

      if (Platform.OS !== "web") {
        Alert.alert(
          "Could not confirm return",
          message,
        );
      }
    } finally {
      setConfirmingReturn(false);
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

      {/* Smart Locker lender drop-off information */}
      {reservation.pickupMethod ===
        "smart_locker" &&
        reservation.status === "approved" && (
          <>
            <View style={styles.lockerSection}>
              <Text style={styles.lockerSectionTitle}>
                Smart Locker
              </Text>

              <Text style={styles.label}>
                Assigned locker
              </Text>

              <Text style={styles.lockerValue}>
                {formatLockerId(
                  reservation.lockerId,
                )}
              </Text>

              <View
                style={styles.passcodeDivider}
              />

              <Text style={styles.label}>
                Lender drop-off code
              </Text>

              {passcodeLoading ? (
                <ActivityIndicator
                  color={COLORS.sharedBlue}
                  size="small"
                  style={styles.passcodeLoader}
                />
              ) : passcodeError ? (
                <Text
                  style={styles.passcodeError}
                >
                  {passcodeError}
                </Text>
              ) : lenderPasscode ? (
                <>
                  <Text style={styles.passcode}>
                    {lenderPasscode.code}
                  </Text>

                  <Text
                    style={styles.expiration}
                  >
                    Expires{" "}
                    {formatExpiration(
                      lenderPasscode.expiresAt.toDate(),
                    )}
                  </Text>
                </>
              ) : (
                <Text
                  style={styles.passcodeError}
                >
                  Passcode is being prepared.
                </Text>
              )}
            </View>

            <Pressable
              style={[
                styles.confirmDropoffButton,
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
                <Text
                  style={
                    styles.confirmDropoffButtonText
                  }
                >
                  Confirm Drop-Off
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
              <Text
                style={
                  styles.lendOutButtonText
                }
              >
                Lend Out
              </Text>
            )}
          </Pressable>
        )}

      {reservation.status ===
        "ready_to_return" && (
        <Pressable
          style={styles.confirmReturnButton}
          disabled={confirmingReturn}
          onPress={() =>
            void handleConfirmReturn()
          }
        >
          {confirmingReturn ? (
            <ActivityIndicator
              color={COLORS.buttonText}
              size="small"
            />
          ) : (
            <Text
              style={
                styles.confirmReturnButtonText
              }
            >
              Confirm Return
            </Text>
          )}
        </Pressable>
      )}
    </View>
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

  confirmDropoffButton: {
    backgroundColor: COLORS.sharedBlue,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 12,
    marginTop: 14,
  },

  confirmDropoffButtonText: {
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