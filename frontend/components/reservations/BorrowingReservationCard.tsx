import { COLORS } from "@/constants/colors";
import { useListing } from "@/hooks/useListing";
import type { Reservation } from "@/types/reservation";
import { Image } from "expo-image";
import {
    ActivityIndicator,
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

                    <Text style={styles.roleLabel}>
                        Your borrowing request
                    </Text>

                    <Text
                        style={[
                            styles.status,
                            {
                                color: getStatusColor(reservation.status),
                            },
                        ]}
                    >
                        {getStatusText(reservation.status)}
                    </Text>
                </View>
            </View>

            <View style={styles.divider} />

            <Text style={styles.label}>Requested dates</Text>

            <Text style={styles.value}>
                {reservation.startDate} – {reservation.endDate}
            </Text>

            <Text style={styles.statusMessage}>
                {getStatusMessage(reservation.status)}
            </Text>
        </View>
    );
}

function getStatusText(status: Reservation["status"]) {
    switch (status) {
        case "pending":
            return "Pending approval";

        case "approved":
            return "Approved";

        case "declined":
            return "Declined";

        case "cancelled":
            return "Cancelled";

        case "completed":
            return "Completed";

        default:
            return status;
    }
}

function getStatusMessage(status: Reservation["status"]) {
    switch (status) {
        case "pending":
            return "The lender has not responded yet.";

        case "approved":
            return "The lender approved your request.";

        case "declined":
            return "The lender declined your request.";

        case "cancelled":
            return "This reservation was cancelled.";

        case "completed":
            return "This reservation is complete.";

        default:
            return "";
    }
}

function getStatusColor(status: Reservation["status"]) {
    switch (status) {
        case "approved":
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

    error: {
        color: COLORS.white,
        textAlign: "center",
    },
});