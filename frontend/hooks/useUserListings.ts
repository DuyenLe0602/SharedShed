import { subscribeToAvailableListings } from "@/services/listing-service";
import type { Listing } from "@/types/listing";
import { useEffect, useState } from "react";

export function useUserListings(uid?: string) {
  const [state, setState] = useState<{
    uid?: string; listings: Listing[]; loading: boolean; error: string | null;
  }>({ uid, listings: [], loading: Boolean(uid), error: null });

  useEffect(() => {
    if (!uid) return;
    return subscribeToAvailableListings(
      listings => setState({ uid, listings, loading: false, error: null }),
      error => setState({ uid, listings: [], loading: false, error: error.message }),
      uid,
    );
  }, [uid]);

  // Do not display the previous user's listings while a new profile loads.
  return state.uid === uid ? state : {
    listings: [], loading: Boolean(uid), error: null,
  };
}
