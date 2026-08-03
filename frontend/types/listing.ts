import type { Timestamp } from "firebase/firestore";

export type ListingCondition = "New" | "Like New" | "Good" | "Fair" | "Poor";
export type ListingCategory = "power_tools" | "hand_tools" | "measuring_testing" | "access_equipment" | "lifting_moving" | "cleaning_equipment" | "safety_equipment" | "other";
export type PickupMethod = "in_person" | "smart_locker";
export type ListingStatus = "available" | "paused" | "reserved" | "archived";

export type UnavailableDateRange = {
  startDate: string;
  endDate: string;
  reservationId: string;
  status: "pending" | "approved" | "blocked";
};

export type Listing = {
  listingId: string;
  ownerUid: string;
  ownerUsername: string;
  ownerDisplayName: string;
  ownerProfilePhoto: string | null;
  ownerRating: number | null;
  ownerReviewCount: number;
  ownerMemberSince: Timestamp;
  title: string;
  description: string;
  category: ListingCategory;
  condition: ListingCondition;
  ratePerDay: number;
  deposit: number | null;
  pickupMethod: PickupMethod;
  imageUrls: string[];
  unavailableDateRanges: UnavailableDateRange[];
  createdAt: Timestamp;
  updatedAt: Timestamp;
  status: ListingStatus;
  averageRating: number | null;
  reviewCount: number;
};

export type ListingDraft = Pick<
  Listing,
  "title" | "description" | "condition" | "pickupMethod"
> & {
  category: ListingCategory | "";
  ratePerDay: string;
  deposit: string;
};

export type LocalListingImage = { uri: string; mimeType?: string };
