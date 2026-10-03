import { useProfileContext } from "@/context/ProfileContext";
import { subscribeToAvailableListings } from "@/services/listing-service";
import type { Listing } from "@/types/listing";
import { useEffect, useState } from "react";

export function useListings() {
  const { user, loading: authLoading } = useProfileContext();
  const [listings, setListings] = useState<Listing[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (authLoading) {
      setLoading(true);
      return;
    }
    if (!user) {
      setListings([]);
      setError(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    return subscribeToAvailableListings((next) => {
      setListings(next);
      setError(null);
      setLoading(false);
    }, (cause) => {
      setError(cause.message || "Could not load listings.");
      setLoading(false);
    });
  }, [authLoading, user]);
  return { listings, loading, error };
}
