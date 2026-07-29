import { subscribeToAvailableListings } from "@/services/listing-service";
import type { Listing } from "@/types/listing";
import { useEffect, useState } from "react";

export function useListings() {
  const [listings, setListings] = useState<Listing[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => subscribeToAvailableListings((next) => {
    setListings(next);
    setError(null);
    setLoading(false);
  }, (cause) => {
    setError(cause.message || "Could not load listings.");
    setLoading(false);
  }), []);
  return { listings, loading, error };
}
