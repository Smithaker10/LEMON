import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  setDoc,
  where
} from 'firebase/firestore';
import { ADMIN_EMAILS, auth, db, isFirebaseConfigured } from '../config/firebase';
import { signInWithEmailPassword } from './otpService';
import { JobPaymentRequest } from '../types';

export type CloudCollection =
  | 'jobs'
  | 'workers'
  | 'posters'
  | 'referrals'
  | 'disputes'
  | 'deletion-requests'
  | 'nakas';

export interface CloudMediaItem {
  id: string;
  type: 'cloud_media_bucket';
  folder:
    | 'payment_proofs'
    | 'activation_proofs'
    | 'worker_photos'
    | 'poster_photos'
    | 'profile_photos'
    | 'disputes'
    | 'chats'
    | 'voice_jds';
  dataUrl: string;
  jobId?: string;
  ownerId?: string;
  ownerName?: string;
  ownerPhone?: string;
  amount?: number;
  sizeBytes?: number;
  storage?: 'supabase' | 'cloud_bucket';
  createdAt: string;
}

const COLLECTION_MAP: Record<CloudCollection, string> = {
  jobs: 'jobs',
  workers: 'workers',
  posters: 'posters',
  referrals: 'referrals',
  disputes: 'disputes',
  'deletion-requests': 'deletionRequests',
  nakas: 'nakas'
};

export function normalizeCloudPhone(phone?: string): string {
  const digits = String(phone || '').replace(/\D/g, '');
  return digits.length > 10 ? digits.slice(-10) : digits;
}

export function normalizeCloudJobId(rawId?: string): string {
  const cleaned = String(rawId || '').trim();
  const numeric = cleaned.replace(/\D/g, '');
  if (numeric.length === 5) return numeric;
  return cleaned;
}

let adminSessionToken = '';

export function getAdminSessionToken(): string {
  return adminSessionToken;
}

export function clearAdminSessionToken(): void {
  adminSessionToken = '';
}

export async function verifyAdminLogin(phoneOrEmail: string, password?: string): Promise<boolean> {
  const inputEmail = (phoneOrEmail || '').trim().toLowerCase();

  // When password is supplied (e.g. RoleSelectionScreen Admin login modal), always verify credentials first
  if (typeof password === 'string') {
    if (!inputEmail || !password) return false;
    const authRes = await signInWithEmailPassword(inputEmail, password);
    if (!authRes.success || !authRes.email) return false;
    const verifiedEmail = authRes.email.trim().toLowerCase();
    if (ADMIN_EMAILS.includes(verifiedEmail)) {
      adminSessionToken = authRes.user
        ? await authRes.user.getIdToken().catch(() => 'firebase-admin')
        : `local-admin-${Date.now()}`;
      return true;
    }
    if (db && authRes.uid) {
      try {
        const snap = await getDoc(doc(db, 'admins', authRes.uid));
        if (snap.exists()) {
          adminSessionToken = authRes.user
            ? await authRes.user.getIdToken().catch(() => 'firebase-admin')
            : `local-admin-${Date.now()}`;
          return true;
        }
      } catch (err) {
        console.warn('[Firestore] Admin check failed:', err);
      }
    }
    return false;
  }

  // Session-based Admin check after user has already signed in with Gmail + Password
  if (isFirebaseConfigured && auth?.currentUser) {
    const user = auth.currentUser;
    const email = (user.email || '').trim().toLowerCase();
    if (email && ADMIN_EMAILS.includes(email)) {
      adminSessionToken = await user.getIdToken().catch(() => 'firebase-admin');
      return true;
    }
    if (db) {
      try {
        const snap = await getDoc(doc(db, 'admins', user.uid));
        if (snap.exists()) {
          adminSessionToken = await user.getIdToken().catch(() => 'firebase-admin');
          return true;
        }
      } catch (err) {
        console.warn('[Firestore] Admin check failed:', err);
      }
    }
    return false;
  }

  // Local-first session check (only when Firebase is unconfigured and user is signed in)
  if (!isFirebaseConfigured && inputEmail && ADMIN_EMAILS.includes(inputEmail)) {
    adminSessionToken = `local-admin-${Date.now()}`;
    return true;
  }
  return false;
}

export interface PaymentInitiationResult {
  ok: boolean;
  status: 'pending' | 'verified' | 'failed';
  paymentRef?: string;
  alreadyExists?: boolean;
  error?: string;
  networkError?: boolean;
}

export interface PaymentVerificationResult {
  ok: boolean;
  verified: boolean;
  status: 'pending' | 'verified' | 'failed' | 'not_found';
  paymentRef?: string;
  paymentVerificationToken?: string;
  verificationToken?: string;
  verifiedAt?: string;
  networkError?: boolean;
  error?: string;
}

export interface AuthorizedJobSubmitResult {
  ok: boolean;
  error?: string;
  job?: any;
}

export async function initiateJobPaymentSession(params: {
  jobId: string;
  jobTitle?: string;
  posterId?: string;
  posterName: string;
  posterPhone: string;
  workersRequired?: number;
  amount: number;
  upiUri?: string;
}): Promise<PaymentInitiationResult> {
  const paymentRef = `UPI-${params.jobId}-${Date.now().toString().slice(-4)}`;
  const record: JobPaymentRequest & { workersRequired?: number; jobTitle?: string } = {
    id: `pay-${params.jobId}`,
    type: 'job_payment_request',
    jobId: params.jobId,
    jobTitle: params.jobTitle,
    posterId: params.posterId,
    posterName: params.posterName,
    posterPhone: normalizeCloudPhone(params.posterPhone),
    workersRequired: params.workersRequired,
    amount: params.amount,
    paymentRef,
    status: 'pending',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };

  if (!db) return { ok: false, status: 'failed', error: 'Offline mode — Firestore disabled' };
  try {
    await setDoc(doc(db, 'jobPayments', record.id), JSON.parse(JSON.stringify(record)), { merge: true });
    return { ok: true, status: 'pending', paymentRef };
  } catch (err) {
    console.warn('[Firestore] initiateJobPaymentSession failed:', err);
    return {
      ok: false,
      status: 'failed',
      networkError: true,
      error: 'Could not save payment record to Firestore'
    };
  }
}

export async function checkJobPaymentStatus(jobId: string): Promise<PaymentVerificationResult> {
  if (!db) {
    return { ok: true, verified: false, status: 'not_found' };
  }
  try {
    const snap = await getDoc(doc(db, 'jobPayments', `pay-${jobId}`));
    if (!snap.exists()) {
      return { ok: true, verified: false, status: 'not_found' };
    }
    const data = snap.data() as JobPaymentRequest;
    const isVerified = data.status === 'verified';
    return {
      ok: true,
      verified: isVerified,
      status: data.status,
      paymentRef: data.paymentRef,
      verifiedAt: data.verifiedAt
    };
  } catch (err) {
    return {
      ok: false,
      verified: false,
      status: 'pending',
      networkError: true,
      error: err instanceof Error ? err.message : 'Status check failed'
    };
  }
}

export async function verifyJobPaymentInCloud(
  target: JobPaymentRequest,
  status: 'verified' | 'failed' = 'verified',
  reason?: string
): Promise<JobPaymentRequest | null> {
  if (!db) {
    return {
      ...target,
      status,
      verifiedAt: new Date().toISOString(),
      ...(reason ? { rejectionReason: reason } : {})
    };
  }
  try {
    const updated: JobPaymentRequest = {
      ...target,
      status,
      verifiedAt: new Date().toISOString(),
      ...(reason ? { rejectionReason: reason } : {})
    };
    await setDoc(doc(db, 'jobPayments', target.id), JSON.parse(JSON.stringify(updated)), { merge: true });
    await setDoc(
      doc(db, 'jobs', target.jobId),
      {
        paymentStatus: status === 'verified' ? 'paid' : 'rejected',
        status: status === 'verified' ? 'open' : 'cancelled'
      },
      { merge: true }
    );
    return updated;
  } catch (err) {
    console.warn('[Firestore] verifyJobPaymentInCloud failed:', err);
    return null;
  }
}

export async function submitVerifiedJobToCloud<
  T extends { id: string; workersRequired?: number; paymentVerificationToken?: string }
>(job: T): Promise<AuthorizedJobSubmitResult> {
  const payload = {
    ...job,
    posterUid: auth?.currentUser?.uid || (job as any).posterUid || ''
  };
  if (!db) {
    return { ok: true, job: payload };
  }
  const saved = await saveRecordToCloud('jobs', payload);
  return saved ? { ok: true, job: payload } : { ok: false, error: 'Failed to save job to Firestore' };
}

export async function saveRecordToCloud<T extends { id: string }>(
  collectionName: CloudCollection,
  record: T
): Promise<boolean> {
  if (!db) return true;
  try {
    const fsCollection = COLLECTION_MAP[collectionName];
    const clean = JSON.parse(JSON.stringify(record));
    await setDoc(doc(db, fsCollection, record.id), clean, { merge: true });
    return true;
  } catch (err) {
    console.warn(`[Firestore] Failed to save ${collectionName}/${record.id}:`, err);
    return false;
  }
}

export async function deleteRecordFromCloud(
  collectionName: CloudCollection,
  id: string
): Promise<boolean> {
  if (!id) return false;
  if (!db) return true;
  try {
    const fsCollection = COLLECTION_MAP[collectionName];
    await deleteDoc(doc(db, fsCollection, id));
    return true;
  } catch (err) {
    console.warn(`[Firestore] Failed to delete ${collectionName}/${id}:`, err);
    return false;
  }
}

export async function fetchCollectionFromCloud<T>(collectionName: CloudCollection): Promise<T[]> {
  if (!db) return [];
  try {
    const fsCollection = COLLECTION_MAP[collectionName];
    const snap = await getDocs(collection(db, fsCollection));
    return snap.docs.map((d) => d.data() as T).filter((item: any) => !item?.deleted);
  } catch (err) {
    console.warn(`[Firestore] Failed to fetch ${collectionName}:`, err);
    return [];
  }
}

export async function saveCloudMediaItem(item: CloudMediaItem): Promise<boolean> {
  if (!db) return false;
  try {
    const clean = JSON.parse(JSON.stringify(item));
    await setDoc(doc(db, 'media', item.id), clean, { merge: true });
    return true;
  } catch (err) {
    console.warn('[Firestore] saveCloudMediaItem failed:', err);
    return false;
  }
}

export async function fetchCloudMediaItems(): Promise<CloudMediaItem[]> {
  if (!db) return [];
  try {
    const snap = await getDocs(collection(db, 'media'));
    return snap.docs.map((d) => d.data() as CloudMediaItem);
  } catch {
    return [];
  }
}

export async function fetchReferralAccountsFromCloud(): Promise<any[]> {
  return fetchCollectionFromCloud('referrals');
}

export async function syncJobsAndPostersFromCloud() {
  const [jobs, posters, workers, nakas, referralAccounts, mediaItems] = await Promise.all([
    fetchCollectionFromCloud<any>('jobs'),
    fetchCollectionFromCloud<any>('posters'),
    fetchCollectionFromCloud<any>('workers'),
    fetchCollectionFromCloud<any>('nakas'),
    fetchCollectionFromCloud<any>('referrals'),
    fetchCloudMediaItems()
  ]);

  const paymentSnap = db ? await getDocs(collection(db, 'jobPayments')).catch(() => null) : null;
  const paymentRequests = paymentSnap ? paymentSnap.docs.map((d) => d.data() as JobPaymentRequest) : [];

  return {
    jobs,
    posters,
    workers,
    nakas,
    referralAccounts,
    mediaItems,
    paymentRequests
  };
}

export async function findExistingUserByPhone(phone: string): Promise<{
  found: true;
  type: 'worker' | 'job_poster';
  role: 'worker' | 'poster';
  record: any;
  workerRecord?: any;
  posterRecord?: any;
  user: any;
  uid?: string;
} | null> {
  const normalized = normalizeCloudPhone(phone);
  if (normalized.length !== 10 || !db) return null;

  try {
    const idxSnap = await getDoc(doc(db, 'phoneIndex', normalized));
    if (idxSnap.exists()) {
      const idx = idxSnap.data() as {
        uid?: string;
        role?: 'worker' | 'poster';
        workerId?: string;
        posterId?: string;
      };
      const workerSnap = idx.workerId ? await getDoc(doc(db, 'workers', idx.workerId)) : null;
      const posterSnap = idx.posterId ? await getDoc(doc(db, 'posters', idx.posterId)) : null;
      const workerRecord = workerSnap?.exists() ? workerSnap.data() : undefined;
      const posterRecord = posterSnap?.exists() ? posterSnap.data() : undefined;
      const primaryRecord = idx.role === 'poster' ? posterRecord || workerRecord : workerRecord || posterRecord;
      if (primaryRecord) {
        return {
          found: true,
          type: idx.role === 'poster' ? 'job_poster' : 'worker',
          role: idx.role || (workerRecord ? 'worker' : 'poster'),
          record: primaryRecord,
          workerRecord,
          posterRecord,
          user: primaryRecord,
          uid: idx.uid
        };
      }
    }

    const [wQuery, pQuery] = await Promise.all([
      getDocs(query(collection(db, 'workers'), where('phone', '==', normalized), limit(1))),
      getDocs(query(collection(db, 'posters'), where('phone', '==', normalized), limit(1)))
    ]);
    const workerRecord = !wQuery.empty ? wQuery.docs[0].data() : undefined;
    const posterRecord = !pQuery.empty ? pQuery.docs[0].data() : undefined;
    if (workerRecord || posterRecord) {
      const role = workerRecord ? 'worker' : 'poster';
      const record = workerRecord || posterRecord;
      return {
        found: true,
        type: role === 'poster' ? 'job_poster' : 'worker',
        role,
        record,
        workerRecord,
        posterRecord,
        user: record
      };
    }
  } catch (err) {
    console.warn('[Firestore] findExistingUserByPhone failed:', err);
  }

  return null;
}

export async function syncAllFromCloud() {
  const [
    jobs,
    workers,
    posters,
    referralAccounts,
    disputes,
    dataDeletionRequests,
    nakas,
    mediaItems
  ] = await Promise.all([
    fetchCollectionFromCloud<any>('jobs'),
    fetchCollectionFromCloud<any>('workers'),
    fetchCollectionFromCloud<any>('posters'),
    fetchCollectionFromCloud<any>('referrals'),
    fetchCollectionFromCloud<any>('disputes'),
    fetchCollectionFromCloud<any>('deletion-requests'),
    fetchCollectionFromCloud<any>('nakas'),
    fetchCloudMediaItems()
  ]);

  const paymentSnap = db ? await getDocs(collection(db, 'jobPayments')).catch(() => null) : null;
  const paymentRequests = paymentSnap ? paymentSnap.docs.map((d) => d.data() as JobPaymentRequest) : [];

  return {
    jobs,
    workers,
    posters,
    referrals: referralAccounts,
    referralAccounts,
    disputes,
    deletionRequests: dataDeletionRequests,
    dataDeletionRequests,
    nakas,
    paymentRequests,
    mediaItems
  };
}
