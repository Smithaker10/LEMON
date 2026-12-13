import { StateStorage } from 'zustand/middleware';
import {
  Language,
  WorkerProfile,
  Job,
  NotificationItem,
  NavigationTab,
  UserRole,
  PosterType,
  PosterProfile,
  PosterTab,
  ChatMessage,
  DisputeRecord,
  ReferralAccount,
  DataDeletionRequest,
  PendingJobDraft,
  JobPaymentRequest,
  WorkUnitType,
  GroupMember
} from '../types';
import { CloudMediaItem, normalizeCloudPhone } from '../services/cloudSync';
import { NakaPoint } from '../data/nakasCatalog';

const BACKUP_STORAGE_KEY = 'dlc_backup_v1';

// Unique per-process / per-cold-boot ID (never persisted in localStorage)
export const APP_BOOT_ID = `boot-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

export const resilientStorage: StateStorage = {
  getItem: (name: string): string | null => {
    try {
      const primary = localStorage.getItem(name);
      if (primary) return primary;
      return localStorage.getItem(BACKUP_STORAGE_KEY);
    } catch {
      return null;
    }
  },
  setItem: (name: string, value: string): void => {
    try {
      if (value.length >= 1500000) {
        try {
          localStorage.removeItem(BACKUP_STORAGE_KEY);
        } catch {
          // Ignore backup cleanup failure
        }
      }
      localStorage.setItem(name, value);
      if (value.length < 1500000) {
        try {
          localStorage.setItem(BACKUP_STORAGE_KEY, value);
        } catch {
          // Ignore if backup quota is full; primary is already saved
        }
      }
    } catch (err) {
      try {
        localStorage.removeItem(BACKUP_STORAGE_KEY);
        const parsed = JSON.parse(value);
        if (parsed?.state) {
          parsed.state.cloudMedia = [];
          if (Array.isArray(parsed.state.jobs)) {
            parsed.state.jobs = parsed.state.jobs.slice(0, 40).map((j: Record<string, unknown>) => ({
              ...j,
              paymentScreenshotUrl:
                typeof j?.paymentScreenshotUrl === 'string' && j.paymentScreenshotUrl.startsWith('data:')
                  ? ''
                  : j?.paymentScreenshotUrl
            }));
          }
          if (Array.isArray(parsed.state.workers)) {
            parsed.state.workers = parsed.state.workers.slice(0, 40).map((w: Record<string, unknown>) => ({
              ...w,
              photoUrl: typeof w?.photoUrl === 'string' && w.photoUrl.startsWith('data:') ? '' : w?.photoUrl,
              paymentScreenshotUrl:
                typeof w?.paymentScreenshotUrl === 'string' && w.paymentScreenshotUrl.startsWith('data:')
                  ? ''
                  : w?.paymentScreenshotUrl
            }));
          }
          if (Array.isArray(parsed.state.posters)) {
            parsed.state.posters = parsed.state.posters.slice(0, 40).map((p: Record<string, unknown>) => ({
              ...p,
              photoUrl: typeof p?.photoUrl === 'string' && p.photoUrl.startsWith('data:') ? '' : p?.photoUrl
            }));
          }
          localStorage.setItem(name, JSON.stringify(parsed));
          return;
        }
      } catch {
        // Fallback failed
      }
      console.warn('[Storage] Primary write quota warning:', err);
    }
  },
  removeItem: (name: string): void => {
    try {
      localStorage.removeItem(name);
    } catch {
      // Ignore storage error
    }
  }
};

export function stripHeavyBlobs<T extends Record<string, unknown>>(item: T): T {
  const copy: Record<string, unknown> = { ...item };
  if (typeof copy.photoUrl === 'string' && copy.photoUrl.startsWith('data:') && copy.photoUrl.length > 180000) {
    copy.photoUrl = '';
  }
  if (
    typeof copy.paymentScreenshotUrl === 'string' &&
    copy.paymentScreenshotUrl.startsWith('data:') &&
    copy.paymentScreenshotUrl.length > 220000
  ) {
    copy.paymentScreenshotUrl = '';
  }
  return copy as T;
}

export function mergeById<T extends { id: string }>(localItems: T[], remoteItems: T[]): T[] {
  if (!remoteItems || remoteItems.length === 0) return localItems;
  const map = new Map<string, Record<string, unknown>>();
  for (const item of localItems) map.set(item.id, item as unknown as Record<string, unknown>);
  for (const remote of remoteItems as unknown as Record<string, unknown>[]) {
    const id = String(remote.id || '');
    const local = map.get(id);
    if (local) {
      map.set(id, {
        ...local,
        ...remote,
        photoUrl: remote.photoUrl || local.photoUrl || '',
        paymentScreenshotUrl: remote.paymentScreenshotUrl || local.paymentScreenshotUrl || '',
        upiScannerUrl: remote.upiScannerUrl || local.upiScannerUrl,
        voiceDescriptionUrl: remote.voiceDescriptionUrl || local.voiceDescriptionUrl
      });
    } else {
      map.set(id, remote);
    }
  }
  return Array.from(map.values()).filter((item) => !item?.deleted) as unknown as T[];
}

export function hydrateEntitiesWithMedia(
  jobs: Job[],
  workers: WorkerProfile[],
  posters: PosterProfile[],
  mediaItems: CloudMediaItem[]
) {
  if (!mediaItems || mediaItems.length === 0) {
    return { jobs, workers, posters };
  }

  const nextJobs = jobs.map((job) => {
    if (job.paymentScreenshotUrl) return job;
    const match = mediaItems.find(
      (m) => m.folder === 'payment_proofs' && m.jobId && String(m.jobId) === String(job.id) && m.dataUrl
    );
    return match ? { ...job, paymentScreenshotUrl: match.dataUrl } : job;
  });

  const nextWorkers = workers.map((worker) => {
    const wPhone = normalizeCloudPhone(worker.phone);
    let updated = worker;
    if (!worker.photoUrl) {
      const photoMatch = mediaItems.find(
        (m) =>
          m.folder === 'worker_photos' &&
          m.dataUrl &&
          ((worker.id && m.ownerId === worker.id) || (wPhone && normalizeCloudPhone(m.ownerPhone) === wPhone))
      );
      if (photoMatch) updated = { ...updated, photoUrl: photoMatch.dataUrl };
    }
    if (!updated.paymentScreenshotUrl) {
      const actMatch = mediaItems.find(
        (m) =>
          m.folder === 'activation_proofs' &&
          m.dataUrl &&
          ((worker.id && m.ownerId === worker.id) || (wPhone && normalizeCloudPhone(m.ownerPhone) === wPhone))
      );
      if (actMatch) updated = { ...updated, paymentScreenshotUrl: actMatch.dataUrl };
    }
    return updated;
  });

  const nextPosters = posters.map((poster) => {
    if (poster.photoUrl) return poster;
    const pPhone = normalizeCloudPhone(poster.phone);
    const photoMatch = mediaItems.find(
      (m) =>
        m.folder === 'poster_photos' &&
        m.dataUrl &&
        ((poster.id && m.ownerId === poster.id) || (pPhone && normalizeCloudPhone(m.ownerPhone) === pPhone))
    );
    return photoMatch ? { ...poster, photoUrl: photoMatch.dataUrl } : poster;
  });

  return { jobs: nextJobs, workers: nextWorkers, posters: nextPosters };
}

export const DEFAULT_PROFILE: WorkerProfile = {
  id: 'worker-empty',
  name: '',
  phone: '',
  photoUrl: '',
  city: '',
  locationCoords: { lat: 23.0225, lng: 72.5714 },
  skills: [],
  experience: '0-1',
  availability: [],
  dailyWage: 0,
  workUnitType: 'individual',
  unitName: '',
  members: [],
  attendanceRate: 100,
  completedJobsCount: 0,
  joinedDate: '',
  rating: 5.0,
  languages: []
};

export const DEFAULT_POSTER: PosterProfile = {
  id: 'poster-empty',
  name: '',
  companyName: '',
  posterType: 'individual',
  city: '',
  email: '',
  phone: '',
  locationCoords: { lat: 23.0135, lng: 72.5085 },
  verified: false,
  totalJobsPosted: 0,
  activeJobsCount: 0,
  totalSpent: 0
};

export interface ToastState {
  message: string;
  type: 'success' | 'error' | 'info';
}

export interface AuthSlice {
  currentPortal: UserRole;
  setPortal: (portal: UserRole) => void;
  hasSelectedRole: boolean;
  completeRoleSelection: () => void;
  isAuthenticated: boolean;
  phone: string;
  googleEmail: string;
  firebaseUid: string;
  setGoogleSession: (email: string, uid: string) => void;
  nakas: NakaPoint[];
  addNaka: (naka: Omit<NakaPoint, 'id' | 'createdAt'>) => NakaPoint;
  toggleNakaActive: (nakaId: string) => void;
  removeNaka: (nakaId: string) => void;
  hasSelectedLanguage: boolean;
  isOnboarded: boolean;
  language: Language;
  dataDeletionRequests: DataDeletionRequest[];
  login: (phone: string) => void;
  verifyOtp: (code: string) => boolean;
  setLanguage: (lang: Language) => void;
  completeLanguageSelection: () => void;
  enterAdminViaCode: (phone: string) => void;
  submitDataDeletionRequest: (reason?: string) => void;
  restoreFoundProfile: (
    type: 'worker' | 'job_poster',
    record: WorkerProfile | PosterProfile,
    partnerRecord?: WorkerProfile | PosterProfile
  ) => void;
  logout: () => void;
}

export interface WorkersSlice {
  workers: WorkerProfile[];
  profile: WorkerProfile;
  isAvailableToday: boolean;
  setWorkUnitType: (type: WorkUnitType) => void;
  setUnitName: (name: string) => void;
  addGroupMember: (member: GroupMember) => void;
  updateGroupMember: (memberId: string, updates: Partial<GroupMember>) => void;
  removeGroupMember: (memberId: string) => void;
  updateProfile: (profile: Partial<WorkerProfile>) => void;
  completeOnboarding: (profile: WorkerProfile) => void;
  toggleAvailability: () => void;
  setAvailability: (available: boolean) => void;
  submitWorkerActivation: (method: 'referral' | 'paid_50', screenshotUrl?: string) => void;
  approveWorker: (workerId: string) => void;
  deleteWorkerByAdmin: (workerId: string) => Promise<boolean>;
}

export interface PostersSlice {
  posters: PosterProfile[];
  isPosterOnboarded: boolean;
  hasSelectedPosterRole: boolean;
  posterProfile: PosterProfile;
  posterTab: PosterTab;
  setPosterTab: (tab: PosterTab) => void;
  setPosterType: (type: PosterType) => void;
  updatePosterProfile: (updates: Partial<PosterProfile>) => void;
  completePosterOnboarding: (profile: PosterProfile) => void;
  toggleShortlistWorker: (workerId: string) => void;
  verifyPoster: (posterId: string) => void;
  deletePosterByAdmin: (posterId: string) => Promise<boolean>;
}

export interface JobsSlice {
  jobs: Job[];
  selectedJobForDetails: Job | null;
  notifications: NotificationItem[];
  activeTab: NavigationTab;
  toast: ToastState | null;
  speechEnabled: boolean;
  chatMessages: ChatMessage[];
  checkInModalJob: Job | null;
  pendingJobDraft: PendingJobDraft | null;
  dismissedRatingJobIds: string[];
  setCheckInModalJob: (job: Job | null) => void;
  sendChatMessage: (message: Omit<ChatMessage, 'id' | 'timestamp'>) => void;
  applyForJob: (jobId: string) => Promise<boolean>;
  acceptJob: (jobId: string) => void;
  declineJob: (jobId: string) => void;
  completeJob: (jobId: string) => void;
  checkInJob: (jobId: string, selfieUrl: string, coords: { lat: number; lng: number }) => void;
  openJobDetails: (job: Job) => void;
  closeJobDetails: () => void;
  setPendingJobDraft: (draft: PendingJobDraft | null | ((prev: PendingJobDraft | null) => PendingJobDraft | null)) => void;
  clearPendingJobDraft: () => void;
  markPaymentCompletedWaitingExit: () => Promise<void>;
  syncPendingDraftBootLifecycle: () => void;
  markAppBackgrounded: () => void;
  markAppResumed: () => void;
  refreshPendingJobPaymentStatus: () => Promise<{
    unlocked: boolean;
    reason: 'VERIFIED' | 'EXIT_REQUIRED' | 'PENDING' | 'FAILED' | 'NETWORK_ERROR' | 'NO_DRAFT';
    message: string;
  }>;
  createJob: (job: Partial<Job>) => Promise<{ ok: boolean; jobId?: string; error?: string }>;
  updateJob: (jobId: string, updates: Partial<Job>) => void;
  duplicateJob: (jobId: string) => void;
  cancelJob: (jobId: string) => void;
  deleteJob: (jobId: string) => void;
  assignWorkerToJob: (jobId: string, workerId: string) => void;
  setActiveTab: (tab: NavigationTab) => void;
  showToast: (message: string, type?: 'success' | 'error' | 'info') => void;
  hideToast: () => void;
  markNotificationRead: (id: string) => void;
  markAllNotificationsRead: () => void;
  toggleSpeechEnabled: () => void;
  dismissRatingForJob: (jobId: string) => void;
  ratePosterForJob: (jobId: string, rating: number, comment?: string) => void;
  rateWorkersForJob: (jobId: string, ratings: Record<string, { rating: number; comment?: string }>) => void;
}

export interface DisputesSlice {
  disputes: DisputeRecord[];
  jobPaymentRequests: JobPaymentRequest[];
  verifyJobPaymentRequestByAdmin: (paymentReqId: string, status: 'verified' | 'failed', reason?: string) => Promise<boolean>;
  approveJobPayment: (jobId: string) => void;
  cancelJobByAdmin: (jobId: string, reason?: string) => void;
  addDispute: (dispute: Omit<DisputeRecord, 'id' | 'createdAt'>) => void;
}

export interface ReferralsSlice {
  referralAccounts: ReferralAccount[];
  pendingReferralCode: string | null;
  cloudMedia: CloudMediaItem[];
  setPendingReferralCode: (code: string | null) => void;
  generateMyReferralCode: (ownerName: string, ownerPhone: string, ownerRole: 'worker' | 'job_poster') => string;
  adminAddReferralPerson: (data: {
    ownerName: string;
    ownerPhone: string;
    ownerRole: 'worker' | 'job_poster' | 'partner';
    customCode?: string;
  }) => { success: boolean; code?: string; error?: string };
  creditReferralEnrollment: (code: string, enrolledPhone: string, enrolledName: string, role: 'worker' | 'job_poster') => void;
  uploadReferralUpiScanner: (code: string, scannerUrl: string) => void;
  verifyReferralPayout: (code: string, status: 'verified' | 'paid' | 'unverified') => void;
  addCloudMediaItem: (item: CloudMediaItem) => void;
  syncFromCloud: () => Promise<void>;
  syncPublicFromCloud: () => Promise<void>;
}

export type AppState = AuthSlice & WorkersSlice & PostersSlice & JobsSlice & DisputesSlice & ReferralsSlice;
