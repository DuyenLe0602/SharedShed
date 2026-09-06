import { useProfileContext } from "@/context/ProfileContext";
import { getUserProfile } from "@/services/user-profile";
import type { UserProfile } from "@/types/user-profile";
import { useCallback, useEffect, useState } from "react";

export function useUserProfile(uid?: string) {
  const current = useProfileContext();
  const isCurrentUser = !uid || uid === current.user?.uid;
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(!isCurrentUser);
  const [error, setError] = useState<string | null>(null);

  const loadOtherUser = useCallback(async () => {
    if (!uid || isCurrentUser) return;
    setLoading(true);
    setError(null);
    setProfile(null);
    try {
      setProfile(await getUserProfile(uid));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load this profile.");
    } finally {
      setLoading(false);
    }
  }, [uid, isCurrentUser]);

  useEffect(() => { void loadOtherUser(); }, [loadOtherUser]);

  return isCurrentUser
    ? { profile: current.profile, loading: current.loading, error: current.error, refresh: current.refresh, isCurrentUser }
    : { profile, loading, error, refresh: loadOtherUser, isCurrentUser };
}
