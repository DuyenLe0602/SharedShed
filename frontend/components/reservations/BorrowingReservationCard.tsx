import { COLORS } from "@/constants/colors";
import { useListing } from "@/hooks/useListing";
import { getActivePasscodeForPurpose } from "@/services/passcode-service";
import ReservationReview from "@/components/reviews/ReservationReview";
import {
    confirmBorrowerPickup,
    confirmBorrowerReturn,
    startSmartLockerReturn,
    updateReservationStatus,
} from "@/services/reservation-service";
import type { Passcode } from "@/types/passcode";
import type { Reservation } from "@/types/reservation";
import { Image } from "expo-image";
import { useEffect, useState } from "react";
import {
    ActivityIndicator,
    Alert,
    Pressable,
    StyleSheet,
    Text,
    View,
} from "react-native";

type BorrowingReservationCardProps = {
    reservation: Reservation;
};

export default function BorrowingReservationCard({
    reservation,
}: BorrowingReservationCardProps) {
    const { listing, loading, error } = useListing(
        reservation.listingId,
    );

    const [activePasscode, setActivePasscode] =
        useState<Passcode | null>(null);

    const [loadingPasscode, setLoadingPasscode] =
        useState(false);

    const [confirmingPickup, setConfirmingPickup] =
        useState(false);

    const [returning, setReturning] =
        useState(false);

    const [confirmingReturn, setConfirmingReturn] =
        useState(false);

    const reservationUpdatedAt = reservation.updatedAt?.toMillis();

    /*
     * Load the passcode needed for the
     * borrower's current Smart Locker stage.
     */
    useEffect(() => {
        let cancelled = false;

        const loadPasscode = async () => {
            /*
             * Borrower needs a pickup code when
             * the lender has dropped off the item.
             */
            if (
                reservation.pickupMethod !== "smart_locker" ||
                !reservation.lockerId ||
                (reservation.status !== "ready_for_pickup" &&
                    reservation.status !== "ready_to_return")
            ) {
                setActivePasscode(null);
                setLoadingPasscode(false);
                return;
            }

            setActivePasscode(null);
            setLoadingPasscode(true);

            try {
                const purpose =
                    reservation.status === "ready_for_pickup"
                        ? "borrower_pickup"
                        : "borrower_return";

                const passcode =
                    await getActivePasscodeForPurpose(
                        reservation.reservationId,
                        purpose,
                    );

                if (!cancelled) {
                    setActivePasscode(passcode);
                }
            } catch (cause) {
                if (!cancelled) {
                    setActivePasscode(null);

                    console.error(
                        "Could not load borrower passcode:",
                        cause,
                    );
                }
            } finally {
                if (!cancelled) {
                    setLoadingPasscode(false);
                }
            }
        };

        void loadPasscode();

        return () => {
            cancelled = true;
        };
    }, [
        reservation.reservationId,
        reservation.status,
        reservation.pickupMethod,
        reservation.lockerId,
        reservationUpdatedAt,
    ]);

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
                    {error || "This listing could not be loaded."}
                </Text>
            </View>
        );
    }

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

            setActivePasscode(null);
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

            setActivePasscode(null);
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
        reservation.status === "ready_for_pickup" &&
        Boolean(reservation.lockerId) &&
        activePasscode?.purpose === "borrower_pickup" &&
        activePasscode.lockerId === reservation.lockerId;

    const showReturnLocker =
        reservation.pickupMethod === "smart_locker" &&
        reservation.status === "ready_to_return";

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
                    reservation.pickupMethod,
                    showPickupLocker,
                )}
            </Text>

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
                            Pickup passcode will be available 24 hours before your reservation, once the lender has dropped off the item.
                        </Text>
                    )}

                    <Pressable
                        style={[
                            styles.actionButton,
                            (!activePasscode ||
                                confirmingPickup) &&
                                styles.disabledButton,
                        ]}
                        disabled={
                            !activePasscode ||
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
                            Return passcode is not available.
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
    pickupMethod: Reservation["pickupMethod"],
    hasPasscode: boolean,
) {
    switch (status) {
        case "pending":
            return "The lender has not responded yet.";

        case "approved":
            return pickupMethod === "smart_locker"
                ? "Pickup passcode and Smart Locker assignment will be available 24 hours before your reservation."
                : "The lender approved your request and is preparing the item.";

        case "ready_for_pickup":
            return pickupMethod === "smart_locker"
                ? hasPasscode
                    ? "The lender placed the item in the Smart Locker. Use your pickup passcode to collect it."
                    : "Pickup passcode and Smart Locker assignment will be available 24 hours before your reservation."
                : "Please contact the lender through Messages to coordinate the item pickup.";

        case "declined":
            return "The lender declined your request.";

        case "cancelled":
            return "This reservation was cancelled.";

        case "checked_out":
            return "You currently have this item.";

        case "ready_to_return":
            return pickupMethod === "smart_locker"
                ? "Use your return passcode to place the item inside the assigned Smart Locker."
                : "Please contact the lender through Messages to coordinate the item return.";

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
