import EditProfileForm from "@/components/profile/EditProfileForm";
import ProfileAvatar from "@/components/profile/ProfileAvatar";
import { COLORS } from "@/constants/colors";
import { useProfileContext } from "@/context/ProfileContext";
import { uploadCurrentUserAvatar } from "@/services/user-profile";
import Ionicons from "@expo/vector-icons/Ionicons";
import * as ImagePicker from "expo-image-picker";
import { router } from "expo-router";
import { useState } from "react";
import { Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

export default function EditProfileScreen() {
  const { profile, save } = useProfileContext();
  const [selectedImage, setSelectedImage] = useState<{ uri: string; mimeType?: string } | null>(null);
  const [saving, setSaving] = useState(false);

  if (!profile) return <View style={styles.center}><Text style={styles.error}>Your profile is not available.</Text></View>;

  const pickImage = async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert("Photo access needed", "Allow SharedShed to access your photos to choose a profile picture.");
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], allowsEditing: true, aspect: [1, 1], quality: 0.8 });
    if (!result.canceled) setSelectedImage({ uri: result.assets[0].uri, mimeType: result.assets[0].mimeType });
  };

  const submit = async (values: Parameters<typeof save>[0]) => {
    setSaving(true);
    try {
      const profilePhotoPath = selectedImage ? await uploadCurrentUserAvatar(selectedImage.uri, selectedImage.mimeType) : undefined;
      await save(values, profilePhotoPath);
      router.back();
    } catch (cause) {
      Alert.alert("Could not save profile", cause instanceof Error ? cause.message : "Please check your connection and try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
        <View style={styles.header}><Pressable onPress={() => router.back()} style={styles.back}><Ionicons name="chevron-back" size={25} color={COLORS.white} /></Pressable><Text style={styles.title}>Edit profile</Text><View style={styles.spacer} /></View>
        <View style={styles.avatar}><ProfileAvatar photoURL={selectedImage?.uri || profile.photoURL} displayName={profile.displayName} editable onPress={() => void pickImage()} /><Text style={styles.changePhoto}>Change profile photo</Text></View>
        <EditProfileForm initialValues={{ displayName: profile.displayName, username: profile.username, bio: profile.bio, location: profile.location }} currentUsername={profile.username} saving={saving} onSubmit={submit} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.background }, content: { paddingTop: 54 }, center: { flex: 1, backgroundColor: COLORS.background, justifyContent: "center", alignItems: "center" }, error: { color: COLORS.white },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 18 }, back: { width: 42, height: 42, justifyContent: "center" }, spacer: { width: 42 }, title: { color: COLORS.white, fontSize: 19, fontWeight: "800" }, avatar: { alignItems: "center", marginVertical: 26 }, changePhoto: { color: COLORS.sharedBlue, fontSize: 14, fontWeight: "700", marginTop: 10 },
});
