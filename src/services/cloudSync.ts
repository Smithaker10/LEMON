import { CLOUD_API_URL } from '../config/api';

export type CloudCollection =
  | 'jobs'
  | 'workers'
  | 'posters'
  | 'referrals'
  | 'disputes'
  | 'deletion-requests';

/**
 * Verifies admin credentials server-side via AWS API Gateway + DynamoDB.
 * No admin credentials are stored in client-side JavaScript.
 */
export async function verifyAdminLogin(phone: string, password: string): Promise<boolean> {
  const cleanPhone = phone.replace(/\D/g, '');
  const cleanPass = password.trim();
  if (!cleanPhone || !cleanPass) return false;

  try {
    const res = await fetch(`${CLOUD_API_URL}/admin-login`, {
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
): Promise<void> {
  if (!record?.id) return;
  try {
    await fetch(`${CLOUD_API_URL}/${collection}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(record)
    });
  } catch (err) {
    console.warn(`[CloudSync] Failed to save ${collection}/${record.id}:`, err);
  }
}

/**
 * Fetches records for a collection from DynamoDB via API Gateway.
 */
export async function fetchCollectionFromCloud<T>(collection: CloudCollection): Promise<T[]> {
  try {
    const res = await fetch(`${CLOUD_API_URL}/${collection}`);
    if (!res.ok) return [];
    const data = await res.json();
    const rawItems = Array.isArray(data?.Items) ? data.Items : [];
    const parsed: T[] = [];
    for (const item of rawItems) {
      if (item?.payload?.S) {
        try {
          parsed.push(JSON.parse(item.payload.S) as T);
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

/**
 * Lightweight sync for regular Workers & Contractors (fetches jobs & posters only)
 * so 100,000+ concurrent users stay fast and lightweight.
 */
export async function syncJobsAndPostersFromCloud() {
  const [jobs, posters] = await Promise.all([
    fetchCollectionFromCloud<any>('jobs'),
    fetchCollectionFromCloud<any>('posters')
  ]);
  return { jobs, posters };
}

/**
 * Looks up an existing Worker or Contractor profile by phone number in DynamoDB.
 */
export async function findExistingUserByPhone(phone: string): Promise<{
  type: 'worker' | 'job_poster';
  record: any;
} | null> {
  const cleanPhone = phone.replace(/\D/g, '');
  if (!cleanPhone) return null;

  try {
    const [workers, posters] = await Promise.all([
      fetchCollectionFromCloud<any>('workers'),
      fetchCollectionFromCloud<any>('posters')
    ]);
    const matchedWorker = workers.find(
      (w) => String(w.phone || '').replace(/\D/g, '') === cleanPhone && w.name
    );
    if (matchedWorker) return { type: 'worker', record: matchedWorker };

    const matchedPoster = posters.find(
      (p) => String(p.phone || '').replace(/\D/g, '') === cleanPhone && p.name
    );
    if (matchedPoster) return { type: 'job_poster', record: matchedPoster };
  } catch (err) {
    console.warn('[CloudSync] findExistingUserByPhone failed:', err);
  }
  return null;
}

/**
 * Full Admin sync across all DynamoDB collections.
 */
export async function syncAllFromCloud() {
  const [jobs, workers, posters, disputes, dataDeletionRequests] =
    await Promise.all([
      fetchCollectionFromCloud<any>('jobs'),
      fetchCollectionFromCloud<any>('workers'),
      fetchCollectionFromCloud<any>('posters'),
      fetchCollectionFromCloud<any>('disputes'),
      fetchCollectionFromCloud<any>('deletion-requests')
    ]);

  return {
    jobs,
    workers,
    posters,
    disputes,
    dataDeletionRequests
  };
}
