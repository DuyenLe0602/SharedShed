import { subscribeToListing } from "@/services/listing-service";
import type { Listing } from "@/types/listing";
import { useEffect, useState } from "react";

export function useListing(listingId?: string) {
  const [state, setState] = useState<{ id?: string; listing: Listing | null; loading: boolean; error: string | null }>({
    listing: null, loading: true, error: null,
  });
  useEffect(() => {
    if (!listingId) return;
    let active = true;
    let stop = () => {};
    try { stop = subscribeToListing(listingId, next => {
      if (active) setState({ id: listingId, listing: next, error: null, loading: false });
    }, () => {
      if (active) setState({ id: listingId, listing: null, error: "Could not load this listing. Check your connection and access permissions, then retry.", loading: false });
    }); } catch {
      setState({ id: listingId, listing: null, error: "This listing reference could not be loaded. Reload your listings.", loading: false });
    }
    return () => { active = false; stop(); };
  }, [listingId]);
  return listingId && state.id === listingId ? state : { listing: null, loading: !!listingId, error: null };
}
