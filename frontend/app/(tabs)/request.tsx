import { COLORS } from "@/constants/colors";
import { useIncomingReservations } from "@/hooks/useIncomingReservations";
import IncomingReservationCard from "@/components/reservations/IncomingReservationCard";
import {
  ActivityIndicator,
  FlatList,
  StyleSheet,
  Text,
  View,
} from "react-native";

export default function RequestsScreen() {
  const { reservations, loading, error } = useIncomingReservations();

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={COLORS.sharedBlue} size="large" />
      </View>
    );
  }

  if (error) {
    return (
      <View style={styles.center}>
        <Text style={styles.error}>{error}</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Requests</Text>
      <Text style={styles.subtitle}>Requests for items you have listed</Text>

      <FlatList
        data={reservations}
        keyExtractor={(reservation) => reservation.reservationId}
        contentContainerStyle={
          reservations.length === 0 ? styles.emptyList : styles.list
        }
        renderItem={({ item }) => (
          <IncomingReservationCard reservation={item} />
        )}
        ListEmptyComponent={
          <View style={styles.emptyContainer}>
            <Text style={styles.emptyTitle}>No requests yet</Text>

            <Text style={styles.emptyText}>
              When someone requests one of your items, it will appear here.
            </Text>
          </View>
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
    paddingTop: 58,
    paddingHorizontal: 22,
  },

  center: {
    flex: 1,
    backgroundColor: COLORS.background,
    justifyContent: "center",
    alignItems: "center",
    padding: 24,
  },

  title: {
    color: COLORS.white,
    fontSize: 28,
    fontWeight: "800",
  },

  subtitle: {
    color: COLORS.subtitle,
    fontSize: 14,
    marginTop: 5,
    marginBottom: 20,
  },

  list: {
    paddingBottom: 35,
  },

  emptyList: {
    flexGrow: 1,
  },

  emptyContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 30,
  },

  emptyTitle: {
    color: COLORS.white,
    fontSize: 20,
    fontWeight: "800",
  },

  emptyText: {
    color: COLORS.subtitle,
    fontSize: 14,
    lineHeight: 20,
    textAlign: "center",
    marginTop: 8,
  },

  card: {
    backgroundColor: COLORS.cardBackground,
    borderColor: COLORS.divider,
    borderWidth: 1,
    borderRadius: 14,
    padding: 17,
    marginBottom: 14,
  },

  cardTitle: {
    color: COLORS.white,
    fontSize: 17,
    fontWeight: "800",
    marginBottom: 15,
  },

  label: {
    color: COLORS.subtitle,
    fontSize: 11,
    fontWeight: "700",
    textTransform: "uppercase",
    marginTop: 9,
  },

  value: {
    color: COLORS.white,
    fontSize: 15,
    marginTop: 3,
  },

  status: {
    color: COLORS.shedYellow,
    fontSize: 15,
    fontWeight: "800",
    marginTop: 3,
  },

  priceRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 8,
  },

  error: {
    color: COLORS.white,
    textAlign: "center",
    lineHeight: 21,
  },
});
