import type { FirebaseApp } from "firebase/app";
import { getAuth } from "firebase/auth";

// Browsers retain Firebase's standard IndexedDB/localStorage persistence.
export function getFirebaseAuth(app: FirebaseApp) { return getAuth(app); }
