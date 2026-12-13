import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  User
} from 'firebase/auth';
import { auth, isFirebaseConfigured } from '../config/firebase';

const LOCAL_EMAIL_ACCOUNTS_KEY = 'dln_email_auth_v1';

interface LocalEmailAccount {
  email: string;
  salt: string;
  passwordHash: string;
  uid: string;
  createdAt: string;
}

export interface EmailAuthResult {
  success: boolean;
  user?: User;
  email?: string;
  uid?: string;
  error?: string;
}

function readLocalAccounts(): Record<string, LocalEmailAccount> {
  try {
    const raw = localStorage.getItem(LOCAL_EMAIL_ACCOUNTS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeLocalAccounts(accounts: Record<string, LocalEmailAccount>): void {
  try {
    localStorage.setItem(LOCAL_EMAIL_ACCOUNTS_KEY, JSON.stringify(accounts));
  } catch {
    // Ignore storage quota failure
  }
}

function generateSalt(): string {
  const bytes = new Uint8Array(16);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function hashPasswordWithSalt(salt: string, password: string): Promise<string> {
  const text = `${salt}:${password}`;
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const data = new TextEncoder().encode(text);
    const digest = await crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  // Fallback deterministic non-crypto digest only when WebCrypto is unavailable in Node/test shims
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

export function isValidEmailAddress(raw: string): boolean {
  const clean = raw.trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(clean);
}

function formatFirebaseAuthError(err: unknown): string {
  const code = (err as { code?: string })?.code || '';
  if (code === 'auth/invalid-credential' || code === 'auth/wrong-password') {
    return 'Incorrect Gmail ID or password.';
  }
  if (code === 'auth/user-not-found') {
    return 'No account found for this Gmail ID. Please Register first.';
  }
  if (code === 'auth/email-already-in-use') {
    return 'This Gmail ID is already registered. Please Sign In instead.';
  }
  if (code === 'auth/weak-password') {
    return 'Password must be at least 6 characters.';
  }
  if (code === 'auth/too-many-requests') {
    return 'Too many attempts. Please wait a moment and try again.';
  }
  return err instanceof Error ? err.message : 'Authentication failed';
}

export async function signInWithEmailPassword(
  emailInput: string,
  password: string
): Promise<EmailAuthResult> {
  const cleanEmail = emailInput.trim().toLowerCase();
  if (!isValidEmailAddress(cleanEmail)) {
    return { success: false, error: 'Please enter a valid Gmail / Email address.' };
  }
  if (!password || password.length < 6) {
    return { success: false, error: 'Password must be at least 6 characters.' };
  }

  if (isFirebaseConfigured && auth) {
    try {
      const cred = await signInWithEmailAndPassword(auth, cleanEmail, password);
      return {
        success: true,
        user: cred.user,
        email: cred.user.email || cleanEmail,
        uid: cred.user.uid
      };
    } catch (err) {
      return { success: false, error: formatFirebaseAuthError(err) };
    }
  }

  // Local credential verification when Firebase API key is not configured
  const accounts = readLocalAccounts();
  const record = accounts[cleanEmail];
  if (!record) {
    return {
      success: false,
      error: 'No account found for this Gmail ID. Please click Register / Create Account first.'
    };
  }
  const computed = await hashPasswordWithSalt(record.salt, password);
  if (computed !== record.passwordHash) {
    return { success: false, error: 'Incorrect password.' };
  }
  return {
    success: true,
    email: record.email,
    uid: record.uid
  };
}

export async function registerWithEmailPassword(
  emailInput: string,
  password: string
): Promise<EmailAuthResult> {
  const cleanEmail = emailInput.trim().toLowerCase();
  if (!isValidEmailAddress(cleanEmail)) {
    return { success: false, error: 'Please enter a valid Gmail / Email address.' };
  }
  if (!password || password.length < 6) {
    return { success: false, error: 'Password must be at least 6 characters.' };
  }

  if (isFirebaseConfigured && auth) {
    try {
      const cred = await createUserWithEmailAndPassword(auth, cleanEmail, password);
      return {
        success: true,
        user: cred.user,
        email: cred.user.email || cleanEmail,
        uid: cred.user.uid
      };
    } catch (err) {
      return { success: false, error: formatFirebaseAuthError(err) };
    }
  }

  const accounts = readLocalAccounts();
  if (accounts[cleanEmail]) {
    return { success: false, error: 'This Gmail ID is already registered. Please Sign In.' };
  }
  const salt = generateSalt();
  const passwordHash = await hashPasswordWithSalt(salt, password);
  const uid = `local-${cleanEmail.replace(/[^a-z0-9]/g, '').slice(0, 12)}-${Date.now().toString(36)}`;
  accounts[cleanEmail] = {
    email: cleanEmail,
    salt,
    passwordHash,
    uid,
    createdAt: new Date().toISOString()
  };
  writeLocalAccounts(accounts);
  return {
    success: true,
    email: cleanEmail,
    uid
  };
}

export async function signOutEmailAuth(): Promise<void> {
  if (isFirebaseConfigured && auth) {
    try {
      await signOut(auth);
    } catch {
      // Ignore sign-out errors
    }
  }
}
