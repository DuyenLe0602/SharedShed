import ListingHistoryNotice from "@/components/reservations/ListingHistoryNotice";
import ReservationPaymentHistory from "@/components/reservations/ReservationPaymentHistory";
import ReservationReview from "@/components/reviews/ReservationReview";
import ReviewSummary from "@/components/reviews/ReviewSummary";
import { COLORS } from "@/constants/colors";
import { useActivePasscode } from "@/hooks/useActivePasscode";
import { useConditionLog } from "@/hooks/useConditionLogs";
import { useReservationDispute } from "@/hooks/useReservationDispute";
import { useReservationListing } from "@/hooks/useReservationListing";
import {
  confirmLenderDropoff,
  confirmLenderRetrieval,
  respondToReservation,
  retrySmartLockerSetup,
  updateReservationStatus,
} from "@/services/reservation-service";
import {
  describeDeposit,
  reportReservationDamage,
} from "@/services/stripe-service";
import type { Passcode } from "@/types/passcode";
import type { Reservation } from "@/types/reservation";
import { agreedDeposit, agreedRate } from "@/utils/reservation-pricing";
import { Image } from "expo-image";
import { router } from "expo-router";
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
import LockerRecoveryActions from "./LockerRecoveryActions";
type IncomingReservationCardProps = {
  reservation: Reservation;
};
export default function IncomingReservationCard({
  reservation,
}: IncomingReservationCardProps) {
  const { listing, loading, notice } = useReservationListing(reservation);
  const [processing, setProcessing] = useState<"approved" | "declined" | null>(
    null,
  );
  const [lendingOut, setLendingOut] = useState(false);
  const [reportingDamage, setReportingDamage] = useState(false);
  const [confirmingDropoff, setConfirmingDropoff] = useState(false);
  const [confirmingRetrieval, setConfirmingRetrieval] = useState(false);
  const [retryingSetup, setRetryingSetup] = useState(false);
  const [setupError, setSetupError] = useState<string | null>(null);
  const [setupConnection, setSetupConnection] = useState(0);
  const lenderPurpose =
    reservation.pickupMethod === "smart_locker"
      ? reservation.status === "approved"
        ? "lender_dropoff"
        : reservation.status === "ready_for_retrieval" ||
            (reservation.status === "cancelled" &&
              reservation.lockerRecoveryState === "lender_retrieval_required")
          ? "lender_retrieval"
          : null
      : null;
  const {
    passcode: lenderPasscode,
    loading: passcodeLoading,
    error: passcodeError,
  } = useActivePasscode(
    reservation.reservationId,
    lenderPurpose,
    setupConnection,
  );
  const setupBusy = retryingSetup || processing === "approved";
  const setupReady = Boolean(
    reservation.lockerId && lenderPasscode?.lockerId === reservation.lockerId,
  );
  const {
    hasDispute,
    loading: disputeLoading,
    error: disputeError,
  } = useReservationDispute(reservation.reservationId);
  const handleRetrySetup = async () => {
    setRetryingSetup(true);
    setSetupError(null);
    try {
      await retrySmartLockerSetup(reservation.reservationId);
      setSetupConnection((value) => value + 1);
    } catch (cause) {
      setSetupError(
        cause instanceof Error
          ? cause.message
          : "Locker setup could not finish. Please retry later.",
      );
    } finally {
      setRetryingSetup(false);
    }
  };
  const handleResponse = async (decision: "approved" | "declined") => {
    const actionText = decision === "approved" ? "approve" : "decline";
    if (Platform.OS === "web") {
      setProcessing(decision);
      setSetupError(null);
      try {
        await respondToReservation(reservation.reservationId, decision);
      } catch (cause) {
        setSetupError(
          cause instanceof Error
            ? cause.message
            : "Could not update this request.",
        );
        console.error("Could not update request:", cause);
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
          text: decision === "approved" ? "Approve" : "Decline",
          style: decision === "declined" ? "destructive" : "default",
          onPress: async () => {
            setProcessing(decision);
            setSetupError(null);
            try {
              await respondToReservation(reservation.reservationId, decision);
              Alert.alert(
                decision === "approved"
                  ? "Request approved"
                  : "Request declined",
                decision === "approved"
                  ? reservation.pickupMethod === "smart_locker"
                    ? "Your reservation is approved and locker setup is complete. Use your drop-off code to place the item in the locker."
                    : "The requested dates will remain unavailable."
                  : "The requested dates are available again.",
              );
            } catch (cause) {
              setSetupError(
                cause instanceof Error
                  ? cause.message
                  : "Could not update this request.",
              );
              Alert.alert(
                "Reservation update needs attention",
                cause instanceof Error ? cause.message : "Please try again.",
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
   * - creates borrower_pickup code
   * - changes status to ready_for_pickup
   */
  const handleConfirmDropoff = async () => {
    setConfirmingDropoff(true);
    try {
      await confirmLenderDropoff(reservation.reservationId);
      if (Platform.OS !== "web") {
        Alert.alert(
          "Drop-off confirmed",
          "The item is ready for pickup. The borrower now has a pickup passcode.",
        );
      }
    } catch (cause) {
      const message =
        cause instanceof Error ? cause.message : "Please try again.";
      console.error("Could not confirm drop-off:", cause);
      if (Platform.OS !== "web") {
        Alert.alert("Could not confirm drop-off", message);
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
      await updateReservationStatus(reservation.reservationId, "checked_out");
    } catch (cause) {
      const message =
        cause instanceof Error ? cause.message : "Please try again.";
      console.error("Could not lend out item:", cause);
      if (Platform.OS !== "web") {
        Alert.alert("Could not lend out item", message);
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
      await confirmLenderRetrieval(reservation.reservationId);
      if (Platform.OS !== "web") {
        Alert.alert("Item retrieved", "The reservation is now complete.");
      }
    } catch (cause) {
      const message =
        cause instanceof Error ? cause.message : "Please try again.";
      console.error("Could not confirm retrieval:", cause);
      if (Platform.OS !== "web") {
        Alert.alert("Could not confirm retrieval", message);
      }
    } finally {
      setConfirmingRetrieval(false);
    }
  };
  const beforeHandoffLog = useConditionLog(
    reservation.reservationId,
    "before_handoff",
  );
  const hasBeforeHandoffLog = beforeHandoffLog.conditionLog !== null;
  const showInitialDropoff =
    reservation.pickupMethod === "smart_locker" &&
    reservation.status === "approved" &&
    hasBeforeHandoffLog;
  const showFinalRetrieval =
    reservation.pickupMethod === "smart_locker" &&
    (reservation.status === "ready_for_retrieval" ||
      (reservation.status === "cancelled" &&
        reservation.lockerRecoveryState === "lender_retrieval_required"));
  return (
    <View style={styles.card}>
      <View style={styles.topRow}>
        {listing?.imageUrls[0] ? (
          <Image
            source={{ uri: listing.imageUrls[0] }}
            style={styles.image}
            contentFit="cover"
          />
        ) : (
          <View style={styles.image} />
        )}
        <View style={styles.mainInfo}>
          <Text style={styles.title}>
            {listing?.title ??
              (loading ? "Loading item details…" : "Item details unavailable")}
          </Text>
          <Text style={styles.ownerLabel}>Incoming request</Text>
          <Text style={styles.status}>
            {formatStatus(reservation.status)}
            {showInitialDropoff &&
              (setupBusy
                ? " · Setting up locker access"
                : setupReady
                  ? " · Locker ready for drop-off"
                  : " · Locker setup incomplete")}
          </Text>
        </View>
      </View>
      <ListingHistoryNotice
        notice={notice}
        fallbackStyle={styles.passcodeError}
      />
      <View style={styles.divider} />
      <ReviewSummary uid={reservation.borrowerUid} label="Borrower" />
      {setupError && !showInitialDropoff && (
        <Text accessibilityRole="alert" style={styles.passcodeError}>
          {setupError}
        </Text>
      )}
      <Text style={styles.label}>Requested dates</Text>
      <Text style={styles.value}>
        {reservation.startDate} – {reservation.endDate}
      </Text>
      <Text style={styles.label}>
        Payment:{" "}
        {reservation.paymentStatus === "paid"
          ? "Paid in Stripe Sandbox"
          : "Awaiting borrower payment"}
      </Text>
      {describeDeposit(reservation.depositStatus) && (
        <Text style={styles.value}>
          {describeDeposit(reservation.depositStatus)}
        </Text>
      )}
      <ReservationPaymentHistory
        key={reservation.reservationId}
        reservationId={reservation.reservationId}
        role="lender"
      />
      <View style={styles.priceRow}>
        <View>
          <Text style={styles.label}>Daily rate</Text>
          <Text style={styles.value}>
            {agreedRate(reservation.ratePerDaySnapshot)}
          </Text>
        </View>
        <View>
          <Text style={styles.label}>Deposit</Text>
          <Text style={styles.value}>
            {agreedDeposit(reservation.depositSnapshot)}
          </Text>
        </View>
      </View>
      {reservation.status === "approved" &&
        !beforeHandoffLog.loading &&
        !hasBeforeHandoffLog && (
          <Pressable
            style={styles.conditionLogButton}
            onPress={() => {
              router.push({
                pathname: "/condition-logs",
                params: {
                  reservationId: reservation.reservationId,
                  listingId: reservation.listingId,
                  stage: "before_handoff",
                },
              });
            }}
          >
            <Text style={styles.conditionLogButtonText}>
              Complete Condition Log
            </Text>
          </Pressable>
        )}
      <LockerRecoveryActions
        reservation={reservation}
        role="lender"
        missingCode={!passcodeLoading && !lenderPasscode}
        onRecovered={() => {
          setSetupError(null);
          setSetupConnection((value) => value + 1);
        }}
      />
      {/* Initial lender Smart Locker drop-off */}
      {showInitialDropoff && (
        <>
          <View style={styles.lockerSection}>
            <Text style={styles.lockerSectionTitle}>Smart Locker Drop-Off</Text>
            <Text style={styles.label}>Assigned locker</Text>
            <Text style={styles.lockerValue}>
              {formatLockerId(reservation.lockerId)}
            </Text>
            <View style={styles.passcodeDivider} />
            <Text style={styles.label}>Lender drop-off code</Text>
            <PasscodeDisplay
              passcode={setupReady ? lenderPasscode : null}
              loading={passcodeLoading}
              error={passcodeError}
            />
            {!setupReady && (
              <>
                <Text accessibilityRole="alert" style={styles.passcodeError}>
                  {setupBusy
                    ? "Setting up locker access…"
                    : (setupError ??
                      "Approval is saved, but locker access is not ready. Retry setup to assign an available locker or recover your drop-off code.")}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  disabled={setupBusy || passcodeLoading}
                  style={[
                    styles.confirmButton,
                    (setupBusy || passcodeLoading) && styles.disabledButton,
                  ]}
                  onPress={() => void handleRetrySetup()}
                >
                  <Text style={styles.confirmButtonText}>
                    {setupBusy ? "Setting up…" : "Retry locker setup"}
                  </Text>
                </Pressable>
              </>
            )}
          </View>
          <Pressable
            style={[
              styles.confirmButton,
              (confirmingDropoff || !setupReady || setupBusy) &&
                styles.disabledButton,
            ]}
            disabled={confirmingDropoff || !setupReady || setupBusy}
            onPress={() => void handleConfirmDropoff()}
          >
            {confirmingDropoff ? (
              <ActivityIndicator color={COLORS.buttonText} size="small" />
            ) : (
              <Text style={styles.confirmButtonText}>Confirm Drop-Off</Text>
            )}
          </Pressable>
        </>
      )}
      {/* Lender waits while borrower picks item up */}
      {reservation.pickupMethod === "smart_locker" &&
        reservation.status === "ready_for_pickup" && (
          <Text style={styles.statusMessage}>
            The item is in the Smart Locker. Waiting for the borrower to pick it
            up.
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
            The borrower is returning the item to a Smart Locker.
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
              {reservation.status === "cancelled"
                ? "The pickup window was missed. Borrowing is cancelled; retrieve your item using the code below."
                : "The borrower returned your item. Use the code below to retrieve it."}
            </Text>
            <Text style={styles.label}>Assigned locker</Text>
            <Text style={styles.lockerValue}>
              {formatLockerId(reservation.lockerId)}
            </Text>
            <View style={styles.passcodeDivider} />
            <Text style={styles.label}>Lender retrieval code</Text>
            <PasscodeDisplay
              passcode={lenderPasscode}
              loading={passcodeLoading}
              error={passcodeError}
            />
          </View>
          <Pressable
            style={[
              styles.confirmButton,
              (confirmingRetrieval || !lenderPasscode) && styles.disabledButton,
            ]}
            disabled={confirmingRetrieval || !lenderPasscode}
            onPress={() => void handleConfirmRetrieval()}
          >
            {confirmingRetrieval ? (
              <ActivityIndicator color={COLORS.buttonText} size="small" />
            ) : (
              <Text style={styles.confirmButtonText}>Confirm Picked Up</Text>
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
      {/* Normal in-person lending */}
      {reservation.status === "approved" &&
        reservation.pickupMethod === "in_person" &&
        hasBeforeHandoffLog && (
          <Pressable
            style={styles.lendOutButton}
            disabled={lendingOut || reservation.paymentStatus !== "paid"}
            onPress={() => void handleLendOut()}
          >
            {lendingOut ? (
              <ActivityIndicator color={COLORS.buttonText} size="small" />
            ) : (
              <Text style={styles.lendOutButtonText}>Lend Out</Text>
            )}
          </Pressable>
        )}
      {reservation.status === "approved" &&
        reservation.pickupMethod === "in_person" &&
        reservation.paymentStatus !== "paid" && (
          <Text style={styles.statusMessage}>
            The borrower must pay before you can lend out this item.
          </Text>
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
            <Text style={styles.confirmButtonText}>Confirm Return</Text>
          </Pressable>
        )}
      {reservation.paymentStatus === "paid" &&
        reservation.depositStatus === "held" &&
        (["ready_to_return", "ready_for_retrieval"].includes(
          reservation.status,
        ) ||
          (reservation.status === "checked_out" &&
            reservation.endDate < new Date().toISOString().slice(0, 10))) && (
          <Pressable
            style={[
              styles.confirmButton,
              reportingDamage && styles.disabledButton,
            ]}
            disabled={reportingDamage}
            onPress={() => {
              const submitReason = async (reason?: string | null) => {
                if (!reason?.trim()) return;
                setReportingDamage(true);
                try {
                  await reportReservationDamage(
                    reservation.reservationId,
                    reason.trim(),
                  );
                } catch (cause) {
                  const message =
                    cause instanceof Error ? cause.message : "Try again.";
                  if (Platform.OS === "web") window.alert(message);
                  else Alert.alert("Could not report issue", message);
                } finally {
                  setReportingDamage(false);
                }
              };
              if (Platform.OS === "web") {
                void submitReason(
                  window.prompt(
                    "Describe damage or a missing item (at least 8 characters):",
                  ),
                );
              } else {
                Alert.prompt(
                  "Report deposit issue",
                  "Describe damage or a missing item before finalizing return.",
                  (reason) => void submitReason(reason),
                );
              }
            }}
          >
            <Text style={styles.confirmButtonText}>
              {reportingDamage ? "Reporting…" : "Report damage / missing item"}
            </Text>
          </Pressable>
        )}
      {reservation.status === "completed" && (
        <Text style={styles.completedMessage}>Reservation completed.</Text>
      )}
      {/* Lender dispute option */}
      {(hasDispute ||
        (reservation.status === "ready_to_return" &&
          reservation.pickupMethod === "in_person") ||
        reservation.status === "ready_for_retrieval" ||
        reservation.status === "completed") && (
        <Pressable
          style={[
            styles.conditionLogButton,
            (disputeLoading || !!disputeError) && styles.disabledButton,
          ]}
          disabled={disputeLoading || !!disputeError}
          onPress={() => {
            if (hasDispute) {
              router.push({
                pathname: "/disputes/[reservationId]",
                params: {
                  reservationId: reservation.reservationId,
                },
              });
            } else {
              router.push({
                pathname: "/disputes/create",
                params: {
                  reservationId: reservation.reservationId,
                },
              });
            }
          }}
        >
          <Text style={styles.conditionLogButtonText}>
            {disputeLoading
              ? "Checking Dispute..."
              : disputeError
                ? "Dispute Unavailable"
                : hasDispute
                  ? "View Dispute"
                  : "Report an Issue"}
          </Text>
        </Pressable>
      )}
      <ReservationReview reservation={reservation} role="lender" />
    </View>
  );
}
type PasscodeDisplayProps = {
  passcode: Passcode | null;
  loading: boolean;
  error: string | null;
};
function PasscodeDisplay({ passcode, loading, error }: PasscodeDisplayProps) {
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
    return <Text style={styles.passcodeError}>{error}</Text>;
  }
  if (!passcode) {
    return (
      <Text style={styles.passcodeError}>
        No valid access code is available.
      </Text>
    );
  }
  return (
    <>
      <Text style={styles.passcode}>{passcode.code}</Text>
      <Text style={styles.expiration}>
        Expires {formatExpiration(passcode.expiresAt.toDate())}
      </Text>
    </>
  );
}
function formatStatus(status: Reservation["status"]) {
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
function formatLockerId(lockerId: string | null) {
  if (!lockerId) {
    return "Not assigned";
  }
  const match = lockerId.match(/^locker\_(\d+)$/);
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
  conditionLogButton: {
    backgroundColor: COLORS.shedYellow,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 12,
    marginTop: 14,
  },
  conditionLogButtonText: {
    color: COLORS.background,
    fontSize: 14,
    fontWeight: "800",
  },
});
