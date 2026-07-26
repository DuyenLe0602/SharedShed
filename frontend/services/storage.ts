import { storage } from "@/lib/firebase";
import {
    getDownloadURL,
    ref,
    uploadBytes,
} from "firebase/storage";

type UploadImageFromUriInput = {
    path: string;
    imageUri: string;
    mimeType?: string | null;
};

export async function getStorageDownloadUrl(
    path: string,
): Promise<string> {
    const trimmedPath = path.trim();

    if (!trimmedPath) {
        throw new Error(
            "A Firebase Storage path is required.",
        );
    }

    return getDownloadURL(
        ref(storage, trimmedPath),
    );
}

export async function getStorageDownloadUrls(
    paths: string[],
): Promise<string[]> {
    const results = await Promise.all(
        paths.map(async (path) => {
            try {
                return await getStorageDownloadUrl(path);
            } catch (cause) {
                console.warn(
                    `[Storage] Could not resolve ${path}`,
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

export async function uploadImageFromUri({
    path,
    imageUri,
    mimeType,
}: UploadImageFromUriInput): Promise<string> {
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

    const snapshot = await uploadBytes(
        ref(storage, path),
        blob,
        {
            contentType,
        },
    );

    return snapshot.ref.fullPath;
}