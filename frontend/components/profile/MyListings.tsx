import { COLORS } from "@/constants/colors";
import { useCurrentUserItems } from "@/hooks/useCurrentUserItems";
import Ionicons from "@expo/vector-icons/Ionicons";
import {
    ActivityIndicator,
    Image,
    Pressable,
    StyleSheet,
    Text,
    View,
} from "react-native";

export default function MyListings() {
    const {
        items,
        loading,
        error,
        refresh,
    } = useCurrentUserItems(true);

    if (loading && items.length === 0) {
        return (
            <View style={styles.message}>
                <ActivityIndicator color={COLORS.sharedBlue} />
                <Text style={styles.messageText}>
                    Loading listings…
                </Text>
            </View>
        );
    }

    if (error && items.length === 0) {
        return (
            <View style={styles.message}>
                <Text style={styles.errorText}>
                    {error}
                </Text>

                <Pressable onPress={() => void refresh()}>
                    <Text style={styles.retryText}>
                        Try again
                    </Text>
                </Pressable>
            </View>
        );
    }

    if (items.length === 0) {
        return (
            <View style={styles.message}>
                <Ionicons
                    name="construct-outline"
                    size={30}
                    color={COLORS.subtitle}
                />

                <Text style={styles.emptyTitle}>
                    No active listings
                </Text>

                <Text style={styles.messageText}>
                    Shared tools will appear here.
                </Text>
            </View>
        );
    }

    return (
        <View style={styles.list}>
            {items.map((item) => (
                <View key={item.id} style={styles.card}>
                    {item.photoUrls[0] ? (
                        <Image
                            source={{ uri: item.photoUrls[0] }}
                            style={styles.itemPhoto}
                            resizeMode="cover"
                        />
                    ) : (
                        <View style={styles.photoFallback}>
                            <Ionicons
                                name="image-outline"
                                size={22}
                                color={COLORS.subtitle}
                            />
                        </View>
                    )}

                    <View style={styles.cardContent}>
                        <View style={styles.cardHeader}>
                            <Text
                                style={styles.itemTitle}
                                numberOfLines={1}
                            >
                                {item.title}
                            </Text>

                            <Text style={styles.price}>
                                ${item.rentalFeePerDay.toFixed(2)}/day
                            </Text>
                        </View>

                        <Text style={styles.itemDetails}>
                            {item.condition.replaceAll("_", " ")}
                        </Text>

                        {item.description ? (
                            <Text
                                style={styles.description}
                                numberOfLines={2}
                            >
                                {item.description}
                            </Text>
                        ) : null}
                    </View>
                </View>
            ))}
        </View>
    );
}

const styles = StyleSheet.create({
    list: {
        gap: 12,
    },

    message: {
        alignItems: "center",
        backgroundColor: COLORS.cardBackground,
        padding: 28,
        borderRadius: 18,
        borderWidth: 1,
        borderColor: COLORS.divider,
    },

    messageText: {
        color: COLORS.subtitle,
        fontSize: 13,
        marginTop: 6,
    },

    emptyTitle: {
        color: COLORS.white,
        fontWeight: "700",
        fontSize: 16,
        marginTop: 10,
    },

    errorText: {
        color: COLORS.danger,
        textAlign: "center",
    },

    retryText: {
        color: COLORS.sharedBlue,
        fontWeight: "700",
        marginTop: 12,
    },

    card: {
        flexDirection: "row",
        backgroundColor: COLORS.cardBackground,
        borderWidth: 1,
        borderColor: COLORS.divider,
        borderRadius: 14,
        padding: 10,
        gap: 12,
    },

    cardHeader: {
        flexDirection: "row",
        alignItems: "flex-start",
        justifyContent: "space-between",
        gap: 8,
    },

    cardContent: {
        flex: 1,
        justifyContent: "center",
    },

    itemTitle: {
        flex: 1,
        color: COLORS.white,
        fontSize: 15,
        fontWeight: "700",
    },

    price: {
        color: COLORS.sharedBlue,
        fontSize: 12,
        fontWeight: "700",
    },

    itemDetails: {
        color: COLORS.subtitle,
        fontSize: 11,
        marginTop: 5,
    },

    description: {
        color: COLORS.white,
        fontSize: 12,
        lineHeight: 17,
        marginTop: 6,
    },

    itemPhoto: {
        width: 88,
        height: 88,
        borderRadius: 10,
    },

    photoFallback: {
        width: 88,
        height: 88,
        borderRadius: 10,
        backgroundColor: COLORS.mutedBackground,
        alignItems: "center",
        justifyContent: "center",
    },
});