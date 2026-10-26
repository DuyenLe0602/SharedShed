import FirebaseEnvironmentGate from "@/components/FirebaseEnvironmentGate";
import { router, Stack, useSegments, type Href } from "expo-router";
import { StatusBar } from "expo-status-bar";
import "react-native-reanimated";
import { ProfileProvider, useProfileContext } from "@/context/ProfileContext";
import { useEffect, type PropsWithChildren } from "react";

function AuthGate({ children }: PropsWithChildren) {
  const { user, profile, loading } = useProfileContext();
  const segments = useSegments();

  useEffect(() => {
    if (loading) return;
    const rootSegment = String(segments[0] ?? "");
    const inAuth = rootSegment === "(auth)";
    const inOnboarding = rootSegment === "onboarding";

    if (!user && !inAuth) {
      console.info("[AuthGate] Redirecting signed-out user to login");
      router.replace("/(auth)/login");
    } else if (user && profile && !profile.onboardingCompleted && !inOnboarding) {
      console.info("[AuthGate] Redirecting incomplete profile to onboarding");
      router.replace("/onboarding" as Href);
    } else if (user && profile?.onboardingCompleted && (inAuth || inOnboarding || !rootSegment)) {
      console.info("[AuthGate] Redirecting completed profile to home");
      router.replace("/(tabs)/home");
    }
  }, [loading, profile, segments, user]);

  return children;
}

export default function RootLayout() {
  return (
    <FirebaseEnvironmentGate>
    <ProfileProvider>
      <AuthGate>
        <Stack screenOptions={{ headerShown: false }}>
          <Stack.Screen name="index" />
          <Stack.Screen name="(auth)" />
          <Stack.Screen name="onboarding" options={{ gestureEnabled: false }} />
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="item/[id]" />
          <Stack.Screen name="conversation/[id]" />
          <Stack.Screen name="profile/edit" />
          <Stack.Screen name="profile/[uid]" />
        </Stack>
        <StatusBar style="light" />
      </AuthGate>
    </ProfileProvider>
    </FirebaseEnvironmentGate>
  );
}
