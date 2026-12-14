import { initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { getFirestore } from "firebase/firestore";

// This web configuration is public. Access is controlled by Firebase Auth and
// Firestore rules; service account credentials never belong in the browser.
export const app = initializeApp({
  apiKey: "AIzaSyBo1HnJ3-dhOjDNxdypk-tTGfvTmZj8F_4",
  authDomain: "fichas-vivus.firebaseapp.com",
  projectId: "fichas-vivus",
  storageBucket: "fichas-vivus.firebasestorage.app",
  messagingSenderId: "301139681218",
  appId: "1:301139681218:web:b1207dfe5a6f786510805b"
});

export const auth = getAuth(app);
export const db = getFirestore(app);
