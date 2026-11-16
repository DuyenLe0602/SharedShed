import AsyncStorage from "@react-native-async-storage/async-storage";
import type { FirebaseApp } from "firebase/app";
import * as FirebaseAuth from "firebase/auth";
import type { Persistence } from "firebase/auth";

// Firebase exports this helper on its React Native entry point. The default
// web TypeScript declarations omit it; Metro resolves the native implementation.
const { getReactNativePersistence } = FirebaseAuth as typeof FirebaseAuth & {
  getReactNativePersistence(storage: typeof AsyncStorage): Persistence;
};
export function getFirebaseAuth(app: FirebaseApp) {
  // Auth's own storage keys use apiKey/app name. Scope storage by project too:
  // different demo projects share a fake API key but must never share sessions.
  const prefix = `sharedshed:${app.options.projectId}:`;
  const storage = {
    ...AsyncStorage,
    getItem: (key: string) => AsyncStorage.getItem(prefix + key),
    setItem: (key: string, value: string) => AsyncStorage.setItem(prefix + key, value),
    removeItem: (key: string) => AsyncStorage.removeItem(prefix + key),
  };
  try { return FirebaseAuth.initializeAuth(app, { persistence: getReactNativePersistence(storage) }); }
  catch (error) {
    // Fast Refresh may reevaluate the module; reuse only an existing Auth service.
    if ((error as { code?: string }).code === "auth/already-initialized") return FirebaseAuth.getAuth(app);
    throw error;
  }
}
