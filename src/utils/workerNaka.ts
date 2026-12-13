import { NakaPoint } from '../data/nakasCatalog';
import { UserRole, WorkerProfile } from '../types';

/**
 * Normalize Naka identifiers/names across English, Gujarati, and Hindi labels
 * so matching works reliably regardless of script, spacing, or casing.
 */
export function normalizeNakaKey(value?: string): string {
  return (value || '')
    .trim()
    .toLowerCase()
    .replace(/[\s_-]+/g, '');
}

/**
 * Check whether a worker belongs to the selected Naka.
 * Excludes deleted or incomplete placeholder worker records.
 */
export function doesWorkerBelongToNaka(worker: WorkerProfile, naka: NakaPoint | null | undefined): boolean {
  if (!naka) return false;
  if (worker.deleted || worker.id === 'worker-empty' || !worker.name?.trim()) return false;

  const targetKeys = [
    normalizeNakaKey(naka.id),
    normalizeNakaKey(naka.name),
    normalizeNakaKey(naka.nameGu),
    normalizeNakaKey(naka.nameHi)
  ].filter(Boolean);

  const workerNakaIdKey = normalizeNakaKey(worker.nakaId);
  const workerNakaTextKey = normalizeNakaKey(worker.naka || worker.city);

  return targetKeys.some((key) => {
    if (!key) return false;
    return (
      workerNakaIdKey === key ||
      workerNakaTextKey === key ||
      (workerNakaTextKey.length > 0 && workerNakaTextKey.includes(key))
    );
  });
}

/**
 * Return an RBAC-sanitized worker view for contractor (job_poster) Naka browsing.
 * Contractors can view the Worker ID and work-related Naka info, but never
 * private fields such as phone number, Aadhaar, emails, or internal Firebase UID.
 */
export function toContractorSafeWorkerView(
  worker: WorkerProfile,
  portal: UserRole
): WorkerProfile {
  if (portal === 'admin') {
    return worker;
  }
  return {
    ...worker,
    phone: '',
    aadhaarNumber: undefined,
    aadhaarMasked: undefined,
    aadhaarHash: undefined,
    associatedEmails: undefined,
    firebaseUid: undefined
  };
}
