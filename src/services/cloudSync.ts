import { CLOUD_API_URL, PAYMENT_API_URL } from '../config/api';
import { JobPaymentRequest } from '../types';

export type CloudCollection =
  | 'jobs'
  | 'workers'
  | 'posters'
  | 'referrals'
  | 'disputes'
  | 'deletion-requests';

export interface CloudMediaItem {
  id: string;
  type: 'cloud_media_bucket';
  folder:
    | 'payment_proofs'
    | 'activation_proofs'
    | 'worker_photos'
    | 'poster_photos'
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
  storage?: 's3' | 'cloud_bucket';
  createdAt: string;
}

export function normalizeCloudPhone(phone?: string): string {
  const digits = String(phone || '').replace(/\D/g, '');
  return digits.length > 10 ? digits.slice(-10) : digits;
}

const FETCH_TIMEOUT_MS = 15000;

async function fetchWithTimeout(url: string, options?: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    return await fetch(url, {
      ...options,
      signal: controller.signal
    });
  } finally {
    clearTimeout(timer);
  }
}

let adminSessionToken = '';

export function getAdminSessionToken(): string {
  return adminSessionToken;
}

export function clearAdminSessionToken(): void {
  adminSessionToken = '';
}

/**
 * Verifies admin credentials server-side via AWS API Gateway + DynamoDB.
 * No admin credentials are stored in client-side JavaScript.
 */
export async function verifyAdminLogin(phone: string, password: string): Promise<boolean> {
  const cleanPhone = phone.replace(/\D/g, '');
  const cleanPass = password.trim();
  if (!cleanPhone || !cleanPass) return false;

  try {
    const res = await fetchWithTimeout(`${PAYMENT_API_URL || CLOUD_API_URL}/admin-login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone: cleanPhone, password: cleanPass })
    });
    if (!res.ok) return false;
    const data = await res.json();
    if (data?.ok) {
      if (typeof data.token === 'string' && data.token) {
        adminSessionToken = data.token;
      }
      return true;
    }
    return false;
  } catch (err) {
    console.warn('[CloudSync] Admin login request failed:', err);
    return false;
  }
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
  status: 'pending' | 'verified' | 'failed';
  verificationToken?: string;
  paymentRef?: string;
  amount?: number;
  code?: string;
  error?: string;
  networkError?: boolean;
}

export interface AuthorizedJobSubmitResult {
  ok: boolean;
  job?: any;
  code?: string;
  error?: string;
}

function parseRawItems<T>(data: any, collection?: CloudCollection): T[] {
  const rawItems = Array.isArray(data?.Items) ? data.Items : [];
  const parsed: T[] = [];
  for (const item of rawItems) {
    if (item?.payload?.S) {
      try {
        const obj = JSON.parse(item.payload.S);
        if (collection === 'jobs' && obj?.id) {
          obj.id = normalizeCloudJobId(obj.id);
        }
        parsed.push(obj as T);
      } catch {
        // Ignore malformed item
      }
    }
  }
  return parsed;
}

/**
 * Initiates a backend pending payment record (idempotent per jobId).
 * Uses dedicated PAYMENT_API_URL when configured, otherwise stores a
 * `job_payment_request` record in live AWS DynamoDB (`referrals`) for Admin Panel verification.
 */
export async function initiateJobPaymentSession(params: {
  jobId: string;
  jobTitle?: string;
  posterId?: string;
  posterName?: string;
  posterPhone?: string;
  amount: number;
}): Promise<PaymentInitiationResult> {
  if (!params.jobId || params.amount <= 0) {
    return { ok: false, status: 'pending', error: 'Invalid Job ID or amount' };
  }
  if (PAYMENT_API_URL) {
    try {
      const res = await fetchWithTimeout(`${PAYMENT_API_URL}/payments/initiate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(params)
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        return {
          ok: false,
          status: 'pending',
          error: data?.error || `HTTP ${res.status}`,
          networkError: res.status >= 500
        };
      }
      return {
        ok: true,
        status: data?.status || 'pending',
        paymentRef: data?.paymentRef,
        alreadyExists: Boolean(data?.alreadyExists)
      };
    } catch (err: any) {
      return {
        ok: false,
        status: 'pending',
        networkError: true,
        error: err?.message || 'Network unavailable'
      };
    }
  }

  // Live CLOUD_API_URL mode: store idempotent job_payment_request in AWS DynamoDB
  try {
    const res = await fetchWithTimeout(`${CLOUD_API_URL}/referrals`);
    if (!res.ok) {
      return { ok: false, status: 'pending', networkError: true, error: `HTTP ${res.status}` };
    }
    const items = parseRawItems<any>(await res.json());
    const payId = `pay-${params.jobId}`;
    const existing = items.find(
      (i) => i?.type === 'job_payment_request' && (i.id === payId || String(i.jobId) === String(params.jobId))
    ) as JobPaymentRequest | undefined;

    if (existing) {
      if (existing.consumed) {
        return { ok: false, status: 'failed', error: 'Payment for this Job ID has already been used.' };
      }
      return {
        ok: true,
        alreadyExists: true,
        status: existing.status || 'pending',
        paymentRef: existing.paymentRef
      };
    }

    const nowIso = new Date().toISOString();
    const record: JobPaymentRequest = {
      id: payId,
      type: 'job_payment_request',
      jobId: params.jobId,
      jobTitle: params.jobTitle,
      posterId: params.posterId,
      posterName: params.posterName,
      posterPhone: params.posterPhone,
      amount: params.amount,
      status: 'pending',
      paymentRef: `PAY-${params.jobId}-${Date.now().toString(36).toUpperCase()}`,
      consumed: false,
      createdAt: nowIso,
      updatedAt: nowIso
    };
    const saved = await saveRecordToCloud('referrals', record);
    if (!saved) {
      return { ok: false, status: 'pending', networkError: true, error: 'Failed to save payment request' };
    }
    return {
      ok: true,
      status: 'pending',
      paymentRef: record.paymentRef
    };
  } catch (err: any) {
    return {
      ok: false,
      status: 'pending',
      networkError: true,
      error: err?.message || 'Network unavailable'
    };
  }
}

/**
 * Checks latest payment verification status from the backend.
 * Never returns verified unless the backend explicitly confirms `status === 'verified'`
 * along with a `verificationToken`.
 */
export async function checkJobPaymentStatus(jobId: string): Promise<PaymentVerificationResult> {
  const cleanId = String(jobId || '').trim();
  if (!cleanId) {
    return { ok: false, status: 'pending', error: 'Missing Job ID' };
  }

  if (PAYMENT_API_URL) {
    try {
      const res = await fetchWithTimeout(
        `${PAYMENT_API_URL}/payments/status?jobId=${encodeURIComponent(cleanId)}`,
        { method: 'GET' }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        return {
          ok: false,
          status: 'pending',
          networkError: true,
          error: data?.error || data?.message || `Verification service error (HTTP ${res.status})`
        };
      }
      if (data?.status === 'verified' && data?.verificationToken) {
        return {
          ok: true,
          status: 'verified',
          verificationToken: data.verificationToken,
          paymentRef: data.paymentRef,
          amount: data.amount
        };
      }
      if (data?.status === 'failed') {
        return {
          ok: true,
          status: 'failed',
          code: data.code,
          error: data.error || data.reason || 'Payment not successful. Please complete the payment again.'
        };
      }
      return {
        ok: true,
        status: 'pending',
        paymentRef: data?.paymentRef
      };
    } catch (err: any) {
      return {
        ok: false,
        status: 'pending',
        networkError: true,
        error: err?.name === 'AbortError'
          ? 'Request timed out. Please check your internet connection and retry.'
          : 'Network error while verifying payment. Please check your connection and retry.'
      };
    }
  }

  // Live CLOUD_API_URL mode: check Admin-verified payment request in AWS DynamoDB
  try {
    const res = await fetchWithTimeout(`${CLOUD_API_URL}/referrals`, { method: 'GET' });
    if (!res.ok) {
      return {
        ok: false,
        status: 'pending',
        networkError: true,
        error: `Verification service error (HTTP ${res.status})`
      };
    }
    const items = parseRawItems<any>(await res.json());
    const payId = `pay-${cleanId}`;
    const payment = items.find(
      (i) => i?.type === 'job_payment_request' && (i.id === payId || String(i.jobId) === cleanId)
    ) as JobPaymentRequest | undefined;

    if (!payment) {
      return { ok: true, status: 'pending' };
    }
    if (payment.consumed) {
      return {
        ok: true,
        status: 'failed',
        code: 'PAYMENT_ALREADY_USED',
        error: 'This payment has already been used for a job submission.'
      };
    }
    if (payment.status === 'verified' && payment.verificationToken) {
      return {
        ok: true,
        status: 'verified',
        verificationToken: payment.verificationToken,
        paymentRef: payment.paymentRef,
        amount: payment.amount
      };
    }
    if (payment.status === 'failed') {
      return {
        ok: true,
        status: 'failed',
        error: payment.reason || 'Payment not successful. Please complete the payment again.'
      };
    }
    return {
      ok: true,
      status: 'pending',
      paymentRef: payment.paymentRef
    };
  } catch (err: any) {
    return {
      ok: false,
      status: 'pending',
      networkError: true,
      error: err?.name === 'AbortError'
        ? 'Request timed out. Please check your internet connection and retry.'
        : 'Network error while verifying payment. Please check your connection and retry.'
    };
  }
}

/**
 * Admin Panel helper: marks a job payment request as `verified` or `failed` in cloud.
 */
export async function verifyJobPaymentInCloud(
  req: JobPaymentRequest,
  status: 'verified' | 'failed',
  reason?: string
): Promise<JobPaymentRequest | null> {
  if (req.consumed) return null;
  if (PAYMENT_API_URL) {
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (adminSessionToken) headers.Authorization = `Bearer ${adminSessionToken}`;
      const res = await fetchWithTimeout(`${PAYMENT_API_URL}/payments/verify`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ jobId: req.jobId, status, amount: req.amount, reason })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.ok) return null;
      return {
        ...req,
        status: data.status || status,
        verificationToken: data.verificationToken,
        verifiedAt: data.verifiedAt,
        reason: status === 'failed' ? (reason || 'Rejected by Admin') : undefined,
        updatedAt: new Date().toISOString()
      };
    } catch {
      return null;
    }
  }
  const nowIso = new Date().toISOString();
  const token =
    status === 'verified'
      ? (req.verificationToken || `pv_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`)
      : undefined;
  const updated: JobPaymentRequest = {
    ...req,
    status,
    verificationToken: token,
    verifiedAt: status === 'verified' ? (req.verifiedAt || nowIso) : undefined,
    reason: status === 'failed' ? (reason || 'Rejected by Admin') : undefined,
    updatedAt: nowIso
  };
  const ok = await saveRecordToCloud('referrals', updated);
  return ok ? updated : null;
}

/**
 * Submits a newly created job to the backend. Backend enforces verified payment
 * before persisting the job record.
 */
export async function submitVerifiedJobToCloud<T extends { id: string; workersRequired?: number; paymentVerificationToken?: string }>(
  job: T
): Promise<AuthorizedJobSubmitResult> {
  if (!job?.id) return { ok: false, error: 'Missing job id' };

  if (PAYMENT_API_URL) {
    try {
      const res = await fetchWithTimeout(`${PAYMENT_API_URL}/jobs`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(job)
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        return {
          ok: false,
          code: data?.code,
          error: data?.error || data?.message || `Job submission rejected (HTTP ${res.status})`
        };
      }
      return { ok: true, job: data?.job || job };
    } catch (err: any) {
      return {
        ok: false,
        code: 'NETWORK_ERROR',
        error: err?.message || 'Network error while submitting job'
      };
    }
  }

  // Live CLOUD_API_URL mode: verify against live DynamoDB payment record and consume it before saving job
  try {
    const res = await fetchWithTimeout(`${CLOUD_API_URL}/referrals`, { method: 'GET' });
    if (!res.ok) {
      return { ok: false, code: 'NETWORK_ERROR', error: `Payment check failed (HTTP ${res.status})` };
    }
    const items = parseRawItems<any>(await res.json());
    const payId = `pay-${job.id}`;
    const payment = items.find(
      (i) => i?.type === 'job_payment_request' && (i.id === payId || String(i.jobId) === String(job.id))
    ) as JobPaymentRequest | undefined;

    if (!payment) {
      return { ok: false, code: 'PAYMENT_REQUIRED', error: 'Payment record not found in backend.' };
    }
    if (payment.consumed) {
      return { ok: false, code: 'DUPLICATE_JOB_SUBMISSION', error: 'This payment has already been used to post a job.' };
    }
    if (payment.status !== 'verified') {
      return { ok: false, code: 'PAYMENT_NOT_VERIFIED', error: 'Payment has not been verified by Admin yet.' };
    }
    const expectedFee = Math.max(1, Number(job.workersRequired || 1)) * 20;
    if (Number(payment.amount) !== expectedFee) {
      return {
        ok: false,
        code: 'PAYMENT_AMOUNT_MISMATCH',
        error: `Verified payment ₹${payment.amount} does not match required fee ₹${expectedFee}.`
      };
    }
    if (!job.paymentVerificationToken || job.paymentVerificationToken !== payment.verificationToken) {
      return { ok: false, code: 'INVALID_VERIFICATION_TOKEN', error: 'Invalid payment verification token.' };
    }

    // Mark consumed before saving job
    const consumedSaved = await saveRecordToCloud('referrals', {
      ...payment,
      consumed: true,
      consumedAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    });
    if (!consumedSaved) {
      return { ok: false, code: 'NETWORK_ERROR', error: 'Could not lock payment record. Please retry.' };
    }

    const jobSaved = await saveRecordToCloud('jobs', job);
    if (!jobSaved) {
      return { ok: false, code: 'NETWORK_ERROR', error: 'Could not save job to cloud. Please retry.' };
    }
    return { ok: true, job };
  } catch (err: any) {
    return {
      ok: false,
      code: 'NETWORK_ERROR',
      error: err?.message || 'Network error while submitting job'
    };
  }
}

/**
 * Upserts a single record (must have `.id`) into DynamoDB via API Gateway.
 */
export async function saveRecordToCloud<T extends { id: string }>(
  collection: CloudCollection,
  record: T
): Promise<boolean> {
  if (!record?.id) return false;
  try {
    const res = await fetchWithTimeout(`${CLOUD_API_URL}/${collection}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(record)
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      console.warn(`[CloudSync] Save ${collection}/${record.id} HTTP ${res.status}:`, errText);
    }
    return res.ok;
  } catch (err) {
    console.warn(`[CloudSync] Failed to save ${collection}/${record.id}:`, err);
    return false;
  }
}

/**
 * Fetches records for a collection from DynamoDB via API Gateway (with 8s timeout).
 */
const LEGACY_SAMPLE_JOB_ID_MAP: Record<string, string> = {
  'job-101': '10101',
  'job-102': '10102',
  'job-103': '10103',
  'job-104': '10104'
};

export function normalizeCloudJobId(rawId?: string): string {
  const id = String(rawId || '').trim();
  if (!id) return '';
  if (/^\d{5}$/.test(id)) return id;
  if (LEGACY_SAMPLE_JOB_ID_MAP[id]) return LEGACY_SAMPLE_JOB_ID_MAP[id];
  const digits = id.replace(/\D/g, '');
  if (digits.length >= 5) return digits.slice(-5);
  let hash = 0;
  for (let i = 0; i < id.length; i++) {
    hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
  }
  return String(10000 + (hash % 90000));
}

export async function fetchCollectionFromCloud<T>(collection: CloudCollection): Promise<T[]> {
  try {
    const res = await fetchWithTimeout(`${CLOUD_API_URL}/${collection}`);
    if (!res.ok) return [];
    const data = await res.json();
    const rawItems = Array.isArray(data?.Items) ? data.Items : [];
    const parsed: T[] = [];
    for (const item of rawItems) {
      if (item?.payload?.S) {
        try {
          const obj = JSON.parse(item.payload.S);
          if (collection === 'jobs' && obj?.id) {
            obj.id = normalizeCloudJobId(obj.id);
          }
          parsed.push(obj as T);
        } catch {
          // Ignore malformed item
        }
      }
    }
    return parsed;
  } catch (err) {
    console.warn(`[CloudSync] Failed to fetch ${collection}:`, err);
    return [];
  }
}

function isActiveOrRecentJob(job: any): boolean {
  if (!job || !job.id || job.deleted) return false;
  if (job.status === 'upcoming' || job.status === 'assigned' || job.status === 'accepted') {
    return true;
  }
  // Keep recently completed jobs (last 48 hours) so rating popups work across devices
  if (job.status === 'completed') {
    const refStr = job.completedAt || job.targetDate;
    if (!refStr) return true;
    const ms = Date.parse(refStr);
    if (Number.isNaN(ms)) return true;
    return Date.now() - ms <= 48 * 60 * 60 * 1000;
  }
  return false;
}

export async function saveCloudMediaItem(item: CloudMediaItem): Promise<boolean> {
  return saveRecordToCloud('referrals', item);
}

export async function fetchCloudMediaItems(): Promise<CloudMediaItem[]> {
  const items = await fetchCollectionFromCloud<any>('referrals');
  return items.filter(
    (item): item is CloudMediaItem =>
      Boolean(item && item.type === 'cloud_media_bucket' && typeof item.dataUrl === 'string' && item.dataUrl)
  );
}

export async function fetchReferralAccountsFromCloud(): Promise<any[]> {
  const items = await fetchCollectionFromCloud<any>('referrals');
  return items.filter(
    (item) =>
      Boolean(
        item &&
          item.id &&
          item.code &&
          item.type !== 'cloud_media_bucket' &&
          item.type !== 'cloud_media_healthcheck' &&
          item.type !== 'job_payment_request'
      )
  );
}

/**
 * Lightweight sync for regular Workers & Contractors (fetches active/recent jobs & posters only)
 * so 100,000+ users stay fast and lightweight.
 */
export async function syncJobsAndPostersFromCloud() {
  const [allJobs, posters, rawReferrals] = await Promise.all([
    fetchCollectionFromCloud<any>('jobs'),
    fetchCollectionFromCloud<any>('posters'),
    fetchCollectionFromCloud<any>('referrals')
  ]);
  const jobs = allJobs.filter(isActiveOrRecentJob);
  const mediaItems = rawReferrals.filter(
    (item): item is CloudMediaItem =>
      Boolean(item && item.type === 'cloud_media_bucket' && typeof item.dataUrl === 'string' && item.dataUrl)
  );
  const referralAccounts = rawReferrals.filter(
    (item) =>
      Boolean(
        item &&
          item.id &&
          item.code &&
          item.type !== 'cloud_media_bucket' &&
          item.type !== 'cloud_media_healthcheck' &&
          item.type !== 'job_payment_request'
      )
  );
  const paymentRequests = rawReferrals.filter(
    (item): item is JobPaymentRequest => Boolean(item && item.type === 'job_payment_request' && item.jobId)
  );
  return { jobs, posters, mediaItems, referralAccounts, paymentRequests };
}

/**
 * Looks up an existing Worker or Contractor profile by phone number in DynamoDB.
 */
export async function findExistingUserByPhone(phone: string): Promise<{
  type: 'worker' | 'job_poster';
  record: any;
  workerRecord?: any;
  posterRecord?: any;
} | null> {
  const cleanPhone = normalizeCloudPhone(phone);
  if (!cleanPhone) return null;

  try {
    const [workers, posters, mediaItems] = await Promise.all([
      fetchCollectionFromCloud<any>('workers'),
      fetchCollectionFromCloud<any>('posters'),
      fetchCloudMediaItems()
    ]);
    const matchedWorker = workers.find(
      (w) => normalizeCloudPhone(w.phone) === cleanPhone && w.name
    );
    if (matchedWorker && !matchedWorker.photoUrl) {
      const photoMedia = mediaItems.find(
        (m) =>
          m.folder === 'worker_photos' &&
          ((matchedWorker.id && m.ownerId === matchedWorker.id) ||
            (m.ownerPhone && normalizeCloudPhone(m.ownerPhone) === cleanPhone))
      );
      if (photoMedia?.dataUrl) matchedWorker.photoUrl = photoMedia.dataUrl;
    }

    const matchedPoster = posters.find(
      (p) => normalizeCloudPhone(p.phone) === cleanPhone && p.name
    );
    if (matchedPoster && !matchedPoster.photoUrl) {
      const photoMedia = mediaItems.find(
        (m) =>
          m.folder === 'poster_photos' &&
          ((matchedPoster.id && m.ownerId === matchedPoster.id) ||
            (m.ownerPhone && normalizeCloudPhone(m.ownerPhone) === cleanPhone))
      );
      if (photoMedia?.dataUrl) matchedPoster.photoUrl = photoMedia.dataUrl;
    }

    if (matchedWorker) {
      return {
        type: 'worker',
        record: matchedWorker,
        workerRecord: matchedWorker,
        posterRecord: matchedPoster
      };
    }

    if (matchedPoster) {
      return {
        type: 'job_poster',
        record: matchedPoster,
        workerRecord: matchedWorker,
        posterRecord: matchedPoster
      };
    }
  } catch (err) {
    console.warn('[CloudSync] findExistingUserByPhone failed:', err);
  }
  return null;
}

/**
 * Full Admin sync across all DynamoDB collections.
 */
export async function syncAllFromCloud() {
  const [jobs, workers, posters, disputes, dataDeletionRequests, rawReferrals] =
    await Promise.all([
      fetchCollectionFromCloud<any>('jobs'),
      fetchCollectionFromCloud<any>('workers'),
      fetchCollectionFromCloud<any>('posters'),
      fetchCollectionFromCloud<any>('disputes'),
      fetchCollectionFromCloud<any>('deletion-requests'),
      fetchCollectionFromCloud<any>('referrals')
    ]);

  const mediaItems = rawReferrals.filter(
    (item): item is CloudMediaItem =>
      Boolean(item && item.type === 'cloud_media_bucket' && typeof item.dataUrl === 'string' && item.dataUrl)
  );
  const referralAccounts = rawReferrals.filter(
    (item) =>
      Boolean(
        item &&
          item.id &&
          item.code &&
          item.type !== 'cloud_media_bucket' &&
          item.type !== 'cloud_media_healthcheck' &&
          item.type !== 'job_payment_request'
      )
  );
  const paymentRequests = rawReferrals.filter(
    (item): item is JobPaymentRequest => Boolean(item && item.type === 'job_payment_request' && item.jobId)
  );

  return {
    jobs: jobs.filter((j: any) => !j?.deleted),
    workers,
    posters,
    disputes,
    dataDeletionRequests,
    mediaItems,
    referralAccounts,
    paymentRequests
  };
}
