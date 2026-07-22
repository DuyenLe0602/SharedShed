import { auth, db, storage } from "@/lib/firebase";
import type { EditableProfile, UserProfile } from "@/types/user-profile";
import { getUsernameError, normalizeUsername } from "@/utils/auth-validation";
import { updateProfile as updateAuthProfile, type User } from "firebase/auth";
import {
  doc,
  getDoc,
  runTransaction,
  serverTimestamp,
  Timestamp,
} from "firebase/firestore";
import { getDownloadURL, ref, uploadBytes } from "firebase/storage";

const usersCollection = "users";
const usernamesCollection = "usernames";

export class UsernameTakenError extends Error {
  constructor() {
    super("Username already taken.");
    this.name = "UsernameTakenError";
  }
}

function userDocument(uid: string) {
  return doc(db, usersCollection, uid);
}

function usernameDocument(username: string) {
  return doc(db, usernamesCollection, normalizeUsername(username));
}

function accountCreatedAt(user: User) {
  const creationTime = user.metadata.creationTime;
  return creationTime ? Timestamp.fromDate(new Date(creationTime)) : Timestamp.now();
}

export async function ensureCurrentUserProfile(user: User): Promise<UserProfile> {
  const reference = userDocument(user.uid);
  console.info("[ProfileInit] Checking Firestore profile…");
  const created = await runTransaction(db, async (transaction) => {
    const snapshot = await transaction.get(reference);
    if (snapshot.exists()) return false;

    transaction.set(reference, {
      uid: user.uid,
      displayName: user.displayName?.trim() || user.email?.split("@")[0] || "SharedShed member",
      username: null,
      bio: "",
      location: "",
      photoURL: user.photoURL || null,
      rating: null,
      activeListingCount: 0,
      onboardingCompleted: false,
      createdAt: accountCreatedAt(user),
      updatedAt: serverTimestamp(),
    });
    return true;
  });
  console.info(created ? "[ProfileInit] ✓ Firestore profile created" : "[ProfileInit] ✓ Firestore profile already exists");

  const profileSnapshot = await getDoc(reference);
  if (!profileSnapshot.exists()) throw new Error("Profile initialization did not create a profile document.");
  console.info("[ProfileInit] ✓ Onboarding state loaded");
  return { uid: profileSnapshot.id, ...profileSnapshot.data() } as UserProfile;
}

export async function getUserProfile(uid: string): Promise<UserProfile | null> {
  const snapshot = await getDoc(userDocument(uid));
  return snapshot.exists() ? ({ uid: snapshot.id, ...snapshot.data() } as UserProfile) : null;
}

export async function isUsernameAvailable(username: string, currentUid?: string) {
  if (getUsernameError(username)) return false;
  const snapshot = await getDoc(usernameDocument(username));
  return !snapshot.exists() || snapshot.data().uid === currentUid;
}

export function validateProfile(values: EditableProfile) {
  const displayName = values.displayName.trim();
  const username = normalizeUsername(values.username ?? "");
  const bio = values.bio.trim();
  const location = values.location.trim();

  if (displayName.length < 2 || displayName.length > 50) {
    throw new Error("Display name must be between 2 and 50 characters.");
  }
  const usernameError = getUsernameError(username);
  if (usernameError) throw new Error(usernameError);
  if (bio.length > 300) throw new Error("Bio must be 300 characters or fewer.");
  if (location.length > 80) throw new Error("Location must be 80 characters or fewer.");
  return { displayName, username, bio, location };
}

async function reserveUsernameAndUpdateProfile(
  user: User,
  values: ReturnType<typeof validateProfile>,
  photoURL: string | null | undefined,
  onboardingCompleted: boolean,
) {
  const profileRef = userDocument(user.uid);
  const desiredRef = usernameDocument(values.username);

  console.info("[ProfileInit] Reserving username and writing profile…");
  await runTransaction(db, async (transaction) => {
    const profileSnapshot = await transaction.get(profileRef);
    const desiredSnapshot = await transaction.get(desiredRef);
    const oldUsername = profileSnapshot.data()?.username as string | null | undefined;
    const oldRef = oldUsername && oldUsername !== values.username ? usernameDocument(oldUsername) : null;
    const oldSnapshot = oldRef ? await transaction.get(oldRef) : null;

    if (desiredSnapshot.exists() && desiredSnapshot.data().uid !== user.uid) {
      throw new UsernameTakenError();
    }

    if (!desiredSnapshot.exists() || oldUsername !== values.username) {
      transaction.set(desiredRef, { uid: user.uid, updatedAt: serverTimestamp() });
    }
    if (oldRef && oldSnapshot?.data()?.uid === user.uid) transaction.delete(oldRef);

    const baseProfile = profileSnapshot.exists() ? {} : {
      uid: user.uid,
      rating: null,
      activeListingCount: 0,
      createdAt: accountCreatedAt(user),
    };
    transaction.set(profileRef, {
      ...baseProfile,
      ...values,
      ...(photoURL !== undefined ? { photoURL } : {}),
      onboardingCompleted,
      updatedAt: serverTimestamp(),
    }, { merge: true });
  });
  console.info("[ProfileInit] ✓ Username reserved");
  console.info("[ProfileInit] ✓ Firestore profile saved");
}

async function syncAuthProfile(user: User, displayName: string, photoURL?: string | null) {
  try {
    await updateAuthProfile(user, {
      displayName,
      ...(photoURL !== undefined ? { photoURL } : {}),
    });
  } catch {
    // Firestore remains the profile source of truth.
  }
}

export async function createSignupProfile(user: User, displayName: string, username: string) {
  console.info("[ProfileInit] Creating first-time profile…");
  const values = validateProfile({ displayName, username, bio: "", location: "" });
  await reserveUsernameAndUpdateProfile(user, values, user.photoURL || null, false);
  await syncAuthProfile(user, values.displayName);
  const profile = await getUserProfile(user.uid);
  if (!profile) throw new Error("The profile could not be loaded after creation.");
  console.info("[ProfileInit] ✓ First-time profile initialized");
  return profile;
}

export async function completeCurrentUserOnboarding(values: EditableProfile, photoURL?: string | null) {
  const user = auth.currentUser;
  if (!user) throw new Error("You must be signed in to complete your profile.");
  const cleanValues = validateProfile(values);
  await reserveUsernameAndUpdateProfile(user, cleanValues, photoURL, true);
  await syncAuthProfile(user, cleanValues.displayName, photoURL);
  return getUserProfile(user.uid);
}

export async function updateCurrentUserProfile(values: EditableProfile, photoURL?: string | null) {
  const user = auth.currentUser;
  if (!user) throw new Error("You must be signed in to update your profile.");
  const cleanValues = validateProfile(values);
  await reserveUsernameAndUpdateProfile(user, cleanValues, photoURL, true);
  await syncAuthProfile(user, cleanValues.displayName, photoURL);
  return getUserProfile(user.uid);
}

export async function uploadCurrentUserAvatar(uri: string, mimeType = "image/jpeg") {
  const user = auth.currentUser;
  if (!user) throw new Error("You must be signed in to upload a profile photo.");
  const response = await fetch(uri);
  if (!response.ok) throw new Error("The selected image could not be read.");
  const blob = await response.blob();
  const extension = mimeType.includes("png") ? "png" : "jpg";
  const avatarRef = ref(storage, `users/${user.uid}/avatar.${extension}`);
  await uploadBytes(avatarRef, blob, { contentType: mimeType });
  return getDownloadURL(avatarRef);
}
