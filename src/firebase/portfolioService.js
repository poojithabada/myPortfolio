import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  setDoc,
  updateDoc,
  writeBatch,
} from "firebase/firestore";
import {
  deleteObject,
  getDownloadURL,
  ref,
  uploadBytesResumable,
} from "firebase/storage";
import { db, isFirebaseConfigured, storage } from "./config";

const SEED_META_COLLECTION = "portfolioMeta";
const SEED_META_DOC = "seedStatus";
const MAX_FIRESTORE_IMAGE_LENGTH = 850000;
const STORAGE_STALL_TIMEOUT_MS = 5000;

let storageUnavailable = false;
const seededOrPending = new Set();
let offlineNoticeShown = false;

/**
 * Load an array from localStorage and, once per `seedVersion`, merge any missing
 * default items (matched via `getKey`) so older browser caches automatically pick up
 * newly added defaults while preserving user-added items and future deletions.
 */
export function loadLocalWithDefaults(storageKey, defaults, getKey, seedVersion = "v2") {
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) {
      localStorage.setItem(`${storageKey}_seed_ver`, seedVersion);
      return defaults;
    }

    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      localStorage.setItem(`${storageKey}_seed_ver`, seedVersion);
      return defaults;
    }

    if (localStorage.getItem(`${storageKey}_seed_ver`) !== seedVersion) {
      const existingKeys = new Set(parsed.map(getKey));
      const missingDefaults = defaults.filter(
        (item) => !existingKeys.has(getKey(item))
      );
      const merged = [...parsed, ...missingDefaults];
      localStorage.setItem(storageKey, JSON.stringify(merged));
      localStorage.setItem(`${storageKey}_seed_ver`, seedVersion);
      return merged;
    }

    return parsed;
  } catch {
    return defaults;
  }
}

/**
 * Subscribe to a Firestore collection and sort items by numeric `order` asc.
 * Falls back cleanly if Firebase isn't configured.
 */
export function subscribePortfolioCollection(collectionName, onData, onError) {
  if (!isFirebaseConfigured || !db) {
    return () => {};
  }

  const colRef = collection(db, collectionName);
  return onSnapshot(
    colRef,
    (snapshot) => {
      if (snapshot.empty) {
        // Avoid wiping out default UI data before initial seeding completes
        // or when Firestore write rules reject the seed.
        getDoc(doc(db, SEED_META_COLLECTION, SEED_META_DOC))
          .then((metaSnap) => {
            if (metaSnap.exists() && metaSnap.data()?.[collectionName]) {
              onData([]);
            }
          })
          .catch(() => {});
        return;
      }
      const items = snapshot.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
      onData(items);
    },
    (error) => {
      console.error(`Firestore read failed for "${collectionName}":`, error);
      if (onError) onError(error);
    }
  );
}

/**
 * Seed a collection once using default items if it has never been seeded and is empty.
 * Uses a flag in portfolioMeta/seedStatus so intentionally deleted items never re-appear.
 */
export async function seedCollectionIfNeeded(
  sectionKey,
  collectionName,
  defaultItems
) {
  if (!isFirebaseConfigured || !db || !defaultItems.length) return;
  if (seededOrPending.has(sectionKey)) return;
  if (typeof navigator !== "undefined" && navigator.onLine === false) return;

  seededOrPending.add(sectionKey);

  try {
    const metaRef = doc(db, SEED_META_COLLECTION, SEED_META_DOC);
    const metaSnap = await getDoc(metaRef);
    if (metaSnap.exists() && metaSnap.data()?.[sectionKey]) {
      return;
    }

    const colSnap = await getDocs(collection(db, collectionName));
    if (colSnap.empty) {
      const batch = writeBatch(db);
      defaultItems.forEach((item, index) => {
        const docRef = doc(collection(db, collectionName));
        batch.set(docRef, { ...item, order: index });
      });
      batch.set(metaRef, { [sectionKey]: true }, { merge: true });
      await batch.commit();
    } else {
      await setDoc(metaRef, { [sectionKey]: true }, { merge: true });
    }
  } catch (error) {
    const isOffline =
      error?.code === "unavailable" ||
      /client is offline/i.test(error?.message || "");
    if (isOffline) {
      seededOrPending.delete(sectionKey);
      if (!offlineNoticeShown) {
        offlineNoticeShown = true;
        console.info(
          "Firestore appears offline (check internet, firewall/ad-blocker, or that Firestore Database is created in Firebase Console). Using default portfolio data until connected."
        );
      }
      return;
    }
    console.warn(`Could not seed "${collectionName}":`, error.message);
  }
}

export async function addPortfolioDoc(collectionName, data) {
  const colRef = collection(db, collectionName);
  const docRef = await addDoc(colRef, data);
  return docRef.id;
}

export async function updatePortfolioDoc(collectionName, docId, data) {
  const docRef = doc(db, collectionName, docId);
  await updateDoc(docRef, data);
}

export async function deletePortfolioDoc(collectionName, docId) {
  const docRef = doc(db, collectionName, docId);
  await deleteDoc(docRef);
}

/**
 * Compress an image File into a compact JPEG data URL (< ~300 KB typically)
 * so it can still fit inside a single Firestore document if Storage isn't enabled.
 */
export function compressImageToDataUrl(file, maxWidth = 900, quality = 0.72) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Failed to read image file."));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("Invalid image file."));
      img.onload = () => {
        const scale = Math.min(1, maxWidth / img.width);
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const dataUrl = canvas.toDataURL("image/jpeg", quality);
        resolve(dataUrl);
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

function uploadWithStallTimeout(fileRef, file, stallMs = STORAGE_STALL_TIMEOUT_MS) {
  return new Promise((resolve, reject) => {
    const uploadTask = uploadBytesResumable(fileRef, file);
    let lastBytes = 0;
    let settled = false;
    let timer = null;

    const clearTimer = () => {
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
    };

    const fail = (err) => {
      if (settled) return;
      settled = true;
      clearTimer();
      reject(err);
    };

    const resetTimer = () => {
      clearTimer();
      timer = setTimeout(() => {
        if (settled) return;
        uploadTask.cancel();
        fail(
          new Error(
            "Firebase Storage upload stalled (bucket may be disabled or blocked by CORS)."
          )
        );
      }, stallMs);
    };

    resetTimer();

    uploadTask.on(
      "state_changed",
      (snapshot) => {
        if (snapshot.bytesTransferred > lastBytes) {
          lastBytes = snapshot.bytesTransferred;
          resetTimer();
        }
      },
      (error) => fail(error),
      () => {
        if (settled) return;
        settled = true;
        clearTimer();
        resolve(uploadTask.snapshot);
      }
    );
  });
}

/**
 * Upload an image file to Firebase Storage and return { image, storagePath }.
 * If Firebase Storage is unavailable (e.g. Spark plan without a bucket or CORS error),
 * fails fast and falls back to a compressed JPEG data URL stored directly in the item's doc.
 */
export async function uploadPortfolioImage(file, folder) {
  if (isFirebaseConfigured && storage && !storageUnavailable) {
    try {
      const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
      const storagePath = `${folder}/${Date.now()}_${safeName}`;
      const fileRef = ref(storage, storagePath);
      await uploadWithStallTimeout(fileRef, file);
      const image = await getDownloadURL(fileRef);
      return { image, storagePath };
    } catch (error) {
      storageUnavailable = true;
      console.warn(
        `Firebase Storage upload failed for "${folder}", falling back to compressed image:`,
        error.message
      );
    }
  }

  const attempts = [
    { maxWidth: 900, quality: 0.72 },
    { maxWidth: 720, quality: 0.62 },
    { maxWidth: 560, quality: 0.5 },
  ];

  let image = "";
  for (const { maxWidth, quality } of attempts) {
    image = await compressImageToDataUrl(file, maxWidth, quality);
    if (image.length <= MAX_FIRESTORE_IMAGE_LENGTH) {
      return { image, storagePath: "" };
    }
  }

  throw new Error(
    "Image is too large even after compression. Please choose a smaller image or enable Firebase Storage."
  );
}

export async function deletePortfolioImage(storagePath) {
  if (!isFirebaseConfigured || !storage || !storagePath || storageUnavailable) return;
  try {
    await deleteObject(ref(storage, storagePath));
  } catch (error) {
    console.warn("Could not delete Storage image:", error.message);
  }
}
