import type {
  ListingCategory,
  ListingCondition,
} from "@/types/listing";

import type { PickupMethod } from "@/types/reservation";

export const LISTING_CATEGORIES: {
  value: ListingCategory;
  label: string;
}[] = [
  {
    value: "power_tools",
    label: "Power Tools",
  },
  {
    value: "hand_tools",
    label: "Hand Tools",
  },
  {
    value: "measuring_testing",
    label: "Measuring & Testing",
  },
  {
    value: "access_equipment",
    label: "Access Equipment",
  },
  {
    value: "lifting_moving",
    label: "Lifting & Moving",
  },
  {
    value: "cleaning_equipment",
    label: "Cleaning Equipment",
  },
  {
    value: "safety_equipment",
    label: "Safety Equipment",
  },
  {
    value: "other",
    label: "Other",
  },
];

export const LISTING_CONDITIONS: ListingCondition[] = [
  "New",
  "Like New",
  "Good",
  "Fair",
  "Poor",
];

export const PICKUP_OPTIONS: {
  value: PickupMethod;
  label: string;
  description: string;
}[] = [
  {
    value: "in_person",
    label: "In Person Pickup",
    description:
      "Coordinate a safe pickup with the lender.",
  },
  {
    value: "smart_locker",
    label: "Smart Locker",
    description:
      "Use a SharedShed Smart Locker for self-service pickup.",
  },
];

export function pickupMethodLabel(
  method: PickupMethod,
) {
  return method === "in_person"
    ? "In Person Pickup"
    : "Smart Locker";
}

export function listingCategoryLabel(
  category: string,
) {
  const option =
    LISTING_CATEGORIES.find(
      (candidate) =>
        candidate.value ===
        category,
    );

  if (option) {
    return option.label;
  }

  return category.includes("_")
    ? category
        .split("_")
        .map(
          (word) =>
            word
              .charAt(0)
              .toUpperCase() +
            word.slice(1),
        )
        .join(" ")
    : category;
}