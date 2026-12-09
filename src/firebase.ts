import { initializeApp, getApp, getApps } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';
import { getStorage } from 'firebase/storage';

// Define the config type
interface FirebaseConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket: string;
  messagingSenderId: string;
  appId: string;
  measurementId?: string;
  firestoreDatabaseId?: string;
}

// Dynamically check for firebase-applet-config.json if present
const appletConfigs = import.meta.glob('/firebase-applet-config.json', { eager: true }) as Record<string, any>;
const appletConfig = appletConfigs['/firebase-applet-config.json']?.default || appletConfigs['/firebase-applet-config.json'] || {};

const getFirebaseConfig = (): FirebaseConfig => {
  const resolvedProjectId = import.meta.env.VITE_FIREBASE_PROJECT_ID || appletConfig.projectId || "";
  // Use environment variables (Vite style) with fallback to firebase-applet-config.json
  const envConfig: FirebaseConfig = {
    apiKey: import.meta.env.VITE_FIREBASE_API_KEY || appletConfig.apiKey || "",
    authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || appletConfig.authDomain || "",
    projectId: resolvedProjectId,
    storageBucket:
      import.meta.env.VITE_FIREBASE_STORAGE_BUCKET ||
      appletConfig.storageBucket ||
      (resolvedProjectId ? `${resolvedProjectId}.firebasestorage.app` : ""),
    messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || appletConfig.messagingSenderId || "",
    appId: import.meta.env.VITE_FIREBASE_APP_ID || appletConfig.appId || "",
    measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID || appletConfig.measurementId || "",
    firestoreDatabaseId: import.meta.env.VITE_FIREBASE_FIRESTORE_DATABASE_ID || appletConfig.firestoreDatabaseId || "",
  };

  return envConfig;
};

const firebaseConfig = getFirebaseConfig();

const initFirebaseFromConfig = (cfg: FirebaseConfig) => {
  if (!cfg.apiKey) return null;
  const firebaseApp = getApps().length > 0 ? getApp() : initializeApp(cfg);
  const dbId = cfg.firestoreDatabaseId;
  const firestoreInstance =
    dbId && dbId.trim() !== "" && dbId !== "(default)"
      ? getFirestore(firebaseApp, dbId)
      : dbId === "(default)"
      ? getFirestore(firebaseApp, "(default)")
      : getFirestore(firebaseApp);

  return {
    app: firebaseApp,
    db: firestoreInstance,
    auth: getAuth(firebaseApp),
    storage: getStorage(firebaseApp)
  };
};

let app: any = (() => {
  try {
    if (getApps().length > 0) return getApp();
    if (!firebaseConfig.apiKey || firebaseConfig.apiKey === "") {
      console.warn("Firebase API Key is missing. Check your environment variables or firebase-applet-config.json");
      return null;
    }
    return initializeApp(firebaseConfig);
  } catch (err) {
    console.error("Firebase App initialization failed:", err);
    return null;
  }
})();

export let db: any = (() => {
  if (!app) return null as any;
  const dbId = firebaseConfig.firestoreDatabaseId;
  if (dbId && dbId.trim() !== "" && dbId !== "(default)") {
    console.log(`[Firebase] Initializing Firestore with custom database ID: "${dbId}"`);
    return getFirestore(app, dbId);
  } else if (dbId === "(default)") {
    return getFirestore(app, "(default)");
  }
  return getFirestore(app);
})();
export let auth: any = app ? getAuth(app) : null as any;
export let storage: any = app ? getStorage(app) : null as any;

let runtimeInitPromise: Promise<{ auth: any; db: any } | null> | null = null;

export async function ensureFirebaseClient(): Promise<{ auth: any; db: any } | null> {
  if (auth && db) return { auth, db };
  if (runtimeInitPromise) return runtimeInitPromise;

  runtimeInitPromise = (async () => {
    try {
      const res = await fetch('/api/public-config');
      if (!res.ok) return null;
      const payload = await res.json();
      if (payload?.firebaseConfigured && payload?.firebaseConfig?.apiKey) {
        const initialized = initFirebaseFromConfig(payload.firebaseConfig);
        if (initialized) {
          app = initialized.app;
          db = initialized.db;
          auth = initialized.auth;
          storage = initialized.storage;
          return { auth, db };
        }
      }
    } catch {
      // ignore network error
    }
    return null;
  })();

  const result = await runtimeInitPromise;
  if (!result) runtimeInitPromise = null;
  return result;
}

// Enable Offline Persistence to save quota reads
// Persistence is disabled as it often causes "Internal Assertion Failed" crashes 
// within the AI Studio sandboxed iframe environment due to storage restrictions.
/*
if (db) {
  enableIndexedDbPersistence(db).catch((err) => {
    if (err.code === 'failed-precondition') {
      console.warn("Multiple tabs open, persistence can only be enabled in one tab at a time.");
    } else if (err.code === 'unimplemented') {
      console.warn("The current browser does not support all of the features required to enable persistence.");
    }
  });
}
*/

// Connection test removed to save daily Firestore read quota.
// App logic now handles connectivity state during actual data fetches.
