import { CLOUD_API_URL } from '../config/api';
import {
  SyncableRecord,
  mergeJobRecords,
  mergeReferralRecords,
  mergeWorkerRecords,
  mergePosterRecords,
  mergeDisputeRecords,
  mergeDeletionRecords,
} from '../utils/syncMerge';

export type CloudCollection =
  | 'jobs'
  | 'workers'
  | 'posters'
  | 'referrals'
  | 'disputes'
  | 'deletion-requests';

const FETCH_TIMEOUT_MS = 8000;

async function fetchWithTimeout(url: string, options?: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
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
): Promise<{ ok: boolean; error?: string }> {
  if (!record?.id) return { ok: false, error: 'Missing record id' };
  try {
    const res = await fetchWithTimeout(`${CLOUD_API_URL}/${collection}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(record)
    });
    if (!res.ok) {
      return { ok: false, error: `HTTP ${res.status}` };
    }
    return { ok: true };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.warn(`[CloudSync] Failed to save ${collection}/${record.id}:`, msg);
    return { ok: false, error: msg };
  }
}

/**
 * Fetches all records for a collection from DynamoDB via API Gateway.
 */
export async function fetchCollectionFromCloud<T>(
  collection: CloudCollection
): Promise<{ ok: boolean; items: T[]; error?: string }> {
  try {
    const res = await fetchWithTimeout(`${CLOUD_API_URL}/${collection}`);
    if (!res.ok) return { ok: false, items: [], error: `HTTP ${res.status}` };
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
    return { ok: true, items: parsed };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.warn(`[CloudSync] Failed to fetch ${collection}:`, msg);
    return { ok: false, items: [], error: msg };
  }
}

/**
 * Read-before-write concurrent save:
 * Fetches latest cloud state for the collection, merges with the local record
 * using conflict-free rules, then persists the merged record.
 */
export async function saveRecordWithMerge<T extends SyncableRecord>(
  collection: CloudCollection,
  localRecord: T
): Promise<{ ok: boolean; mergedRecord: T; error?: string }> {
  let recordToWrite = localRecord;

  try {
    const latest = await fetchCollectionFromCloud<T>(collection);
    if (latest.ok) {
      const remoteRecord = latest.items.find((item) => item.id === localRecord.id);
      if (remoteRecord) {
        if (collection === 'jobs') {
          recordToWrite = mergeJobRecords(localRecord as any, remoteRecord as any) as unknown as T;
        } else if (collection === 'referrals') {
          recordToWrite = mergeReferralRecords(localRecord as any, remoteRecord as any) as unknown as T;
        } else if (collection === 'workers') {
          recordToWrite = mergeWorkerRecords(localRecord as any, remoteRecord as any) as unknown as T;
        } else if (collection === 'posters') {
          recordToWrite = mergePosterRecords(localRecord as any, remoteRecord as any) as unknown as T;
        } else if (collection === 'disputes') {
          recordToWrite = mergeDisputeRecords(localRecord as any, remoteRecord as any) as unknown as T;
        } else if (collection === 'deletion-requests') {
          recordToWrite = mergeDeletionRecords(localRecord as any, remoteRecord as any) as unknown as T;
        }
      }
    }
  } catch {
    // Fallback to direct save
  }

  const res = await saveRecordToCloud(collection, recordToWrite);
  return {
    ok: res.ok,
    mergedRecord: recordToWrite,
    error: res.error,
  };
}

export async function syncAllFromCloud() {
  const [jobsRes, workersRes, postersRes, referralsRes, disputesRes, deletionsRes] =
    await Promise.all([
      fetchCollectionFromCloud<any>('jobs'),
      fetchCollectionFromCloud<any>('workers'),
      fetchCollectionFromCloud<any>('posters'),
      fetchCollectionFromCloud<any>('referrals'),
      fetchCollectionFromCloud<any>('disputes'),
      fetchCollectionFromCloud<any>('deletion-requests')
    ]);

  const anyOk =
    jobsRes.ok ||
    workersRes.ok ||
    postersRes.ok ||
    referralsRes.ok ||
    disputesRes.ok ||
    deletionsRes.ok;

  const firstError =
    jobsRes.error ||
    workersRes.error ||
    postersRes.error ||
    referralsRes.error ||
    disputesRes.error ||
    deletionsRes.error;

  return {
    ok: anyOk,
    error: anyOk ? undefined : firstError || 'Cloud unreachable',
    syncedAt: new Date().toISOString(),
    jobs: jobsRes.items,
    workers: workersRes.items,
    posters: postersRes.items,
    referralAccounts: referralsRes.items,
    disputes: disputesRes.items,
    dataDeletionRequests: deletionsRes.items
  };
}
