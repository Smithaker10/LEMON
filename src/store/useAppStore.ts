import { create } from 'zustand';
import { persist, createJSONStorage, StateStorage } from 'zustand/middleware';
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
  JobAssignment,
  ChatMessage,
  DisputeRecord,
  ReferralAccount,
  ReferralEnrollment,
  DataDeletionRequest,
  WorkUnitType,
  GroupMember,
  RatingEntry,
} from '../types';
import { INITIAL_JOBS, INITIAL_NOTIFICATIONS } from '../data/sampleJobs';
import { SAMPLE_WORKERS } from '../data/sampleWorkers';
import { SAMPLE_POSTERS } from '../data/samplePosters';
import i18n from '../i18n';
import {
  CloudCollection,
  saveRecordToCloud,
  saveRecordWithMerge,
  syncAllFromCloud,
} from '../services/cloudSync';
import {
  stampRecord,
  mergeCollectionById,
  mergeJobRecords,
  mergeReferralRecords,
  mergeWorkerRecords,
  mergePosterRecords,
  mergeDisputeRecords,
  mergeDeletionRecords,
  normalizePhone10,
  findBestWorkerByPhone,
  findBestPosterByPhone,
} from '../utils/syncMerge';

let activeSyncPromise: Promise<boolean> | null = null;

const BACKUP_STORAGE_KEY = 'dlc_backup_v1';
const SYNC_CHANNEL_NAME = 'lemon_sync_channel_v1';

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
      localStorage.setItem(name, value);
      try {
        localStorage.setItem(BACKUP_STORAGE_KEY, value);
      } catch {
        // Ignore if backup quota is full; primary is already saved
      }
    } catch (err) {
      console.warn('[Storage] Primary write quota warning:', err);
    }
  },
  removeItem: (name: string): void => {
    try {
      localStorage.removeItem(name);
    } catch {}
  },
};

export interface PendingSyncItem {
  key: string; // `${collection}:${record.id}`
  collection: CloudCollection;
  record: any;
  useMerge?: boolean;
  queuedAt: string;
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
  pendingAuthPhoto: string | null;
  setPendingAuthPhoto: (url: string | null) => void;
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
  setWorkUnitType: (type: WorkUnitType) => void;
  setUnitName: (name: string) => void;
  addGroupMember: (member: GroupMember) => void;
  updateGroupMember: (memberId: string, updates: Partial<GroupMember>) => void;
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
  applyForJob: (jobId: string) => boolean;
  acceptJob: (jobId: string) => boolean;
  declineJob: (jobId: string) => void;
  completeJob: (jobId: string) => void;
  checkInJob: (jobId: string, selfieUrl: string, coords: { lat: number; lng: number }) => void;
  rateWorker: (workerId: string, jobId: string, stars: number, comment?: string) => void;
  ratePoster: (posterId: string, jobId: string, stars: number, comment?: string) => void;
  openJobDetails: (job: Job) => void;
  closeJobDetails: () => void;

  // Job Poster Job Management Actions
  createJob: (job: Partial<Job>) => string;
  updateJob: (jobId: string, updates: Partial<Job>) => void;
  duplicateJob: (jobId: string) => void;
  cancelJob: (jobId: string) => void;
  deleteJob: (jobId: string) => void;
  assignWorkerToJob: (jobId: string, workerId: string) => boolean;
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
  approveJobPayment: (jobId: string) => void;
  cancelJobByAdmin: (jobId: string, reason?: string) => void;
  restoreJobByAdmin: (jobId: string) => void;
  verifyPoster: (posterId: string) => void;
  adminUpdatePoster: (posterId: string, updates: Partial<PosterProfile>) => void;
  adminDeletePoster: (posterId: string) => void;
  approveWorker: (workerId: string) => void;
  rejectWorker: (workerId: string, reason?: string) => void;
  adminUpdateWorker: (workerId: string, updates: Partial<WorkerProfile>) => void;
  adminDeleteWorker: (workerId: string) => void;
  submitWorkerActivation: (method: 'referral' | 'paid_50', screenshotUrl?: string) => void;
  addDispute: (dispute: Omit<DisputeRecord, 'id' | 'createdAt'>) => void;
  updateDisputeStatus: (
    disputeId: string,
    status: DisputeRecord['status'],
    adminNote?: string
  ) => void;

  // Referral System
  referralAccounts: ReferralAccount[];
  pendingReferralCode: string | null;
  setPendingReferralCode: (code: string | null) => void;
  generateMyReferralCode: (
    ownerName: string,
    ownerPhone: string,
    ownerRole: 'worker' | 'job_poster'
  ) => string;
  adminAddReferralPerson: (data: {
    ownerName: string;
    ownerPhone: string;
    ownerRole: 'worker' | 'job_poster' | 'partner';
    customCode?: string;
  }) => { success: boolean; code?: string; error?: string };
  creditReferralEnrollment: (
    code: string,
    enrolledPhone: string,
    enrolledName: string,
    role: 'worker' | 'job_poster'
  ) => void;
  updateReferralEnrollmentName: (code: string, enrolledPhone: string, realName: string) => void;
  uploadReferralUpiScanner: (code: string, scannerUrl: string) => void;
  verifyReferralPayout: (code: string, status: 'verified' | 'paid' | 'unverified') => void;
  adminDeleteReferral: (code: string) => void;
  enterAdminViaCode: (phone: string) => void;

  // Data Deletion Requests (Security & Privacy)
  dataDeletionRequests: DataDeletionRequest[];
  submitDataDeletionRequest: (reason?: string) => void;
  processDataDeletionRequest: (requestId: string, adminNote?: string) => void;

  // Cloud Sync & Concurrency State (AWS DynamoDB)
  isSyncing: boolean;
  lastSyncedAt: string | null;
  syncError: string | null;
  pendingSyncQueue: PendingSyncItem[];
  deletedTombstones: Record<string, string>;
  syncFromCloud: () => Promise<boolean>;
}

const INITIAL_DISPUTES: DisputeRecord[] = [
  {
    id: 'disp-01',
    ticketId: 'TICKET-784102',
    jobId: 'job-101',
    jobTitle: 'રાજ મિસ્ત્રી અને પ્લાસ્ટર કામ (Raj Mistri Construction)',
    company: 'શિવાલય ઇન્ફ્રાસ્ટ્રક્ચર',
    workerId: 'worker-101',
    workerName: 'રમેશભાઈ પરમાર (Ramesh P.)',
    workerPhone: '98250 11223',
    category: 'અધૂરું વેતન (Partial Wage Payment)',
    disputedAmount: 400,
    statement: 'કામ પૂરું કર્યા પછી શેઠે ₹1200 માંથી ₹800 જ આપ્યા અને ₹400 બાકી રાખ્યા છે.',
    status: 'open',
    createdAt: 'આજે સવારે ૧૦:૩૦',
  },
];

const DEFAULT_PROFILE: WorkerProfile = {
  id: 'worker-empty',
  name: '',
  phone: '',
  gender: undefined,
  age: undefined,
  photoUrl: '',
  city: '',
  locationCoords: { lat: 23.0225, lng: 72.5714 },
  primaryCategory: 'general_labour',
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
  ratingCount: 0,
  ratingsReceived: [],
  languages: [],
  idVerificationStatus: 'pending',
  idVerified: false,
};

const DEFAULT_POSTER: PosterProfile = {
  id: 'poster-empty',
  name: '',
  companyName: '',
  posterType: 'individual',
  gender: undefined,
  age: undefined,
  primaryCategory: 'construction',
  skills: [],
  experience: '1-3',
  bio: '',
  city: '',
  email: '',
  phone: '',
  locationCoords: { lat: 23.0135, lng: 72.5085 },
  verified: false,
  idVerificationStatus: 'pending',
  rating: 5.0,
  ratingCount: 0,
  ratingsReceived: [],
  totalJobsPosted: 0,
  activeJobsCount: 0,
  totalSpent: 0,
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

let syncChannel: BroadcastChannel | null = null;
if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
  try {
    syncChannel = new BroadcastChannel(SYNC_CHANNEL_NAME);
  } catch {
    syncChannel = null;
  }
}

function broadcastCrossTabUpdate(reason: string) {
  try {
    syncChannel?.postMessage({ type: 'store_updated', reason, ts: Date.now() });
  } catch {}
}

function recomputeChatMessagesFromJobs(
  existingMessages: ChatMessage[],
  jobs: Job[]
): ChatMessage[] {
  const map = new Map<string, ChatMessage>();
  for (const m of existingMessages || []) {
    if (m?.id) map.set(m.id, m);
  }
  for (const j of jobs || []) {
    for (const m of j.chatMessages || []) {
      if (m?.id) map.set(m.id, m);
    }
  }
  return Array.from(map.values()).sort((a, b) => a.timestamp.localeCompare(b.timestamp));
}

export const useAppStore = create<AppState>()(
  persist(
    (set, get) => {
      // Queues failed cloud writes into pendingSyncQueue and succeeds silently on recovery
      const persistRecordToCloud = (
        collection: CloudCollection,
        record: any,
        useMerge = false
      ) => {
        if (!record?.id) return;
        const key = `${collection}:${record.id}`;
        const run = async () => {
          const result = useMerge
            ? await saveRecordWithMerge(collection, record)
            : await saveRecordToCloud(collection, record);

          if (result.ok) {
            set((state) => ({
              pendingSyncQueue: state.pendingSyncQueue.filter((q) => q.key !== key),
              syncError: null,
            }));
          } else {
            set((state) => {
              const filtered = state.pendingSyncQueue.filter((q) => q.key !== key);
              return {
                pendingSyncQueue: [
                  ...filtered,
                  {
                    key,
                    collection,
                    record,
                    useMerge,
                    queuedAt: new Date().toISOString(),
                  },
                ],
                syncError: result.error || 'Offline queued',
              };
            });
          }
        };
        void run();
      };

      const upsertWorkerInDirectory = (workers: WorkerProfile[], updated: WorkerProfile) => {
        if (!updated.id || updated.id === 'worker-empty') return workers;
        const cleanUpdPhone = normalizePhone10(updated.phone);
        const filtered = workers.filter((w) => {
          if (w.id === updated.id) return false;
          if (cleanUpdPhone.length >= 10 && normalizePhone10(w.phone) === cleanUpdPhone && !w.name?.trim()) {
            return false;
          }
          return true;
        });
        return [updated, ...filtered];
      };

      const upsertPosterInDirectory = (posters: PosterProfile[], updated: PosterProfile) => {
        if (!updated.id || updated.id === 'poster-empty') return posters;
        const cleanUpdPhone = normalizePhone10(updated.phone);
        const filtered = posters.filter((p) => {
          if (p.id === updated.id) return false;
          if (
            cleanUpdPhone.length >= 10 &&
            normalizePhone10(p.phone) === cleanUpdPhone &&
            !p.companyName?.trim() &&
            !p.name?.trim()
          ) {
            return false;
          }
          return true;
        });
        return [updated, ...filtered];
      };

      return {
        referralAccounts: [],
        pendingReferralCode: null,
        setPendingReferralCode: (code) => set({ pendingReferralCode: code }),
        currentPortal: 'worker',
        setPortal: (portal) => set({ currentPortal: portal }),
        hasSelectedRole: false,
        completeRoleSelection: () => set({ hasSelectedRole: true }),

        isAuthenticated: false,
        phone: '',
        pendingAuthPhoto: null,
        setPendingAuthPhoto: (url) => set({ pendingAuthPhoto: url }),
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
          set((state) => {
            const updatedPoster = stampRecord({
              ...state.posterProfile,
              posterType: type,
              companyName:
                state.posterProfile.companyName ||
                (type === 'staffing_agency'
                  ? 'ગુજરાત લેબર સપ્લાય એજન્સી'
                  : type === 'individual'
                  ? 'વ્યક્તિગત ક્લાયન્ટ'
                  : 'શિવાલય ઇન્ફ્રાસ્ટ્રક્ચર'),
            });
            if (updatedPoster.id !== 'poster-empty') {
              persistRecordToCloud('posters', updatedPoster, true);
            }
            return {
              hasSelectedPosterRole: true,
              posterProfile: updatedPoster,
              posters: upsertPosterInDirectory(state.posters, updatedPoster),
            };
          });
          broadcastCrossTabUpdate('poster_type');
        },

        updatePosterProfile: (updates) => {
          set((state) => {
            const updatedPoster = stampRecord({
              ...state.posterProfile,
              ...updates,
            });
            if (updatedPoster.id !== 'poster-empty') {
              persistRecordToCloud('posters', updatedPoster, true);
            }
            return {
              posterProfile: updatedPoster,
              posters: upsertPosterInDirectory(state.posters, updatedPoster),
            };
          });
          broadcastCrossTabUpdate('poster_profile');
        },

        jobs: INITIAL_JOBS,
        workers: SAMPLE_WORKERS,
        posters: SAMPLE_POSTERS,
        disputes: INITIAL_DISPUTES,
        selectedJobForDetails: null,
        notifications: INITIAL_NOTIFICATIONS,
        activeTab: 'home',
        toast: null,
        speechEnabled: true,
        checkInModalJob: null,
        setCheckInModalJob: (job) => set({ checkInModalJob: job }),
        chatMessages: [],

        isSyncing: false,
        lastSyncedAt: null,
        syncError: null,
        pendingSyncQueue: [],
        deletedTombstones: {},

        sendChatMessage: (message) => {
          const newMessage: ChatMessage = {
            ...message,
            id: `msg-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
            timestamp: new Date().toISOString(),
          };
          set((state) => {
            let updatedJobToSave: Job | null = null;
            const updatedJobs = state.jobs.map((job) => {
              if (job.id === message.jobId) {
                const stamped = stampRecord({
                  ...job,
                  chatMessages: [...(job.chatMessages || []), newMessage],
                });
                updatedJobToSave = stamped;
                return stamped;
              }
              return job;
            });

            if (updatedJobToSave) {
              persistRecordToCloud('jobs', updatedJobToSave, true);
            }

            return {
              chatMessages: [...state.chatMessages, newMessage],
              jobs: updatedJobs,
              selectedJobForDetails:
                state.selectedJobForDetails?.id === message.jobId && updatedJobToSave
                  ? updatedJobToSave
                  : state.selectedJobForDetails,
            };
          });
          broadcastCrossTabUpdate('chat_message');
        },

        setWorkUnitType: (type) => {
          get().updateProfile({ workUnitType: type });
        },
        setUnitName: (name) => {
          get().updateProfile({ unitName: name });
        },
        addGroupMember: (member) => {
          const current = get().profile;
          get().updateProfile({ members: [...current.members, member] });
        },
        updateGroupMember: (memberId, updates) => {
          const current = get().profile;
          get().updateProfile({
            members: current.members.map((m) => (m.id === memberId ? { ...m, ...updates } : m)),
          });
        },
        removeGroupMember: (memberId) => {
          const current = get().profile;
          get().updateProfile({
            members: current.members.filter((m) => m.id !== memberId),
          });
        },

        login: (newPhone: string) => {
          const cleanNew = normalizePhone10(newPhone);
          set((state) => {
            const cleanOld = normalizePhone10(state.phone);
            const isDifferentNumber = cleanNew !== cleanOld;

            const existingWorker = findBestWorkerByPhone(state.workers, cleanNew);
            const existingPoster = findBestPosterByPhone(state.posters, cleanNew);

            const resolvedProfile =
              existingWorker ||
              (!isDifferentNumber && state.profile.id !== 'worker-empty'
                ? { ...state.profile, phone: cleanNew }
                : { ...DEFAULT_PROFILE, id: `worker-${cleanNew || Date.now()}`, phone: cleanNew });

            const resolvedPoster =
              existingPoster ||
              (!isDifferentNumber && state.posterProfile.id !== 'poster-empty'
                ? { ...state.posterProfile, phone: cleanNew }
                : { ...DEFAULT_POSTER, id: `poster-${cleanNew || Date.now()}`, phone: cleanNew });

            const workerOnboarded = Boolean(resolvedProfile.name?.trim());
            const posterOnboarded = Boolean(
              resolvedPoster.companyName?.trim() || resolvedPoster.name?.trim()
            );

            return {
              phone: cleanNew,
              profile: resolvedProfile,
              posterProfile: resolvedPoster,
              isAvailableToday: resolvedProfile.isAvailableToday ?? state.isAvailableToday,
              isOnboarded: workerOnboarded,
              isPosterOnboarded: posterOnboarded,
              ...(isDifferentNumber
                ? {
                    hasSelectedRole: false,
                    hasSelectedLanguage: false,
                    isAuthenticated: false,
                    pendingAuthPhoto: null,
                  }
                : {}),
            };
          });
        },

        completePosterOnboarding: (newPosterProfile: PosterProfile) => {
          const stamped = stampRecord({
            ...newPosterProfile,
            idVerificationStatus: newPosterProfile.idVerificationStatus || 'pending',
          });
          persistRecordToCloud('posters', stamped, true);
          set((state) => ({
            posterProfile: stamped,
            posters: upsertPosterInDirectory(state.posters, stamped),
            isPosterOnboarded: true,
            hasSelectedPosterRole: true,
            posterTab: 'overview',
          }));
          broadcastCrossTabUpdate('poster_onboarded');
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
            const updatedProfile = stampRecord({
              ...state.profile,
              ...updates,
            });
            if (updatedProfile.id !== 'worker-empty') {
              persistRecordToCloud('workers', updatedProfile, true);
            }
            return {
              profile: updatedProfile,
              workers: upsertWorkerInDirectory(state.workers, updatedProfile),
            };
          });
          broadcastCrossTabUpdate('worker_profile');
        },

        completeOnboarding: (newProfile) => {
          const cleanAadhaar = (newProfile.aadhaarNumber || '').replace(/\D/g, '');
          const profileWithApproval = stampRecord<WorkerProfile>({
            ...newProfile,
            aadhaarNumber: cleanAadhaar || undefined,
            idDocumentType: newProfile.idDocumentType || 'aadhaar',
            idVerificationStatus:
              newProfile.idVerificationStatus || (cleanAadhaar.length === 12 ? 'pending' : 'unverified'),
            idVerified: newProfile.idVerified ?? false,
            approvalStatus: newProfile.approvalStatus || 'pending_approval',
            joinedDate: newProfile.joinedDate || new Date().toLocaleDateString('en-IN'),
          });
          persistRecordToCloud('workers', profileWithApproval, true);
          set((state) => ({
            profile: profileWithApproval,
            workers: upsertWorkerInDirectory(state.workers, profileWithApproval),
            isOnboarded: true,
            activeTab: 'home',
          }));
          broadcastCrossTabUpdate('worker_onboarded');
        },

        submitWorkerActivation: (method: 'referral' | 'paid_50', screenshotUrl?: string) => {
          set((state) => {
            const updatedProfile = stampRecord<WorkerProfile>({
              ...state.profile,
              activationMethod: method,
              paymentScreenshotUrl: screenshotUrl || state.profile.paymentScreenshotUrl,
              approvalStatus: 'pending_approval',
            });
            if (updatedProfile.id !== 'worker-empty') {
              persistRecordToCloud('workers', updatedProfile, true);
            }
            return {
              profile: updatedProfile,
              workers: upsertWorkerInDirectory(state.workers, updatedProfile),
            };
          });
          broadcastCrossTabUpdate('worker_activation');
        },

        toggleAvailability: () => {
          set((state) => {
            const nextAvail = !state.isAvailableToday;
            if (state.profile.id !== 'worker-empty') {
              const updatedProfile = stampRecord({
                ...state.profile,
                isAvailableToday: nextAvail,
              });
              persistRecordToCloud('workers', updatedProfile, true);
              return {
                isAvailableToday: nextAvail,
                profile: updatedProfile,
                workers: upsertWorkerInDirectory(state.workers, updatedProfile),
              };
            }
            return { isAvailableToday: nextAvail };
          });
          broadcastCrossTabUpdate('worker_availability');
        },

        setAvailability: (available: boolean) => {
          set((state) => {
            if (state.profile.id !== 'worker-empty') {
              const updatedProfile = stampRecord({
                ...state.profile,
                isAvailableToday: available,
              });
              persistRecordToCloud('workers', updatedProfile, true);
              return {
                isAvailableToday: available,
                profile: updatedProfile,
                workers: upsertWorkerInDirectory(state.workers, updatedProfile),
              };
            }
            return { isAvailableToday: available };
          });
          broadcastCrossTabUpdate('worker_availability');
        },

        // Worker applies to a nearby job (concurrency & capacity guarded)
        applyForJob: (jobId: string) => {
          let didApply = false;
          set((state) => {
            const currentWorker = state.profile;
            const targetJob = state.jobs.find((j) => j.id === jobId);
            if (!targetJob) return state;

            if (
              targetJob.status === 'cancelled' ||
              targetJob.status === 'completed' ||
              targetJob.paymentStatus === 'rejected'
            ) {
              return state;
            }

            const existingAssignment = targetJob.assignedWorkers.find(
              (w) => w.workerId === currentWorker.id
            );
            if (existingAssignment && existingAssignment.status !== 'declined') {
              return state;
            }

            const activeCount = targetJob.assignedWorkers.filter(
              (w) => w.status !== 'declined'
            ).length;
            if (activeCount >= targetJob.workersRequired) {
              return state;
            }

            didApply = true;
            let savedJob: Job | null = null;
            const updatedJobs = state.jobs.map((job) => {
              if (job.id !== jobId) return job;
              const newAssignment: JobAssignment = {
                workerId: currentWorker.id,
                workerName: currentWorker.name || `Worker (${currentWorker.phone})`,
                skills: currentWorker.skills,
                phone: currentWorker.phone,
                photoUrl: currentWorker.photoUrl,
                status: 'applied',
                appliedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
              };
              const filtered = job.assignedWorkers.filter(
                (w) => w.workerId !== currentWorker.id
              );
              const nextAssignments = [...filtered, newAssignment];
              const nextCount = nextAssignments.filter((w) => w.status !== 'declined').length;
              savedJob = stampRecord({
                ...job,
                status: job.status === 'upcoming' ? ('assigned' as const) : job.status,
                workersAssignedCount: nextCount,
                assignedWorkers: nextAssignments,
                timeline: [
                  ...job.timeline,
                  {
                    timestamp: new Date().toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    }),
                    event: `${currentWorker.name || 'શ્રમિક'} દ્વારા અરજી કરવામાં આવી`,
                  },
                ],
              });
              return savedJob;
            });

            if (savedJob) {
              persistRecordToCloud('jobs', savedJob, true);
            }

            const newNotif: NotificationItem = {
              id: `notif-${Date.now()}`,
              type: 'worker_applied',
              titleKey: 'notifications.worker_applied_title',
              messageKey: 'notifications.worker_applied_msg',
              timeAgoKey: 'હમણાં જ',
              date: 'આજે',
              read: false,
              jobId,
            };

            return {
              jobs: updatedJobs,
              notifications: [newNotif, ...state.notifications],
              selectedJobForDetails:
                state.selectedJobForDetails?.id === jobId && savedJob
                  ? savedJob
                  : state.selectedJobForDetails,
            };
          });
          if (didApply) broadcastCrossTabUpdate('job_apply');
          return didApply;
        },

        acceptJob: (jobId: string) => {
          let didAccept = false;
          set((state) => {
            const targetJob = state.jobs.find((j) => j.id === jobId);
            if (!targetJob || targetJob.status === 'cancelled' || targetJob.status === 'completed') {
              return state;
            }

            const acceptedCount = targetJob.assignedWorkers.filter(
              (w) => w.status === 'accepted' || w.status === 'checked_in'
            ).length;
            const myPrev = targetJob.assignedWorkers.find((w) => w.workerId === state.profile.id);
            const alreadyAccepted =
              myPrev?.status === 'accepted' || myPrev?.status === 'checked_in';
            if (!alreadyAccepted && acceptedCount >= targetJob.workersRequired) {
              return state;
            }

            didAccept = true;
            let savedJob: Job | null = null;
            const updatedJobs = state.jobs.map((job) => {
              if (job.id !== jobId) return job;
              const updatedAssignments = job.assignedWorkers.map((w) =>
                w.workerId === state.profile.id
                  ? { ...w, status: 'accepted' as const, phone: w.phone || state.profile.phone }
                  : w
              );
              if (!job.assignedWorkers.some((w) => w.workerId === state.profile.id)) {
                updatedAssignments.push({
                  workerId: state.profile.id,
                  workerName: state.profile.name || `Worker (${state.profile.phone})`,
                  skills: state.profile.skills,
                  phone: state.profile.phone,
                  photoUrl: state.profile.photoUrl,
                  status: 'accepted',
                });
              }
              const activeCount = updatedAssignments.filter((w) => w.status !== 'declined').length;
              savedJob = stampRecord({
                ...job,
                status: 'accepted' as const,
                workersAssignedCount: activeCount,
                assignedWorkers: updatedAssignments,
                timeline: [
                  ...job.timeline,
                  {
                    timestamp: new Date().toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    }),
                    event: `${state.profile.name || 'શ્રમિક'} એ કામ સ્વીકાર્યું`,
                  },
                ],
              });
              return savedJob;
            });

            if (savedJob) {
              persistRecordToCloud('jobs', savedJob, true);
            }

            return {
              jobs: updatedJobs,
              selectedJobForDetails:
                state.selectedJobForDetails?.id === jobId && savedJob
                  ? savedJob
                  : state.selectedJobForDetails,
            };
          });
          if (didAccept) broadcastCrossTabUpdate('job_accept');
          return didAccept;
        },

        declineJob: (jobId: string) => {
          set((state) => {
            let savedJob: Job | null = null;
            const updatedJobs = state.jobs.map((job) => {
              if (job.id !== jobId) return job;
              const hasWorker = job.assignedWorkers.some((w) => w.workerId === state.profile.id);
              const nextAssignments: JobAssignment[] = hasWorker
                ? job.assignedWorkers.map((w) =>
                    w.workerId === state.profile.id ? { ...w, status: 'declined' as const } : w
                  )
                : [
                    ...job.assignedWorkers,
                    {
                      workerId: state.profile.id,
                      workerName: state.profile.name || 'Worker',
                      skills: state.profile.skills,
                      status: 'declined' as const,
                    },
                  ];
              const activeCount = nextAssignments.filter((w) => w.status !== 'declined').length;
              const anyAccepted = nextAssignments.some(
                (w) => w.status === 'accepted' || w.status === 'checked_in'
              );
              const anyPending = nextAssignments.some(
                (w) => w.status === 'invited' || w.status === 'applied'
              );
              savedJob = stampRecord({
                ...job,
                status: anyAccepted
                  ? ('accepted' as const)
                  : anyPending
                  ? ('assigned' as const)
                  : ('upcoming' as const),
                workersAssignedCount: activeCount,
                assignedWorkers: nextAssignments,
                timeline: [
                  ...job.timeline,
                  {
                    timestamp: new Date().toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    }),
                    event: `${state.profile.name || 'શ્રમિક'} એ ઓફર નકારી`,
                  },
                ],
              });
              return savedJob;
            });
            if (savedJob) {
              persistRecordToCloud('jobs', savedJob, true);
            }
            return {
              jobs: updatedJobs,
              selectedJobForDetails: null,
            };
          });
          broadcastCrossTabUpdate('job_decline');
        },

        completeJob: (jobId: string) => {
          set((state) => {
            let savedJob: Job | null = null;
            const updatedJobs = state.jobs.map((job) => {
              if (job.id !== jobId) return job;
              savedJob = stampRecord({
                ...job,
                status: 'completed' as const,
                timeline: [
                  ...job.timeline,
                  {
                    timestamp: new Date().toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    }),
                    event: 'કામ સફળતાપૂર્વક પૂર્ણ જાહેર કરાયું (Completed)',
                  },
                ],
              });
              return savedJob;
            });
            const updatedProfile = stampRecord({
              ...state.profile,
              completedJobsCount: state.profile.completedJobsCount + 1,
            });
            if (savedJob) persistRecordToCloud('jobs', savedJob, true);
            if (updatedProfile.id !== 'worker-empty') {
              persistRecordToCloud('workers', updatedProfile, true);
            }
            return {
              jobs: updatedJobs,
              profile: updatedProfile,
              workers: upsertWorkerInDirectory(state.workers, updatedProfile),
            };
          });
          broadcastCrossTabUpdate('job_complete');
        },

        rateWorker: (workerId: string, jobId: string, stars: number, comment?: string) => {
          const clamped = Math.max(1, Math.min(5, Math.round(stars)));
          set((state) => {
            const raterId = state.posterProfile.id !== 'poster-empty' ? state.posterProfile.id : `poster-${state.phone || 'user'}`;
            const raterName = state.posterProfile.companyName || state.posterProfile.name || 'Contractor';
            const jobObj = state.jobs.find((j) => j.id === jobId);
            const entryId = `rat-${jobId}-${raterId}-${workerId}`;
            const newEntry: RatingEntry = {
              id: entryId,
              jobId,
              jobTitle: jobObj?.title,
              raterId,
              raterName,
              raterRole: 'job_poster',
              stars: clamped,
              comment: comment?.trim() || undefined,
              createdAt: new Date().toISOString(),
            };

            let savedWorker: WorkerProfile | null = null;
            const updatedWorkers = state.workers.map((w) => {
              if (w.id !== workerId) return w;
              const filtered = (w.ratingsReceived || []).filter((r) => r.id !== entryId);
              const nextRatings = [newEntry, ...filtered];
              const avg = Math.round((nextRatings.reduce((s, r) => s + r.stars, 0) / nextRatings.length) * 10) / 10;
              savedWorker = stampRecord<WorkerProfile>({
                ...w,
                ratingsReceived: nextRatings,
                rating: avg,
                ratingCount: nextRatings.length,
              });
              return savedWorker;
            });

            if (savedWorker) persistRecordToCloud('workers', savedWorker, true);

            return {
              workers: updatedWorkers,
              profile: state.profile.id === workerId && savedWorker ? savedWorker : state.profile,
            };
          });
          broadcastCrossTabUpdate('rate_worker');
        },

        ratePoster: (posterId: string, jobId: string, stars: number, comment?: string) => {
          const clamped = Math.max(1, Math.min(5, Math.round(stars)));
          set((state) => {
            const raterId = state.profile.id !== 'worker-empty' ? state.profile.id : `worker-${state.phone || 'user'}`;
            const raterName = state.profile.name || 'Worker';
            const jobObj = state.jobs.find((j) => j.id === jobId);
            const entryId = `rat-${jobId}-${raterId}-${posterId}`;
            const newEntry: RatingEntry = {
              id: entryId,
              jobId,
              jobTitle: jobObj?.title,
              raterId,
              raterName,
              raterRole: 'worker',
              stars: clamped,
              comment: comment?.trim() || undefined,
              createdAt: new Date().toISOString(),
            };

            let savedPoster: PosterProfile | null = null;
            const updatedPosters = state.posters.map((p) => {
              if (p.id !== posterId) return p;
              const filtered = (p.ratingsReceived || []).filter((r) => r.id !== entryId);
              const nextRatings = [newEntry, ...filtered];
              const avg = Math.round((nextRatings.reduce((s, r) => s + r.stars, 0) / nextRatings.length) * 10) / 10;
              savedPoster = stampRecord<PosterProfile>({
                ...p,
                ratingsReceived: nextRatings,
                rating: avg,
                ratingCount: nextRatings.length,
              });
              return savedPoster;
            });

            if (savedPoster) persistRecordToCloud('posters', savedPoster, true);

            return {
              posters: updatedPosters,
              posterProfile: state.posterProfile.id === posterId && savedPoster ? savedPoster : state.posterProfile,
            };
          });
          broadcastCrossTabUpdate('rate_poster');
        },

        // Worker QR / Selfie + GPS check-in
        checkInJob: (jobId, selfieUrl, coords) => {
          set((state) => {
            let savedJob: Job | null = null;
            const timeLabel = new Date().toLocaleTimeString([], {
              hour: '2-digit',
              minute: '2-digit',
            });
            const updatedJobs = state.jobs.map((job) => {
              if (job.id !== jobId) return job;
              const hasAssignment = job.assignedWorkers.some(
                (w) => w.workerId === state.profile.id
              );
              const updatedAssignments: JobAssignment[] = hasAssignment
                ? job.assignedWorkers.map((w) =>
                    w.workerId === state.profile.id
                      ? {
                          ...w,
                          status: 'checked_in' as const,
                          checkedInAt: timeLabel,
                          selfieUrl,
                          coords,
                        }
                      : w
                  )
                : [
                    ...job.assignedWorkers,
                    {
                      workerId: state.profile.id,
                      workerName: state.profile.name || 'Worker',
                      skills: state.profile.skills,
                      status: 'checked_in' as const,
                      checkedInAt: timeLabel,
                      selfieUrl,
                      coords,
                    },
                  ];

              savedJob = stampRecord({
                ...job,
                status: 'accepted' as const,
                workersAssignedCount: updatedAssignments.filter((w) => w.status !== 'declined')
                  .length,
                assignedWorkers: updatedAssignments,
                timeline: [
                  ...job.timeline,
                  {
                    timestamp: timeLabel,
                    event: `${state.profile.name || 'શ્રમિક'} એ સાઇટ પર QR/GPS હાજરી ચેક-ઇન પૂર્ણ કર્યું`,
                  },
                ],
              });
              return savedJob;
            });

            if (savedJob) {
              persistRecordToCloud('jobs', savedJob, true);
            }

            return {
              jobs: updatedJobs,
              checkInModalJob: null,
              selectedJobForDetails:
                state.selectedJobForDetails?.id === jobId && savedJob
                  ? savedJob
                  : state.selectedJobForDetails,
            };
          });
          broadcastCrossTabUpdate('job_checkin');
        },

        openJobDetails: (job: Job) => {
          const live = get().jobs.find((j) => j.id === job.id) || job;
          set({ selectedJobForDetails: live });
        },

        closeJobDetails: () => {
          set({ selectedJobForDetails: null });
        },

        // Job Poster creates job
        createJob: (newJobData) => {
          const id = `job-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
          const wage = newJobData.dailyWage || 1000;
          const count = newJobData.workersRequired || 1;
          const netWorkerPayout = wage * count;
          const platformFee = Math.round(netWorkerPayout * 0.1);
          const totalJobCost = netWorkerPayout + platformFee;
          const platformPostingFee = newJobData.platformPostingFee ?? count * 20;

          const newJob = stampRecord<Job>({
            id,
            title: newJobData.title || 'નવું કન્સ્ટ્રક્શન કામ',
            company: get().posterProfile.companyName || 'શિવાલય ઇન્ફ્રાસ્ટ્રક્ચર',
            posterId: get().posterProfile.id,
            posterPhone: get().posterProfile.phone || get().phone,
            posterType: get().posterProfile.posterType,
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
            preferredGender: newJobData.preferredGender || 'any',
            requiredExperience: newJobData.requiredExperience || 'any',
            minAge: newJobData.minAge,
            maxAge: newJobData.maxAge,
            neededPersonSummary: newJobData.neededPersonSummary,
            workersAssignedCount: newJobData.assignedWorkers?.length || 0,
            status: newJobData.assignedWorkers?.length ? 'assigned' : 'upcoming',
            paymentStatus: newJobData.paymentStatus || 'pending_verification',
            paymentScreenshotUrl: newJobData.paymentScreenshotUrl,
            platformPostingFee,
            adminApproved: newJobData.adminApproved ?? false,
            workerRoles: newJobData.workerRoles,
            attendanceQrCode: `LEMON-ATTEND-${id}`,
            totalJobCost,
            platformFee,
            netWorkerPayout,
            description: newJobData.description || 'સાઇટ પર જરૂરિયાત મુજબ કામ.',
            instructions: newJobData.instructions || [
              'સવારે ૮:૩૦ વાગ્યે પહોંચવું.',
              'સેફ્ટી સાધનો સાથે લાવવા.',
            ],
            mapCoords: newJobData.mapCoords || {
              lat: 23.0225,
              lng: 72.5714,
              address: newJobData.location || 'Ahmedabad, Gujarat',
            },
            assignedWorkers: newJobData.assignedWorkers || [],
            chatMessages: [],
            timeline: [{ timestamp: 'હમણાં જ', event: 'જોબ સફળતાપૂર્વક પોસ્ટ કરવામાં આવી' }],
          });

          persistRecordToCloud('jobs', newJob, true);
          set((state) => {
            const updatedPoster = stampRecord({
              ...state.posterProfile,
              totalJobsPosted: state.posterProfile.totalJobsPosted + 1,
              activeJobsCount: state.posterProfile.activeJobsCount + 1,
            });
            if (updatedPoster.id !== 'poster-empty') {
              persistRecordToCloud('posters', updatedPoster, true);
            }
            return {
              jobs: [newJob, ...state.jobs],
              posterProfile: updatedPoster,
              posters: upsertPosterInDirectory(state.posters, updatedPoster),
            };
          });
          broadcastCrossTabUpdate('job_create');
          return id;
        },

        updateJob: (jobId, updates) => {
          set((state) => {
            let savedJob: Job | null = null;
            const updatedJobs = state.jobs.map((j) => {
              if (j.id !== jobId) return j;
              savedJob = stampRecord({ ...j, ...updates });
              return savedJob;
            });
            if (savedJob) persistRecordToCloud('jobs', savedJob, true);
            return {
              jobs: updatedJobs,
              selectedJobForDetails:
                state.selectedJobForDetails?.id === jobId && savedJob
                  ? savedJob
                  : state.selectedJobForDetails,
            };
          });
          broadcastCrossTabUpdate('job_update');
        },

        duplicateJob: (jobId) => {
          const target = get().jobs.find((j) => j.id === jobId);
          if (!target) return;
          const newId = `job-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
          const clone = stampRecord<Job>({
            ...target,
            id: newId,
            title: `${target.title} (નકલ)`,
            status: 'upcoming',
            workersAssignedCount: 0,
            assignedWorkers: [],
            chatMessages: [],
            attendanceQrCode: `LEMON-ATTEND-${newId}`,
            timeline: [{ timestamp: 'હમણાં જ', event: 'જોબ ડુપ્લિકેટ કરવામાં આવી' }],
          });
          persistRecordToCloud('jobs', clone, true);
          set((state) => ({
            jobs: [clone, ...state.jobs],
          }));
          broadcastCrossTabUpdate('job_duplicate');
        },

        cancelJob: (jobId) => {
          set((state) => {
            let savedJob: Job | null = null;
            const updatedJobs = state.jobs.map((j) => {
              if (j.id !== jobId) return j;
              savedJob = stampRecord({
                ...j,
                status: 'cancelled' as const,
                timeline: [
                  ...j.timeline,
                  {
                    timestamp: new Date().toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    }),
                    event: 'કોન્ટ્રાક્ટર દ્વારા કામ રદ કરવામાં આવ્યું',
                  },
                ],
              });
              return savedJob;
            });
            if (savedJob) persistRecordToCloud('jobs', savedJob, true);
            return { jobs: updatedJobs };
          });
          broadcastCrossTabUpdate('job_cancel');
        },

        deleteJob: (jobId) => {
          const target = get().jobs.find((j) => j.id === jobId);
          const now = new Date().toISOString();
          if (target) {
            const tombstone = stampRecord({ ...target, deletedAt: now });
            persistRecordToCloud('jobs', tombstone, false);
          }
          set((state) => ({
            jobs: state.jobs.filter((j) => j.id !== jobId),
            deletedTombstones: { ...state.deletedTombstones, [jobId]: now },
            selectedJobForDetails:
              state.selectedJobForDetails?.id === jobId ? null : state.selectedJobForDetails,
          }));
          broadcastCrossTabUpdate('job_delete');
        },

        assignWorkerToJob: (jobId, workerId) => {
          let didAssign = false;
          set((state) => {
            const worker = state.workers.find((w) => w.id === workerId) || state.profile;
            const targetJob = state.jobs.find((j) => j.id === jobId);
            if (!targetJob || targetJob.status === 'cancelled' || targetJob.status === 'completed') {
              return state;
            }
            const existing = targetJob.assignedWorkers.some(
              (w) => w.workerId === workerId && w.status !== 'declined'
            );
            if (existing) return state;

            const activeCount = targetJob.assignedWorkers.filter(
              (w) => w.status !== 'declined'
            ).length;
            if (activeCount >= targetJob.workersRequired) return state;

            didAssign = true;
            let savedJob: Job | null = null;
            const updatedJobs = state.jobs.map((job) => {
              if (job.id !== jobId) return job;
              const newAssignment: JobAssignment = {
                workerId: worker.id,
                workerName: worker.name,
                skills: worker.skills,
                phone: worker.phone,
                status: 'invited',
              };
              const nextAssignments = [
                ...job.assignedWorkers.filter((w) => w.workerId !== workerId),
                newAssignment,
              ];
              savedJob = stampRecord({
                ...job,
                status: job.status === 'upcoming' ? ('assigned' as const) : job.status,
                workersAssignedCount: nextAssignments.filter((w) => w.status !== 'declined').length,
                assignedWorkers: nextAssignments,
                timeline: [
                  ...job.timeline,
                  {
                    timestamp: new Date().toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    }),
                    event: `${worker.name} ને કામ ફાળવવામાં આવ્યું`,
                  },
                ],
              });
              return savedJob;
            });
            if (savedJob) persistRecordToCloud('jobs', savedJob, true);
            return { jobs: updatedJobs };
          });
          if (didAssign) broadcastCrossTabUpdate('job_assign');
          return didAssign;
        },

        toggleShortlistWorker: (workerId) => {
          set((state) => {
            let savedWorker: WorkerProfile | null = null;
            const updatedWorkers = state.workers.map((w) => {
              if (w.id !== workerId) return w;
              savedWorker = stampRecord({ ...w, isShortlisted: !w.isShortlisted });
              return savedWorker;
            });
            if (savedWorker) persistRecordToCloud('workers', savedWorker, true);
            return { workers: updatedWorkers };
          });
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
            notifications: state.notifications.map((n) => (n.id === id ? { ...n, read: true } : n)),
          }));
        },

        markAllNotificationsRead: () => {
          set((state) => ({
            notifications: state.notifications.map((n) => ({ ...n, read: true })),
          }));
        },

        toggleSpeechEnabled: () => {
          set((state) => ({ speechEnabled: !state.speechEnabled }));
        },

        approveJobPayment: (jobId: string) => {
          set((state) => {
            let savedJob: Job | null = null;
            const updatedJobs = state.jobs.map((job) => {
              if (job.id !== jobId) return job;
              savedJob = stampRecord({
                ...job,
                paymentStatus: 'paid' as const,
                adminApproved: true,
                cancellationReason: undefined,
                status: job.status === 'cancelled' ? ('upcoming' as const) : job.status,
                timeline: [
                  ...job.timeline,
                  {
                    timestamp: new Date().toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    }),
                    event: 'એડમિન દ્વારા ચુકવણી મંજૂર કરાઈ (Payment Approved by Admin)',
                  },
                ],
              });
              return savedJob;
            });
            if (savedJob) persistRecordToCloud('jobs', savedJob, true);
            return { jobs: updatedJobs };
          });
          broadcastCrossTabUpdate('admin_approve_job');
        },

        cancelJobByAdmin: (jobId: string, reason?: string) => {
          set((state) => {
            let savedJob: Job | null = null;
            const updatedJobs = state.jobs.map((job) => {
              if (job.id !== jobId) return job;
              savedJob = stampRecord({
                ...job,
                status: 'cancelled' as const,
                paymentStatus: 'rejected' as const,
                adminApproved: false,
                cancellationReason:
                  reason ||
                  'ચુકવણી ના મળવાથી અથવા ખોટા સ્ક્રીનશોટને લીધે એડમિન દ્વારા કામ રદ કરવામાં આવ્યું છે.',
                timeline: [
                  ...job.timeline,
                  {
                    timestamp: new Date().toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    }),
                    event: `કામ રદ: ${reason || 'પેમેન્ટ બાકી / અમાન્ય'}`,
                  },
                ],
              });
              return savedJob;
            });
            if (savedJob) persistRecordToCloud('jobs', savedJob, true);
            return { jobs: updatedJobs };
          });
          broadcastCrossTabUpdate('admin_cancel_job');
        },

        restoreJobByAdmin: (jobId: string) => {
          set((state) => {
            let savedJob: Job | null = null;
            const updatedJobs = state.jobs.map((job) => {
              if (job.id !== jobId) return job;
              savedJob = stampRecord({
                ...job,
                status: 'upcoming' as const,
                paymentStatus: job.adminApproved ? ('paid' as const) : ('pending_verification' as const),
                cancellationReason: undefined,
                timeline: [
                  ...job.timeline,
                  {
                    timestamp: new Date().toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    }),
                    event: 'એડમિન દ્વારા જોબ ફરી સક્રિય કરવામાં આવી (Restored by Admin)',
                  },
                ],
              });
              return savedJob;
            });
            if (savedJob) persistRecordToCloud('jobs', savedJob, true);
            return { jobs: updatedJobs };
          });
          broadcastCrossTabUpdate('admin_restore_job');
        },

        verifyPoster: (posterId: string) => {
          set((state) => {
            let savedPoster: PosterProfile | null = null;
            const updatedPosters = state.posters.map((p) => {
              if (p.id !== posterId) return p;
              const nextVerified = !p.verified;
              savedPoster = stampRecord({
                ...p,
                verified: nextVerified,
                idVerificationStatus: nextVerified ? ('verified' as const) : ('pending' as const),
              });
              return savedPoster;
            });
            if (savedPoster) persistRecordToCloud('posters', savedPoster, true);
            return {
              posters: updatedPosters,
              posterProfile:
                state.posterProfile.id === posterId && savedPoster
                  ? savedPoster
                  : state.posterProfile,
            };
          });
          broadcastCrossTabUpdate('admin_verify_poster');
        },

        adminUpdatePoster: (posterId: string, updates: Partial<PosterProfile>) => {
          set((state) => {
            let savedPoster: PosterProfile | null = null;
            const updatedPosters = state.posters.map((p) => {
              if (p.id !== posterId) return p;
              savedPoster = stampRecord({ ...p, ...updates });
              return savedPoster;
            });
            if (savedPoster) persistRecordToCloud('posters', savedPoster, true);
            return {
              posters: updatedPosters,
              posterProfile:
                state.posterProfile.id === posterId && savedPoster
                  ? savedPoster
                  : state.posterProfile,
            };
          });
          broadcastCrossTabUpdate('admin_update_poster');
        },

        adminDeletePoster: (posterId: string) => {
          const target = get().posters.find((p) => p.id === posterId);
          const now = new Date().toISOString();
          if (target) {
            persistRecordToCloud('posters', stampRecord({ ...target, deletedAt: now }), false);
          }
          set((state) => ({
            posters: state.posters.filter((p) => p.id !== posterId),
            deletedTombstones: { ...state.deletedTombstones, [posterId]: now },
          }));
          broadcastCrossTabUpdate('admin_delete_poster');
        },

        approveWorker: (workerId: string) => {
          set((state) => {
            let savedWorker: WorkerProfile | null = null;
            const now = new Date().toISOString();
            const updatedWorkers = state.workers.map((w) => {
              if (w.id !== workerId) return w;
              savedWorker = stampRecord({
                ...w,
                approvalStatus: 'approved' as const,
                idVerificationStatus: 'verified' as const,
                idVerified: true,
                idRejectionReason: undefined,
                verifiedAt: now,
              });
              return savedWorker;
            });
            if (savedWorker) persistRecordToCloud('workers', savedWorker, true);
            return {
              workers: updatedWorkers,
              profile:
                state.profile.id === workerId && savedWorker ? savedWorker : state.profile,
            };
          });
          broadcastCrossTabUpdate('admin_approve_worker');
        },

        rejectWorker: (workerId: string, reason?: string) => {
          set((state) => {
            let savedWorker: WorkerProfile | null = null;
            const updatedWorkers = state.workers.map((w) => {
              if (w.id !== workerId) return w;
              savedWorker = stampRecord({
                ...w,
                approvalStatus: 'pending_approval' as const,
                idVerificationStatus: 'rejected' as const,
                idVerified: false,
                idRejectionReason:
                  reason?.trim() || 'આધાર / ફોટો સ્પષ્ટ નથી. કૃપા કરીને પ્રોફાઇલમાંથી ફરી અપલોડ કરો.',
              });
              return savedWorker;
            });
            if (savedWorker) persistRecordToCloud('workers', savedWorker, true);
            return {
              workers: updatedWorkers,
              profile:
                state.profile.id === workerId && savedWorker ? savedWorker : state.profile,
            };
          });
          broadcastCrossTabUpdate('admin_reject_worker');
        },

        adminUpdateWorker: (workerId: string, updates: Partial<WorkerProfile>) => {
          set((state) => {
            let savedWorker: WorkerProfile | null = null;
            const updatedWorkers = state.workers.map((w) => {
              if (w.id !== workerId) return w;
              savedWorker = stampRecord({ ...w, ...updates });
              return savedWorker;
            });
            if (savedWorker) persistRecordToCloud('workers', savedWorker, true);
            return {
              workers: updatedWorkers,
              profile:
                state.profile.id === workerId && savedWorker ? savedWorker : state.profile,
            };
          });
          broadcastCrossTabUpdate('admin_update_worker');
        },

        adminDeleteWorker: (workerId: string) => {
          const target = get().workers.find((w) => w.id === workerId);
          const now = new Date().toISOString();
          if (target) {
            persistRecordToCloud('workers', stampRecord({ ...target, deletedAt: now }), false);
          }
          set((state) => ({
            workers: state.workers.filter((w) => w.id !== workerId),
            deletedTombstones: { ...state.deletedTombstones, [workerId]: now },
          }));
          broadcastCrossTabUpdate('admin_delete_worker');
        },

        addDispute: (disputeData: Omit<DisputeRecord, 'id' | 'createdAt'>) => {
          const newDispute = stampRecord<DisputeRecord>({
            ...disputeData,
            id: `disp-${Date.now()}`,
            createdAt: new Date().toLocaleString(),
          });
          persistRecordToCloud('disputes', newDispute, true);
          set((state) => ({ disputes: [newDispute, ...state.disputes] }));
          broadcastCrossTabUpdate('dispute_add');
        },

        updateDisputeStatus: (disputeId, status, adminNote) => {
          set((state) => {
            let savedDispute: DisputeRecord | null = null;
            const updatedDisputes = state.disputes.map((d) => {
              if (d.id !== disputeId) return d;
              savedDispute = stampRecord({
                ...d,
                status,
                adminNote: adminNote !== undefined ? adminNote : d.adminNote,
                resolvedAt:
                  status === 'resolved' || status === 'dismissed'
                    ? new Date().toISOString()
                    : d.resolvedAt,
              });
              return savedDispute;
            });
            if (savedDispute) persistRecordToCloud('disputes', savedDispute, true);
            return { disputes: updatedDisputes };
          });
          broadcastCrossTabUpdate('dispute_update');
        },

        generateMyReferralCode: (
          ownerName: string,
          ownerPhone: string,
          ownerRole: 'worker' | 'job_poster'
        ) => {
          const state = get();
          const cleanPhone = ownerPhone.replace(/\D/g, '');
          const existing = state.referralAccounts.find(
            (r) => r.ownerPhone.replace(/\D/g, '') === cleanPhone && cleanPhone.length > 0
          );
          if (existing) return existing.code;

          const existingCodes = state.referralAccounts.map((r) => r.code.toUpperCase());
          const newCode = generateUniqueCode(existingCodes);
          const newAccount = stampRecord<ReferralAccount>({
            id: `ref-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
            code: newCode,
            ownerName: ownerName || 'Digital Labour Chowk User',
            ownerPhone: cleanPhone || ownerPhone,
            ownerRole,
            source: 'profile_generated',
            workersReferred: 0,
            contractorsReferred: 0,
            totalEarned: 0,
            payoutStatus: 'unverified',
            createdAt: new Date().toISOString(),
            enrollments: [],
          });
          persistRecordToCloud('referrals', newAccount, true);
          set((s) => ({ referralAccounts: [newAccount, ...s.referralAccounts] }));
          broadcastCrossTabUpdate('referral_create');
          return newCode;
        },

        adminAddReferralPerson: ({ ownerName, ownerPhone, ownerRole, customCode }) => {
          const state = get();
          const existingCodes = state.referralAccounts.map((r) => r.code.toUpperCase());
          const normalizedCustom = customCode
            ?.trim()
            .toUpperCase()
            .replace(/[^A-Z0-9]/g, '');

          if (normalizedCustom) {
            if (normalizedCustom === '123456' || normalizedCustom === '240715') {
              return {
                success: false,
                error: '123456 અને 240715 સિસ્ટમ કોડ છે. કૃપા કરીને બીજો કોડ પસંદ કરો.',
              };
            }
            if (existingCodes.includes(normalizedCustom)) {
              return { success: false, error: 'આ રેફરલ કોડ પહેલેથી જ અસ્તિત્વમાં છે.' };
            }
          }

          const code = normalizedCustom || generateUniqueCode(existingCodes);
          const newAccount = stampRecord<ReferralAccount>({
            id: `ref-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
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
            enrollments: [],
          });
          persistRecordToCloud('referrals', newAccount, true);
          set((s) => ({ referralAccounts: [newAccount, ...s.referralAccounts] }));
          broadcastCrossTabUpdate('referral_admin_add');
          return { success: true, code };
        },

        creditReferralEnrollment: (
          code: string,
          enrolledPhone: string,
          enrolledName: string,
          role: 'worker' | 'job_poster'
        ) => {
          const cleanCode = code.trim().toUpperCase();
          if (!cleanCode || cleanCode === '123456' || cleanCode === '240715') {
            set({ pendingReferralCode: null });
            return;
          }
          const cleanPhone = enrolledPhone.replace(/\D/g, '');
          const rewardAmount = role === 'worker' ? 20 : 100;

          set((state) => {
            let updatedAccountToSave: ReferralAccount | null = null;
            const updated = state.referralAccounts.map((acc) => {
              if (acc.code.toUpperCase() !== cleanCode) return acc;
              // Avoid self-referral or duplicate credit for same phone
              if (acc.ownerPhone.replace(/\D/g, '') === cleanPhone && cleanPhone.length > 0) {
                return acc;
              }
              if (
                acc.enrollments.some(
                  (e) => e.phone.replace(/\D/g, '') === cleanPhone && cleanPhone.length > 0
                )
              ) {
                return acc;
              }
              const enrollment: ReferralEnrollment = {
                id: `enr-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
                phone: cleanPhone || enrolledPhone,
                name: enrolledName || 'New Member',
                role,
                rewardAmount,
                enrolledAt: new Date().toISOString(),
              };
              const nextEnrollments = [enrollment, ...acc.enrollments];
              updatedAccountToSave = stampRecord({
                ...acc,
                workersReferred: nextEnrollments.filter((e) => e.role === 'worker').length,
                contractorsReferred: nextEnrollments.filter((e) => e.role === 'job_poster').length,
                totalEarned: nextEnrollments.reduce((s, e) => s + e.rewardAmount, 0),
                enrollments: nextEnrollments,
              });
              return updatedAccountToSave;
            });

            if (updatedAccountToSave) {
              persistRecordToCloud('referrals', updatedAccountToSave, true);
            }
            return { referralAccounts: updated, pendingReferralCode: null };
          });
          broadcastCrossTabUpdate('referral_credit');
        },

        updateReferralEnrollmentName: (code, enrolledPhone, realName) => {
          const cleanCode = code.trim().toUpperCase();
          const cleanPhone = enrolledPhone.replace(/\D/g, '');
          if (!cleanCode || !cleanPhone || !realName.trim()) return;
          set((state) => {
            let savedAcc: ReferralAccount | null = null;
            const updated = state.referralAccounts.map((acc) => {
              if (acc.code.toUpperCase() !== cleanCode) return acc;
              const changed = acc.enrollments.some(
                (e) => e.phone.replace(/\D/g, '') === cleanPhone && e.name !== realName.trim()
              );
              if (!changed) return acc;
              savedAcc = stampRecord({
                ...acc,
                enrollments: acc.enrollments.map((e) =>
                  e.phone.replace(/\D/g, '') === cleanPhone ? { ...e, name: realName.trim() } : e
                ),
              });
              return savedAcc;
            });
            if (savedAcc) persistRecordToCloud('referrals', savedAcc, true);
            return { referralAccounts: updated };
          });
        },

        uploadReferralUpiScanner: (code: string, scannerUrl: string) => {
          const cleanCode = code.trim().toUpperCase();
          set((state) => {
            let savedAcc: ReferralAccount | null = null;
            const updated = state.referralAccounts.map((acc): ReferralAccount => {
              if (acc.code.toUpperCase() !== cleanCode) return acc;
              const nextStatus: ReferralAccount['payoutStatus'] =
                acc.payoutStatus === 'paid' ? 'paid' : 'pending_verification';
              const nextAcc: ReferralAccount = stampRecord<ReferralAccount>({
                ...acc,
                upiScannerUrl: scannerUrl,
                upiScannerUploadedAt: new Date().toISOString(),
                payoutStatus: nextStatus,
              });
              savedAcc = nextAcc;
              return nextAcc;
            });
            if (savedAcc) persistRecordToCloud('referrals', savedAcc, true);
            return { referralAccounts: updated };
          });
          broadcastCrossTabUpdate('referral_upi');
        },

        verifyReferralPayout: (code: string, status: 'verified' | 'paid' | 'unverified') => {
          const cleanCode = code.trim().toUpperCase();
          set((state) => {
            let savedAcc: ReferralAccount | null = null;
            const updated = state.referralAccounts.map((acc) => {
              if (acc.code.toUpperCase() !== cleanCode) return acc;
              savedAcc = stampRecord({ ...acc, payoutStatus: status });
              return savedAcc;
            });
            if (savedAcc) persistRecordToCloud('referrals', savedAcc, true);
            return { referralAccounts: updated };
          });
          broadcastCrossTabUpdate('referral_payout');
        },

        adminDeleteReferral: (code: string) => {
          const cleanCode = code.trim().toUpperCase();
          const target = get().referralAccounts.find((r) => r.code.toUpperCase() === cleanCode);
          const now = new Date().toISOString();
          if (target) {
            persistRecordToCloud('referrals', stampRecord({ ...target, deletedAt: now }), false);
          }
          set((state) => ({
            referralAccounts: state.referralAccounts.filter(
              (r) => r.code.toUpperCase() !== cleanCode
            ),
            deletedTombstones: target
              ? { ...state.deletedTombstones, [target.id]: now }
              : state.deletedTombstones,
          }));
          broadcastCrossTabUpdate('referral_delete');
        },

        enterAdminViaCode: (phone: string) => {
          set({
            phone,
            isAuthenticated: true,
            hasSelectedLanguage: true,
            hasSelectedRole: true,
            currentPortal: 'admin',
            pendingReferralCode: null,
          });
        },

        submitDataDeletionRequest: (reason?: string) => {
          const state = get();
          const req = stampRecord<DataDeletionRequest>({
            id: `del-${Date.now()}`,
            phone: state.phone || state.profile.phone || state.posterProfile.phone,
            name:
              state.currentPortal === 'job_poster'
                ? state.posterProfile.name || state.posterProfile.companyName || 'Contractor'
                : state.profile.name || 'Worker',
            role: state.currentPortal,
            reason: reason?.trim() || 'User requested full account & data deletion',
            requestedAt: new Date().toISOString(),
            status: 'pending',
          });
          persistRecordToCloud('deletion-requests', req, true);
          set((s) => ({
            dataDeletionRequests: [req, ...s.dataDeletionRequests],
          }));
          broadcastCrossTabUpdate('deletion_request');
        },

        processDataDeletionRequest: (requestId: string, adminNote?: string) => {
          const state = get();
          const req = state.dataDeletionRequests.find((r) => r.id === requestId);
          if (!req) return;
          const cleanPhone = (req.phone || '').replace(/\D/g, '');
          const now = new Date().toISOString();

          const updatedReq = stampRecord<DataDeletionRequest>({
            ...req,
            status: 'processed',
            processedAt: now,
            adminNote: adminNote?.trim() || 'Data removed by Super Admin',
          });
          persistRecordToCloud('deletion-requests', updatedReq, true);

          const tombstones = { ...state.deletedTombstones };
          // Tombstone matching workers & posters
          const remainingWorkers = state.workers.filter((w) => {
            if (cleanPhone && w.phone.replace(/\D/g, '') === cleanPhone) {
              tombstones[w.id] = now;
              persistRecordToCloud('workers', stampRecord({ ...w, deletedAt: now }), false);
              return false;
            }
            return true;
          });
          const remainingPosters = state.posters.filter((p) => {
            if (cleanPhone && p.phone.replace(/\D/g, '') === cleanPhone) {
              tombstones[p.id] = now;
              persistRecordToCloud('posters', stampRecord({ ...p, deletedAt: now }), false);
              return false;
            }
            return true;
          });

          set((s) => ({
            dataDeletionRequests: s.dataDeletionRequests.map((r) =>
              r.id === requestId ? updatedReq : r
            ),
            workers: remainingWorkers,
            posters: remainingPosters,
            deletedTombstones: tombstones,
          }));
          broadcastCrossTabUpdate('deletion_processed');
        },

        syncFromCloud: async () => {
          if (activeSyncPromise) {
            return activeSyncPromise;
          }

          activeSyncPromise = (async () => {
            set({ isSyncing: true });

            try {
              const queue = [...get().pendingSyncQueue];
              const remainingQueue: PendingSyncItem[] = [];
              for (const item of queue) {
                const res = item.useMerge
                  ? await saveRecordWithMerge(item.collection, item.record)
                  : await saveRecordToCloud(item.collection, item.record);
                if (!res.ok) {
                  remainingQueue.push(item);
                }
              }

              const remote = await syncAllFromCloud();
              if (!remote.ok) {
                set({
                  isSyncing: false,
                  syncError: remote.error || 'Sync failed',
                  pendingSyncQueue: remainingQueue,
                });
                return false;
              }

              set((state) => {
                const tombstones = { ...state.deletedTombstones };
                for (const list of [
                  remote.jobs,
                  remote.workers,
                  remote.posters,
                  remote.referralAccounts,
                ]) {
                  for (const item of list || []) {
                    if (item?.id && item?.deletedAt) {
                      tombstones[item.id] = item.deletedAt;
                    }
                  }
                }

                const mergedJobs = mergeCollectionById<Job>(
                  state.jobs,
                  remote.jobs,
                  mergeJobRecords,
                  tombstones
                );
                const mergedWorkers = mergeCollectionById<WorkerProfile>(
                  state.workers,
                  remote.workers,
                  mergeWorkerRecords,
                  tombstones
                );
                const mergedPosters = mergeCollectionById<PosterProfile>(
                  state.posters,
                  remote.posters,
                  mergePosterRecords,
                  tombstones
                );
                const mergedReferrals = mergeCollectionById<ReferralAccount>(
                  state.referralAccounts,
                  remote.referralAccounts,
                  mergeReferralRecords,
                  tombstones
                );
                const mergedDisputes = mergeCollectionById<DisputeRecord>(
                  state.disputes,
                  remote.disputes,
                  mergeDisputeRecords,
                  tombstones
                );
                const mergedDeletions = mergeCollectionById<DataDeletionRequest>(
                  state.dataDeletionRequests,
                  remote.dataDeletionRequests,
                  mergeDeletionRecords,
                  tombstones
                );

                const activePhone = normalizePhone10(state.phone);
                const matchedWorkerById =
                  state.profile.id !== 'worker-empty'
                    ? mergedWorkers.find((w) => w.id === state.profile.id)
                    : undefined;
                const matchedWorkerByPhone =
                  activePhone.length >= 10
                    ? findBestWorkerByPhone(mergedWorkers, activePhone)
                    : undefined;
                const syncedProfile = matchedWorkerById || matchedWorkerByPhone || state.profile;

                const matchedPosterById =
                  state.posterProfile.id !== 'poster-empty'
                    ? mergedPosters.find((p) => p.id === state.posterProfile.id)
                    : undefined;
                const matchedPosterByPhone =
                  activePhone.length >= 10
                    ? findBestPosterByPhone(mergedPosters, activePhone)
                    : undefined;
                const syncedPosterProfile =
                  matchedPosterById || matchedPosterByPhone || state.posterProfile;

                const restoredWorkerOnboarded =
                  state.isOnboarded ||
                  Boolean(syncedProfile.id !== 'worker-empty' && syncedProfile.name?.trim());
                const restoredPosterOnboarded =
                  state.isPosterOnboarded ||
                  Boolean(
                    syncedPosterProfile.id !== 'poster-empty' &&
                      (syncedPosterProfile.companyName?.trim() || syncedPosterProfile.name?.trim())
                  );

                const syncedSelectedJob = state.selectedJobForDetails
                  ? mergedJobs.find((j) => j.id === state.selectedJobForDetails?.id) || null
                  : null;

                const syncedCheckInJob = state.checkInModalJob
                  ? mergedJobs.find((j) => j.id === state.checkInModalJob?.id) || null
                  : null;

                return {
                  jobs: mergedJobs,
                  workers: mergedWorkers,
                  posters: mergedPosters,
                  referralAccounts: mergedReferrals,
                  disputes: mergedDisputes,
                  dataDeletionRequests: mergedDeletions,
                  chatMessages: recomputeChatMessagesFromJobs(state.chatMessages, mergedJobs),
                  profile: syncedProfile,
                  posterProfile: syncedPosterProfile,
                  isOnboarded: restoredWorkerOnboarded,
                  isPosterOnboarded: restoredPosterOnboarded,
                  isAvailableToday: syncedProfile.isAvailableToday ?? state.isAvailableToday,
                  selectedJobForDetails: syncedSelectedJob,
                  checkInModalJob: syncedCheckInJob,
                  deletedTombstones: tombstones,
                  pendingSyncQueue: remainingQueue,
                  isSyncing: false,
                  lastSyncedAt: remote.syncedAt,
                  syncError: null,
                };
              });
              return true;
            } catch (err) {
              const msg = err instanceof Error ? err.message : String(err);
              console.warn('[CloudSync] syncFromCloud error:', msg);
              set({ isSyncing: false, syncError: msg });
              return false;
            } finally {
              activeSyncPromise = null;
            }
          })();

          return activeSyncPromise;
        },

        logout: () => {
          set({
            isAuthenticated: false,
            hasSelectedLanguage: false,
            hasSelectedRole: false,
            isOnboarded: false,
            isPosterOnboarded: false,
            phone: '',
            pendingAuthPhoto: null,
            profile: DEFAULT_PROFILE,
            posterProfile: DEFAULT_POSTER,
            pendingReferralCode: null,
            selectedJobForDetails: null,
            checkInModalJob: null,
            activeTab: 'home',
            posterTab: 'overview',
            currentPortal: 'worker',
          });
        },
      };
    },
    {
      name: 'lemon_unified_store',
      version: 3,
      storage: createJSONStorage(() => resilientStorage),
      migrate: (persistedState: any) => {
        if (!persistedState || typeof persistedState !== 'object') return persistedState;
        return {
          ...persistedState,
          referralAccounts: persistedState.referralAccounts || [],
          dataDeletionRequests: persistedState.dataDeletionRequests || [],
          pendingSyncQueue: persistedState.pendingSyncQueue || [],
          deletedTombstones: persistedState.deletedTombstones || {},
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
        jobs: state.jobs,
        workers: state.workers,
        notifications: state.notifications,
        speechEnabled: state.speechEnabled,
        chatMessages: state.chatMessages,
        posters: state.posters,
        disputes: state.disputes,
        referralAccounts: state.referralAccounts,
        pendingReferralCode: state.pendingReferralCode,
        dataDeletionRequests: state.dataDeletionRequests,
        pendingSyncQueue: state.pendingSyncQueue,
        deletedTombstones: state.deletedTombstones,
        lastSyncedAt: state.lastSyncedAt,
      }),
    }
  )
);

// Cross-tab instant consistency listener (BroadcastChannel + storage fallback)
if (typeof window !== 'undefined') {
  syncChannel?.addEventListener('message', () => {
    void useAppStore.persist.rehydrate();
  });
  window.addEventListener('storage', (e) => {
    if (e.key === 'lemon_unified_store') {
      void useAppStore.persist.rehydrate();
    }
  });
  window.addEventListener('online', () => {
    void useAppStore.getState().syncFromCloud();
  });
}
