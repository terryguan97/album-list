/**
 * Firebase SDK setup. Only the control panel imports this, so the public
 * site never downloads the SDK. Nothing is initialised when the config is
 * missing, so the panel can show "not configured" instead of crashing.
 */
import { initializeApp } from "firebase/app";
import { getFirestore } from "firebase/firestore";
import { getAuth, GoogleAuthProvider } from "firebase/auth";
import { firebaseConfig, isFirebaseConfigured } from "./firebaseConfig";

const app = isFirebaseConfigured ? initializeApp(firebaseConfig) : null;
export const db = app && getFirestore(app);
export const auth = app && getAuth(app);
export const googleProvider = new GoogleAuthProvider();
