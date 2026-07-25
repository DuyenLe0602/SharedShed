import { auth } from "@/lib/firebase";
import {
  completeCurrentUserOnboarding,
  ensureCurrentUserProfile,
  updateCurrentUserProfile,
} from "@/services/user-profile";
import type { EditableProfile, UserProfile } from "@/types/user-profile";
import { onAuthStateChanged, type User } from "firebase/auth";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type PropsWithChildren,
} from "react";

type ProfileContextValue = {
  user: User | null;
  profile: UserProfile | null;
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  save: (values: EditableProfile, profilePhotoPath?: string | null) => Promise<void>;
  completeOnboarding: (values: EditableProfile, profilePhotoPath?: string | null) => Promise<void>;
};

const ProfileContext = createContext<ProfileContextValue | null>(null);

export function ProfileProvider({ children }: PropsWithChildren) {
  const [user, setUser] = useState<User | null>(auth.currentUser);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let requestId = 0;
    return onAuthStateChanged(auth, async (nextUser) => {
      const currentRequest = ++requestId;
      console.info(nextUser ? "[AuthState] Authenticated user detected" : "[AuthState] Signed-out state detected");
      setUser(nextUser);
      setError(null);
      if (!nextUser) {
        setProfile(null);
        setLoading(false);
        return;
      }
      setLoading(true);
      try {
        console.info("[AuthState] Initializing profile…");
        const initializedProfile = await ensureCurrentUserProfile(nextUser);
        if (currentRequest !== requestId) return;
        setProfile(initializedProfile);
        console.info("[AuthState] ✓ Profile available in context");
      } catch (cause) {
        if (currentRequest !== requestId) return;
        console.error("[AuthState] ✗ Profile initialization failed", cause);
        setProfile(null);
        setError(cause instanceof Error ? cause.message : "Could not load your profile.");
      } finally {
        if (currentRequest === requestId) setLoading(false);
      }
    });
  }, []);

  const refresh = useCallback(async () => {
    if (!auth.currentUser) return;
    setError(null);
    setLoading(true);
    try {
      console.info("[ProfileInit] Retrying profile initialization…");
      setProfile(await ensureCurrentUserProfile(auth.currentUser));
      console.info("[ProfileInit] ✓ Retry succeeded");
    } catch (cause) {
      console.error("[ProfileInit] ✗ Retry failed", cause);
      setError(cause instanceof Error ? cause.message : "Could not refresh your profile.");
      throw cause;
    } finally {
      setLoading(false);
    }
  }, []);

  const save = useCallback(async (values: EditableProfile, profilePhotoPath?: string | null) => {
    const updated = await updateCurrentUserProfile(values, profilePhotoPath);
    setProfile(updated);
  }, []);

  const completeOnboarding = useCallback(async (values: EditableProfile, profilePhotoPath?: string | null) => {
    const updated = await completeCurrentUserOnboarding(values, profilePhotoPath);
    console.info("[ProfileContext] onboarding completed:", updated.onboardingCompleted);
    setProfile(updated);
  }, [],);

  const value = useMemo(
    () => ({ user, profile, loading, error, refresh, save, completeOnboarding }),
    [user, profile, loading, error, refresh, save, completeOnboarding],
  );
  return <ProfileContext.Provider value={value}>{children}</ProfileContext.Provider>;
}

export function useProfileContext() {
  const context = useContext(ProfileContext);
  if (!context) throw new Error("useProfileContext must be used inside ProfileProvider.");
  return context;
}
