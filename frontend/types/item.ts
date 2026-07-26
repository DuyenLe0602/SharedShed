import type {
    CreateItemVariables,
    GetMyItemsData,
} from "@dataconnect/generated";

export type ItemCategory =
    CreateItemVariables["category"];

export type ItemCondition =
    CreateItemVariables["condition"];

export type ItemStatus =
    GetMyItemsData["items"][number]["status"];

export type Item = {
    id: string;
    title: string;
    description: string | null;
    category: ItemCategory;
    condition: ItemCondition;
    status: ItemStatus;
    estimatedValue: number | null;
    rentalFeePerDay: number;

    // Permanent Storage references saved in SQL.
    photoPaths: string[];

    // Temporary URLs resolved when the item is loaded.
    photoUrls: string[];

    createdAt: string;
    updatedAt: string;
};

export type CreateItemInput = {
    title: string;
    description: string;
    category: ItemCategory;
    condition: ItemCondition;
    estimatedValue: number | null;
    rentalFeePerDay: number;
    photoPaths: string[];
};
