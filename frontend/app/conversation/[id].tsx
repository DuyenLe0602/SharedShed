import ProfileAvatar from "@/components/profile/ProfileAvatar";
import { COLORS } from "@/constants/colors";
import { useProfileContext } from "@/context/ProfileContext";
import { useMessages } from "@/hooks/useMessages";
import { useUserProfile } from "@/hooks/useUserProfile";
import { sendTextMessage } from "@/services/messaging-service";
import type { ChatMessage } from "@/types/messaging";
import Ionicons from "@expo/vector-icons/Ionicons";
import { router, useLocalSearchParams, type Href } from "expo-router";
import { useRef, useState } from "react";
import { ActivityIndicator, Alert, FlatList, KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, TextInput, View } from "react-native";

export default function ConversationScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user } = useProfileContext();
  const { conversation, messages, loading, error } = useMessages(id);
  const otherUid = conversation?.participantUids.find((uid) => uid !== user?.uid);
  const participant = useUserProfile(otherUid);
  const otherProfile = otherUid ? participant.profile : null;
  const otherName = otherProfile?.displayName || "SharedShed User";
  const otherUsername = otherProfile?.username ? `@${otherProfile.username}` : null;
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const listRef = useRef<FlatList<ChatMessage>>(null);

  const openProfile = () => {
    if (!otherUid) return;
    router.push({ pathname: "/profile/[uid]", params: { uid: otherUid } } as unknown as Href);
  };

  const send = async () => {
    if (!id || !text.trim() || sending) return;
    const pending = text;
    setText("");
    setSending(true);
    try {
      await sendTextMessage(id, pending);
    } catch (cause) {
      setText(pending);
      Alert.alert("Message not sent", cause instanceof Error ? cause.message : "Check your connection and try again.");
    } finally {
      setSending(false);
    }
  };

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === "ios" ? "padding" : undefined} keyboardVerticalOffset={10}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} style={styles.back} accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={25} color={COLORS.white} />
        </Pressable>
        <Pressable disabled={!otherUid} onPress={openProfile} style={styles.person} accessibilityRole="button" accessibilityLabel={`View ${otherName}'s profile`}>
          <ProfileAvatar photoURL={otherProfile?.photoURL} displayName={otherName} size={38} />
          <View style={styles.headerCopy}>
            <Text style={styles.name} numberOfLines={1}>{otherUsername || otherName}</Text>
            <Text style={styles.listingTitle} numberOfLines={1}>{conversation?.listingTitle || "Conversation"}</Text>
          </View>
        </Pressable>
        <View style={styles.spacer} />
      </View>

      {loading ? (
        <ActivityIndicator color={COLORS.sharedBlue} style={styles.loader} />
      ) : (
        <FlatList
          ref={listRef}
          data={messages}
          keyExtractor={(item) => item.messageId}
          contentContainerStyle={styles.messages}
          onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: true })}
          ListEmptyComponent={<Text style={styles.empty}>Send a message to start the conversation.</Text>}
          renderItem={({ item, index }) => {
            const mine = item.senderUid === user?.uid;
            const startsGroup = index === 0 || messages[index - 1]?.senderUid !== item.senderUid;
            if (mine) {
              return <View style={[styles.bubble, styles.mine]}><Text style={[styles.messageText, styles.mineText]}>{item.text}</Text></View>;
            }
            return (
              <View style={[styles.incomingRow, startsGroup && styles.groupStart]}>
                <ProfileAvatar photoURL={otherProfile?.photoURL} displayName={otherName} size={32} onPress={otherUid ? openProfile : undefined} />
                <View style={styles.incomingCopy}>
                  {startsGroup && <Pressable onPress={openProfile} disabled={!otherUid}><Text style={styles.senderName}>{otherUsername || otherName}</Text></Pressable>}
                  <View style={[styles.bubble, styles.theirs]}><Text style={styles.messageText}>{item.text}</Text></View>
                </View>
              </View>
            );
          }}
        />
      )}
      {error && <Text style={styles.error}>{error}</Text>}
      <View style={styles.composer}>
        <TextInput value={text} onChangeText={setText} placeholder="Write a message…" placeholderTextColor={COLORS.subtitle} multiline maxLength={2000} style={styles.input} />
        <Pressable disabled={!text.trim() || sending} onPress={() => void send()} style={[styles.send, (!text.trim() || sending) && styles.sendDisabled]}>
          {sending ? <ActivityIndicator color={COLORS.buttonText} /> : <Ionicons name="send" size={19} color={COLORS.buttonText} />}
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.background },
  header: { paddingTop: 52, paddingBottom: 12, paddingHorizontal: 16, flexDirection: "row", alignItems: "center", borderBottomWidth: 1, borderBottomColor: COLORS.divider },
  back: { width: 42 },
  spacer: { width: 42 },
  person: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10 },
  headerCopy: { minWidth: 0, maxWidth: "72%" },
  name: { color: COLORS.white, fontSize: 15, fontWeight: "800" },
  listingTitle: { color: COLORS.subtitle, fontSize: 11, marginTop: 2 },
  loader: { flex: 1 },
  messages: { flexGrow: 1, justifyContent: "flex-end", padding: 16, gap: 6 },
  empty: { color: COLORS.subtitle, textAlign: "center", marginBottom: 30 },
  incomingRow: { maxWidth: "84%", flexDirection: "row", alignItems: "flex-end", gap: 8 },
  incomingCopy: { flexShrink: 1, alignItems: "flex-start" },
  groupStart: { marginTop: 5 },
  senderName: { color: COLORS.subtitle, fontSize: 11, fontWeight: "700", marginLeft: 4, marginBottom: 4 },
  bubble: { maxWidth: "78%", borderRadius: 17, paddingHorizontal: 13, paddingVertical: 10 },
  mine: { alignSelf: "flex-end", backgroundColor: COLORS.sharedBlue, borderBottomRightRadius: 5 },
  theirs: { maxWidth: "100%", backgroundColor: COLORS.mutedBackground, borderBottomLeftRadius: 5 },
  messageText: { color: COLORS.white, fontSize: 15, lineHeight: 20 },
  mineText: { color: COLORS.buttonText },
  error: { color: COLORS.danger, textAlign: "center", padding: 6 },
  composer: { flexDirection: "row", alignItems: "flex-end", gap: 10, padding: 12, borderTopWidth: 1, borderTopColor: COLORS.divider },
  input: { flex: 1, maxHeight: 110, backgroundColor: COLORS.inputBackground, color: COLORS.white, borderRadius: 20, paddingHorizontal: 15, paddingVertical: 10 },
  send: { width: 42, height: 42, borderRadius: 21, backgroundColor: COLORS.shedYellow, alignItems: "center", justifyContent: "center" },
  sendDisabled: { opacity: 0.4 },
});
