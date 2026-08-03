import BorrowingReservationCard from "@/components/reservations/BorrowingReservationCard";
import IncomingReservationCard from "@/components/reservations/IncomingReservationCard";
import { COLORS } from "@/constants/colors";
import { useBorrowingReservations } from "@/hooks/useBorrowingReservations";
import { useIncomingReservations } from "@/hooks/useIncomingReservations";
import { useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";

type ReservationView = "borrowing" | "lending";

export default function RequestsScreen() {
  const [activeView, setActiveView] =
    useState<ReservationView>("borrowing");

  const borrowing = useBorrowingReservations();
  const lending = useIncomingReservations();

  const activeReservations =
    activeView === "borrowing"
      ? borrowing.reservations
      : lending.reservations;

  const loading =
    activeView === "borrowing"
      ? borrowing.loading
      : lending.loading;

  const error =
    activeView === "borrowing"
      ? borrowing.error
      : lending.error;

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Reservations</Text>

      <Text style={styles.subtitle}>
        {activeView === "borrowing"
          ? "Items you have requested"
          : "Requests for items you have listed"}
      </Text>

      <View style={styles.viewSelector}>
        <Pressable
          style={[
            styles.viewButton,
            activeView === "borrowing" &&
            styles.activeViewButton,
          ]}
          onPress={() => setActiveView("borrowing")}
        >
          <Text
            style={[
              styles.viewButtonText,
              activeView === "borrowing" &&
              styles.activeViewButtonText,
            ]}
          >
            Borrowing
          </Text>
        </Pressable>

        <Pressable
          style={[
            styles.viewButton,
            activeView === "lending" &&
            styles.activeViewButton,
          ]}
          onPress={() => setActiveView("lending")}
        >
          <Text
            style={[
              styles.viewButtonText,
              activeView === "lending" &&
              styles.activeViewButtonText,
            ]}
          >
            Lending
          </Text>
        </Pressable>
      </View>

      {loading ? (
        <View style={styles.listCenter}>
          <ActivityIndicator
            color={COLORS.sharedBlue}
            size="large"
          />
        </View>
      ) : error ? (
        <View style={styles.listCenter}>
          <Text style={styles.error}>{error}</Text>
        </View>
      ) : (
        <FlatList
          data={activeReservations}
          keyExtractor={(reservation) =>
            reservation.reservationId
          }
          contentContainerStyle={
            activeReservations.length === 0
              ? styles.emptyList
              : styles.list
          }
          renderItem={({ item }) =>
            activeView === "borrowing" ? (
              <BorrowingReservationCard
                reservation={item}
              />
            ) : (
              <IncomingReservationCard
                reservation={item}
              />
            )
          }
          ListEmptyComponent={
            <View style={styles.emptyContainer}>
              <Text style={styles.emptyTitle}>
                {activeView === "borrowing"
                  ? "No borrowing requests"
                  : "No incoming requests"}
              </Text>

              <Text style={styles.emptyText}>
                {activeView === "borrowing"
                  ? "Items you request will appear here."
                  : "When someone requests one of your items, it will appear here."}
              </Text>
            </View>
          }
        />
      )}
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

  viewSelector: {
    flexDirection: "row",
    backgroundColor: COLORS.inputBackground,
    borderRadius: 12,
    padding: 4,
    marginBottom: 20,
  },

  viewButton: {
    flex: 1,
    alignItems: "center",
    paddingVertical: 10,
    borderRadius: 9,
  },

  activeViewButton: {
    backgroundColor: COLORS.sharedBlue,
  },

  viewButtonText: {
    color: COLORS.subtitle,
    fontSize: 14,
    fontWeight: "700",
  },

  activeViewButtonText: {
    color: COLORS.buttonText,
  },

  listCenter: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    paddingBottom: 80,
  },
});
