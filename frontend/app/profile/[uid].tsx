import UserProfileScreen from "@/screens/UserProfileScreen";
import { useLocalSearchParams } from "expo-router";

export default function PublicProfileScreen() {
  const { uid } = useLocalSearchParams<{ uid: string }>();
  return <UserProfileScreen uid={uid} />;
}
