import EditProfileForm from "@/components/profile/EditProfileForm";
import ProfileAvatar from "@/components/profile/ProfileAvatar";
import { COLORS } from "@/constants/colors";
import { useProfileContext } from "@/context/ProfileContext";
import { uploadCurrentUserAvatar } from "@/services/user-profile";
import * as ImagePicker from "expo-image-picker";
import { useRouter } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

export default function OnboardingScreen() {
  const { user, profile, loading, error, refresh, completeOnboarding } = useProfileContext();
  const [selectedImage, setSelectedImage] = useState<{ uri: string; mimeType?: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const router = useRouter();

  if (loading) return <View style={styles.center}><ActivityIndicator size="large" color={COLORS.sharedBlue} /><Text style={styles.muted}>Preparing your profile…</Text></View>;
  if (error || !user || !profile) {
    return (
      <View style={styles.center}>
        <Text style={styles.errorTitle}>We couldn&apos;t finish setting up your profile.</Text>
        <Text style={styles.errorDetail}>Check your connection and try again.</Text>
        <Pressable style={styles.retryButton} onPress={() => void refresh().catch(() => undefined)} accessibilityRole="button">
          <Text style={styles.retryText}>Retry</Text>
        </Pressable>
      </View>
    );
  }

  const pickImage = async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert("Photo access needed", "Allow SharedShed to access your photos to choose a profile picture.");
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], allowsEditing: true, aspect: [1, 1], quality: 0.8 });
    if (!result.canceled) setSelectedImage({ uri: result.assets[0].uri, mimeType: result.assets[0].mimeType });
  };

  const submit = async (values: Parameters<typeof completeOnboarding>[0]) => {
    setSaving(true);
    try {
      const profilePhotoPath = selectedImage ? await uploadCurrentUserAvatar(selectedImage.uri, selectedImage.mimeType) : undefined;
      await completeOnboarding(values, profilePhotoPath);
      console.info("[Onboarding] ✓ Setup complete; navigating home");
      router.replace("/(tabs)/home");
    } catch (error) {
      Alert.alert("Could not finish setup", error instanceof Error ? error.message : "Please check your connection and try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text style={styles.eyebrow}>WELCOME TO SHAREDSHED</Text>
        <Text style={styles.title}>Set up your profile</Text>
        <Text style={styles.subtitle}>Help neighbors know who they’re sharing with. You can change these details later.</Text>
        <View style={styles.avatar}>
          <ProfileAvatar photoURL={selectedImage?.uri || profile.photoURL} displayName={profile.displayName} editable onPress={() => void pickImage()} />
          <Pressable onPress={() => void pickImage()}><Text style={styles.photoText}>{selectedImage || profile.profilePhotoPath ? "Change photo" : "Add a profile photo"}</Text></Pressable>
          <Text style={styles.optional}>Optional</Text>
        </View>
        <EditProfileForm
          key={`${profile.uid}:${profile.username ?? "new"}`}
          initialValues={{ displayName: profile.displayName, username: profile.username, bio: profile.bio, location: profile.location }}
          currentUsername={profile.username}
          saving={saving}
          submitTitle="Finish setup"
          onSubmit={submit}
        />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.background }, content: { paddingTop: 64, paddingBottom: 30 },
  center: { flex: 1, backgroundColor: COLORS.background, alignItems: "center", justifyContent: "center", paddingHorizontal: 28 },
  muted: { color: COLORS.subtitle, marginTop: 13 },
  errorTitle: { color: COLORS.white, fontSize: 19, fontWeight: "800", textAlign: "center" },
  errorDetail: { color: COLORS.subtitle, fontSize: 14, textAlign: "center", marginTop: 8 },
  retryButton: { backgroundColor: COLORS.shedYellow, borderRadius: 12, paddingHorizontal: 30, paddingVertical: 14, marginTop: 22 },
  retryText: { color: COLORS.buttonText, fontSize: 15, fontWeight: "800" },
  eyebrow: { color: COLORS.sharedBlue, fontSize: 12, letterSpacing: 1.4, fontWeight: "800", textAlign: "center" },
  title: { color: COLORS.white, fontSize: 30, fontWeight: "800", textAlign: "center", marginTop: 8 },
  subtitle: { color: COLORS.subtitle, fontSize: 15, lineHeight: 21, textAlign: "center", marginTop: 9, paddingHorizontal: 32 },
  avatar: { alignItems: "center", marginVertical: 25 }, photoText: { color: COLORS.sharedBlue, fontWeight: "700", marginTop: 10 }, optional: { color: COLORS.subtitle, fontSize: 12, marginTop: 3 },
});
