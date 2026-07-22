import type { Timestamp } from "firebase/firestore";

export type UserProfile = {
  uid: string;
  displayName: string;
  username: string | null;
  bio: string;
  location: string;
  photoURL: string | null;
  rating: number | null;
  activeListingCount: number;
  onboardingCompleted: boolean;
  createdAt: Timestamp;
  updatedAt: Timestamp;
};

export type EditableProfile = Pick<
  UserProfile,
  "displayName" | "username" | "bio" | "location"
>;
