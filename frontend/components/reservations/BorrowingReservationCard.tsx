import ReservationPaymentHistory from "@/components/reservations/ReservationPaymentHistory";
import ListingHistoryNotice from "@/components/reservations/ListingHistoryNotice";
import ReservationReview from "@/components/reviews/ReservationReview";
import { COLORS } from "@/constants/colors";
import { useActivePasscode } from "@/hooks/useActivePasscode";
import { useReservationListing } from "@/hooks/useReservationListing";
import {
    confirmBorrowerPickup,
    confirmBorrowerReturn,
    startSmartLockerReturn,
    updateReservationStatus,
} from "@/services/reservation-service";
import { describeDeposit, payForReservation } from "@/services/stripe-service";
import type { Passcode } from "@/types/passcode";
import type { Reservation } from "@/types/reservation";
import { agreedDeposit, agreedRate } from "@/utils/reservation-pricing";
import { Image } from "expo-image";
import { useState } from "react";
import {
    ActivityIndicator,
    Alert,
    Pressable,
    StyleSheet,
    Text,
    View,
} from "react-native";
import LockerRecoveryActions from "./LockerRecoveryActions";

type BorrowingReservationCardProps = {
    reservation: Reservation;
};

export default function BorrowingReservationCard({
    reservation,
}: BorrowingReservationCardProps) {
    const { listing, loading, notice } = useReservationListing(reservation);
    const [recoveryConnection, setRecoveryConnection] = useState(0);
    const borrowerPurpose = reservation.pickupMethod === "smart_locker" && reservation.paymentStatus === "paid"
        ? reservation.status === "ready_for_pickup"
            ? "borrower_pickup"
            : reservation.status === "ready_to_return"
                ? "borrower_return"
                : null
        : null;
    const {
        passcode: activePasscode,
        loading: loadingPasscode,
        error: passcodeError,
    } = useActivePasscode(reservation.reservationId, borrowerPurpose, recoveryConnection);

    const [confirmingPickup, setConfirmingPickup] =
        useState(false);

    const [paying, setPaying] = useState(false);

    const [returning, setReturning] =
        useState(false);

    const [confirmingReturn, setConfirmingReturn] =
        useState(false);

    /*
     * Borrower confirms they removed the
     * item from the Smart Locker.
     */
    const handleConfirmPickup = async () => {
        setConfirmingPickup(true);

        try {
            await confirmBorrowerPickup(
                reservation.reservationId,
            );
        } catch (cause) {
            Alert.alert(
                "Could not confirm pickup",
                cause instanceof Error
                    ? cause.message
                    : "Please try again.",
            );
        } finally {
            setConfirmingPickup(false);
        }
    };

    /*
     * Borrower is ready to return the item.
     *
     * Smart Locker:
     * - backend finds an available locker
     * - creates borrower return passcode
     * - changes status to ready_to_return
     *
     * In person:
     * - only changes reservation status
     */
    const handleReadyToReturn = async () => {
        setReturning(true);

        try {
            if (
                reservation.pickupMethod ===
                "smart_locker"
            ) {
                await startSmartLockerReturn(
                    reservation.reservationId,
                );
            } else {
                await updateReservationStatus(
                    reservation.reservationId,
                    "ready_to_return",
                );
            }
        } catch (cause) {
            Alert.alert(
                "Could not start return",
                cause instanceof Error
                    ? cause.message
                    : "Please try again.",
            );
        } finally {
            setReturning(false);
        }
    };

    /*
     * Borrower confirms the item has been
     * placed back inside the Smart Locker.
     */
    const handleConfirmReturn = async () => {
        setConfirmingReturn(true);

        try {
            await confirmBorrowerReturn(
                reservation.reservationId,
            );
        } catch (cause) {
            Alert.alert(
                "Could not confirm drop-off",
                cause instanceof Error
                    ? cause.message
                    : "Please try again.",
            );
        } finally {
            setConfirmingReturn(false);
        }
    };

    const showPickupLocker =
        reservation.pickupMethod === "smart_locker" &&
        reservation.status === "ready_for_pickup";

    const showReturnLocker =
        reservation.pickupMethod === "smart_locker" &&
        reservation.status === "ready_to_return";

    return (
        <View style={styles.card}>
            <LockerRecoveryActions reservation={reservation} role="borrower" missingCode={!loadingPasscode && !activePasscode}
                onRecovered={() => setRecoveryConnection(value => value + 1)} />
            {reservation.status === "cancelled" && reservation.cancellationReason === "borrower_pickup_expired"
                && <Text style={styles.passcodeUnavailable}>The final pickup window was missed. Borrowing is cancelled; the lender will retrieve the item.</Text>}
            <View style={styles.topRow}>
                {listing?.imageUrls[0] ? <Image
                    source={{ uri: listing.imageUrls[0] }}
                    style={styles.image} contentFit="cover"
                /> : <View style={styles.image} />}

                <View style={styles.mainInfo}>
                    <Text style={styles.title}>
                        {listing?.title ?? (loading ? "Loading item details…" : "Item details unavailable")}
                    </Text>

                    <Text style={styles.roleLabel}>
                        Your borrowing request
                    </Text>

                    <Text
                        style={[
                            styles.status,
                            {
                                color: getStatusColor(
                                    reservation.status,
                                ),
                            },
                        ]}
                    >
                        {getStatusText(
                            reservation.status,
                        )}
                    </Text>
                </View>
            </View>

            <ListingHistoryNotice notice={notice} fallbackStyle={styles.error} />
            <View style={styles.divider} />

            <Text style={styles.label}>
                Requested dates
            </Text>

            <Text style={styles.value}>
                {reservation.startDate} –{" "}
                {reservation.endDate}
            </Text>

            <Text style={styles.statusMessage}>
                {getStatusMessage(
                    reservation.status,
                )}
            </Text>

            <Text style={styles.label}>Agreed daily rate / deposit</Text>
            <Text style={styles.value}>{agreedRate(reservation.ratePerDaySnapshot)} / {agreedDeposit(reservation.depositSnapshot)}</Text>

            {(["approved", "ready_for_pickup"].includes(reservation.status)) && (
                <View style={styles.lockerSection}>
                    {reservation.paymentStatus === "paid" ? (
                        <Text style={styles.value}>Rental fee and deposit paid (Stripe Sandbox)</Text>
                    ) : (
                        <Pressable style={[styles.actionButton, paying && styles.disabledButton]} disabled={paying}
                            onPress={() => void (async () => {
                                setPaying(true);
                                try {
                                    const state = await payForReservation(reservation.reservationId);
                                    if (state === "processing") Alert.alert("Payment being verified", "Stripe confirmation is pending. Do not pay again; this reservation will update after verification.");
                                }
                                catch (cause) { Alert.alert("Payment unavailable", cause instanceof Error ? cause.message : "Try again."); }
                                finally { setPaying(false); }
                            })()}>
                            <Text style={styles.actionButtonText}>{paying ? "Opening Stripe…" : "Pay rental + deposit (test card)"}</Text>
                        </Pressable>
                    )}
                    {describeDeposit(reservation.depositStatus) && (
                        <Text style={styles.value}>{describeDeposit(reservation.depositStatus)}</Text>
                    )}
                </View>
            )}

            {reservation.status === "completed" && describeDeposit(reservation.depositStatus) && (
                <Text style={styles.value}>{describeDeposit(reservation.depositStatus)}</Text>
            )}

            <ReservationPaymentHistory key={reservation.reservationId} reservationId={reservation.reservationId} role="borrower" />

            {showPickupLocker && (
                <View style={styles.lockerSection}>
                    <View style={styles.divider} />

                    <Text style={styles.sectionTitle}>
                        Smart Locker Pickup
                    </Text>

                    <Text style={styles.label}>
                        Assigned Locker
                    </Text>

                    <Text style={styles.lockerValue}>
                        {formatLockerId(
                            reservation.lockerId,
                        )}
                    </Text>

                    <Text style={styles.label}>
                        Pickup Passcode
                    </Text>

                    {loadingPasscode ? (
                        <ActivityIndicator
                            color={COLORS.sharedBlue}
                            size="small"
                            style={styles.passcodeLoading}
                        />
                    ) : activePasscode ? (
                        <>
                            <Text style={styles.passcode}>
                                {activePasscode.code}
                            </Text>

                            <Text style={styles.expiration}>
                                Expires{" "}
                                {formatExpiration(
                                    activePasscode,
                                )}
                            </Text>
                        </>
                    ) : (
                        <Text style={styles.passcodeUnavailable}>
                            {passcodeError ?? "Pickup access is unavailable or expired. Recover access to check the final pickup window."}
                        </Text>
                    )}

                    <Pressable
                        style={[
                            styles.actionButton,
                            (reservation.paymentStatus !== "paid" || !activePasscode ||
                                confirmingPickup) &&
                            styles.disabledButton,
                        ]}
                        disabled={
                            reservation.paymentStatus !== "paid" || !activePasscode ||
                            confirmingPickup
                        }
                        onPress={() =>
                            void handleConfirmPickup()
                        }
                    >
                        {confirmingPickup ? (
                            <ActivityIndicator
                                color={COLORS.buttonText}
                                size="small"
                            />
                        ) : (
                            <Text
                                style={
                                    styles.actionButtonText
                                }
                            >
                                Confirm Picked Up
                            </Text>
                        )}
                    </Pressable>
                </View>
            )}

            {reservation.status === "checked_out" && (
                <Pressable
                    style={styles.actionButton}
                    disabled={returning}
                    onPress={() =>
                        void handleReadyToReturn()
                    }
                >
                    {returning ? (
                        <ActivityIndicator
                            color={COLORS.buttonText}
                            size="small"
                        />
                    ) : (
                        <Text
                            style={
                                styles.actionButtonText
                            }
                        >
                            Ready to Return
                        </Text>
                    )}
                </Pressable>
            )}

            {showReturnLocker && (
                <View style={styles.lockerSection}>
                    <View style={styles.divider} />

                    <Text style={styles.sectionTitle}>
                        Smart Locker Return
                    </Text>

                    <Text style={styles.label}>
                        Return Locker
                    </Text>

                    <Text style={styles.lockerValue}>
                        {formatLockerId(
                            reservation.lockerId,
                        )}
                    </Text>

                    <Text style={styles.label}>
                        Return Passcode
                    </Text>

                    {loadingPasscode ? (
                        <ActivityIndicator
                            color={COLORS.sharedBlue}
                            size="small"
                            style={styles.passcodeLoading}
                        />
                    ) : activePasscode ? (
                        <>
                            <Text style={styles.passcode}>
                                {activePasscode.code}
                            </Text>

                            <Text style={styles.expiration}>
                                Expires{" "}
                                {formatExpiration(
                                    activePasscode,
                                )}
                            </Text>
                        </>
                    ) : (
                        <Text style={styles.passcodeUnavailable}>
                            {passcodeError ?? "Return access is unavailable or expired. Recover access before confirming drop-off."}
                        </Text>
                    )}

                    <Pressable
                        style={[
                            styles.actionButton,
                            (!activePasscode ||
                                confirmingReturn) &&
                            styles.disabledButton,
                        ]}
                        disabled={
                            !activePasscode ||
                            confirmingReturn
                        }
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
                                    styles.actionButtonText
                                }
                            >
                                Confirm Drop-Off
                            </Text>
                        )}
                    </Pressable>
                </View>
            )}
            <ReservationReview reservation={reservation} role="borrower" />
        </View>
    );
}

function formatLockerId(
    lockerId: string | null,
) {
    if (!lockerId) {
        return "Not assigned";
    }

    const lockerNumber =
        lockerId.replace(
            "locker_",
            "",
        );

    return `Locker ${lockerNumber}`;
}

function formatExpiration(
    passcode: Passcode,
) {
    if (!passcode.expiresAt) {
        return "Unknown";
    }

    return passcode.expiresAt
        .toDate()
        .toLocaleString();
}

function getStatusText(
    status: Reservation["status"],
) {
    switch (status) {
        case "pending":
            return "Pending Approval";

        case "approved":
            return "Approved";

        case "ready_for_pickup":
            return "Ready for Pickup";

        case "declined":
            return "Declined";

        case "cancelled":
            return "Cancelled";

        case "checked_out":
            return "Checked Out";

        case "ready_to_return":
            return "Ready to Return";

        case "ready_for_retrieval":
            return "Returned to Locker";

        case "completed":
            return "Completed";

        default:
            return status;
    }
}

function getStatusMessage(
    status: Reservation["status"],
) {
    switch (status) {
        case "pending":
            return "The lender has not responded yet.";

        case "approved":
            return "The lender approved your request and is preparing the item.";

        case "ready_for_pickup":
            return "The lender placed the item in the Smart Locker. Use your pickup passcode to collect it.";

        case "declined":
            return "The lender declined your request.";

        case "cancelled":
            return "This reservation was cancelled.";

        case "checked_out":
            return "You currently have this item.";

        case "ready_to_return":
            return "Use your return passcode to place the item inside the assigned Smart Locker.";

        case "ready_for_retrieval":
            return "Your return is complete. The lender has been notified to retrieve the item.";

        case "completed":
            return "This reservation is complete.";

        default:
            return "";
    }
}

function getStatusColor(
    status: Reservation["status"],
) {
    switch (status) {
        case "approved":
        case "ready_for_pickup":
        case "completed":
            return COLORS.success;

        case "declined":
        case "cancelled":
            return COLORS.danger;

        default:
            return COLORS.shedYellow;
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

    roleLabel: {
        color: COLORS.subtitle,
        fontSize: 13,
        marginTop: 5,
    },

    status: {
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

    statusMessage: {
        color: COLORS.subtitle,
        fontSize: 14,
        lineHeight: 20,
        marginTop: 14,
    },

    lockerSection: {
        marginTop: 4,
    },

    sectionTitle: {
        color: COLORS.sharedBlue,
        fontSize: 16,
        fontWeight: "800",
        marginBottom: 14,
    },

    lockerValue: {
        color: COLORS.white,
        fontSize: 16,
        fontWeight: "700",
        marginTop: 4,
        marginBottom: 16,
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
        marginTop: 5,
    },

    passcodeLoading: {
        alignSelf: "flex-start",
        marginTop: 10,
    },

    passcodeUnavailable: {
        color: COLORS.subtitle,
        fontSize: 14,
        marginTop: 6,
    },

    actionButton: {
        backgroundColor: COLORS.sharedBlue,
        borderRadius: 10,
        alignItems: "center",
        justifyContent: "center",
        paddingVertical: 12,
        marginTop: 16,
    },

    disabledButton: {
        opacity: 0.5,
    },

    actionButtonText: {
        color: COLORS.buttonText,
        fontSize: 14,
        fontWeight: "800",
    },

    error: {
        color: COLORS.white,
        textAlign: "center",
    },
});
