import { COLORS } from "@/constants/colors";
import {
  markNotificationAsRead,
  subscribeToNotifications,
} from "@/services/notifications-service";
import type { AppNotification } from "@/types/notifications";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import { FlatList, Pressable, StyleSheet, Text, View } from "react-native";

export default function NotificationsScreen() {
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [error, setError] = useState("");

  useEffect(() => {
    const unsubscribe = subscribeToNotifications(
      (data) => {
        setNotifications(data);
      },
      (err) => {
        setError(err.message);
      },
    );

    return unsubscribe;
  }, []);

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Notifications</Text>

      {error ? (
        <Text style={styles.error}>{error}</Text>
      ) : (
        <FlatList
          data={notifications}
          keyExtractor={(item) => item.notificationId}
          renderItem={({ item }) => (
            <Pressable
              style={styles.notificationCard}
              onPress={async () => {
                await markNotificationAsRead(item.notificationId);

                if (
                  item.type === "reservation_request" ||
                  item.type === "reservation_approved" ||
                  item.type === "reservation_declined" ||
                  ["borrower_pickup_ready", "borrower_pickup_renewed", "borrower_pickup_cancelled", "lender_retrieval_ready", "locker_access_expired"].includes(item.type)
                ) {
                  router.push("/request");
                } else if (item.type === "new_message") {
                  router.push("/messages");
                } else if (item.type === "review_received") {
                  router.push({ pathname: "/profile/[uid]", params: { uid: item.userId } });
                }
              }}
            >
              <Text style={styles.notificationTitle}>{item.title}</Text>
              <Text style={styles.notificationBody}>{item.body}</Text>
            </Pressable>
          )}
          ListEmptyComponent={
            <Text style={styles.empty}>
              {"You don't have any notifications yet."}
            </Text>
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
    padding: 24,
    paddingTop: 62,
  },

  title: {
    color: COLORS.white,
    fontSize: 30,
    fontWeight: "800",
    marginBottom: 16,
  },

  subtitle: {
    color: COLORS.subtitle,
    fontSize: 15,
    marginTop: 8,
  },

  notificationCard: {
    borderWidth: 1,
    borderColor: COLORS.inputBorder,
    backgroundColor: COLORS.inputBackground,
    borderRadius: 12,
    padding: 16,
    marginBottom: 12,
  },

  notificationTitle: {
    color: COLORS.white,
    fontSize: 16,
    fontWeight: "700",
  },

  notificationBody: {
    color: COLORS.subtitle,
    fontSize: 14,
    marginTop: 6,
  },

  empty: {
    color: COLORS.subtitle,
    marginTop: 20,
  },

  error: {
    color: COLORS.danger,
    marginTop: 10,
  },
});
