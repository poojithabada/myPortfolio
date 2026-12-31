import { initializeApp } from "firebase/app";
import { initializeFirestore } from "firebase/firestore";
import { getStorage } from "firebase/storage";

const firebaseConfig = {
  apiKey: process.env.REACT_APP_FIREBASE_API_KEY,
  authDomain: process.env.REACT_APP_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.REACT_APP_FIREBASE_PROJECT_ID,
  storageBucket: process.env.REACT_APP_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.REACT_APP_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.REACT_APP_FIREBASE_APP_ID,
};

export const isFirebaseConfigured = Boolean(
  firebaseConfig.apiKey && firebaseConfig.projectId && firebaseConfig.appId
);

const isStorageEnabled =
  process.env.REACT_APP_ENABLE_STORAGE === "true" &&
  Boolean(firebaseConfig.storageBucket);

let db = null;
let storage = null;

if (isFirebaseConfigured) {
  const app = initializeApp(firebaseConfig);
  db = initializeFirestore(app, {
    experimentalAutoDetectLongPolling: true,
  });
  if (isStorageEnabled) {
    storage = getStorage(app);
    // Fail fast so portfolioService falls back to compressed Firestore images
    // instead of retrying for minutes when Storage is disabled or blocked.
    storage.maxUploadRetryTime = 5000;
    storage.maxOperationRetryTime = 5000;
  }
} else {
  console.info(
    "Firebase is not configured yet. Add REACT_APP_FIREBASE_* keys to .env to sync portfolio data across devices."
  );
}

export { db, storage };
