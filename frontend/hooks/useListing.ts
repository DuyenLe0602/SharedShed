import { subscribeToListing } from "@/services/listing-service";
import type { Listing } from "@/types/listing";
import { useEffect, useState } from "react";

export function useListing(listingId?: string) {
  const [listing, setListing] = useState<Listing | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!listingId) {
      setLoading(false);
      return;
    }
    return subscribeToListing(listingId, (next) => {
      setListing(next);
      setError(null);
      setLoading(false);
    }, (cause) => {
      setError(cause.message || "Could not load this listing.");
      setLoading(false);
    });
  }, [listingId]);
  return { listing, loading, error };
}
