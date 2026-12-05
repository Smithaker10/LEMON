import {
  Job,
  JobAssignment,
  JobTimelineEvent,
  ChatMessage,
  ReferralAccount,
  ReferralEnrollment,
  WorkerProfile,
  PosterProfile,
  DisputeRecord,
  DataDeletionRequest,
  RatingEntry,
} from '../types';

export function normalizePhone10(phone?: string | null): string {
  const digits = (phone || '').replace(/\D/g, '');
  return digits.length > 10 ? digits.slice(-10) : digits;
}

export function findBestWorkerByPhone(
  workers: WorkerProfile[],
  phone?: string | null
): WorkerProfile | undefined {
  const target = normalizePhone10(phone);
  if (target.length < 10) return undefined;
  const matches = (workers || []).filter(
    (w) => !w.deletedAt && normalizePhone10(w.phone) === target
  );
  if (matches.length === 0) return undefined;
  return matches.sort((a, b) => {
    const scoreA =
      (a.approvalStatus === 'approved' ? 100 : 0) +
      (a.idVerified ? 50 : 0) +
      (a.name?.trim() ? 25 : 0) +
      (a.completedJobsCount || 0);
    const scoreB =
      (b.approvalStatus === 'approved' ? 100 : 0) +
      (b.idVerified ? 50 : 0) +
      (b.name?.trim() ? 25 : 0) +
      (b.completedJobsCount || 0);
    if (scoreB !== scoreA) return scoreB - scoreA;
    return getFreshnessMs(b) - getFreshnessMs(a);
  })[0];
}

export function findBestPosterByPhone(
  posters: PosterProfile[],
  phone?: string | null
): PosterProfile | undefined {
  const target = normalizePhone10(phone);
  if (target.length < 10) return undefined;
  const matches = (posters || []).filter(
    (p) => !p.deletedAt && normalizePhone10(p.phone) === target
  );
  if (matches.length === 0) return undefined;
  return matches.sort((a, b) => {
    const scoreA =
      (a.verified ? 100 : 0) +
      (a.companyName?.trim() ? 30 : 0) +
      (a.name?.trim() ? 20 : 0) +
      (a.totalJobsPosted || 0);
    const scoreB =
      (b.verified ? 100 : 0) +
      (b.companyName?.trim() ? 30 : 0) +
      (b.name?.trim() ? 20 : 0) +
      (b.totalJobsPosted || 0);
    if (scoreB !== scoreA) return scoreB - scoreA;
    return getFreshnessMs(b) - getFreshnessMs(a);
  })[0];
}

export interface SyncableRecord {
  id: string;
  updatedAt?: string;
  _version?: number;
  deletedAt?: string;
}

export function stampRecord<T extends SyncableRecord>(record: T): T {
  return {
    ...record,
    updatedAt: new Date().toISOString(),
    _version: (record._version || 0) + 1,
  };
}

export function getFreshnessMs(rec?: SyncableRecord | null): number {
  if (!rec?.updatedAt) return 0;
  const parsed = Date.parse(rec.updatedAt);
  return Number.isNaN(parsed) ? 0 : parsed;
}

export function isFirstNewer<T extends SyncableRecord>(candidate: T, baseline: T): boolean {
  const verA = candidate._version || 0;
  const verB = baseline._version || 0;
  const tsA = getFreshnessMs(candidate);
  const tsB = getFreshnessMs(baseline);

  if (Math.abs(tsA - tsB) > 1500) {
    return tsA > tsB;
  }
  if (verA !== verB) {
    return verA > verB;
  }
  return tsA >= tsB;
}

const ASSIGNMENT_RANK: Record<JobAssignment['status'], number> = {
  declined: 1,
  invited: 2,
  applied: 3,
  accepted: 4,
  checked_in: 5,
};

export function mergeJobRecords(local: Job, remote: Job): Job {
  const remoteNewer = isFirstNewer(remote, local);
  const base = remoteNewer ? remote : local;

  // If either has a newer deletion tombstone, honor it
  const localDel = local.deletedAt ? Date.parse(local.deletedAt) || 1 : 0;
  const remoteDel = remote.deletedAt ? Date.parse(remote.deletedAt) || 1 : 0;
  const deletedAt =
    localDel || remoteDel
      ? localDel >= remoteDel
        ? local.deletedAt
        : remote.deletedAt
      : undefined;

  // Merge assignedWorkers by workerId keeping highest status rank
  const assignmentMap = new Map<string, JobAssignment>();
  const addAssignment = (a: JobAssignment) => {
    const existing = assignmentMap.get(a.workerId);
    if (!existing) {
      assignmentMap.set(a.workerId, a);
      return;
    }
    const rankExisting = ASSIGNMENT_RANK[existing.status] || 0;
    const rankIncoming = ASSIGNMENT_RANK[a.status] || 0;
    const primary = rankIncoming >= rankExisting ? a : existing;
    const secondary = rankIncoming >= rankExisting ? existing : a;
    assignmentMap.set(a.workerId, {
      ...secondary,
      ...primary,
      memberAcceptances:
        primary.memberAcceptances || secondary.memberAcceptances
          ? { ...(secondary.memberAcceptances || {}), ...(primary.memberAcceptances || {}) }
          : undefined,
    });
  };
  (local.assignedWorkers || []).forEach(addAssignment);
  (remote.assignedWorkers || []).forEach(addAssignment);
  const mergedAssignments = Array.from(assignmentMap.values());

  // Merge timeline uniquely
  const timelineSeen = new Set<string>();
  const mergedTimeline: JobTimelineEvent[] = [];
  for (const ev of [...(local.timeline || []), ...(remote.timeline || [])]) {
    const key = `${ev.timestamp}::${ev.event}`;
    if (!timelineSeen.has(key)) {
      timelineSeen.add(key);
      mergedTimeline.push(ev);
    }
  }

  // Merge chatMessages uniquely by id, sorted chronologically
  const chatMap = new Map<string, ChatMessage>();
  for (const msg of [...(local.chatMessages || []), ...(remote.chatMessages || [])]) {
    chatMap.set(msg.id, msg);
  }
  const mergedChats = Array.from(chatMap.values()).sort((a, b) =>
    a.timestamp.localeCompare(b.timestamp)
  );

  const activeAssignedCount = mergedAssignments.filter((w) => w.status !== 'declined').length;

  // Reconcile status: cancelled/completed should stay sticky if newer
  let status = base.status;
  if (base.status !== 'cancelled' && base.status !== 'completed') {
    const hasAccepted = mergedAssignments.some(
      (w) => w.status === 'accepted' || w.status === 'checked_in'
    );
    const hasPending = mergedAssignments.some(
      (w) => w.status === 'invited' || w.status === 'applied'
    );
    if (hasAccepted) status = 'accepted';
    else if (hasPending) status = 'assigned';
  }

  return {
    ...base,
    status,
    deletedAt,
    assignedWorkers: mergedAssignments,
    workersAssignedCount: Math.max(activeAssignedCount, 0),
    timeline: mergedTimeline,
    chatMessages: mergedChats,
    updatedAt:
      getFreshnessMs(remote) >= getFreshnessMs(local)
        ? remote.updatedAt || local.updatedAt
        : local.updatedAt || remote.updatedAt,
    _version: Math.max(local._version || 0, remote._version || 0),
  };
}

export function mergeReferralRecords(
  local: ReferralAccount,
  remote: ReferralAccount
): ReferralAccount {
  const remoteNewer = isFirstNewer(remote, local);
  const base = remoteNewer ? remote : local;

  const enrollmentMap = new Map<string, ReferralEnrollment>();
  for (const enr of [...(local.enrollments || []), ...(remote.enrollments || [])]) {
    const cleanPhone = (enr.phone || '').replace(/\D/g, '');
    const key = cleanPhone || enr.id;
    const prev = enrollmentMap.get(key);
    if (!prev || (prev.name.startsWith('Worker (') && !enr.name.startsWith('Worker ('))) {
      enrollmentMap.set(key, enr);
    }
  }
  const mergedEnrollments = Array.from(enrollmentMap.values()).sort((a, b) =>
    b.enrolledAt.localeCompare(a.enrolledAt)
  );

  const workersReferred = mergedEnrollments.filter((e) => e.role === 'worker').length;
  const contractorsReferred = mergedEnrollments.filter((e) => e.role === 'job_poster').length;
  const totalEarned = mergedEnrollments.reduce((sum, e) => sum + (e.rewardAmount || 0), 0);

  return {
    ...base,
    upiScannerUrl: base.upiScannerUrl || (remoteNewer ? local.upiScannerUrl : remote.upiScannerUrl),
    upiScannerUploadedAt:
      base.upiScannerUploadedAt ||
      (remoteNewer ? local.upiScannerUploadedAt : remote.upiScannerUploadedAt),
    enrollments: mergedEnrollments,
    workersReferred,
    contractorsReferred,
    totalEarned,
    updatedAt:
      getFreshnessMs(remote) >= getFreshnessMs(local)
        ? remote.updatedAt || local.updatedAt
        : local.updatedAt || remote.updatedAt,
    _version: Math.max(local._version || 0, remote._version || 0),
  };
}

function mergeRatingsList(
  localRatings?: RatingEntry[],
  remoteRatings?: RatingEntry[]
): RatingEntry[] | undefined {
  const combined = [...(localRatings || []), ...(remoteRatings || [])];
  if (combined.length === 0) return undefined;
  const map = new Map<string, RatingEntry>();
  for (const r of combined) {
    const key = r.id || `${r.jobId}::${r.raterId}`;
    const prev = map.get(key);
    if (!prev || r.createdAt >= prev.createdAt) {
      map.set(key, r);
    }
  }
  return Array.from(map.values()).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

function computeAverageRating(
  ratings: RatingEntry[] | undefined,
  fallbackRating?: number
): { rating: number; ratingCount: number } {
  if (!ratings || ratings.length === 0) {
    return {
      rating: fallbackRating ?? 4.8,
      ratingCount: 0,
    };
  }
  const avg = ratings.reduce((sum, r) => sum + (Number(r.stars) || 0), 0) / ratings.length;
  return {
    rating: Math.round(avg * 10) / 10,
    ratingCount: ratings.length,
  };
}

export function mergeWorkerRecords(local: WorkerProfile, remote: WorkerProfile): WorkerProfile {
  const remoteNewer = isFirstNewer(remote, local);
  const winner = remoteNewer ? remote : local;
  const loser = remoteNewer ? local : remote;

  const mergedRatings = mergeRatingsList(local.ratingsReceived, remote.ratingsReceived);
  const computed = computeAverageRating(mergedRatings, winner.rating || loser.rating);

  return {
    ...loser,
    ...winner,
    photoUrl: winner.photoUrl || loser.photoUrl,
    idDocumentPhotoUrl: winner.idDocumentPhotoUrl || loser.idDocumentPhotoUrl,
    aadhaarNumber: winner.aadhaarNumber || loser.aadhaarNumber,
    gender: winner.gender || loser.gender,
    age: winner.age ?? loser.age,
    primaryCategory: winner.primaryCategory || loser.primaryCategory,
    ratingsReceived: mergedRatings,
    rating: mergedRatings && mergedRatings.length > 0 ? computed.rating : winner.rating ?? loser.rating ?? 4.8,
    ratingCount: mergedRatings ? computed.ratingCount : Math.max(local.ratingCount || 0, remote.ratingCount || 0),
    completedJobsCount: Math.max(local.completedJobsCount || 0, remote.completedJobsCount || 0),
    _version: Math.max(local._version || 0, remote._version || 0),
  };
}

export function mergePosterRecords(local: PosterProfile, remote: PosterProfile): PosterProfile {
  const remoteNewer = isFirstNewer(remote, local);
  const winner = remoteNewer ? remote : local;
  const loser = remoteNewer ? local : remote;

  const mergedRatings = mergeRatingsList(local.ratingsReceived, remote.ratingsReceived);
  const computed = computeAverageRating(mergedRatings, winner.rating || loser.rating);

  return {
    ...loser,
    ...winner,
    photoUrl: winner.photoUrl || loser.photoUrl,
    idDocumentPhotoUrl: winner.idDocumentPhotoUrl || loser.idDocumentPhotoUrl,
    aadhaarNumber: winner.aadhaarNumber || loser.aadhaarNumber,
    gender: winner.gender || loser.gender,
    age: winner.age ?? loser.age,
    primaryCategory: winner.primaryCategory || loser.primaryCategory,
    skills: winner.skills?.length ? winner.skills : loser.skills,
    experience: winner.experience || loser.experience,
    ratingsReceived: mergedRatings,
    rating: mergedRatings && mergedRatings.length > 0 ? computed.rating : winner.rating ?? loser.rating ?? 4.8,
    ratingCount: mergedRatings ? computed.ratingCount : Math.max(local.ratingCount || 0, remote.ratingCount || 0),
    _version: Math.max(local._version || 0, remote._version || 0),
  };
}

export function mergeDisputeRecords(local: DisputeRecord, remote: DisputeRecord): DisputeRecord {
  return isFirstNewer(remote, local) ? remote : local;
}

export function mergeDeletionRecords(
  local: DataDeletionRequest,
  remote: DataDeletionRequest
): DataDeletionRequest {
  if (local.status === 'processed' && remote.status !== 'processed') return local;
  if (remote.status === 'processed' && local.status !== 'processed') return remote;
  return isFirstNewer(remote, local) ? remote : local;
}

export function mergeCollectionById<T extends SyncableRecord>(
  localItems: T[],
  remoteItems: T[],
  customMerge?: (local: T, remote: T) => T,
  deletedTombstones?: Record<string, string>
): T[] {
  const map = new Map<string, T>();
  for (const item of localItems || []) {
    if (item?.id) map.set(item.id, item);
  }
  for (const remoteItem of remoteItems || []) {
    if (!remoteItem?.id) continue;
    const localItem = map.get(remoteItem.id);
    if (!localItem) {
      map.set(remoteItem.id, remoteItem);
    } else {
      const merged = customMerge
        ? customMerge(localItem, remoteItem)
        : isFirstNewer(remoteItem, localItem)
        ? remoteItem
        : localItem;
      map.set(remoteItem.id, merged);
    }
  }

  return Array.from(map.values()).filter((item) => {
    if (item.deletedAt) return false;
    if (deletedTombstones && deletedTombstones[item.id]) {
      const delMs = Date.parse(deletedTombstones[item.id]) || 0;
      const itemMs = getFreshnessMs(item);
      if (delMs >= itemMs) return false;
    }
    return true;
  });
}
