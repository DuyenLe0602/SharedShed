import { getApps, initializeApp } from "firebase/app";
import { connectAuthEmulator } from "firebase/auth";
import { connectFirestoreEmulator, getFirestore } from "firebase/firestore";
import { connectFunctionsEmulator, getFunctions } from "firebase/functions";
import { connectStorageEmulator, getStorage } from "firebase/storage";
import { Platform } from "react-native";

import { getFirebaseAuth } from "./firebase-auth";
import { resolveFirebaseEnvironment } from "./firebase-environment";

// Expo statically substitutes direct EXPO_PUBLIC references.
// Invalid explicit configuration must not select production.
export const firebaseEnvironment = resolveFirebaseEnvironment(
  process.env.EXPO_PUBLIC_FIREBASE_MODE,
  process.env.EXPO_PUBLIC_FIREBASE_EMULATOR_HOST,
  Platform.OS,
);

const productionConfig = {
  apiKey: "AIzaSyAxuqGbuMoSsKV1dx9jW8zsdpHCudis97g",
  authDomain: "sharedshed-a21bd.firebaseapp.com",
  projectId: "sharedshed-a21bd",
  storageBucket: "sharedshed-a21bd.firebasestorage.app",
  messagingSenderId: "401740285234",
  appId: "1:401740285234:web:89bfb0c4f12d588518432b",
};

const firebaseConfig =
  firebaseEnvironment.mode === "emulator"
    ? {
        apiKey: "demo-sharedshed-local-key",
        authDomain: "localhost",
        projectId: firebaseEnvironment.projectId,
        storageBucket: firebaseEnvironment.storageBucket,
        appId: "demo-sharedshed-local-app",
      }
    : productionConfig;

const signature =
  firebaseEnvironment.mode === "emulator"
    ? `emulator:${firebaseEnvironment.projectId}:${firebaseEnvironment.host}`
    : "production:sharedshed-a21bd";

const globals = globalThis as typeof globalThis & {
  __sharedshedFirebaseBinding?: string;
};

const existing = getApps().find((app) => app.name === "[DEFAULT]");

if (
  (existing && existing.options.projectId !== firebaseConfig.projectId) ||
  (globals.__sharedshedFirebaseBinding &&
    globals.__sharedshedFirebaseBinding !== signature) ||
  (existing &&
    firebaseEnvironment.mode === "emulator" &&
    !globals.__sharedshedFirebaseBinding)
) {
  throw new Error(
    "Firebase environment changed. Fully reload the app; switching existing SDK connections in place is blocked.",
  );
}

const app = existing ?? initializeApp(firebaseConfig);
const auth = getFirebaseAuth(app);
const db = getFirestore(app);
const storage = getStorage(app);
const functions = getFunctions(app, "us-central1");

// Connect to local Firebase Emulators when explicitly configured.
if (
  firebaseEnvironment.mode === "emulator" &&
  !globals.__sharedshedFirebaseBinding
) {
  const { host, ports } = firebaseEnvironment;

  connectAuthEmulator(auth, `http://${host}:${ports.auth}`, {
    disableWarnings: true,
  });
  connectFirestoreEmulator(db, host, ports.firestore);
  connectStorageEmulator(storage, host, ports.storage);
  connectFunctionsEmulator(functions, host, ports.functions);
}

globals.__sharedshedFirebaseBinding = signature;

console.info(
  `[Firebase] ${
    firebaseEnvironment.mode === "emulator" ? "LOCAL EMULATORS" : "PRODUCTION"
  }: ${firebaseEnvironment.projectId}`,
);

export { auth, db, functions, storage };

