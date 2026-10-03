import Ionicons from "@expo/vector-icons/Ionicons";
import { Image } from "expo-image";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { COLORS } from "@/constants/colors";

type Props = {
  photoURL?: string | null;
  displayName?: string | null;
  size?: number;
  editable?: boolean;
  onPress?: () => void;
};

export default function ProfileAvatar({
  photoURL,
  displayName,
  size = 112,
  editable = false,
  onPress,
}: Props) {
  const safeDisplayName = displayName?.trim() || "SharedShed";

  const initials =
    safeDisplayName
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0])
      .join("")
      .toUpperCase() || "S";

  const avatar = photoURL ? (
    <Image
      source={{ uri: photoURL }}
      style={[
        styles.image,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
        },
      ]}
      contentFit="cover"
      transition={180}
    />
  ) : (
    <View
      style={[
        styles.fallback,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
        },
      ]}
    >
      <Text
        style={[
          styles.initials,
          {
            fontSize: size * 0.32,
          },
        ]}
      >
        {initials}
      </Text>
    </View>
  );

  return (
    <Pressable
      disabled={!editable && !onPress}
      onPress={onPress}
      accessibilityRole={editable || onPress ? "button" : "image"}
      accessibilityLabel={
        editable
          ? "Change profile photo"
          : onPress
            ? `View ${safeDisplayName}'s profile`
            : `${safeDisplayName}'s profile photo`
      }
    >
      {avatar}

      {editable && (
        <View style={styles.editBadge}>
          <Ionicons name="camera" size={17} color={COLORS.buttonText} />
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  image: {
    borderWidth: 3,
    borderColor: COLORS.sharedBlue,
    backgroundColor: COLORS.mutedBackground,
  },

  fallback: {
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: COLORS.mutedBackground,
    borderWidth: 3,
    borderColor: COLORS.sharedBlue,
  },

  initials: {
    color: COLORS.sharedBlue,
    fontWeight: "800",
  },

  editBadge: {
    position: "absolute",
    right: 1,
    bottom: 3,
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: COLORS.shedYellow,
    borderWidth: 3,
    borderColor: COLORS.background,
  },
});
