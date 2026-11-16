import FirebaseEnvironmentGate from "@/components/FirebaseEnvironmentGate";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import "react-native-reanimated";
import { ProfileProvider, useProfileContext } from "@/context/ProfileContext";
import { TermsProvider, useTerms } from "@/context/TermsContext";

function Navigator() {
  const { user, profile, loading } = useProfileContext();
  const access = useTerms();
  const ready = !loading && !access.loading && !access.error;
  const allowed = ready && Boolean(user && profile) && access.accepted;
  return <>
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="index" />
      <Stack.Screen name="terms" />
      <Stack.Protected guard={ready && !user} redirectTo="/">
        <Stack.Screen name="(auth)" />
      </Stack.Protected>
      <Stack.Protected guard={allowed} redirectTo="/">
        <Stack.Protected guard={!profile?.onboardingCompleted} redirectTo="/">
          <Stack.Screen name="onboarding" options={{ gestureEnabled: false }} />
        </Stack.Protected>
        <Stack.Protected guard={Boolean(profile?.onboardingCompleted)} redirectTo="/">
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="item/[id]" />
          <Stack.Screen name="conversation/[id]" />
          <Stack.Screen name="profile/edit" />
          <Stack.Screen name="profile/[uid]" />
          <Stack.Screen name="profile/listings" />
          <Stack.Screen name="listing/[id]/edit" />
          <Stack.Screen name="notifications" />
        </Stack.Protected>
      </Stack.Protected>
    </Stack>
    <StatusBar style="light" />
  </>;
}
export default function RootLayout() {
  return <FirebaseEnvironmentGate><ProfileProvider><TermsProvider><Navigator /></TermsProvider></ProfileProvider></FirebaseEnvironmentGate>;
}
