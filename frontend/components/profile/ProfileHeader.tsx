import { COLORS } from "@/constants/colors";
import type { UserProfile } from "@/types/user-profile";
import Ionicons from "@expo/vector-icons/Ionicons";
import { StyleSheet, Text, View } from "react-native";
import ProfileAvatar from "./ProfileAvatar";

export default function ProfileHeader({ profile }: { profile: UserProfile }) {
  const createdAtDate = profile.createdAt ? new Date(profile.createdAt) : null;
  const memberSince = createdAtDate && !Number.isNaN(createdAtDate.getTime()) ? createdAtDate.toLocaleDateString(undefined, { month: "long", year: "numeric", }) : "Recently";
  return (
    <View style={styles.container}>
      <ProfileAvatar photoURL={profile.photoURL} displayName={profile.displayName} />
      <Text style={styles.name}>{profile.displayName}</Text>
      {profile.username && <Text style={styles.username}>@{profile.username}</Text>}
      <Text style={[styles.bio, !profile.bio && styles.placeholder]}>{profile.bio || "No bio yet"}</Text>
      <View style={styles.details}>
        <View style={styles.detail}><Ionicons name="location-outline" size={16} color={COLORS.subtitle} /><Text style={styles.detailText}>{profile.location || "Location not added"}</Text></View>
        <View style={styles.detail}><Ionicons name="calendar-outline" size={16} color={COLORS.subtitle} /><Text style={styles.detailText}>Member since {memberSince}</Text></View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { alignItems: "center", paddingHorizontal: 24 },
  name: { color: COLORS.white, fontSize: 26, fontWeight: "800", marginTop: 14 },
  username: { color: COLORS.sharedBlue, fontSize: 15, marginTop: 3 },
  bio: { color: COLORS.white, textAlign: "center", fontSize: 15, lineHeight: 22, marginTop: 15, maxWidth: 360 },
  placeholder: { color: COLORS.subtitle, fontStyle: "italic" },
  details: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: 14, marginTop: 15 },
  detail: { flexDirection: "row", alignItems: "center", gap: 5 },
  detailText: { color: COLORS.subtitle, fontSize: 13 },
});
