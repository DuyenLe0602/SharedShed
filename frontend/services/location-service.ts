import * as Location from "expo-location";

export type Coordinates = {
    latitude: number;
    longitude: number;
};

export async function getCurrentCoordinates(): Promise<Coordinates> {
    const permission = await Location.requestForegroundPermissionsAsync();

    if (!permission.granted) {
        throw new Error(
            "Location permission is off. You can enable it in settings.",
        );
    }

    const position = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
    });

    return {
        latitude: position.coords.latitude,
        longitude: position.coords.longitude,
    };
}