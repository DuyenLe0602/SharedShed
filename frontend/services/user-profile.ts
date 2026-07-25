import { auth, dataConnect, storage } from "@/lib/firebase";
import type {
  EditableProfile,
  UserProfile,
} from "@/types/user-profile";
import {
  getUsernameError,
  normalizeUsername,
} from "@/utils/auth-validation";

import {
  getIdToken,
  updateProfile as updateAuthProfile,
  type User,
} from "firebase/auth";

import {
  getDownloadURL,
  ref,
  uploadBytes,
} from "firebase/storage";

import {
  checkUsernameAvailability,
  createMyProfile,
  getMyProfile,
  getMyProfileRef,
  getUserProfileById,
  updateMyProfile,
  updateMyProfilePhoto,
} from "@dataconnect/generated";

import {
  executeQuery,
  QueryFetchPolicy,
} from "firebase/data-connect";

type SqlProfileRecord = {
  id: string;
  displayName: string;
  username?: string | null;
  bio: string;
  location: string;
  profilePhotoPath?: string | null;
  trustRating?: number | null;
  onboardingCompleted: boolean;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string | null;
};

export class UsernameTakenError extends Error {
  constructor() {
    super("Username already taken.");
    this.name = "UsernameTakenError";
  }
}

function requireCurrentUser(): User {
  const user = auth.currentUser;

  if (!user) {
    throw new Error("You must be signed in.");
  }

  return user;
}

const SQL_AUTH_SYNC_ATTEMPTS = 30;
const SQL_AUTH_SYNC_DELAY_MS = 100;

function delay(milliseconds: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, milliseconds);
  });
}

async function waitForSqlConnectAuth(
  user: User,
): Promise<void> {
  await getIdToken(user, true);

  let lastError: unknown;

  for (
    let attempt = 0;
    attempt < SQL_AUTH_SYNC_ATTEMPTS;
    attempt += 1
  ) {
    try {
      /*
       * The server rejects this request when Data Connect is
       * still using another user's token. A null user result
       * now safely means the correct user has no profile yet.
       */
      await getMyProfile(dataConnect, {
        expectedUid: user.uid,
      });

      return;
    } catch (error) {
      lastError = error;
      await delay(SQL_AUTH_SYNC_DELAY_MS);
    }
  }

  console.error(
    "[ProfileInit] SQL authentication synchronization failed.",
    lastError,
  );

  throw new Error(
    "SQL Connect authentication did not synchronize with the current Firebase user.",
  );
}

function throwProfileWriteError(error: unknown): never {
  const message =
    error instanceof Error
      ? error.message.toLowerCase()
      : String(error).toLowerCase();

  /*
   * The availability query provides normal UX, while the SQL
   * unique constraint remains the final protection against two
   * users claiming the same username simultaneously.
   */
  if (
    message.includes("username") &&
    (
      message.includes("unique") ||
      message.includes("duplicate") ||
      message.includes("already exists")
    )
  ) {
    throw new UsernameTakenError();
  }

  if (error instanceof Error) {
    throw error;
  }

  throw new Error("The profile could not be saved.");
}

export async function getStorageDownloadUrl(
  storagePath: string | null | undefined,
): Promise<string | null> {
  if (!storagePath) {
    return null;
  }

  try {
    return getDownloadURL(
      ref(storage, storagePath),
    );
  } catch (error) {
    console.warn(
      `[ProfilePhoto] Could not resolve ${storagePath}.`,
      error,
    );

    return null;
  }
}

async function mapSqlProfile(
  sqlProfile: SqlProfileRecord,
): Promise<UserProfile> {
  const profilePhotoPath =
    sqlProfile.profilePhotoPath ?? null;

  const photoURL = await getStorageDownloadUrl(
    profilePhotoPath,
  );

  return {
    uid: sqlProfile.id,
    displayName: sqlProfile.displayName,
    username: sqlProfile.username ?? "",
    bio: sqlProfile.bio,
    location: sqlProfile.location,

    // Stored database value:
    profilePhotoPath,

    // Runtime display value:
    photoURL,

    rating: sqlProfile.trustRating ?? null,
    activeListingCount: 0,
    onboardingCompleted:
      sqlProfile.onboardingCompleted,
    createdAt: sqlProfile.createdAt,
    updatedAt: sqlProfile.updatedAt,
  };
}

async function loadCurrentProfileFromSql(
  expectedUid: string,
): Promise<UserProfile | null> {
  const profileRef = getMyProfileRef(dataConnect, {
    expectedUid,
  });

  const result = await executeQuery(
    profileRef, { fetchPolicy: QueryFetchPolicy.SERVER_ONLY }
  );

  const sqlProfile = result.data.user;

  if (!sqlProfile) {
    return null;
  }

  return mapSqlProfile(sqlProfile);
}

const PROFILE_LOAD_ATTEMPTS = 30;
const PROFILE_LOAD_DELAY_MS = 100;

async function requireCurrentSqlProfile(
  expectedUid: string,
): Promise<UserProfile> {
  for (
    let attempt = 0;
    attempt < PROFILE_LOAD_ATTEMPTS;
    attempt += 1
  ) {
    const profile =
      await loadCurrentProfileFromSql(expectedUid);

    if (profile) {
      return profile;
    }

    /*
     * During signup, the Auth listener may begin loading
     * before createSignupProfile creates the SQL row.
     */
    await delay(PROFILE_LOAD_DELAY_MS);
  }

  throw new Error(
    "No SQL profile exists for the authenticated user.",
  );
}

export async function ensureCurrentUserProfile(
  user: User,
): Promise<UserProfile> {
  console.info(
    "[ProfileInit] Synchronizing SQL authentication…",
  );

  await waitForSqlConnectAuth(user);

  console.info(
    "[ProfileInit] Checking SQL profile…",
  );

  const profile = await requireCurrentSqlProfile(user.uid);

  if (profile.uid !== user.uid) {
    throw new Error(
      "The loaded SQL profile does not match the authenticated user.",
    );
  }

  console.info("[ProfileInit] ✓ SQL profile loaded");
  console.info(
    "[ProfileInit] ✓ Onboarding state loaded",
  );

  return profile;
}

export async function getUserProfile(
  uid: string,
): Promise<UserProfile | null> {
  const result = await getUserProfileById(
    dataConnect,
    { uid },
  );

  const sqlProfile = result.data.user;

  if (!sqlProfile || sqlProfile.deletedAt) {
    return null;
  }

  return mapSqlProfile(sqlProfile);
}

export async function isUsernameAvailable(
  username: string,
  currentUsername?: string | null,
): Promise<boolean> {
  const normalized = normalizeUsername(username);

  if (getUsernameError(normalized)) {
    return false;
  }

  if (
    currentUsername &&
    normalized === normalizeUsername(currentUsername)
  ) {
    return true;
  }

  const result = await checkUsernameAvailability(
    dataConnect,
    {
      username: normalized,
    },
  );

  return result.data.users.length === 0;
}

export function validateProfile(
  values: EditableProfile,
) {
  const displayName = values.displayName.trim();
  const username = normalizeUsername(
    values.username ?? "",
  );
  const bio = values.bio.trim();
  const location = values.location.trim();

  if (
    displayName.length < 2 ||
    displayName.length > 50
  ) {
    throw new Error(
      "Display name must be between 2 and 50 characters.",
    );
  }

  const usernameError =
    getUsernameError(username);

  if (usernameError) {
    throw new Error(usernameError);
  }

  if (bio.length > 300) {
    throw new Error(
      "Bio must be 300 characters or fewer.",
    );
  }

  if (location.length > 80) {
    throw new Error(
      "Location must be 80 characters or fewer.",
    );
  }

  return {
    displayName,
    username,
    bio,
    location,
  };
}

async function syncAuthDisplayName(
  user: User,
  displayName: string,
): Promise<void> {
  try {
    await updateAuthProfile(user, {
      displayName,
    });
  } catch (error) {
    /*
     * SQL remains the application profile source. An Auth
     * display-name synchronization failure should not undo
     * a successful SQL profile write.
     */
    console.warn(
      "[ProfileUpdate] Firebase Auth display name was not synchronized.",
      error,
    );
  }
}

async function saveSqlProfile(
  user: User,
  values: ReturnType<typeof validateProfile>,
  onboardingCompleted: boolean,
  profilePhotoPath?: string | null,
): Promise<void> {
  console.info(
    "[ProfileUpdate] Writing SQL profile…",
  );

  try {
    await updateMyProfile(dataConnect, {
      expectedUid: user.uid,
      displayName: values.displayName,
      username: values.username,
      bio: values.bio,
      location: values.location,
      onboardingCompleted,
    });

    /*
     * undefined means no new image was selected, so keep the
     * current SQL path. null means explicitly clear it.
     */
    if (profilePhotoPath !== undefined) {
      await updateMyProfilePhoto(dataConnect, {
        expectedUid: user.uid,
        profilePhotoPath,
      });
    }
  } catch (error) {
    throwProfileWriteError(error);
  }

  console.info(
    "[ProfileUpdate] ✓ SQL profile saved",
  );
}

export async function createSignupProfile(
  user: User,
  displayName: string,
  username: string,
): Promise<UserProfile> {
  console.info(
    "[ProfileInit] Creating first-time SQL profile…",
  );

  const email =
    user.email?.trim().toLowerCase();

  if (!email) {
    throw new Error(
      "An email address is required to create a profile.",
    );
  }

  const values = validateProfile({
    displayName,
    username,
    bio: "",
    location: "",
  });

  console.info(
    "[ProfileInit] Synchronizing SQL authentication…",
  );

  await waitForSqlConnectAuth(user);

  console.info(
    "[ProfileInit] Writing first-time SQL profile…",
  );

  try {
    await createMyProfile(dataConnect, {
      expectedUid: user.uid,
      displayName: values.displayName,
      username: values.username,
      email,
    });
  } catch (error) {
    throwProfileWriteError(error);
  }

  await syncAuthDisplayName(
    user,
    values.displayName,
  );

  const profile = await requireCurrentSqlProfile(user.uid);

  if (profile.uid !== user.uid) {
    throw new Error(
      "The created SQL profile does not match the authenticated user.",
    );
  }

  console.info(
    "[ProfileInit] ✓ First-time SQL profile initialized",
  );

  return profile;
}

export async function completeCurrentUserOnboarding(
  values: EditableProfile,
  profilePhotoPath?: string | null,
): Promise<UserProfile> {
  const user = requireCurrentUser();
  const cleanValues = validateProfile(values);

  await saveSqlProfile(
    user,
    cleanValues,
    true,
    profilePhotoPath,
  );

  await syncAuthDisplayName(
    user,
    cleanValues.displayName,
  );

  return requireCurrentSqlProfile(user.uid);
}

export async function updateCurrentUserProfile(
  values: EditableProfile,
  profilePhotoPath?: string | null,
): Promise<UserProfile> {
  const user = requireCurrentUser();
  const cleanValues = validateProfile(values);

  await saveSqlProfile(
    user,
    cleanValues,
    true,
    profilePhotoPath,
  );

  await syncAuthDisplayName(
    user,
    cleanValues.displayName,
  );

  return requireCurrentSqlProfile(user.uid);
}

export async function uploadCurrentUserAvatar(
  imageUri: string,
  mimeType?: string | null,
): Promise<string> {
  const user = requireCurrentUser();

  const response = await fetch(imageUri);
  const blob = await response.blob();

  const contentType =
    mimeType ||
    blob.type ||
    "image/jpeg";

  if (!contentType.startsWith("image/")) {
    throw new Error(
      "The selected file must be an image.",
    );
  }

  /*
   * A stable path means a new avatar replaces the old avatar
   * rather than creating another stored object.
   */
  const avatarPath =
    `users/${user.uid}/profile/avatar`;

  const snapshot = await uploadBytes(
    ref(storage, avatarPath),
    blob,
    {
      contentType,
    },
  );

  return snapshot.ref.fullPath;
}