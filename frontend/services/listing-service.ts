import { auth, db, storage } from "@/lib/firebase";
import type { UserProfile } from "@/types/user-profile";
import type {
  Listing,
  ListingDraft,
  LocalListingImage,
} from "@/types/listing";

import {
  collection,
  doc,
  getDoc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  where,
  type Unsubscribe,
} from "firebase/firestore";

import {
  deleteObject,
  getDownloadURL,
  ref,
  uploadBytes,
} from "firebase/storage";

const ALLOWED_LISTING_FIELDS = [
  "listingId",
  "ownerUid",
  "ownerUsername",
  "ownerDisplayName",
  "ownerProfilePhoto",
  "ownerRating",
  "ownerReviewCount",
  "ownerMemberSince",
  "title",
  "description",
  "category",
  "condition",
  "ratePerDay",
  "deposit",
  "lockerOnly",
  "lockerFit",
  "imageUrls",
  "unavailableDateRanges",
  "createdAt",
  "updatedAt",
  "status",
  "averageRating",
  "reviewCount",
] as const;

function debugValue(value: unknown): unknown {
  if (value === undefined) {
    return "[undefined]";
  }

  if (value === null || typeof value !== "object") {
    return value;
  }

  if (
    typeof (value as { toDate?: unknown }).toDate === "function"
  ) {
    return {
      type: "Timestamp",
      iso: (
        value as {
          toDate: () => Date;
        }
      )
        .toDate()
        .toISOString(),
    };
  }

  if (Array.isArray(value)) {
    return value.map(debugValue);
  }

  return Object.fromEntries(
    Object.entries(
      value as Record<string, unknown>,
    ).map(([key, item]) => [
      key,
      debugValue(item),
    ]),
  );
}

function logDebugObject(
  label: string,
  value: unknown,
) {
  console.log(
    `[ListingPublish] ${label}:`,
    value,
  );

  console.log(
    `[ListingPublish] ${label} (JSON):`,
    JSON.stringify(
      debugValue(value),
      null,
      2,
    ),
  );
}

function sameRuleValue(
  left: unknown,
  right: unknown,
) {
  const leftMillis = timestampMillis(left);
  const rightMillis = timestampMillis(right);

  return leftMillis !== null ||
    rightMillis !== null
    ? leftMillis === rightMillis
    : left === right;
}

function auditListingCreateRules(
  listingId: string,
  authUid: string,
  userDocumentId: string,
  userProfile: Record<string, unknown>,
  listing: Record<string, unknown>,
) {
  const keys = Object.keys(listing);

  const checks = [
    [
      "request.auth != null",
      Boolean(authUid),
    ],

    [
      "listingId == document ID",
      listing.listingId === listingId,
    ],

    [
      "ownerUid == request.auth.uid",
      listing.ownerUid === authUid,
    ],

    [
      "request.auth.uid == users document ID",
      authUid === userDocumentId,
    ],

    [
      "title is string (3..80)",
      typeof listing.title === "string" &&
        listing.title.length >= 3 &&
        listing.title.length <= 80,
    ],

    [
      "description is string (10..1000)",
      typeof listing.description ===
        "string" &&
        listing.description.length >= 10 &&
        listing.description.length <= 1000,
    ],

    [
      "category is string",
      typeof listing.category === "string",
    ],

    [
      "condition is allowed",
      [
        "New",
        "Like New",
        "Good",
        "Fair",
        "Poor",
      ].includes(
        listing.condition as string,
      ),
    ],

    [
      "ratePerDay is number > 0",
      typeof listing.ratePerDay ===
        "number" &&
        Number.isFinite(listing.ratePerDay) &&
        listing.ratePerDay > 0,
    ],

    [
      "deposit is null or a USD amount from 0 to 100000 in whole cents",
      listing.deposit === null ||
        (
          typeof listing.deposit ===
            "number" &&
          Number.isFinite(listing.deposit) &&
          listing.deposit >= 0 && listing.deposit <= 100000 &&
          listing.deposit === Math.round(listing.deposit * 100) / 100
        ),
    ],

    [
      "lockerOnly is boolean",
      typeof listing.lockerOnly ===
        "boolean",
    ],

    [
      "imageUrls is list (1..5)",
      Array.isArray(listing.imageUrls) &&
        listing.imageUrls.length >= 1 &&
        listing.imageUrls.length <= 5,
    ],

    [
      "unavailableDateRanges is list",
      Array.isArray(
        listing.unavailableDateRanges,
      ),
    ],

    [
      "status is allowed",
      [
        "available",
        "paused",
        "reserved",
        "archived",
      ].includes(listing.status as string),
    ],

    [
      "keys().hasOnly(allowed fields)",
      keys.every((key) =>
        (
          ALLOWED_LISTING_FIELDS as readonly string[]
        ).includes(key),
      ),
    ],

    [
      "all allowed fields are present",
      ALLOWED_LISTING_FIELDS.every((key) =>
        Object.prototype.hasOwnProperty.call(
          listing,
          key,
        ),
      ),
    ],

    [
      "no field is undefined",
      keys.every(
        (key) =>
          listing[key] !== undefined,
      ),
    ],

    [
      "ownerUsername is string",
      typeof listing.ownerUsername ===
        "string",
    ],

    [
      "ownerDisplayName is string",
      typeof listing.ownerDisplayName ===
        "string",
    ],

    [
      "ownerUsername == users/{uid}.username",
      sameRuleValue(
        listing.ownerUsername,
        userProfile.username,
      ),
    ],

    [
      "ownerDisplayName == users/{uid}.displayName",
      sameRuleValue(
        listing.ownerDisplayName,
        userProfile.displayName,
      ),
    ],

    [
      "ownerProfilePhoto == users/{uid}.photoURL",
      sameRuleValue(
        listing.ownerProfilePhoto,
        userProfile.photoURL,
      ),
    ],

    [
      "ownerRating == users/{uid}.rating",
      sameRuleValue(
        listing.ownerRating,
        userProfile.rating,
      ),
    ],

    [
      "ownerMemberSince == users/{uid}.createdAt",
      sameRuleValue(
        listing.ownerMemberSince,
        userProfile.createdAt,
      ),
    ],

    [
      "unavailableDateRanges.size() == 0",
      Array.isArray(
        listing.unavailableDateRanges,
      ) &&
        listing.unavailableDateRanges
          .length === 0,
    ],

    [
      "status == available",
      listing.status === "available",
    ],

    [
      "averageRating == null",
      listing.averageRating === null,
    ],

    [
      "reviewCount == 0",
      listing.reviewCount === 0,
    ],
  ].map(([condition, passed]) => ({
    condition,
    result: passed ? "PASS" : "FAIL",
  }));

  console.log(
    "[ListingPublish] Firestore create-rule audit:",
    JSON.stringify(checks, null, 2),
  );

  const failures = checks.filter(
    (check) =>
      check.result === "FAIL",
  );

  if (failures.length > 0) {
    throw new Error(
      `Listing failed the local Firestore rule preflight: ${failures
        .map(
          (failure) =>
            failure.condition,
        )
        .join(", ")}`,
    );
  }
}

export function validateListingDraft(
  draft: ListingDraft,
  images: LocalListingImage[],
) {
  if (draft.lockerFit !== undefined && !["standard", "large", "oversized"].includes(draft.lockerFit)) {
    throw new Error("Choose a valid locker size.");
  }
  if (draft.lockerFit === "oversized" && draft.lockerOnly) {
    throw new Error("Oversized items must use in-person pickup.");
  }
  const title = draft.title.trim();

  const description =
    draft.description.trim();

  const ratePerDay = Number(
    draft.ratePerDay,
  );

  const depositInput = draft.deposit.trim();
  const deposit = depositInput ? Number(depositInput) : null;

  if (
    title.length < 3 ||
    title.length > 80
  ) {
    throw new Error(
      "Item name must be between 3 and 80 characters.",
    );
  }

  if (
    description.length < 10 ||
    description.length > 1000
  ) {
    throw new Error(
      "Description must be between 10 and 1,000 characters.",
    );
  }

  if (!draft.category) {
    throw new Error(
      "Choose a category.",
    );
  }

  if (!draft.condition) {
    throw new Error(
      "Choose the item condition.",
    );
  }

  if (
    !Number.isFinite(ratePerDay) ||
    ratePerDay <= 0 ||
    ratePerDay > 10000
  ) {
    throw new Error(
      "Enter a valid daily rate greater than $0.",
    );
  }

  if (
    deposit !== null &&
    (
      !/^(?:\d+(?:\.\d{0,2})?|\.\d{1,2})$/.test(depositInput) ||
      !Number.isFinite(deposit) ||
      deposit < 0 ||
      deposit > 100000
    )
  ) {
    throw new Error(
      "Enter a deposit from $0 to $100,000 with up to two decimal places, or leave it blank.",
    );
  }

  if (images.length < 1) {
    throw new Error(
      "Add at least one item photo.",
    );
  }

  return {
    ...draft,
    title,
    description,
    ratePerDay,
    deposit,
  };
}

async function uploadListingImages(
  uid: string,
  listingId: string,
  images: LocalListingImage[],
) {
  const uploadedRefs: ReturnType<
    typeof ref
  >[] = [];

  try {
    const urls = await Promise.all(
      images.map(
        async (image, index) => {
          const response = await fetch(
            image.uri,
          );

          if (!response.ok) {
            throw new Error(
              "One of the selected photos could not be read.",
            );
          }

          const blob =
            await response.blob();

          const extension =
            image.mimeType?.includes(
              "png",
            )
              ? "png"
              : "jpg";

          const imageRef = ref(
            storage,
            `listings/${uid}/${listingId}/${index}.${extension}`,
          );

          uploadedRefs.push(imageRef);

          await uploadBytes(
            imageRef,
            blob,
            {
              contentType:
                image.mimeType ||
                "image/jpeg",
            },
          );

          return getDownloadURL(
            imageRef,
          );
        },
      ),
    );

    return {
      urls,
      uploadedRefs,
    };
  } catch (error) {
    await Promise.allSettled(
      uploadedRefs.map(
        (imageRef) =>
          deleteObject(imageRef),
      ),
    );

    throw error;
  }
}

function timestampMillis(
  value: unknown,
) {
  return typeof (
    value as {
      toMillis?: unknown;
    } | null
  )?.toMillis === "function"
    ? (
        value as {
          toMillis: () => number;
        }
      ).toMillis()
    : null;
}

export async function createListing(
  draft: ListingDraft,
  images: LocalListingImage[],
  profile: UserProfile,
) {
  console.log(
    "[ListingPublish] 1/6 Publish flow started",
    {
      projectId:
        db.app.options.projectId,
    },
  );

  const user = auth.currentUser;

  if (
    !user ||
    user.uid !== profile.uid
  ) {
    throw new Error(
      "You must be signed in to publish a listing.",
    );
  }

  console.log(
    "[ListingPublish] 2/6 Authenticated user verified",
    {
      authUid: user.uid,
      cachedProfileUid:
        profile.uid,
    },
  );

  const values =
    validateListingDraft(
      draft,
      images,
    );

  if (!values.lockerFit) throw new Error("Choose the item’s locker size before publishing.");

  const profileSnapshot =
    await getDoc(
      doc(db, "users", user.uid),
    );

  if (!profileSnapshot.exists()) {
    throw new Error(
      "Your profile could not be found. Please reload the app and try again.",
    );
  }

  const authoritativeProfile =
    profileSnapshot.data();

  if (
    typeof authoritativeProfile.username !==
      "string" ||
    !authoritativeProfile.username
  ) {
    throw new Error(
      "Complete your username before publishing a listing.",
    );
  }

  if (
    typeof authoritativeProfile.displayName !==
      "string" ||
    !authoritativeProfile.displayName
  ) {
    throw new Error(
      "Complete your display name before publishing a listing.",
    );
  }

  if (
    !(
      "photoURL" in
      authoritativeProfile
    ) ||
    !(
      "rating" in
      authoritativeProfile
    ) ||
    !(
      "createdAt" in
      authoritativeProfile
    )
  ) {
    throw new Error(
      "Your profile is missing required listing information. Please save your profile and try again.",
    );
  }

  logDebugObject(
    "Firestore user",
    {
      documentId:
        profileSnapshot.id,
      ...authoritativeProfile,
    },
  );

  console.log(
    "[ListingPublish] UID comparison",
    {
      requestAuthUid:
        user.uid,

      ownerUid:
        user.uid,

      firestoreUserDocumentId:
        profileSnapshot.id,

      firestoreUserUidField:
        authoritativeProfile.uid,
    },
  );

  const cachedOwnerValues = {
    ownerUsername:
      profile.username,

    ownerDisplayName:
      profile.displayName,

    ownerProfilePhoto:
      profile.photoURL,

    ownerRating:
      profile.rating,

    ownerMemberSince:
      profile.createdAt,
  };

  const authoritativeOwnerValues = {
    ownerUsername:
      authoritativeProfile.username,

    ownerDisplayName:
      authoritativeProfile.displayName,

    ownerProfilePhoto:
      authoritativeProfile.photoURL ??
      null,

    ownerRating:
      authoritativeProfile.rating ??
      null,

    ownerMemberSince:
      authoritativeProfile.createdAt,
  };

  const mismatchedOwnerFields =
    Object.keys(
      authoritativeOwnerValues,
    ).filter((field) => {
      const key =
        field as keyof typeof authoritativeOwnerValues;

      const cached =
        cachedOwnerValues[key];

      const authoritative =
        authoritativeOwnerValues[key];

      if (
        key ===
        "ownerMemberSince"
      ) {
        return (
          timestampMillis(cached) !==
          timestampMillis(
            authoritative,
          )
        );
      }

      return (
        cached !== authoritative
      );
    });

  if (
    mismatchedOwnerFields.length >
    0
  ) {
    console.warn(
      "[ListingPublish] Cached profile differed from Firestore",
      {
        mismatchedOwnerFields,
        cachedOwnerValues,
        authoritativeOwnerValues,
      },
    );
  }

  const listingRef = doc(
    collection(db, "listings"),
  );

  console.log(
    "[ListingPublish] 3/6 Listing document ID allocated",
    listingRef.id,
  );

  const {
    urls,
    uploadedRefs,
  } =
    await uploadListingImages(
      user.uid,
      listingRef.id,
      images,
    );

  console.log(
    "[ListingPublish] 4/6 Storage upload complete",
    urls,
  );

  try {
    const listingDocument = {
      listingId:
        listingRef.id,

      ownerUid:
        user.uid,

      ...authoritativeOwnerValues,

      ownerReviewCount: 0,

      title:
        values.title,

      description:
        values.description,

      category:
        values.category,

      condition:
        values.condition,

      ratePerDay:
        values.ratePerDay,

      deposit:
        values.deposit,

      lockerOnly:
        values.lockerOnly,

      ...(values.lockerFit ? { lockerFit: values.lockerFit } : {}),

      imageUrls:
        urls,

      unavailableDateRanges: [],

      createdAt:
        serverTimestamp(),

      updatedAt:
        serverTimestamp(),

      status:
        "available",

      averageRating: null,

      reviewCount: 0,
    };

    logDebugObject(
      "Listing object",
      listingDocument,
    );

    console.log(
      "[ListingPublish] Firestore listing field names",
      Object.keys(
        listingDocument,
      ).sort(),
    );

    auditListingCreateRules(
      listingRef.id,
      user.uid,
      profileSnapshot.id,
      authoritativeProfile,
      listingDocument,
    );

    console.log(
      "[ListingPublish] 5/6 Local rule preflight passed; calling setDoc",
    );

    await setDoc(
      listingRef,
      listingDocument,
    );

    console.log(
      "[ListingPublish] 6/6 Firestore listing created",
      listingRef.path,
    );

    return listingRef.id;
  } catch (error) {
    console.error(
      "[ListingPublish] Firestore listing creation failed",
      error,
    );

    await Promise.allSettled(
      uploadedRefs.map(
        (imageRef) =>
          deleteObject(imageRef),
      ),
    );

    throw error;
  }
}

export function subscribeToAvailableListings(
  onData: (
    listings: Listing[],
  ) => void,

  onError: (
    error: Error,
  ) => void,
  ownerUid?: string,
): Unsubscribe {
  const listingsQuery = query(
    collection(db, "listings"),

    where(
      "status",
      "==",
      "available",
    ),
    ...(ownerUid ? [where("ownerUid", "==", ownerUid)] : []),
  );

  return onSnapshot(
    listingsQuery,

    (snapshot) => {
      const listings =
        snapshot.docs.map(
          (item) =>
            ({
              ...item.data(),
              listingId: item.id,
            }) as Listing,
        );

      listings.sort(
        (a, b) =>
          (
            b.createdAt?.toMillis?.() ??
            0
          ) -
          (
            a.createdAt?.toMillis?.() ??
            0
          ),
      );

      onData(listings);
    },

    (error) =>
      onError(error),
  );
}

export function subscribeToListing(
  listingId: string,

  onData: (
    listing: Listing | null,
  ) => void,

  onError: (
    error: Error,
  ) => void,
): Unsubscribe {
  return onSnapshot(
    doc(
      db,
      "listings",
      listingId,
    ),

    (snapshot) => {
      onData(
        snapshot.exists()
          ? ({
              ...snapshot.data(),
              listingId: snapshot.id,
            } as Listing)
          : null,
      );
    },

    (error) =>
      onError(error),
  );
}

export async function getListing(
  listingId: string,
) {
  const snapshot =
    await getDoc(
      doc(
        db,
        "listings",
        listingId,
      ),
    );

  return snapshot.exists()
    ? ({
        ...snapshot.data(),
        listingId: snapshot.id,
      } as Listing)
    : null;
}
