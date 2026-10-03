import { COLORS } from "@/constants/colors";
import { useConversations } from "@/hooks/useConversations";
import type { Conversation } from "@/types/messaging";
import Ionicons from "@expo/vector-icons/Ionicons";
import { Image } from "expo-image";
import { router, type Href } from "expo-router";
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from "react-native";

export default function MessagesScreen() {
  const { conversations, loading, error } = useConversations();

  return (
    <View style={styles.screen}>
      <Text style={styles.title}>Messages</Text>
      <Text style={styles.subtitle}>Conversations about shared items</Text>
      {loading ? (
        <ActivityIndicator color={COLORS.sharedBlue} size="large" style={styles.center} />
      ) : error ? (
        <View style={styles.center}><Text style={styles.error}>{error}</Text></View>
      ) : (
        <FlatList
          data={conversations}
          keyExtractor={(conversation) => conversation.conversationId}
          contentContainerStyle={conversations.length ? styles.list : styles.emptyList}
          renderItem={({ item }) => <ConversationRow conversation={item} />}
          ListEmptyComponent={
            <View style={styles.center}>
              <Ionicons name="chatbubbles-outline" size={44} color={COLORS.subtitle} />
              <Text style={styles.emptyTitle}>No messages yet</Text>
              <Text style={styles.emptyText}>Messages about listings will appear here.</Text>
            </View>
          }
        />
      )}
    </View>
  );
}

function ConversationRow({ conversation }: { conversation: Conversation }) {
  const openConversation = () => router.push({
    pathname: "/conversation/[id]",
    params: { id: conversation.conversationId },
  } as unknown as Href);

  return (
    <Pressable onPress={openConversation} style={styles.row}>
      {conversation.listingImageUrl ? (
        <Image source={{ uri: conversation.listingImageUrl }} style={styles.image} contentFit="cover" />
      ) : (
        <View style={[styles.image, styles.imagePlaceholder]}>
          <Ionicons name="cube-outline" size={24} color={COLORS.subtitle} />
        </View>
      )}
      <View style={styles.copy}>
        <Text style={styles.listingTitle} numberOfLines={1}>{conversation.listingTitle}</Text>
        <Text style={styles.preview} numberOfLines={1}>
          {conversation.lastMessageText ?? "Start the conversation"}
        </Text>
      </View>
      <Ionicons name="chevron-forward" size={20} color={COLORS.subtitle} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.background, paddingTop: 58, paddingHorizontal: 22 },
  title: { color: COLORS.white, fontSize: 28, fontWeight: "800" },
  subtitle: { color: COLORS.subtitle, fontSize: 14, marginTop: 5, marginBottom: 20 },
  list: { paddingBottom: 35 },
  emptyList: { flexGrow: 1 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", paddingBottom: 80 },
  error: { color: COLORS.danger, textAlign: "center" },
  emptyTitle: { color: COLORS.white, fontSize: 20, fontWeight: "800", marginTop: 12 },
  emptyText: { color: COLORS.subtitle, fontSize: 14, marginTop: 7, textAlign: "center" },
  row: { flexDirection: "row", alignItems: "center", gap: 13, paddingVertical: 13, borderBottomWidth: 1, borderBottomColor: COLORS.divider },
  image: { width: 54, height: 54, borderRadius: 11, backgroundColor: COLORS.mutedBackground },
  imagePlaceholder: { alignItems: "center", justifyContent: "center" },
  copy: { flex: 1 },
  listingTitle: { color: COLORS.white, fontSize: 16, fontWeight: "800" },
  preview: { color: COLORS.subtitle, fontSize: 14, marginTop: 5 },
});
