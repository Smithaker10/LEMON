import { create } from 'zustand';
import { persist, createJSONStorage, StateStorage } from 'zustand/middleware';

const BACKUP_STORAGE_KEY = 'dlc_backup_v1';

const resilientStorage: StateStorage = {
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
        } catch {}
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
      // Primary quota exceeded: strip duplicate/heavy inline base64 blobs and retry
      try {
        localStorage.removeItem(BACKUP_STORAGE_KEY);
        const parsed = JSON.parse(value);
        if (parsed?.state) {
          parsed.state.cloudMedia = [];
          if (Array.isArray(parsed.state.jobs)) {
            parsed.state.jobs = parsed.state.jobs.slice(0, 40).map((j: any) => ({
              ...j,
              paymentScreenshotUrl:
                typeof j?.paymentScreenshotUrl === 'string' && j.paymentScreenshotUrl.startsWith('data:')
                  ? ''
                  : j?.paymentScreenshotUrl
            }));
          }
          if (Array.isArray(parsed.state.workers)) {
            parsed.state.workers = parsed.state.workers.slice(0, 40).map((w: any) => ({
              ...w,
              photoUrl: typeof w?.photoUrl === 'string' && w.photoUrl.startsWith('data:') ? '' : w?.photoUrl,
              paymentScreenshotUrl:
                typeof w?.paymentScreenshotUrl === 'string' && w.paymentScreenshotUrl.startsWith('data:')
                  ? ''
                  : w?.paymentScreenshotUrl
            }));
          }
          if (Array.isArray(parsed.state.posters)) {
            parsed.state.posters = parsed.state.posters.slice(0, 40).map((p: any) => ({
              ...p,
              photoUrl: typeof p?.photoUrl === 'string' && p.photoUrl.startsWith('data:') ? '' : p?.photoUrl
            }));
          }
          localStorage.setItem(name, JSON.stringify(parsed));
          return;
        }
      } catch {}
      console.warn('[Storage] Primary write quota warning:', err);
    }
  },
  removeItem: (name: string): void => {
    try {
      localStorage.removeItem(name);
    } catch {}
  }
};
import { 
  Language, WorkerProfile, Job, NotificationItem, NavigationTab, 
  UserRole, PosterType, PosterProfile, PosterTab, JobAssignment, ChatMessage, DisputeRecord,
  ReferralAccount, ReferralEnrollment, DataDeletionRequest, PendingJobDraft, JobPaymentRequest
} from '../types';
import { INITIAL_JOBS, INITIAL_NOTIFICATIONS } from '../data/sampleJobs';
import { SAMPLE_WORKERS } from '../data/sampleWorkers';
import { SAMPLE_POSTERS } from '../data/samplePosters';
import i18n from '../i18n';
import {
  saveRecordToCloud,
  submitVerifiedJobToCloud,
  initiateJobPaymentSession,
  checkJobPaymentStatus,
  verifyJobPaymentInCloud,
  syncAllFromCloud,
  syncJobsAndPostersFromCloud,
  fetchCollectionFromCloud,
  CloudMediaItem,
  normalizeCloudPhone
} from '../services/cloudSync';
import { doesJobMatchWorker, hasJobTimeConflict, getWorkerBusySummary, generateFiveDigitJobId } from '../utils/jobMatching';
import { formatDateToIso } from '../utils/dateUtils';

// Unique per-process / per-cold-boot ID (never persisted in localStorage)
export const APP_BOOT_ID = `boot-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

function stripHeavyBlobs<T extends Record<string, any>>(item: T): T {
  const copy: any = { ...item };
  if (typeof copy.photoUrl === 'string' && copy.photoUrl.startsWith('data:') && copy.photoUrl.length > 180000) {
    copy.photoUrl = '';
  }
  if (typeof copy.paymentScreenshotUrl === 'string' && copy.paymentScreenshotUrl.startsWith('data:') && copy.paymentScreenshotUrl.length > 220000) {
    copy.paymentScreenshotUrl = '';
  }
  return copy as T;
}

function mergeById<T extends { id: string }>(localItems: T[], remoteItems: T[]): T[] {
  if (!remoteItems || remoteItems.length === 0) return localItems;
  const map = new Map<string, any>();
  for (const item of localItems) map.set(item.id, item);
  for (const remote of remoteItems as any[]) {
    const local = map.get(remote.id);
    if (local) {
      map.set(remote.id, {
        ...local,
        ...remote,
        photoUrl: remote.photoUrl || local.photoUrl || '',
        paymentScreenshotUrl: remote.paymentScreenshotUrl || local.paymentScreenshotUrl || '',
        upiScannerUrl: remote.upiScannerUrl || local.upiScannerUrl,
        voiceDescriptionUrl: remote.voiceDescriptionUrl || local.voiceDescriptionUrl
      });
    } else {
      map.set(remote.id, remote);
    }
  }
  return Array.from(map.values()).filter((item) => !item?.deleted) as T[];
}

function hydrateEntitiesWithMedia(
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

interface ToastState {
  message: string;
  type: 'success' | 'error' | 'info';
}

interface AppState {
  // Current active portal
  currentPortal: UserRole;
  setPortal: (portal: UserRole) => void;
  hasSelectedRole: boolean;
  completeRoleSelection: () => void;

  // Auth & General
  isAuthenticated: boolean;
  phone: string;
  hasSelectedLanguage: boolean;
  isOnboarded: boolean;
  isAvailableToday: boolean;
  language: Language;

  // Worker Profile
  profile: WorkerProfile;

  // Job Poster Profile & Flow
  isPosterOnboarded: boolean;
  completePosterOnboarding: (profile: PosterProfile) => void;
  hasSelectedPosterRole: boolean;
  posterProfile: PosterProfile;
  posterTab: PosterTab;
  setPosterTab: (tab: PosterTab) => void;
  setPosterType: (type: PosterType) => void;
  updatePosterProfile: (updates: Partial<PosterProfile>) => void;

  // Jobs, Workers & Feed
  jobs: Job[];
  workers: WorkerProfile[];
  selectedJobForDetails: Job | null;
  notifications: NotificationItem[];

  // Navigation & UI
  activeTab: NavigationTab;
  toast: ToastState | null;
  speechEnabled: boolean;

  chatMessages: ChatMessage[];
  sendChatMessage: (message: Omit<ChatMessage, 'id' | 'timestamp'>) => void;

  // Worker Check-In Modal State
  checkInModalJob: Job | null;
  setCheckInModalJob: (job: Job | null) => void;

  
  // Group / Work Unit Actions
  setWorkUnitType: (type: import('../types').WorkUnitType) => void;
  setUnitName: (name: string) => void;
  addGroupMember: (member: import('../types').GroupMember) => void;
  updateGroupMember: (memberId: string, updates: Partial<import('../types').GroupMember>) => void;
  removeGroupMember: (memberId: string) => void;

  // Actions
  login: (phone: string) => void;
  verifyOtp: (code: string) => boolean;
  setLanguage: (lang: Language) => void;
  completeLanguageSelection: () => void;
  updateProfile: (profile: Partial<WorkerProfile>) => void;
  completeOnboarding: (profile: WorkerProfile) => void;
  toggleAvailability: () => void;
  setAvailability: (available: boolean) => void;

  // Worker Job Actions
  applyForJob: (jobId: string) => Promise<boolean>;
  acceptJob: (jobId: string) => void;
  declineJob: (jobId: string) => void;
  completeJob: (jobId: string) => void;
  checkInJob: (jobId: string, selfieUrl: string, coords: { lat: number; lng: number }) => void;
  openJobDetails: (job: Job) => void;
  closeJobDetails: () => void;

  // Job Poster Job Management Actions
  pendingJobDraft: PendingJobDraft | null;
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
  toggleShortlistWorker: (workerId: string) => void;

  // Utility Actions
  setActiveTab: (tab: NavigationTab) => void;
  showToast: (message: string, type?: 'success' | 'error' | 'info') => void;
  hideToast: () => void;
  markNotificationRead: (id: string) => void;
  markAllNotificationsRead: () => void;
  toggleSpeechEnabled: () => void;
    logout: () => void;

  // Admin & Management
  posters: PosterProfile[];
  disputes: DisputeRecord[];
  jobPaymentRequests: JobPaymentRequest[];
  verifyJobPaymentRequestByAdmin: (paymentReqId: string, status: 'verified' | 'failed', reason?: string) => Promise<boolean>;
  approveJobPayment: (jobId: string) => void;
  cancelJobByAdmin: (jobId: string, reason?: string) => void;
  verifyPoster: (posterId: string) => void;
  approveWorker: (workerId: string) => void;
  submitWorkerActivation: (method: 'referral' | 'paid_50', screenshotUrl?: string) => void;
  addDispute: (dispute: Omit<DisputeRecord, 'id' | 'createdAt'>) => void;

  // Referral System
  referralAccounts: ReferralAccount[];
  pendingReferralCode: string | null;
  setPendingReferralCode: (code: string | null) => void;
  generateMyReferralCode: (ownerName: string, ownerPhone: string, ownerRole: 'worker' | 'job_poster') => string;
  adminAddReferralPerson: (data: { ownerName: string; ownerPhone: string; ownerRole: 'worker' | 'job_poster' | 'partner'; customCode?: string }) => { success: boolean; code?: string; error?: string };
  creditReferralEnrollment: (code: string, enrolledPhone: string, enrolledName: string, role: 'worker' | 'job_poster') => void;
  uploadReferralUpiScanner: (code: string, scannerUrl: string) => void;
  verifyReferralPayout: (code: string, status: 'verified' | 'paid' | 'unverified') => void;
  enterAdminViaCode: (phone: string) => void;

  // Data Deletion Requests (Security & Privacy)
  dataDeletionRequests: DataDeletionRequest[];
  submitDataDeletionRequest: (reason?: string) => void;

  // Cloud Sync & Media Bucket (AWS DynamoDB)
  cloudMedia: CloudMediaItem[];
  addCloudMediaItem: (item: CloudMediaItem) => void;
  syncFromCloud: () => Promise<void>;
  syncPublicFromCloud: () => Promise<void>;
  restoreFoundProfile: (type: 'worker' | 'job_poster', record: any, partnerRecord?: any) => void;

  // Two-Way Ratings
  dismissedRatingJobIds: string[];
  dismissRatingForJob: (jobId: string) => void;
  ratePosterForJob: (jobId: string, rating: number, comment?: string) => void;
  rateWorkersForJob: (jobId: string, ratings: Record<string, { rating: number; comment?: string }>) => void;
}


const INITIAL_DISPUTES: DisputeRecord[] = [
  {
    id: 'disp-01',
    ticketId: 'TICKET-784102',
    jobId: '10101',
    jobTitle: 'રાજ મિસ્ત્રી અને પ્લાસ્ટર કામ (Raj Mistri Construction)',
    company: 'શિવાલય ઇન્ફ્રાસ્ટ્રક્ચર',
    workerId: 'worker-001',
    workerName: 'રમેશભાઈ પરમાર (Ramesh P.)',
    workerPhone: '98250 11223',
    category: 'અધૂરું વેતન (Partial Wage Payment)',
    disputedAmount: 400,
    statement: 'કામ પૂરું કર્યા પછી શેઠે ₹1200 માંથી ₹800 જ આપ્યા અને ₹400 બાકી રાખ્યા છે.',
    status: 'open',
    createdAt: 'આજે સવારે ૧૦:૩૦'
  }
];

const DEFAULT_PROFILE: WorkerProfile = {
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

const DEFAULT_POSTER: PosterProfile = {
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

const generateUniqueCode = (existingCodes: string[]): string => {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  let attempts = 0;
  do {
    let suffix = '';
    for (let i = 0; i < 4; i++) {
      suffix += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    code = `LEM${suffix}`;
    attempts++;
  } while (
    (existingCodes.includes(code) || code === '123456' || code === '240715') &&
    attempts < 50
  );
  return code;
};

export const useAppStore = create<AppState>()(
  persist(
    (set, get) => ({
      referralAccounts: [],
      pendingReferralCode: null,
      dismissedRatingJobIds: [],
      setPendingReferralCode: (code) => set({ pendingReferralCode: code }),
      currentPortal: 'worker',
      setPortal: (portal) => set({ currentPortal: portal }),
      hasSelectedRole: false,
      completeRoleSelection: () => set({ hasSelectedRole: true }),

      isAuthenticated: false,
      phone: '',
      hasSelectedLanguage: false,
      isOnboarded: false,
      isPosterOnboarded: false,
      isAvailableToday: true,
      language: 'gu',
      profile: DEFAULT_PROFILE,
      dataDeletionRequests: [],

      hasSelectedPosterRole: true,
      posterProfile: DEFAULT_POSTER,
      posterTab: 'overview',
      setPosterTab: (tab) => set({ posterTab: tab }),

      setPosterType: (type) => {
        set((state) => ({
          hasSelectedPosterRole: true,
          posterProfile: {
            ...state.posterProfile,
            posterType: type,
            companyName: type === 'staffing_agency' 
              ? 'ગુજરાત લેબર સપ્લાય એજન્સી' 
              : type === 'individual' 
              ? 'વ્યક્તિગત ક્લાયન્ટ' 
              : 'શિવાલય ઇન્ફ્રાસ્ટ્રક્ચર'
          }
        }));
      },

      updatePosterProfile: (updates) => {
        set((state) => {
          const nextPoster: PosterProfile = { ...state.posterProfile, ...updates };
          if (state.isPosterOnboarded || (nextPoster.name && nextPoster.id !== 'poster-empty')) {
            saveRecordToCloud('posters', nextPoster);
          }
          const existingIdx = state.posters.findIndex((p) => p.id === nextPoster.id);
          const updatedPosters =
            existingIdx >= 0
              ? state.posters.map((p, i) => (i === existingIdx ? nextPoster : p))
              : nextPoster.id !== 'poster-empty'
              ? [nextPoster, ...state.posters]
              : state.posters;
          return {
            posterProfile: nextPoster,
            posters: updatedPosters
          };
        });
      },

      jobs: INITIAL_JOBS,
      workers: SAMPLE_WORKERS,
      posters: SAMPLE_POSTERS,
      disputes: INITIAL_DISPUTES,
      jobPaymentRequests: [],
      pendingJobDraft: null,
      cloudMedia: [],
      addCloudMediaItem: (item) =>
        set((state) => ({
          cloudMedia: [item, ...state.cloudMedia.filter((m) => m.id !== item.id)].slice(0, 120)
        })),
      selectedJobForDetails: null,
      notifications: INITIAL_NOTIFICATIONS,
      activeTab: 'home',
      toast: null,
      speechEnabled: true,
      checkInModalJob: null,
      setCheckInModalJob: (job) => set({ checkInModalJob: job }),
      chatMessages: [],
      sendChatMessage: (message) => {
        const newMessage = {
          ...message,
          chatId: message.chatId || `chat-${message.jobId}`,
          id: `msg-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
          timestamp: new Date().toISOString()
        };
        set((state) => ({ chatMessages: [...state.chatMessages, newMessage] }));
      },

      
      setWorkUnitType: (type) => set((state) => ({ profile: { ...state.profile, workUnitType: type } })),
      setUnitName: (name) => set((state) => ({ profile: { ...state.profile, unitName: name } })),
      addGroupMember: (member) => set((state) => ({
        profile: { ...state.profile, members: [...state.profile.members, member] }
      })),
      updateGroupMember: (memberId, updates) => set((state) => ({
        profile: {
          ...state.profile,
          members: state.profile.members.map(m => m.id === memberId ? { ...m, ...updates } : m)
        }
      })),
      removeGroupMember: (memberId) => set((state) => ({
        profile: { ...state.profile, members: state.profile.members.filter(m => m.id !== memberId) }
      })),

      login: (newPhone: string) => {
        const cleanNew = normalizeCloudPhone(newPhone);
        set((state) => {
          const cleanOld = normalizeCloudPhone(state.phone);
          const isDifferentNumber = cleanNew !== cleanOld;
          const existingWorker = state.workers.find(
            (w) => normalizeCloudPhone(w.phone) === cleanNew && w.name
          );
          const existingPoster = state.posters.find(
            (p) => normalizeCloudPhone(p.phone) === cleanNew && p.name
          );
          return {
            phone: cleanNew,
            profile: isDifferentNumber
              ? existingWorker
                ? { ...existingWorker, phone: cleanNew }
                : { ...DEFAULT_PROFILE, id: `WRK-${cleanNew || Date.now()}`, phone: cleanNew }
              : { ...state.profile, phone: cleanNew },
            posterProfile: isDifferentNumber
              ? existingPoster
                ? { ...existingPoster, phone: cleanNew }
                : { ...DEFAULT_POSTER, id: `PST-${cleanNew || Date.now()}`, phone: cleanNew }
              : { ...state.posterProfile, phone: cleanNew },
            ...(isDifferentNumber
              ? {
                  isOnboarded: false,
                  isPosterOnboarded: false,
                  hasSelectedRole: false,
                  hasSelectedLanguage: false,
                  isAuthenticated: false,
                }
              : {}),
          };
        });
      },

      completePosterOnboarding: (newPosterProfile: PosterProfile) => {
        const cleanPhone = (newPosterProfile.phone || get().phone || '').replace(/\D/g, '');
        const ensuredId =
          newPosterProfile.id && !['poster-empty', 'poster-01'].includes(newPosterProfile.id)
            ? newPosterProfile.id
            : `PST-${cleanPhone || Date.now()}`;
        const finalPoster: PosterProfile = { ...newPosterProfile, id: ensuredId };
        saveRecordToCloud('posters', finalPoster);
        set((state) => {
          const existingIdx = state.posters.findIndex(p => p.id === finalPoster.id);
          const updatedPosters = existingIdx >= 0
            ? state.posters.map((p, i) => i === existingIdx ? finalPoster : p)
            : [finalPoster, ...state.posters];
          return {
            posterProfile: finalPoster,
            posters: updatedPosters,
            isPosterOnboarded: true,
            hasSelectedPosterRole: true,
            posterTab: 'overview'
          };
        });
      },

      verifyOtp: (code: string) => {
        if (code.length >= 4) {
          set({ isAuthenticated: true });
          return true;
        }
        return false;
      },

      setLanguage: (lang: Language) => {
        i18n.changeLanguage(lang);
        localStorage.setItem('lemon_language', lang);
        set({ language: lang });
      },

      completeLanguageSelection: () => {
        set({ hasSelectedLanguage: true });
      },

      updateProfile: (updates) => {
        set((state) => {
          const nextProfile = { ...state.profile, ...updates };
          if (state.isOnboarded || (nextProfile.name && nextProfile.id !== 'worker-empty')) {
            saveRecordToCloud('workers', nextProfile);
          }
          const existingIdx = state.workers.findIndex((w) => w.id === nextProfile.id);
          const hasValidName = Boolean(nextProfile.name && nextProfile.name.trim());
          const updatedWorkers =
            existingIdx >= 0
              ? state.workers.map((w, i) => (i === existingIdx ? nextProfile : w))
              : nextProfile.id !== 'worker-empty' && hasValidName
              ? [nextProfile, ...state.workers]
              : state.workers;
          return { profile: nextProfile, workers: updatedWorkers };
        });
      },

      completeOnboarding: (newProfile) => {
        const cleanPhone = (newProfile.phone || get().phone || '').replace(/\D/g, '');
        const ensuredId =
          newProfile.id && newProfile.id !== 'worker-001'
            ? newProfile.id
            : `WRK-${cleanPhone || Date.now()}`;
        const profileWithApproval: WorkerProfile = {
          ...newProfile,
          id: ensuredId,
          approvalStatus: newProfile.approvalStatus || 'approved'
        };
        saveRecordToCloud('workers', profileWithApproval);
        set((state) => {
          const existingIdx = state.workers.findIndex(w => w.id === profileWithApproval.id);
          const updatedWorkers = existingIdx >= 0
            ? state.workers.map((w, i) => i === existingIdx ? profileWithApproval : w)
            : [profileWithApproval, ...state.workers];
          return {
            profile: profileWithApproval,
            workers: updatedWorkers,
            isOnboarded: true,
            activeTab: 'home'
          };
        });
      },

      submitWorkerActivation: (method: 'referral' | 'paid_50', screenshotUrl?: string) => {
        set((state) => {
          const updatedProfile: WorkerProfile = {
            ...state.profile,
            activationMethod: method,
            paymentScreenshotUrl: screenshotUrl || state.profile.paymentScreenshotUrl,
            approvalStatus: 'pending_approval'
          };
          if (updatedProfile.id && updatedProfile.id !== 'worker-empty') {
            saveRecordToCloud('workers', updatedProfile);
          }
          const existingIdx = state.workers.findIndex(w => w.id === updatedProfile.id);
          const updatedWorkers = existingIdx >= 0
            ? state.workers.map((w, i) => i === existingIdx ? updatedProfile : w)
            : [updatedProfile, ...state.workers];
          return {
            profile: updatedProfile,
            workers: updatedWorkers
          };
        });
      },

      toggleAvailability: () => {
        const state = get();
        const busy = getWorkerBusySummary(state.profile.id, state.jobs);
        if (!state.isAvailableToday && busy.hasLiveToday) {
          state.showToast(
            'તમારું લાઇવ કામ ચાલુ છે! જ્યાં સુધી તમે આ કામ પૂર્ણ ન કરો ત્યાં સુધી તમે ઉપલબ્ધ થઈ શકશો નહીં અને બીજું કામ લઈ શકશો નહીં.',
            'error'
          );
          set({ isAvailableToday: false });
          return;
        }
        set({ isAvailableToday: !state.isAvailableToday });
      },

      setAvailability: (available: boolean) => {
        const state = get();
        const busy = getWorkerBusySummary(state.profile.id, state.jobs);
        if (available && busy.hasLiveToday) {
          state.showToast(
            'તમારું લાઇવ કામ ચાલુ છે! જ્યાં સુધી તમે આ કામ પૂર્ણ ન કરો ત્યાં સુધી તમે ઉપલબ્ધ થઈ શકશો નહીં.',
            'error'
          );
          set({ isAvailableToday: false });
          return;
        }
        set({ isAvailableToday: available });
      },

      // Worker applies to a nearby job (auto-assigns if matching skill, no time conflict, and vacancy exists)
      applyForJob: async (jobId: string): Promise<boolean> => {
        const state = get();
        const currentWorker = state.profile;

        // Fetch latest job state from cloud to prevent over-booking / congestion
        let latestRemoteJob: Job | undefined;
        try {
          const remoteJobs = await fetchCollectionFromCloud<Job>('jobs');
          latestRemoteJob = remoteJobs.find((j) => j.id === jobId);
        } catch {}

        const targetJob = latestRemoteJob || get().jobs.find((j) => j.id === jobId);
        if (!targetJob) return false;

        const alreadyApplied = targetJob.assignedWorkers.some(
          (w) => w.workerId === currentWorker.id && ['applied', 'accepted', 'checked_in'].includes(w.status)
        );
        if (alreadyApplied) return true;

        // 1. Prevent applying if worker already has an active/assigned job overlapping in date & time
        const conflictingJob = get().jobs.find(
          (j) =>
            j.id !== jobId &&
            j.status !== 'completed' &&
            j.status !== 'cancelled' &&
            j.assignedWorkers.some(
              (w) => w.workerId === currentWorker.id && ['applied', 'accepted', 'checked_in'].includes(w.status)
            ) &&
            hasJobTimeConflict(j, targetJob)
        );
        if (conflictingJob) {
          get().showToast('આ સમય માટે તમારું એક કામ પહેલેથી ચાલુ/ફાળવેલ છે! (Active job conflict)', 'error');
          return false;
        }

        // 2. Enforce skill/role match
        if (!doesJobMatchWorker(targetJob, currentWorker)) {
          get().showToast('આ કામ તમારી કેટેગરી/સ્કિલ મુજબ નથી.', 'error');
          return false;
        }

        // 3. Enforce vacancy
        const filledCount = targetJob.assignedWorkers.filter((w) =>
          ['applied', 'accepted', 'checked_in'].includes(w.status)
        ).length;

        if (filledCount >= (targetJob.workersRequired || 1)) {
          set((s) => ({
            jobs: s.jobs.map((j) => (j.id === jobId ? targetJob : j))
          }));
          get().showToast('આ કામની તમામ જગ્યાઓ ભરાઈ ગઈ છે (Job Full!)', 'error');
          return false;
        }

        // 4. Instant assignment (no poster verification needed — worker gets the job immediately)
        const newAssignment: JobAssignment = {
          workerId: currentWorker.id,
          workerName: currentWorker.name,
          skills: currentWorker.skills,
          phone: currentWorker.phone,
          photoUrl: currentWorker.photoUrl,
          status: 'accepted',
          appliedAt: 'હમણાં જ (Just now)'
        };

        const acceptedCount = targetJob.assignedWorkers.filter((w) =>
          ['accepted', 'checked_in'].includes(w.status)
        ).length + 1;

        const updatedJob: Job = {
          ...targetJob,
          status: acceptedCount >= (targetJob.workersRequired || 1) ? ('accepted' as const) : targetJob.status,
          workersAssignedCount: acceptedCount,
          assignedWorkers: [...targetJob.assignedWorkers, newAssignment],
          timeline: [
            ...targetJob.timeline,
            { timestamp: 'હમણાં જ', event: `${currentWorker.name} ને કામ મળી ગયું (Assigned)` }
          ]
        };

        await saveRecordToCloud('jobs', updatedJob);

        const newNotif: NotificationItem = {
          id: `notif-${Date.now()}`,
          type: 'job_accepted',
          titleKey: 'notifications.job_accepted_title',
          messageKey: 'notifications.job_accepted_msg',
          timeAgoKey: 'હમણાં જ',
          date: targetJob.date || 'આજે',
          read: false,
          jobId
        };

        set((s) => ({
          jobs: s.jobs.map((j) => (j.id === jobId ? updatedJob : j)),
          notifications: [newNotif, ...s.notifications],
          selectedJobForDetails: updatedJob
        }));
        return true;
      },

      acceptJob: (jobId: string) => {
        set((state) => {
          const updatedJobs = state.jobs.map((job) => {
            if (job.id === jobId) {
              const updatedAssignments = job.assignedWorkers.map(w => 
                w.workerId === state.profile.id ? { ...w, status: 'accepted' as const } : w
              );
              if (!job.assignedWorkers.some(w => w.workerId === state.profile.id)) {
                updatedAssignments.push({
                  workerId: state.profile.id,
                  workerName: state.profile.name,
                  skills: state.profile.skills,
                  phone: state.profile.phone,
                  photoUrl: state.profile.photoUrl,
                  status: 'accepted'
                });
              }
              const acceptedCount = updatedAssignments.filter(
                (w) => w.status === 'accepted' || w.status === 'checked_in'
              ).length;
              return {
                ...job,
                status: acceptedCount >= (job.workersRequired || 1) ? ('accepted' as const) : job.status,
                workersAssignedCount: acceptedCount,
                assignedWorkers: updatedAssignments,
                timeline: [
                  ...job.timeline,
                  { timestamp: 'હમણાં જ', event: `${state.profile.name} એ કામ સ્વીકાર્યું (Accepted)` }
                ]
              };
            }
            return job;
          });

          const acceptedJob = updatedJobs.find(j => j.id === jobId);
          if (acceptedJob) saveRecordToCloud('jobs', acceptedJob);
          return {
            jobs: updatedJobs,
            selectedJobForDetails: acceptedJob || null
          };
        });
      },

      declineJob: (jobId: string) => {
        set((state) => {
          const updatedJobs = state.jobs.map((job) =>
            job.id === jobId ? { ...job, status: 'declined' as const } : job
          );
          return {
            jobs: updatedJobs,
            selectedJobForDetails: null
          };
        });
      },

      completeJob: (jobId: string) => {
        set((state) => {
          const completedAt = new Date().toISOString();
          const updatedJobs = state.jobs.map((job) =>
            job.id === jobId ? { ...job, status: 'completed' as const, completedAt } : job
          );
          const completed = updatedJobs.find(j => j.id === jobId);
          if (completed) saveRecordToCloud('jobs', completed);
          return {
            jobs: updatedJobs,
            profile: {
              ...state.profile,
              completedJobsCount: state.profile.completedJobsCount + 1
            }
          };
        });
      },

      dismissRatingForJob: (jobId: string) => {
        set((state) => ({
          dismissedRatingJobIds: state.dismissedRatingJobIds.includes(jobId)
            ? state.dismissedRatingJobIds
            : [...state.dismissedRatingJobIds, jobId]
        }));
      },

      ratePosterForJob: (jobId: string, rating: number, comment?: string) => {
        const clamped = Math.max(1, Math.min(5, Math.round(rating)));
        set((state) => {
          const workerId = state.profile.id;
          const targetJob = state.jobs.find((j) => j.id === jobId);
          if (!targetJob) return state;

          const updatedJob: Job = {
            ...targetJob,
            workerRatingsToPoster: {
              ...(targetJob.workerRatingsToPoster || {}),
              [workerId]: {
                rating: clamped,
                comment: comment?.trim() || undefined,
                ratedAt: new Date().toISOString()
              }
            }
          };
          saveRecordToCloud('jobs', updatedJob);

          let updatedPosterProfile = state.posterProfile;
          const updatedPosters = state.posters.map((p) => {
            if (p.id !== targetJob.posterId) return p;
            const prevCount = p.ratingCount ?? (p.rating ? 1 : 0);
            const prevAvg = p.rating ?? 5.0;
            const newCount = prevCount + 1;
            const newRating = Math.round(((prevAvg * prevCount + clamped) / newCount) * 10) / 10;
            const nextPoster: PosterProfile = { ...p, rating: newRating, ratingCount: newCount };
            saveRecordToCloud('posters', nextPoster);
            if (state.posterProfile.id === p.id) {
              updatedPosterProfile = nextPoster;
            }
            return nextPoster;
          });

          return {
            jobs: state.jobs.map((j) => (j.id === jobId ? updatedJob : j)),
            posters: updatedPosters,
            posterProfile: updatedPosterProfile,
            dismissedRatingJobIds: state.dismissedRatingJobIds.includes(jobId)
              ? state.dismissedRatingJobIds
              : [...state.dismissedRatingJobIds, jobId]
          };
        });
      },

      rateWorkersForJob: (jobId: string, ratings: Record<string, { rating: number; comment?: string }>) => {
        set((state) => {
          const targetJob = state.jobs.find((j) => j.id === jobId);
          if (!targetJob) return state;

          const nowIso = new Date().toISOString();
          const formattedEntries: Record<string, { rating: number; comment?: string; ratedAt: string }> = {};
          for (const [wId, entry] of Object.entries(ratings)) {
            const clamped = Math.max(1, Math.min(5, Math.round(entry.rating)));
            formattedEntries[wId] = {
              rating: clamped,
              comment: entry.comment?.trim() || undefined,
              ratedAt: nowIso
            };
          }

          const updatedJob: Job = {
            ...targetJob,
            posterRatingsToWorkers: {
              ...(targetJob.posterRatingsToWorkers || {}),
              ...formattedEntries
            }
          };
          saveRecordToCloud('jobs', updatedJob);

          let updatedSelfProfile = state.profile;
          const updatedWorkers = state.workers.map((w) => {
            const entry = formattedEntries[w.id];
            if (!entry) return w;
            const prevCount = w.ratingCount ?? (w.rating ? 1 : 0);
            const prevAvg = w.rating ?? 5.0;
            const newCount = prevCount + 1;
            const newRating = Math.round(((prevAvg * prevCount + entry.rating) / newCount) * 10) / 10;
            const nextWorker: WorkerProfile = { ...w, rating: newRating, ratingCount: newCount };
            saveRecordToCloud('workers', nextWorker);
            if (state.profile.id === w.id) {
              updatedSelfProfile = nextWorker;
            }
            return nextWorker;
          });

          return {
            jobs: state.jobs.map((j) => (j.id === jobId ? updatedJob : j)),
            workers: updatedWorkers,
            profile: updatedSelfProfile,
            dismissedRatingJobIds: state.dismissedRatingJobIds.includes(jobId)
              ? state.dismissedRatingJobIds
              : [...state.dismissedRatingJobIds, jobId]
          };
        });
      },

      // Worker Selfie + GPS check-in
      checkInJob: (jobId, selfieUrl, coords) => {
        set((state) => {
          const updatedJobs = state.jobs.map((job) => {
            if (job.id === jobId) {
              const updatedAssignments = job.assignedWorkers.map((w) => {
                if (w.workerId === state.profile.id) {
                  return {
                    ...w,
                    status: 'checked_in' as const,
                    checkedInAt: 'આજે સવારે ૦૮:૩૦',
                    selfieUrl,
                    coords
                  };
                }
                return w;
              });

              return {
                ...job,
                assignedWorkers: updatedAssignments,
                timeline: [
                  ...job.timeline,
                  { timestamp: 'આજે સવારે ૦૮:૩૦', event: `${state.profile.name} એ સાઇટ પર સેલ્ફી + GPS ચેક-ઇન પૂર્ણ કર્યું` }
                ]
              };
            }
            return job;
          });

          return {
            jobs: updatedJobs,
            checkInModalJob: null
          };
        });
      },

      openJobDetails: (job: Job) => {
        set({ selectedJobForDetails: job });
      },

      closeJobDetails: () => {
        set({ selectedJobForDetails: null });
      },

      setPendingJobDraft: (updater) => {
        set((state) => ({
          pendingJobDraft: typeof updater === 'function' ? updater(state.pendingJobDraft) : updater
        }));
      },

      clearPendingJobDraft: () => {
        set({ pendingJobDraft: null });
      },

      markPaymentCompletedWaitingExit: async () => {
        const draft = get().pendingJobDraft;
        if (!draft) return;

        const nowMs = Date.now();
        const nowIso = new Date(nowMs).toISOString();
        const totalWorkers = Math.max(1, draft.workerSlots.reduce((sum, s) => sum + s.count, 0));
        const fee = totalWorkers * 20;

        set((state) => {
          if (!state.pendingJobDraft) return state;
          // If already verified after exit/reopen, don't reset back unless restarted
          if (state.pendingJobDraft.paymentStage === 'verified' && state.pendingJobDraft.paymentVerificationToken) {
            return state;
          }
          return {
            pendingJobDraft: {
              ...state.pendingJobDraft,
              paymentStage: 'awaiting_exit',
              paymentStatus: 'pending',
              paymentVerificationToken: undefined,
              paymentInitiatedAt: state.pendingJobDraft.paymentInitiatedAt || nowIso,
              exitGateArmedBootId: APP_BOOT_ID,
              exitGateArmedAt: nowMs,
              backgroundedAt: undefined,
              hasExitedAndReopened: false,
              reopenedBootId: undefined,
              statusMessage: 'Payment completed? Please exit the app and reopen it. Then click Refresh to verify your payment and unlock Post Job.'
            }
          };
        });

        // Register idempotent pending payment session with backend
        const poster = get().posterProfile;
        const phone = get().phone;
        const initRes = await initiateJobPaymentSession({
          jobId: draft.draftJobId,
          jobTitle: draft.title || 'New Job',
          posterId: poster.id,
          posterName: poster.companyName || poster.name || 'Contractor',
          posterPhone: poster.phone || phone,
          amount: fee
        });

        if (initRes.ok && initRes.paymentRef) {
          set((state) => {
            if (!state.pendingJobDraft || state.pendingJobDraft.draftJobId !== draft.draftJobId) {
              return state;
            }
            return {
              pendingJobDraft: {
                ...state.pendingJobDraft,
                paymentRef: initRes.paymentRef
              }
            };
          });
        }
      },

      syncPendingDraftBootLifecycle: () => {
        set((state) => {
          const draft = state.pendingJobDraft;
          if (!draft) return state;
          // If user exited and reopened the app (cold boot -> new APP_BOOT_ID), mark ready_to_refresh
          // Notice Post Job stays LOCKED until Refresh verifies with backend!
          if (
            draft.paymentStage === 'awaiting_exit' &&
            draft.exitGateArmedBootId &&
            draft.exitGateArmedBootId !== APP_BOOT_ID
          ) {
            return {
              pendingJobDraft: {
                ...draft,
                paymentStage: 'ready_to_refresh',
                hasExitedAndReopened: true,
                reopenedBootId: APP_BOOT_ID
              }
            };
          }
          return state;
        });
      },

      markAppBackgrounded: () => {
        set((state) => {
          const draft = state.pendingJobDraft;
          if (!draft || draft.paymentStage !== 'awaiting_exit') return state;
          return {
            pendingJobDraft: {
              ...draft,
              backgroundedAt: Date.now()
            }
          };
        });
      },

      markAppResumed: () => {
        set((state) => {
          const draft = state.pendingJobDraft;
          if (!draft) return state;
          if (draft.paymentStage === 'awaiting_exit') {
            const coldReopened = Boolean(draft.exitGateArmedBootId && draft.exitGateArmedBootId !== APP_BOOT_ID);
            const backgroundElapsed =
              typeof draft.backgroundedAt === 'number' &&
              typeof draft.exitGateArmedAt === 'number' &&
              draft.backgroundedAt >= draft.exitGateArmedAt &&
              Date.now() - draft.backgroundedAt >= 1200;

            if (coldReopened || backgroundElapsed) {
              return {
                pendingJobDraft: {
                  ...draft,
                  paymentStage: 'ready_to_refresh',
                  hasExitedAndReopened: true,
                  reopenedBootId: APP_BOOT_ID,
                  backgroundedAt: undefined
                }
              };
            }
          }
          return state;
        });
      },

      refreshPendingJobPaymentStatus: async () => {
        const draft = get().pendingJobDraft;
        if (!draft) {
          return {
            unlocked: false,
            reason: 'NO_DRAFT',
            message: 'No active job draft found.'
          };
        }

        // Check cold boot difference right before enforcing exit gate
        const coldReopened = Boolean(draft.exitGateArmedBootId && draft.exitGateArmedBootId !== APP_BOOT_ID);
        const exited = draft.hasExitedAndReopened || coldReopened;

        if (draft.paymentStage === 'awaiting_payment' || !exited || (draft.paymentStage === 'awaiting_exit' && !coldReopened)) {
          const gateMsg = 'Payment completed? Please exit the app and reopen it. Then click Refresh to verify your payment and unlock Post Job.';
          set((state) =>
            state.pendingJobDraft
              ? {
                  pendingJobDraft: {
                    ...state.pendingJobDraft,
                    paymentStatus: 'pending',
                    paymentVerificationToken: undefined,
                    statusMessage: gateMsg
                  }
                }
              : state
          );
          return {
            unlocked: false,
            reason: 'EXIT_REQUIRED',
            message: gateMsg
          };
        }

        if (coldReopened && !draft.hasExitedAndReopened) {
          set((state) =>
            state.pendingJobDraft
              ? {
                  pendingJobDraft: {
                    ...state.pendingJobDraft,
                    paymentStage: 'ready_to_refresh',
                    hasExitedAndReopened: true,
                    reopenedBootId: APP_BOOT_ID
                  }
                }
              : state
          );
        }

        const res = await checkJobPaymentStatus(draft.draftJobId);
        const checkedAt = new Date().toISOString();

        if (!res.ok || res.networkError) {
          const errMsg = res.error || 'Unable to verify payment due to a network error. Please try again.';
          set((state) =>
            state.pendingJobDraft && state.pendingJobDraft.draftJobId === draft.draftJobId
              ? {
                  pendingJobDraft: {
                    ...state.pendingJobDraft,
                    paymentStage: 'ready_to_refresh',
                    paymentStatus: 'pending',
                    paymentVerificationToken: undefined,
                    lastCheckedAt: checkedAt,
                    statusMessage: errMsg
                  }
                }
              : state
          );
          return {
            unlocked: false,
            reason: 'NETWORK_ERROR',
            message: errMsg
          };
        }

        if (res.status === 'verified' && res.verificationToken) {
          const okMsg = '✓ Payment verified! You can now click Post Job to publish.';
          set((state) =>
            state.pendingJobDraft && state.pendingJobDraft.draftJobId === draft.draftJobId
              ? {
                  pendingJobDraft: {
                    ...state.pendingJobDraft,
                    paymentStage: 'verified',
                    paymentStatus: 'verified',
                    paymentVerificationToken: res.verificationToken,
                    paymentRef: res.paymentRef || state.pendingJobDraft.paymentRef,
                    lastCheckedAt: checkedAt,
                    statusMessage: okMsg
                  }
                }
              : state
          );
          return {
            unlocked: true,
            reason: 'VERIFIED',
            message: okMsg
          };
        }

        if (res.status === 'failed') {
          const failMsg = 'Payment not successful. Please complete the payment again.';
          set((state) =>
            state.pendingJobDraft && state.pendingJobDraft.draftJobId === draft.draftJobId
              ? {
                  pendingJobDraft: {
                    ...state.pendingJobDraft,
                    paymentStage: 'ready_to_refresh',
                    paymentStatus: 'failed',
                    paymentVerificationToken: undefined,
                    lastCheckedAt: checkedAt,
                    statusMessage: failMsg
                  }
                }
              : state
          );
          return {
            unlocked: false,
            reason: 'FAILED',
            message: failMsg
          };
        }

        const pendingMsg = 'Payment is still being verified. Please try again later.';
        set((state) =>
          state.pendingJobDraft && state.pendingJobDraft.draftJobId === draft.draftJobId
            ? {
                pendingJobDraft: {
                  ...state.pendingJobDraft,
                  paymentStage: 'ready_to_refresh',
                  paymentStatus: 'pending',
                  paymentVerificationToken: undefined,
                  lastCheckedAt: checkedAt,
                  statusMessage: pendingMsg
                }
              }
            : state
        );
        return {
          unlocked: false,
          reason: 'PENDING',
          message: pendingMsg
        };
      },

      // Job Poster creates job directly without screenshot or pre-submit lock; Admin can review in Admin Panel
      createJob: async (newJobData) => {
        const state = get();
        const draft = state.pendingJobDraft;
        const providedId = typeof newJobData.id === 'string' && /^\d{5}$/.test(newJobData.id.trim())
          ? newJobData.id.trim()
          : '';
        const id = providedId || draft?.draftJobId || generateFiveDigitJobId(state.jobs);

        // Prevent duplicate local submission for same jobId
        if (state.jobs.some((j) => j.id === id)) {
          return {
            ok: false,
            error: 'This job has already been posted.'
          };
        }

        const wage = newJobData.dailyWage || 1000;
        const count = newJobData.workersRequired || 1;
        const netWorkerPayout = wage * count;
        const platformFee = Math.round(netWorkerPayout * 0.10); // 10% platform fee
        const totalJobCost = netWorkerPayout + platformFee;
        const platformPostingFee = count * 20; // 20rs per person advance
        const attendanceCode = Math.floor(100000 + Math.random() * 900000).toString();

        const newJob: Job = {
          id,
          groupChatId: newJobData.groupChatId || `chat-${id}`,
          title: newJobData.title || 'નવું કન્સ્ટ્રક્શન કામ',
          company: state.posterProfile.companyName || 'શિવાલય ઇન્ફ્રાસ્ટ્રક્ચર',
          posterId: state.posterProfile.id,
          posterPhone: state.posterProfile.phone || state.phone,
          posterType: state.posterProfile.posterType,
          category: newJobData.category || 'construction',
          location: newJobData.location || 'એસ.જી. હાઇવે, અમદાવાદ',
          distanceKm: 2.5,
          date: newJobData.date || 'આજે (Today)',
          targetDate: newJobData.targetDate,
          time: newJobData.time || '૦૮:૩૦ સવારે - ૦૫:૩૦ સાંજે',
          dailyWage: wage,
          transportProvided: newJobData.transportProvided ?? true,
          voiceDescriptionUrl: newJobData.voiceDescriptionUrl,
          workersRequired: count,
          requestedUnitTypes: newJobData.requestedUnitTypes || ['any'],
          workersAssignedCount: 0,
          status: 'upcoming',
          paymentStatus: newJobData.paymentStatus || 'pending_verification',
          adminApproved: newJobData.adminApproved ?? false,
          platformPostingFee,
          totalJobCost,
          platformFee,
          netWorkerPayout,
          description: newJobData.description || 'સાઇટ પર જરૂરિયાત મુજબ કામ.',
          instructions: newJobData.instructions || ['સવારે ૮:૩૦ વાગ્યે પહોંચવું.', 'સેફ્ટી સાધનો સાથે લાવવા.'],
          mapCoords: newJobData.mapCoords || {
            lat: 23.0225,
            lng: 72.5714,
            address: newJobData.location || 'Ahmedabad, Gujarat'
          },
          workerRoles: newJobData.workerRoles,
          attendanceQrCode: newJobData.attendanceQrCode || attendanceCode,
          assignedWorkers: newJobData.assignedWorkers || [],
          timeline: [
            { timestamp: 'હમણાં જ', event: 'નવી જોબ સફળતાપૂર્વક પોસ્ટ કરવામાં આવી (Admin ચકાસણી બાકી)' }
          ]
        };

        await saveRecordToCloud('jobs', newJob);

        set((s) => ({
          jobs: [newJob, ...s.jobs],
          pendingJobDraft: null,
          posterProfile: {
            ...s.posterProfile,
            totalJobsPosted: s.posterProfile.totalJobsPosted + 1,
            activeJobsCount: s.posterProfile.activeJobsCount + 1
          }
        }));

        return { ok: true, jobId: id };
      },

      updateJob: (jobId, updates) => {
        set((state) => ({
          jobs: state.jobs.map((j) => (j.id === jobId ? { ...j, ...updates } : j))
        }));
      },

      duplicateJob: (jobId) => {
        const target = get().jobs.find((j) => j.id === jobId);
        if (!target) return;
        const tomorrow = new Date();
        tomorrow.setDate(tomorrow.getDate() + 1);
        const tomorrowIso = formatDateToIso(tomorrow);
        const targetDate = target.targetDate && target.targetDate > formatDateToIso(new Date())
          ? target.targetDate
          : tomorrowIso;
        const [startTime = '09:00 AM', endTime = '05:00 PM'] = (target.time || '').split(' - ');
        const freshDraftId = generateFiveDigitJobId(get().jobs);
        const duplicatedDraft: PendingJobDraft = {
          draftJobId: freshDraftId,
          step: 1,
          title: `${target.title} (નકલ)`,
          location: target.location || '',
          mapCoords: { lat: target.mapCoords.lat, lng: target.mapCoords.lng },
          unitTypes: target.requestedUnitTypes || ['any'],
          transportProvided: target.transportProvided ?? true,
          targetDate,
          startTime,
          endTime,
          workerSlots: target.workerRoles?.length
            ? target.workerRoles
            : [{ role: 'Chantar Majdoor (ચણતર મજૂર)', count: target.workersRequired || 1, dailyWage: target.dailyWage || 600 }],
          voiceUrl: target.voiceDescriptionUrl || '',
          textDescription: target.description || '',
          notifyPreviousWorkers: false,
          selectedPrevWorkerIds: [],
          fillMode: 'mixed',
          paymentStage: 'awaiting_payment',
          paymentStatus: 'idle',
          hasExitedAndReopened: false
        };
        set({
          pendingJobDraft: duplicatedDraft,
          posterTab: 'create_job'
        });
      },

      cancelJob: (jobId) => {
        set((state) => {
          const updatedJobs = state.jobs.map((j) =>
            j.id === jobId ? { ...j, status: 'cancelled' as const } : j
          );
          const target = updatedJobs.find((j) => j.id === jobId);
          if (target) saveRecordToCloud('jobs', target);
          return { jobs: updatedJobs };
        });
      },

      deleteJob: (jobId) => {
        set((state) => {
          const target = state.jobs.find((j) => j.id === jobId);
          if (target) {
            saveRecordToCloud('jobs', { ...target, deleted: true, status: 'cancelled' });
          }
          return {
            jobs: state.jobs.filter((j) => j.id !== jobId)
          };
        });
      },

      assignWorkerToJob: (jobId, workerId) => {
        set((state) => {
          const worker = state.workers.find((w) => w.id === workerId) || state.profile;
          const updatedJobs = state.jobs.map((job) => {
            if (job.id === jobId) {
              const existing = job.assignedWorkers.some((w) => w.workerId === workerId);
              if (existing) return job;
              const newAssignment: JobAssignment = {
                workerId: worker.id,
                workerName: worker.name,
                skills: worker.skills,
                status: 'invited'
              };
              return {
                ...job,
                workersAssignedCount: job.workersAssignedCount + 1,
                assignedWorkers: [...job.assignedWorkers, newAssignment],
                timeline: [
                  ...job.timeline,
                  { timestamp: 'હમણાં જ', event: `${worker.name} ને કામ ફાળવવામાં આવ્યું` }
                ]
              };
            }
            return job;
          });
          return { jobs: updatedJobs };
        });
      },

      toggleShortlistWorker: (workerId) => {
        set((state) => ({
          workers: state.workers.map((w) =>
            w.id === workerId ? { ...w, isShortlisted: !w.isShortlisted } : w
          )
        }));
      },

      setActiveTab: (tab: NavigationTab) => {
        set({ activeTab: tab });
      },

      showToast: (message: string, type: 'success' | 'error' | 'info' = 'success') => {
        set({ toast: { message, type } });
      },

      hideToast: () => {
        set({ toast: null });
      },

      markNotificationRead: (id: string) => {
        set((state) => ({
          notifications: state.notifications.map((n) =>
            n.id === id ? { ...n, read: true } : n
          )
        }));
      },

      markAllNotificationsRead: () => {
        set((state) => ({
          notifications: state.notifications.map((n) => ({ ...n, read: true }))
        }));
      },

      toggleSpeechEnabled: () => {
        set((state) => ({ speechEnabled: !state.speechEnabled }));
      },

      verifyJobPaymentRequestByAdmin: async (paymentReqId: string, status: 'verified' | 'failed', reason?: string) => {
        const target = get().jobPaymentRequests.find((r) => r.id === paymentReqId || r.jobId === paymentReqId);
        if (!target) return false;
        const updated = await verifyJobPaymentInCloud(target, status, reason);
        if (!updated) return false;
        set((state) => ({
          jobPaymentRequests: state.jobPaymentRequests.map((r) => (r.id === updated.id ? updated : r))
        }));
        return true;
      },

      approveJobPayment: (jobId: string) => {
        set((state) => {
          const updated = state.jobs.map((job) => job.id === jobId ? {
            ...job,
            paymentStatus: 'paid' as const,
            adminApproved: true,
            timeline: [
              ...job.timeline,
              { timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }), event: 'એડમિન દ્વારા ચુકવણી મંજૂર કરાઈ (Payment Approved by Admin)' }
            ]
          } : job);
          const target = updated.find(j => j.id === jobId);
          if (target) saveRecordToCloud('jobs', target);
          return { jobs: updated };
        });
      },

      cancelJobByAdmin: (jobId: string, reason?: string) => {
        set((state) => {
          const updated = state.jobs.map((job) => job.id === jobId ? {
            ...job,
            status: 'cancelled' as const,
            paymentStatus: 'rejected' as const,
            adminApproved: false,
            cancellationReason: reason || 'ચુકવણી ના મળવાથી અથવા ખોટા સ્ક્રીનશોટને લીધે એડમિન દ્વારા કામ રદ કરવામાં આવ્યું છે.',
            timeline: [
              ...job.timeline,
              { timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }), event: `કામ રદ: ${reason || 'પેમેન્ટ બાકી / અમાન્ય'}` }
            ]
          } : job);
          const target = updated.find(j => j.id === jobId);
          if (target) saveRecordToCloud('jobs', target);
          return { jobs: updated };
        });
      },

      verifyPoster: (posterId: string) => {
        set((state) => {
          const updated = state.posters.map((p) => p.id === posterId ? { ...p, verified: !p.verified } : p);
          const target = updated.find(p => p.id === posterId);
          if (target) saveRecordToCloud('posters', target);
          return { posters: updated };
        });
      },

      approveWorker: (workerId: string) => {
        set((state) => {
          const updatedWorkers = state.workers.map((w) =>
            w.id === workerId ? { ...w, approvalStatus: 'approved' as const } : w
          );
          const target = updatedWorkers.find(w => w.id === workerId);
          if (target) saveRecordToCloud('workers', target);
          return {
            workers: updatedWorkers,
            profile: state.profile.id === workerId
              ? { ...state.profile, approvalStatus: 'approved' as const }
              : state.profile
          };
        });
      },

      addDispute: (disputeData: Omit<DisputeRecord, 'id' | 'createdAt'>) => {
        const newDispute: DisputeRecord = {
          ...disputeData,
          id: `disp-${Date.now()}`,
          createdAt: new Date().toLocaleString()
        };
        saveRecordToCloud('disputes', newDispute);
        set((state) => ({ disputes: [newDispute, ...state.disputes] }));
      },

      generateMyReferralCode: (ownerName: string, ownerPhone: string, ownerRole: 'worker' | 'job_poster') => {
        const state = get();
        const cleanPhone = ownerPhone.replace(/\D/g, '');
        const existing = state.referralAccounts.find(
          (r) => r.ownerPhone.replace(/\D/g, '') === cleanPhone && cleanPhone.length > 0
        );
        if (existing) return existing.code;

        const existingCodes = state.referralAccounts.map((r) => r.code.toUpperCase());
        const newCode = generateUniqueCode(existingCodes);
        const newAccount: ReferralAccount = {
          id: `ref-${Date.now()}`,
          code: newCode,
          ownerName: ownerName || 'Digital Labour Naka User',
          ownerPhone: cleanPhone || ownerPhone,
          ownerRole,
          source: 'profile_generated',
          workersReferred: 0,
          contractorsReferred: 0,
          totalEarned: 0,
          payoutStatus: 'unverified',
          createdAt: new Date().toISOString(),
          enrollments: []
        };
        saveRecordToCloud('referrals', newAccount);
        set((s) => ({ referralAccounts: [newAccount, ...s.referralAccounts] }));
        return newCode;
      },

      adminAddReferralPerson: ({ ownerName, ownerPhone, ownerRole, customCode }) => {
        const state = get();
        const existingCodes = state.referralAccounts.map((r) => r.code.toUpperCase());
        const normalizedCustom = customCode?.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');

        if (normalizedCustom) {
          if (normalizedCustom === '123456' || normalizedCustom === '240715') {
            return { success: false, error: '123456 અને 240715 સિસ્ટમ કોડ છે. કૃપા કરીને બીજો કોડ પસંદ કરો.' };
          }
          if (existingCodes.includes(normalizedCustom)) {
            return { success: false, error: 'આ રેફરલ કોડ પહેલેથી જ અસ્તિત્વમાં છે.' };
          }
        }

        const code = normalizedCustom || generateUniqueCode(existingCodes);
        const newAccount: ReferralAccount = {
          id: `ref-${Date.now()}`,
          code,
          ownerName: ownerName.trim(),
          ownerPhone: ownerPhone.trim().replace(/\D/g, ''),
          ownerRole,
          source: 'admin_assigned',
          workersReferred: 0,
          contractorsReferred: 0,
          totalEarned: 0,
          payoutStatus: 'unverified',
          createdAt: new Date().toISOString(),
          enrollments: []
        };
        saveRecordToCloud('referrals', newAccount);
        set((s) => ({ referralAccounts: [newAccount, ...s.referralAccounts] }));
        return { success: true, code };
      },

      creditReferralEnrollment: (code: string, enrolledPhone: string, enrolledName: string, role: 'worker' | 'job_poster') => {
        const cleanCode = code.trim().toUpperCase();
        if (!cleanCode || cleanCode === '123456' || cleanCode === '240715') {
          set({ pendingReferralCode: null });
          return;
        }
        const cleanPhone = enrolledPhone.replace(/\D/g, '');
        const rewardAmount = role === 'worker' ? 20 : 100;

        set((state) => {
          const updated = state.referralAccounts.map((acc) => {
            if (acc.code.toUpperCase() !== cleanCode) return acc;
            // Avoid self-referral or duplicate credit for same phone
            if (acc.ownerPhone.replace(/\D/g, '') === cleanPhone && cleanPhone.length > 0) return acc;
            if (acc.enrollments.some((e) => e.phone.replace(/\D/g, '') === cleanPhone && cleanPhone.length > 0)) {
              return acc;
            }
            const enrollment: ReferralEnrollment = {
              id: `enr-${Date.now()}`,
              phone: cleanPhone || enrolledPhone,
              name: enrolledName || 'New Member',
              role,
              rewardAmount,
              enrolledAt: new Date().toISOString()
            };
            const nextAcc = {
              ...acc,
              workersReferred: acc.workersReferred + (role === 'worker' ? 1 : 0),
              contractorsReferred: acc.contractorsReferred + (role === 'job_poster' ? 1 : 0),
              totalEarned: acc.totalEarned + rewardAmount,
              enrollments: [enrollment, ...acc.enrollments]
            };
            saveRecordToCloud('referrals', nextAcc);
            return nextAcc;
          });
          return { referralAccounts: updated, pendingReferralCode: null };
        });
      },

      uploadReferralUpiScanner: (code: string, scannerUrl: string) => {
        const cleanCode = code.trim().toUpperCase();
        set((state) => {
          const updated = state.referralAccounts.map((acc) => {
            if (acc.code.toUpperCase() !== cleanCode) return acc;
            const nextAcc = {
              ...acc,
              upiScannerUrl: scannerUrl,
              upiScannerUploadedAt: new Date().toISOString(),
              payoutStatus: acc.payoutStatus === 'paid' ? ('paid' as const) : ('pending_verification' as const)
            };
            saveRecordToCloud('referrals', nextAcc);
            return nextAcc;
          });
          return { referralAccounts: updated };
        });
      },

      verifyReferralPayout: (code: string, status: 'verified' | 'paid' | 'unverified') => {
        const cleanCode = code.trim().toUpperCase();
        set((state) => {
          const updated = state.referralAccounts.map((acc) => {
            if (acc.code.toUpperCase() !== cleanCode) return acc;
            const nextAcc = { ...acc, payoutStatus: status };
            saveRecordToCloud('referrals', nextAcc);
            return nextAcc;
          });
          return { referralAccounts: updated };
        });
      },

      enterAdminViaCode: (phone: string) => {
        set({
          phone,
          isAuthenticated: true,
          hasSelectedLanguage: true,
          hasSelectedRole: true,
          currentPortal: 'admin',
          pendingReferralCode: null
        });
      },

      submitDataDeletionRequest: (reason?: string) => {
        const state = get();
        const req: DataDeletionRequest = {
          id: `del-${Date.now()}`,
          phone: state.phone || state.profile.phone || state.posterProfile.phone,
          name: state.currentPortal === 'job_poster'
            ? (state.posterProfile.name || state.posterProfile.companyName || 'Contractor')
            : (state.profile.name || 'Worker'),
          role: state.currentPortal,
          reason: reason?.trim() || 'User requested full account & data deletion',
          requestedAt: new Date().toISOString(),
          status: 'pending'
        };
        saveRecordToCloud('deletion-requests', req);
        set((s) => ({
          dataDeletionRequests: [req, ...s.dataDeletionRequests]
        }));
      },

      restoreFoundProfile: (type, record, partnerRecord) => {
        const cleanPhone = normalizeCloudPhone(record.phone);
        if (type === 'worker') {
          const isComplete = Boolean(record.name && record.skills && record.skills.length > 0);
          const isPartnerPosterComplete = Boolean(partnerRecord?.name && partnerRecord?.companyName);
          set((state) => {
            const idx = state.workers.findIndex((w) => w.id === record.id);
            const nextWorkers = idx >= 0
              ? state.workers.map((w, i) => (i === idx ? record : w))
              : [record, ...state.workers];
            const nextPosters = partnerRecord?.id
              ? (state.posters.some((p) => p.id === partnerRecord.id)
                  ? state.posters.map((p) => (p.id === partnerRecord.id ? partnerRecord : p))
                  : [partnerRecord, ...state.posters])
              : state.posters;
            return {
              phone: cleanPhone,
              profile: record,
              workers: nextWorkers,
              ...(partnerRecord
                ? {
                    posterProfile: partnerRecord,
                    posters: nextPosters,
                    isPosterOnboarded: isPartnerPosterComplete
                  }
                : {}),
              currentPortal: 'worker',
              isAuthenticated: true,
              hasSelectedLanguage: true,
              hasSelectedRole: true,
              isOnboarded: isComplete,
              activeTab: 'home'
            };
          });
        } else {
          const isComplete = Boolean(record.name && record.companyName);
          const isPartnerWorkerComplete = Boolean(partnerRecord?.name && partnerRecord?.skills?.length > 0);
          set((state) => {
            const idx = state.posters.findIndex((p) => p.id === record.id);
            const nextPosters = idx >= 0
              ? state.posters.map((p, i) => (i === idx ? record : p))
              : [record, ...state.posters];
            const nextWorkers = partnerRecord?.id
              ? (state.workers.some((w) => w.id === partnerRecord.id)
                  ? state.workers.map((w) => (w.id === partnerRecord.id ? partnerRecord : w))
                  : [partnerRecord, ...state.workers])
              : state.workers;
            return {
              phone: cleanPhone,
              posterProfile: record,
              posters: nextPosters,
              ...(partnerRecord
                ? {
                    profile: partnerRecord,
                    workers: nextWorkers,
                    isOnboarded: isPartnerWorkerComplete
                  }
                : {}),
              currentPortal: 'job_poster',
              isAuthenticated: true,
              hasSelectedLanguage: true,
              hasSelectedRole: true,
              isPosterOnboarded: isComplete,
              hasSelectedPosterRole: true,
              posterTab: 'overview'
            };
          });
        }
      },

      syncPublicFromCloud: async () => {
        try {
          const currentPortal = get().currentPortal;
          const [remote, remoteWorkers] = await Promise.all([
            syncJobsAndPostersFromCloud(),
            currentPortal === 'job_poster'
              ? fetchCollectionFromCloud<WorkerProfile>('workers')
              : Promise.resolve([])
          ]);

          set((state) => {
            const nextCloudMedia = mergeById(state.cloudMedia || [], remote.mediaItems || []);
            const mergedJobs = mergeById(state.jobs, remote.jobs);
            const mergedPosters = mergeById(state.posters, remote.posters);
            const mergedWorkers =
              remoteWorkers.length > 0 ? mergeById(state.workers, remoteWorkers) : state.workers;

            const hydrated = hydrateEntitiesWithMedia(
              mergedJobs,
              mergedWorkers,
              mergedPosters,
              nextCloudMedia
            );

            // Keep logged-in poster/worker profile & photo synced with cloud
            const myPosterPhone = normalizeCloudPhone(state.posterProfile.phone || state.phone);
            const myWorkerPhone = normalizeCloudPhone(state.profile.phone || state.phone);

            const matchedPoster = hydrated.posters.find(
              (p) =>
                p.id === state.posterProfile.id ||
                (myPosterPhone && normalizeCloudPhone(p.phone) === myPosterPhone && p.name)
            );
            const matchedWorker = hydrated.workers.find(
              (w) =>
                w.id === state.profile.id ||
                (myWorkerPhone && normalizeCloudPhone(w.phone) === myWorkerPhone && w.name)
            );

            return {
              cloudMedia: nextCloudMedia,
              referralAccounts: mergeById(state.referralAccounts, remote.referralAccounts || []),
              jobPaymentRequests: mergeById(state.jobPaymentRequests, remote.paymentRequests || []),
              jobs: hydrated.jobs,
              posters: hydrated.posters,
              workers: hydrated.workers,
              posterProfile: matchedPoster
                ? {
                    ...state.posterProfile,
                    ...matchedPoster,
                    photoUrl: matchedPoster.photoUrl || state.posterProfile.photoUrl || ''
                  }
                : state.posterProfile,
              profile: matchedWorker
                ? {
                    ...state.profile,
                    ...matchedWorker,
                    photoUrl: matchedWorker.photoUrl || state.profile.photoUrl || ''
                  }
                : state.profile
            };
          });
        } catch (err) {
          console.warn('[CloudSync] syncPublicFromCloud error:', err);
        }
      },

      syncFromCloud: async () => {
        try {
          const remote = await syncAllFromCloud();
          set((state) => {
            const nextCloudMedia = mergeById(state.cloudMedia || [], remote.mediaItems || []);
            const mergedJobs = mergeById(state.jobs, remote.jobs);
            const mergedWorkers = mergeById(state.workers, remote.workers);
            const mergedPosters = mergeById(state.posters, remote.posters);
            const hydrated = hydrateEntitiesWithMedia(
              mergedJobs,
              mergedWorkers,
              mergedPosters,
              nextCloudMedia
            );
            return {
              cloudMedia: nextCloudMedia,
              referralAccounts: mergeById(state.referralAccounts, remote.referralAccounts || []),
              jobPaymentRequests: mergeById(state.jobPaymentRequests, remote.paymentRequests || []),
              jobs: hydrated.jobs,
              workers: hydrated.workers,
              posters: hydrated.posters,
              disputes: mergeById(state.disputes, remote.disputes),
              dataDeletionRequests: mergeById(state.dataDeletionRequests, remote.dataDeletionRequests)
            };
          });
        } catch (err) {
          console.warn('[CloudSync] syncFromCloud error:', err);
        }
      },

      logout: () => {
        set({
          isAuthenticated: false,
          hasSelectedLanguage: false,
          hasSelectedRole: false,
          isOnboarded: false,
          isPosterOnboarded: false,
          phone: '',
          profile: DEFAULT_PROFILE,
          posterProfile: DEFAULT_POSTER,
          pendingJobDraft: null,
          pendingReferralCode: null,
          selectedJobForDetails: null,
          activeTab: 'home',
          posterTab: 'overview',
          currentPortal: 'worker'
        });
      }
    }),
    {
      name: 'lemon_unified_store',
      version: 2,
      storage: createJSONStorage(() => resilientStorage),
      migrate: (persistedState: any) => {
        if (!persistedState || typeof persistedState !== 'object') return persistedState;
        return {
          ...persistedState,
          referralAccounts: persistedState.referralAccounts || [],
          dataDeletionRequests: persistedState.dataDeletionRequests || [],
          jobPaymentRequests: persistedState.jobPaymentRequests || [],
        };
      },
      partialize: (state) => ({
        currentPortal: state.currentPortal,
        isAuthenticated: state.isAuthenticated,
        phone: state.phone,
        hasSelectedLanguage: state.hasSelectedLanguage,
        hasSelectedRole: state.hasSelectedRole,
        isOnboarded: state.isOnboarded,
        isPosterOnboarded: state.isPosterOnboarded,
        isAvailableToday: state.isAvailableToday,
        language: state.language,
        profile: state.profile,
        hasSelectedPosterRole: state.hasSelectedPosterRole,
        posterProfile: state.posterProfile,
        jobs: state.jobs.slice(0, 100).map(stripHeavyBlobs),
        workers: state.workers.slice(0, 100).map(stripHeavyBlobs),
        notifications: state.notifications.slice(0, 50),
        speechEnabled: state.speechEnabled,
        chatMessages: state.chatMessages.slice(0, 100),
        posters: state.posters.slice(0, 100).map(stripHeavyBlobs),
        disputes: state.disputes,
        cloudMedia: (state.cloudMedia || []).slice(0, 25).filter((m) => (m.dataUrl || '').length <= 160000),
        referralAccounts: state.referralAccounts,
        jobPaymentRequests: state.jobPaymentRequests.slice(0, 100),
        pendingJobDraft: state.pendingJobDraft,
        pendingReferralCode: state.pendingReferralCode,
        dataDeletionRequests: state.dataDeletionRequests,
        dismissedRatingJobIds: state.dismissedRatingJobIds
      })
    }
  )
);
