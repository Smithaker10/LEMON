import { initializeApp, getApps, getApp, FirebaseApp } from 'firebase/app';
import { getAuth, Auth } from 'firebase/auth';
import { getFirestore, Firestore } from 'firebase/firestore';
import { getAnalytics, isSupported, Analytics } from 'firebase/analytics';

const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env ?? {};

export const firebaseConfig = {
  apiKey: (env.VITE_FIREBASE_API_KEY || '').trim(),
  authDomain: (env.VITE_FIREBASE_AUTH_DOMAIN || 'digital-labour-naka.firebaseapp.com').trim(),
  projectId: (env.VITE_FIREBASE_PROJECT_ID || 'digital-labour-naka').trim(),
  storageBucket: (env.VITE_FIREBASE_STORAGE_BUCKET || 'digital-labour-naka.firebasestorage.app').trim(),
  messagingSenderId: (env.VITE_FIREBASE_MESSAGING_SENDER_ID || '284515753358').trim(),
  appId: (env.VITE_FIREBASE_APP_ID || '1:284515753358:web:9c32724a2edcbae4a158df').trim(),
  measurementId: (env.VITE_FIREBASE_MEASUREMENT_ID || 'G-ZXKS8Y0D3G').trim()
};

export const ADMIN_EMAILS: string[] = (env.VITE_ADMIN_EMAILS || 'yatharthkoshti@gmail.com')
  .split(',')
  .map((e) => e.trim().toLowerCase())
  .filter(Boolean);

export const isFirebaseConfigured = Boolean(firebaseConfig.apiKey && firebaseConfig.projectId);

let appInstance: FirebaseApp | null = null;
let authInstance: Auth | null = null;
let dbInstance: Firestore | null = null;

if (isFirebaseConfigured) {
  try {
    appInstance = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
    authInstance = getAuth(appInstance);
    dbInstance = getFirestore(appInstance);
  } catch (err) {
    console.warn('[Firebase] Initialization failed, running in local-first mode:', err);
    appInstance = null;
    authInstance = null;
    dbInstance = null;
  }
} else {
  console.warn('[Firebase] VITE_FIREBASE_API_KEY not set — running in local-first offline mode.');
}

export const app: FirebaseApp | null = appInstance;
export const auth: Auth | null = authInstance;
export const db: Firestore | null = dbInstance;

let analyticsInstance: Analytics | null = null;
export async function initFirebaseAnalytics(): Promise<Analytics | null> {
  if (!appInstance) return null;
  if (analyticsInstance) return analyticsInstance;
  if (typeof window === 'undefined') return null;
  try {
    if (await isSupported()) {
      analyticsInstance = getAnalytics(appInstance);
      return analyticsInstance;
    }
  } catch {
    // Analytics unsupported in test/headless WebView environments
  }
  return null;
}
