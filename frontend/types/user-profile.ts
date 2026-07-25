export type UserProfile = {
  uid: string;
  displayName: string;
  username: string;
  bio: string;
  location: string;

  // Permanent Firebase Storage object path stored in SQL.
  profilePhotoPath: string | null;

  // Download URL resolved at runtime for React Native Image.
  photoURL: string | null;

  rating: number | null;

  // This will eventually be calculated from SQL item data.
  activeListingCount: number;

  onboardingCompleted: boolean;
  createdAt: string;
  updatedAt: string;
};

export type EditableProfile = {
  displayName: string;
  username: string;
  bio: string;
  location: string;
};