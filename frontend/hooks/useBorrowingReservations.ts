import { useProfileContext } from "@/context/ProfileContext";
import { subscribeToBorrowingReservations } from "@/services/reservation-service";
import type { Reservation } from "@/types/reservation";
import { useEffect, useState } from "react";

export function useBorrowingReservations() {
    const { user, loading: authLoading } = useProfileContext();

    const [reservations, setReservations] = useState<Reservation[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        if (authLoading) {
            setLoading(true);
            return;
        }

        if (!user) {
            setReservations([]);
            setError(null);
            setLoading(false);
            return;
        }

        setLoading(true);
        setError(null);

        try {
            return subscribeToBorrowingReservations(
                (nextReservations) => {
                    setReservations(nextReservations);
                    setError(null);
                    setLoading(false);
                },
                (cause) => {
                    setError(
                        cause.message || "Could not load your reservations.",
                    );
                    setLoading(false);
                },
            );
        } catch (cause) {
            setError(
                cause instanceof Error
                    ? cause.message
                    : "Could not load your reservations.",
            );
            setLoading(false);
        }
    }, [authLoading, user]);

    return {
        reservations,
        loading,
        error,
    };
}