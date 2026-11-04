import { initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { getFirestore } from "firebase/firestore";
import { getStorage } from "firebase/storage";
import { getFunctions } from "firebase/functions";

const firebaseConfig = {
  apiKey: "AIzaSyAxuqGbuMoSsKV1dx9jW8zsdpHCudis97g",
  authDomain: "sharedshed-a21bd.firebaseapp.com",
  projectId: "sharedshed-a21bd",
  storageBucket: "sharedshed-a21bd.firebasestorage.app",
  messagingSenderId: "401740285234",
  appId: "1:401740285234:web:89bfb0c4f12d588518432b",
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);

//Initialize authentication
const auth = getAuth(app);
const db = getFirestore(app);
const storage = getStorage(app);
const functions = getFunctions(app, "us-central1");

export { auth, db, storage, functions};
