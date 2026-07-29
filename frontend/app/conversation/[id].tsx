import { COLORS } from "@/constants/colors";
import { useProfileContext } from "@/context/ProfileContext";
import { useMessages } from "@/hooks/useMessages";
import { sendTextMessage } from "@/services/messaging-service";
import Ionicons from "@expo/vector-icons/Ionicons";
import { router, useLocalSearchParams } from "expo-router";
import { useRef, useState } from "react";
import { ActivityIndicator, Alert, FlatList, KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, TextInput, View } from "react-native";

export default function ConversationScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user } = useProfileContext();
  const { conversation, messages, loading, error } = useMessages(id);
  const [text, setText] = useState(""); const [sending, setSending] = useState(false); const listRef = useRef<FlatList>(null);
  const send = async () => { if (!id || !text.trim() || sending) return; const pending = text; setText(""); setSending(true); try { await sendTextMessage(id, pending); } catch (cause) { setText(pending); Alert.alert("Message not sent", cause instanceof Error ? cause.message : "Check your connection and try again."); } finally { setSending(false); } };
  return <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === "ios" ? "padding" : undefined} keyboardVerticalOffset={10}>
    <View style={styles.header}><Pressable onPress={() => router.back()} style={styles.back}><Ionicons name="chevron-back" size={25} color={COLORS.white} /></Pressable><View style={styles.headerCopy}><Text style={styles.title} numberOfLines={1}>{conversation?.listingTitle || "Conversation"}</Text><Text style={styles.subtitle}>SharedShed message</Text></View><View style={styles.spacer} /></View>
    {loading ? <ActivityIndicator color={COLORS.sharedBlue} style={styles.loader} /> : <FlatList ref={listRef} data={messages} keyExtractor={(item) => item.messageId} contentContainerStyle={styles.messages} onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: true })} ListEmptyComponent={<Text style={styles.empty}>Send a message to start the conversation.</Text>} renderItem={({ item }) => { const mine = item.senderUid === user?.uid; return <View style={[styles.bubble, mine ? styles.mine : styles.theirs]}><Text style={[styles.messageText, mine && styles.mineText]}>{item.text}</Text></View>; }} />}
    {error && <Text style={styles.error}>{error}</Text>}
    <View style={styles.composer}><TextInput value={text} onChangeText={setText} placeholder="Write a message…" placeholderTextColor={COLORS.subtitle} multiline maxLength={2000} style={styles.input} /><Pressable disabled={!text.trim() || sending} onPress={() => void send()} style={[styles.send, (!text.trim() || sending) && styles.sendDisabled]}>{sending ? <ActivityIndicator color={COLORS.buttonText} /> : <Ionicons name="send" size={19} color={COLORS.buttonText} />}</Pressable></View>
  </KeyboardAvoidingView>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.background }, header: { paddingTop: 52, paddingBottom: 12, paddingHorizontal: 16, flexDirection: "row", alignItems: "center", borderBottomWidth: 1, borderBottomColor: COLORS.divider }, back: { width: 42 }, spacer: { width: 42 }, headerCopy: { flex: 1, alignItems: "center" }, title: { color: COLORS.white, fontSize: 16, fontWeight: "800" }, subtitle: { color: COLORS.subtitle, fontSize: 11, marginTop: 2 }, loader: { flex: 1 }, messages: { flexGrow: 1, justifyContent: "flex-end", padding: 16, gap: 8 }, empty: { color: COLORS.subtitle, textAlign: "center", marginBottom: 30 }, bubble: { maxWidth: "78%", borderRadius: 17, paddingHorizontal: 13, paddingVertical: 10 }, mine: { alignSelf: "flex-end", backgroundColor: COLORS.sharedBlue, borderBottomRightRadius: 5 }, theirs: { alignSelf: "flex-start", backgroundColor: COLORS.mutedBackground, borderBottomLeftRadius: 5 }, messageText: { color: COLORS.white, fontSize: 15, lineHeight: 20 }, mineText: { color: COLORS.buttonText }, error: { color: COLORS.danger, textAlign: "center", padding: 6 }, composer: { flexDirection: "row", alignItems: "flex-end", gap: 10, padding: 12, borderTopWidth: 1, borderTopColor: COLORS.divider }, input: { flex: 1, maxHeight: 110, backgroundColor: COLORS.inputBackground, color: COLORS.white, borderRadius: 20, paddingHorizontal: 15, paddingVertical: 10 }, send: { width: 42, height: 42, borderRadius: 21, backgroundColor: COLORS.shedYellow, alignItems: "center", justifyContent: "center" }, sendDisabled: { opacity: 0.4 },
});
