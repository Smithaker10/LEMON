import { StateCreator } from 'zustand';
import i18n from '../../i18n';
import { AppState, AuthSlice, DEFAULT_POSTER, DEFAULT_PROFILE } from '../types';
import { DataDeletionRequest, Language, PosterProfile, WorkerProfile } from '../../types';
import { clearAdminSessionToken, normalizeCloudPhone, saveRecordToCloud } from '../../services/cloudSync';
import { signOutEmailAuth } from '../../services/otpService';
import { DEFAULT_NAKAS, NakaPoint } from '../../data/nakasCatalog';

export const createAuthSlice: StateCreator<AppState, [], [], AuthSlice> = (set, get) => ({
  currentPortal: 'worker',
  setPortal: (portal) => set({ currentPortal: portal }),
  hasSelectedRole: false,
  completeRoleSelection: () => set({ hasSelectedRole: true }),

  isAuthenticated: false,
  phone: '',
  googleEmail: '',
  firebaseUid: '',
  setGoogleSession: (email, uid) => set({ googleEmail: email, firebaseUid: uid }),
  nakas: DEFAULT_NAKAS,
  addNaka: (nakaInput) => {
    const slug = nakaInput.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '');
    const naka: NakaPoint = {
      ...nakaInput,
      id: `${slug || 'naka'}_${Date.now().toString().slice(-4)}`,
      active: nakaInput.active ?? true,
      createdAt: new Date().toISOString()
    };
    saveRecordToCloud('nakas', naka);
    set((s) => ({ nakas: [...s.nakas, naka] }));
    return naka;
  },
  toggleNakaActive: (nakaId) => {
    set((s) => {
      const next = s.nakas.map((n) => (n.id === nakaId ? { ...n, active: !n.active } : n));
      const updated = next.find((n) => n.id === nakaId);
      if (updated) saveRecordToCloud('nakas', updated);
      return { nakas: next };
    });
  },
  removeNaka: (nakaId) => {
    set((s) => {
      const target = s.nakas.find((n) => n.id === nakaId);
      if (target) saveRecordToCloud('nakas', { ...target, deleted: true });
      return { nakas: s.nakas.filter((n) => n.id !== nakaId) };
    });
  },
  hasSelectedLanguage: false,
  isOnboarded: false,
  language: 'gu',
  dataDeletionRequests: [],

  login: (newPhone: string) => {
    const cleanNew = normalizeCloudPhone(newPhone);
    set((state) => {
      const cleanOld = normalizeCloudPhone(state.phone);
      const isDifferentNumber = cleanNew !== cleanOld;
      const existingWorker = state.workers.find(
        (w) => !w.deleted && normalizeCloudPhone(w.phone) === cleanNew && w.name
      );
      const existingPoster = state.posters.find(
        (p) => !p.deleted && normalizeCloudPhone(p.phone) === cleanNew && p.name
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
              isAuthenticated: false
            }
          : {})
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
    try {
      localStorage.setItem('lemon_language', lang);
    } catch {
      // Ignore storage error
    }
    set({ language: lang });
  },

  completeLanguageSelection: () => {
    set({ hasSelectedLanguage: true });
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
      name:
        state.currentPortal === 'job_poster'
          ? state.posterProfile.name || state.posterProfile.companyName || 'Contractor'
          : state.profile.name || 'Worker',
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
    if ((record as { deleted?: boolean })?.deleted) return;
    const cleanPhone = normalizeCloudPhone(record.phone);
    if (type === 'worker') {
      const workerRec = record as WorkerProfile;
      const partnerPoster = partnerRecord as PosterProfile | undefined;
      const isComplete = Boolean(workerRec.name && workerRec.skills && workerRec.skills.length > 0);
      const isPartnerPosterComplete = Boolean(partnerPoster?.name && partnerPoster?.companyName);
      set((state) => {
        const idx = state.workers.findIndex((w) => w.id === workerRec.id);
        const nextWorkers =
          idx >= 0 ? state.workers.map((w, i) => (i === idx ? workerRec : w)) : [workerRec, ...state.workers];
        const nextPosters = partnerPoster?.id
          ? state.posters.some((p) => p.id === partnerPoster.id)
            ? state.posters.map((p) => (p.id === partnerPoster.id ? partnerPoster : p))
            : [partnerPoster, ...state.posters]
          : state.posters;
        return {
          phone: cleanPhone,
          profile: workerRec,
          workers: nextWorkers,
          ...(partnerPoster
            ? {
                posterProfile: partnerPoster,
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
      const posterRec = record as PosterProfile;
      const partnerWorker = partnerRecord as WorkerProfile | undefined;
      const isComplete = Boolean(posterRec.name && posterRec.companyName);
      const isPartnerWorkerComplete = Boolean(partnerWorker?.name && partnerWorker?.skills?.length > 0);
      set((state) => {
        const idx = state.posters.findIndex((p) => p.id === posterRec.id);
        const nextPosters =
          idx >= 0 ? state.posters.map((p, i) => (i === idx ? posterRec : p)) : [posterRec, ...state.posters];
        const nextWorkers = partnerWorker?.id
          ? state.workers.some((w) => w.id === partnerWorker.id)
            ? state.workers.map((w) => (w.id === partnerWorker.id ? partnerWorker : w))
            : [partnerWorker, ...state.workers]
          : state.workers;
        return {
          phone: cleanPhone,
          posterProfile: posterRec,
          posters: nextPosters,
          ...(partnerWorker
            ? {
                profile: partnerWorker,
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

  logout: () => {
    clearAdminSessionToken();
    void signOutEmailAuth();
    set({
      isAuthenticated: false,
      hasSelectedLanguage: false,
      hasSelectedRole: false,
      isOnboarded: false,
      isPosterOnboarded: false,
      phone: '',
      googleEmail: '',
      firebaseUid: '',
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
});
