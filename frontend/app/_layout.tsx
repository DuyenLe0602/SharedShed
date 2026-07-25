import { ProfileProvider, useProfileContext } from "@/context/ProfileContext";
import { router, Stack, useSegments, type Href } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect, type PropsWithChildren } from "react";
import "react-native-reanimated";

function AuthGate({ children }: PropsWithChildren) {
  const { user, profile, loading } = useProfileContext();
  const segments = useSegments();
  const onboardingCompleted = profile?.onboardingCompleted;

  useEffect(() => {
    if (loading) return;

    const rootSegment = String(segments[0] ?? "");
    const inAuth = rootSegment === "(auth)";
    const inOnboarding = rootSegment === "onboarding";

    if (!user && !inAuth) {
      console.info("[AuthGate] Redirecting signed-out user to login");
      router.replace("/(auth)/login");
    } else if (user && onboardingCompleted === false && !inOnboarding) {
      console.info("[AuthGate] Redirecting incomplete profile to onboarding");
      router.replace("/onboarding" as Href);
    } else if (
      user &&
      onboardingCompleted === true &&
      (inAuth || inOnboarding || !rootSegment)
    ) {
      console.info("[AuthGate] Redirecting completed profile to home");
      router.replace("/(tabs)/home");
    }
  }, [loading, onboardingCompleted, segments, user]);

  return children;
}

export default function RootLayout() {
  return (
    <ProfileProvider>
      <AuthGate>
        <Stack screenOptions={{ headerShown: false }}>
          <Stack.Screen name="index" />
          <Stack.Screen name="(auth)" />
          <Stack.Screen name="onboarding" options={{ gestureEnabled: false }} />
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="item/[id]" />
          <Stack.Screen name="profile/edit" />
          <Stack.Screen name="profile/[uid]" />
        </Stack>
        <StatusBar style="light" />
      </AuthGate>
    </ProfileProvider>
  );
}
