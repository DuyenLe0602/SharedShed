import { COLORS } from "@/constants/colors";
import { useState } from "react";
import { Modal, Pressable, StyleSheet, Text, View, type StyleProp, type TextStyle } from "react-native";

export default function ListingHistoryNotice({ notice, fallbackStyle }: {
  notice: string | null;
  fallbackStyle: StyleProp<TextStyle>;
}) {
  const [open, setOpen] = useState(false);
  if (!notice) return null;
  if (!notice.startsWith("Historical item details could not be verified.")) {
    return <Text accessibilityRole="alert" style={fallbackStyle}>{notice}</Text>;
  }
  return <>
    <Pressable style={styles.info} hitSlop={8} accessibilityRole="button"
      accessibilityLabel="Listing details may have changed"
      accessibilityHint="Opens an explanation about current listing information and agreed reservation details"
      onPress={() => setOpen(true)}>
      <Text accessible={false} style={styles.icon}>ⓘ</Text>
      <Text style={styles.label}>Listing details may have changed</Text>
    </Pressable>
    <Modal transparent visible={open} animationType="fade" onRequestClose={() => setOpen(false)}>
      <View style={styles.overlay}>
        <View style={styles.dialog} accessibilityViewIsModal>
          <Text accessibilityRole="header" style={styles.title}>Listing details</Text>
          <Text style={styles.explanation}>{notice}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Close listing details explanation"
            style={styles.close} onPress={() => setOpen(false)}>
            <Text style={styles.closeText}>Close</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  </>;
}

const styles = StyleSheet.create({
  info: { flexDirection: "row", alignItems: "center", alignSelf: "flex-start", gap: 5 },
  icon: { color: COLORS.subtitle, fontSize: 14 },
  label: { color: COLORS.subtitle, fontSize: 12, flexShrink: 1 },
  overlay: { flex: 1, justifyContent: "center", alignItems: "center", padding: 24, backgroundColor: "rgba(0,0,0,0.65)" },
  dialog: { width: "100%", maxWidth: 340, padding: 20, gap: 14, borderRadius: 14, backgroundColor: COLORS.cardBackground, borderWidth: 1, borderColor: COLORS.divider },
  title: { color: COLORS.white, fontSize: 16, fontWeight: "700" },
  explanation: { color: COLORS.subtitle, fontSize: 14, lineHeight: 21 },
  close: { alignSelf: "flex-end", padding: 8 },
  closeText: { color: COLORS.sharedBlue, fontWeight: "700" },
});
