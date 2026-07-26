import { auth, dataConnect, storage } from "@/lib/firebase";
import type {
    CreateItemInput,
    Item,
} from "@/types/item";

import {
    executeQuery,
    QueryFetchPolicy,
} from "firebase/data-connect";

import {
    createItem as createItemMutation,
    getMyItemsRef,
    updateMyItemPhotos
} from "@dataconnect/generated";

import {
    getDownloadURL,
    ref,
    uploadBytes,
} from "firebase/storage";


function requireCurrentUser() {
    const user = auth.currentUser;

    if (!user) {
        throw new Error("You must be signed in.");
    }

    return user;
}

function validateCreateItem(
    input: CreateItemInput,
): CreateItemInput {
    const title = input.title.trim();
    const description = input.description.trim();

    if (title.length < 2) {
        throw new Error(
            "The item title must be at least 2 characters.",
        );
    }

    if (title.length > 100) {
        throw new Error(
            "The item title must be 100 characters or fewer.",
        );
    }

    if (description.length > 1000) {
        throw new Error(
            "The description must be 1,000 characters or fewer.",
        );
    }

    if (
        input.estimatedValue !== null &&
        (
            !Number.isFinite(input.estimatedValue) ||
            input.estimatedValue < 0
        )
    ) {
        throw new Error(
            "Estimated value must be zero or greater.",
        );
    }

    if (
        !Number.isFinite(input.rentalFeePerDay) ||
        input.rentalFeePerDay < 0
    ) {
        throw new Error(
            "The daily rental fee must be zero or greater.",
        );
    }

    return {
        ...input,
        title,
        description,
    };
}

export async function createCurrentUserItem(
    input: CreateItemInput,
): Promise<string> {
    const user = requireCurrentUser();
    const values = validateCreateItem(input);

    console.info("[ItemCreate] Creating listing…");

    const result = await createItemMutation(dataConnect, {
        expectedUid: user.uid,
        title: values.title,
        description:
            values.description.length > 0
                ? values.description
                : null,
        category: values.category,
        condition: values.condition,
        estimatedValue: values.estimatedValue,
        rentalFeePerDay: values.rentalFeePerDay,
        photoPaths: values.photoPaths,
    });

    const itemId = result.data.item_insert.id;

    if (!itemId) {
        throw new Error(
            "The listing was created, but its ID was not returned.",
        );
    }

    console.info("[ItemCreate] ✓ Listing created");

    return itemId;
}

async function getItemPhotoDownloadUrls(
    photoPaths: string[],
): Promise<string[]> {
    const results = await Promise.all(
        photoPaths.map(async (photoPath) => {
            try {
                return await getDownloadURL(
                    ref(storage, photoPath),
                );
            } catch (cause) {
                console.warn(
                    `[ItemPhoto] Could not load ${photoPath}`,
                    cause,
                );

                return null;
            }
        }),
    );

    return results.filter(
        (url): url is string => url !== null,
    );
}

export async function getCurrentUserItems():
    Promise<Item[]> {
    const user = requireCurrentUser();

    const queryRef = getMyItemsRef(dataConnect, {
        expectedUid: user.uid,
    });

    const result = await executeQuery(queryRef, {
        fetchPolicy: QueryFetchPolicy.SERVER_ONLY,
    });

    const items = await Promise.all(
        result.data.items.map(async (item) => {
            const photoUrls =
                await getItemPhotoDownloadUrls(
                    item.photoPaths,
                );

            return {
                id: item.id,
                title: item.title,
                description: item.description ?? null,
                category: item.category,
                condition: item.condition,
                status: item.status,
                estimatedValue:
                    item.estimatedValue ?? null,
                rentalFeePerDay:
                    item.rentalFeePerDay,
                photoPaths: item.photoPaths,
                photoUrls,
                createdAt: item.createdAt,
                updatedAt: item.updatedAt,
            };
        }),
    );

    return items;
}

export async function saveCurrentUserItemPhotoPaths(
    itemId: string,
    photoPaths: string[],
): Promise<void> {
    const user = requireCurrentUser();

    await updateMyItemPhotos(dataConnect, {
        expectedUid: user.uid,
        itemId,
        photoPaths,
    });
}

export async function uploadCurrentUserItemPhoto(
    itemId: string,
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

    const photoPath =
        `users/${user.uid}/items/${itemId}/photo-0`;

    const snapshot = await uploadBytes(
        ref(storage, photoPath),
        blob,
        {
            contentType,
        },
    );

    return snapshot.ref.fullPath;
}