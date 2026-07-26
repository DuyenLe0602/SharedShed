import { getCurrentUserItems } from "@/services/items";
import type { Item } from "@/types/item";
import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";

export function useCurrentUserItems(enabled: boolean) {
    const [items, setItems] = useState<Item[]>([]);
    const [loading, setLoading] = useState(enabled);
    const [error, setError] = useState<string | null>(null);

    const refresh = useCallback(async () => {
        if (!enabled) {
            setItems([]);
            setLoading(false);
            return;
        }

        setLoading(true);
        setError(null);

        try {
            setItems(await getCurrentUserItems());
        } catch (cause) {
            setError(
                cause instanceof Error
                    ? cause.message
                    : "Could not load your listings.",
            );
        } finally {
            setLoading(false);
        }
    }, [enabled]);

    useFocusEffect(
        useCallback(() => {
            void refresh();
        }, [refresh]),
    );

    return {
        items,
        loading,
        error,
        refresh,
    };
}