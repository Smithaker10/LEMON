import { CLOUD_API_URL } from '../config/api';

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

/**
 * Verifies admin credentials server-side via AWS API Gateway + DynamoDB.
 * No admin credentials are stored in client-side JavaScript.
 */
export async function verifyAdminLogin(phone: string, password: string): Promise<boolean> {
  const cleanPhone = phone.replace(/\D/g, '');
  const cleanPass = password.trim();
  if (!cleanPhone || !cleanPass) return false;

  try {
    const res = await fetchWithTimeout(`${CLOUD_API_URL}/admin-login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone: cleanPhone, password: cleanPass })
    });
    if (!res.ok) return false;
    const data = await res.json();
    return Boolean(data?.ok);
  } catch (err) {
    console.warn('[CloudSync] Admin login request failed:', err);
    return false;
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
    (item) => Boolean(item && item.id && item.code && item.type !== 'cloud_media_bucket' && item.type !== 'cloud_media_healthcheck')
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
    (item) => Boolean(item && item.id && item.code && item.type !== 'cloud_media_bucket' && item.type !== 'cloud_media_healthcheck')
  );
  return { jobs, posters, mediaItems, referralAccounts };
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
    (item) => Boolean(item && item.id && item.code && item.type !== 'cloud_media_bucket' && item.type !== 'cloud_media_healthcheck')
  );

  return {
    jobs: jobs.filter((j: any) => !j?.deleted),
    workers,
    posters,
    disputes,
    dataDeletionRequests,
    mediaItems,
    referralAccounts
  };
}
