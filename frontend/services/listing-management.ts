import { auth, db, storage } from "@/lib/firebase";
import { validateListingDraft } from "@/services/listing-service";
import type { Listing, ListingDraft, LocalListingImage } from "@/types/listing";
import { randomUUID } from "expo-crypto";
import { collection, onSnapshot, query, where } from "firebase/firestore";
import { getFunctions, httpsCallable } from "firebase/functions";
import { getDownloadURL, ref, uploadBytes } from "firebase/storage";

export type OwnerListingAction = "inspect" | "edit" | "pause" | "make_available" | "delete";
export type BlockedDates = { startDate: string; endDate: string }[];
export const listingRestrictionMessage = (reason?: string) => ({
  pending: "Decline all pending requests in Reservations before deleting this listing. You can remove it from availability while reviewing them.",
  active: "This listing has approved, active, or unresolved transactions. Complete or safely resolve them before deleting. You can remove it from availability now.",
  locker: "Locker access or a physical handoff is still unresolved. Have it checked before deleting; removing availability keeps existing transactions intact.",
  unresolved_dates: "Some reserved dates cannot be matched to transaction history. Remove availability and have those dates checked before deleting.",
  booked_dates: "Your unavailable dates overlap an existing request or transaction. Existing reservation dates cannot be changed here.",
  deleted: "This listing has been permanently removed and cannot be restored.",
  history_limit: "This listing has too much unsaved transaction history to edit safely in one operation. Please contact support.",
}[reason ?? ""] ?? "This listing cannot be changed in its current state. Reload it and try again.");

export function listingManagementError(cause: unknown) {
  const error = cause as { code?: string; details?: { reason?: string } } | null;
  switch (error?.code?.replace(/^functions\//, "")) {
    case "failed-precondition": return listingRestrictionMessage(error?.details?.reason);
    case "aborted": return "This listing changed while you were editing. Reopen it to load the latest version before trying again.";
    case "unauthenticated": return "Please sign in before managing listings.";
    case "permission-denied": return "Only the listing owner can manage it.";
    case "not-found": return error?.details?.reason === "listing_missing"
      ? "This listing document no longer exists. Reload your listings."
      : "Listing management is not available on the server yet. Your listing has not been changed. Please contact support.";
    case "invalid-argument": return "Check the listing details, photos, prices, and unavailable dates.";
    default: return "Listing management is temporarily unavailable. Your existing listing and transactions are preserved. Please retry later.";
  }
}

export async function manageListing(listing: Listing, action: OwnerListingAction, details?: object) {
  if (!auth.currentUser || auth.currentUser.uid !== listing.ownerUid) throw new Error("Only the listing owner can manage it.");
  try {
    const call = httpsCallable<object, { listingId: string; action: OwnerListingAction; status: string; managementVersion: number; canDelete?: boolean; reason?: string }>(getFunctions(), "manageListing");
    const result = (await call({ listingId: listing.listingId, action, expectedVersion: listing.managementVersion ?? 0, ...(details ? { details } : {}) })).data;
    const expectedStatus = action === "pause" ? "paused" : action === "make_available" ? "available" : action === "delete" ? "deleted" : listing.status;
    if (!result || result.listingId !== listing.listingId || result.action !== action
        || !Number.isInteger(result.managementVersion) || result.managementVersion < (listing.managementVersion ?? 0)
        || (action === "inspect" ? typeof result.canDelete !== "boolean" : result.status !== expectedStatus)
        || (["edit", "pause", "make_available"].includes(action) && result.managementVersion <= (listing.managementVersion ?? 0))) {
      throw new Error("Unconfirmed listing management response.");
    }
    return result;
  } catch (cause) { throw new Error(listingManagementError(cause)); }
}

export function subscribeToOwnerListings(uid: string, onData: (listings: Listing[]) => void, onError: (error: Error) => void) {
  return onSnapshot(query(collection(db, "listings"), where("ownerUid", "==", uid)), snapshot => {
    const listings = snapshot.docs.map(item => ({ ...item.data(), listingId: item.id }) as Listing);
    listings.sort((a, b) => (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0));
    onData(listings.filter(listing => listing.status !== "deleted"));
  }, onError);
}

export async function saveListingEdit(listing: Listing, draft: ListingDraft, images: LocalListingImage[], blockedDates: BlockedDates) {
  if (auth.currentUser?.uid !== listing.ownerUid) throw new Error("Only the listing owner can edit it.");
  const values = validateListingDraft(draft, images);
  // Confirm the callable exists and the document/version is still current before
  // uploading photos. A missing deployment must not create abandoned uploads.
  const current = await manageListing(listing, "inspect");
  if (current.managementVersion !== (listing.managementVersion ?? 0)) {
    throw new Error("This listing changed while you were editing. Reopen it before saving.");
  }
  const imageUrls: string[] = [];
  try {
    for (const image of images) {
      if (image.storageUrl && listing.imageUrls.includes(image.storageUrl)) {
        imageUrls.push(image.storageUrl);
        continue;
      }
      const response = await fetch(image.uri);
      if (!response.ok) throw new Error("Photo could not be read.");
      // Never overwrite the original 0.jpg, a previous edit, or a historical photo.
      const photo = ref(storage, `listings/${listing.ownerUid}/${listing.listingId}/${randomUUID()}.${image.mimeType?.includes("png") ? "png" : "jpg"}`);
      await uploadBytes(photo, await response.blob(), { contentType: image.mimeType || "image/jpeg" });
      imageUrls.push(await getDownloadURL(photo));
    }
  } catch {
    throw new Error("Your photos could not be uploaded. Your listing has not changed. Check your connection and retry.");
  }
  // Retain all uploaded and previous photos, even after an ambiguous network failure.
  // No automatic Storage deletion can remove an image accepted by another transaction.
  return manageListing(listing, "edit", { ...values, imageUrls, blockedDates });
}
