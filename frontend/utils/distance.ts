import type { Coordinates } from "@/services/location-service";

export function distanceInMiles(
    from: Coordinates,
    to: Coordinates,
): number {
    const radians = (degrees: number) => (degrees * Math.PI) / 180;

    const latitudeDifference = radians(to.latitude - from.latitude);
    const longitudeDifference = radians(to.longitude - from.longitude);

    const a =
        Math.sin(latitudeDifference / 2) ** 2 +
        Math.cos(radians(from.latitude)) *
        Math.cos(radians(to.latitude)) *
        Math.sin(longitudeDifference / 2) ** 2;

    const bounded = Math.min(1, Math.max(0, a));

    return 3958.8 * 2 * Math.atan2(
        Math.sqrt(bounded),
        Math.sqrt(1 - bounded),
    );
}