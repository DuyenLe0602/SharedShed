import { auth, functions } from "@/lib/firebase";
import { httpsCallable } from "firebase/functions";
import { router } from "expo-router";
import { COLORS } from "@/constants/colors";
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";

type AdminDispute = {
  disputeId: string;
  reservationId: string;
  listingId: string;
  reason: string;
  description: string;
  status: string;
  lenderUid: string;
  borrowerUid: string;
};

const listDisputes = httpsCallable<void, { disputes: AdminDispute[] }>(
  functions,
  "listAdminDisputes",
);

export default function AdminDashboard() {
  const [loading, setLoading] = useState(true);
  const [isAdmin, setIsAdmin] = useState(false);
  const [disputes, setDisputes] = useState<AdminDispute[]>([]);

  async function loadDisputes() {
    setLoading(true);

    try {
      const user = auth.currentUser;

      if (!user) {
        setIsAdmin(false);
        return;
      }

      const token = await user.getIdTokenResult(true);
      const admin = token.claims.admin === true;

      setIsAdmin(admin);

      if (!admin) return;

      const result = await listDisputes();
      setDisputes(result.data.disputes);
    } catch (error) {
      console.error("Admin dashboard error:", error);
      Alert.alert("Error", "Unable to load administrator disputes.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadDisputes();
  }, []);

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" />
        <Text style={styles.subtitle}>Loading disputes...</Text>
      </View>
    );
  }

  if (!isAdmin) {
    return (
      <View style={styles.center}>
        <Text style={styles.title}>Access Denied</Text>
        <Text style={styles.subtitle}>
          Administrator privileges are required.
        </Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Admin Dashboard</Text>
      <Text style={styles.subtitle}>
        Disputes awaiting review: {disputes.length}
      </Text>

      <Pressable style={styles.refresh} onPress={loadDisputes}>
        <Text style={styles.refreshText}>Refresh Disputes</Text>
      </Pressable>

      <FlatList
        data={disputes}
        keyExtractor={(item) => item.disputeId}
        ListEmptyComponent={
          <Text style={styles.empty}>No disputes awaiting review.</Text>
        }
        renderItem={({ item }) => (
          <Pressable
            style={styles.card}
            onPress={() =>
              router.push({
                pathname: "/admin/disputes/[reservationId]",
                params: { reservationId: item.reservationId },
              })
            }
          >
            <Text style={styles.cardTitle}>
              {item.reason.replace(/_/g, " ")}
            </Text>

            <Text style={styles.description} numberOfLines={2}>
              {item.description}
            </Text>

            <Text style={styles.status}>
              Status: {item.status.replace(/_/g, " ")}
            </Text>

            <Text style={styles.link}>Review Dispute →</Text>
          </Pressable>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
    paddingHorizontal: 22,
    paddingTop: 58,
  },

  center: {
    flex: 1,
    backgroundColor: COLORS.background,
    justifyContent: "center",
    alignItems: "center",
    padding: 24,
    gap: 12,
  },

  title: {
    color: COLORS.white,
    fontSize: 28,
    fontWeight: "800",
    marginBottom: 8,
  },

  subtitle: {
    color: COLORS.subtitle,
    fontSize: 14,
    marginBottom: 24,
    lineHeight: 21,
  },

  refresh: {
    backgroundColor: COLORS.sharedBlue,
    paddingVertical: 14,
    paddingHorizontal: 18,
    borderRadius: 12,
    alignItems: "center",
    marginBottom: 24,
  },

  refreshText: {
    color: COLORS.buttonText,
    fontSize: 14,
    fontWeight: "800",
  },

  card: {
    backgroundColor: COLORS.inputBackground,
    borderColor: COLORS.divider,
    borderWidth: 1,
    borderRadius: 12,
    padding: 16,
    marginBottom: 14,
    gap: 12,
  },

  cardTitle: {
    color: COLORS.white,
    fontSize: 18,
    fontWeight: "800",
    textTransform: "capitalize",
  },

  status: {
    color: COLORS.shedYellow,
    fontSize: 13,
    fontWeight: "700",
    textTransform: "capitalize",
  },

  link: {
    color: COLORS.sharedBlue,
    fontSize: 14,
    fontWeight: "800",
    marginTop: 6,
  },

  empty: {
    color: COLORS.subtitle,
    textAlign: "center",
    fontSize: 14,
    marginTop: 40,
    lineHeight: 22,
  },

  description: {
    color: COLORS.subtitle,
    fontSize: 14,
    lineHeight: 21,
  },
});
