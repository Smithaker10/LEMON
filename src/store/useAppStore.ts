import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { APP_BOOT_ID, AppState, resilientStorage, stripHeavyBlobs } from './types';
import { createAuthSlice } from './slices/authSlice';
import { createWorkersSlice } from './slices/workersSlice';
import { createPostersSlice } from './slices/postersSlice';
import { createJobsSlice } from './slices/jobsSlice';
import { createDisputesSlice } from './slices/disputesSlice';
import { createReferralsSlice } from './slices/referralsSlice';

export { APP_BOOT_ID };
export type { AppState };

export const useAppStore = create<AppState>()(
  persist(
    (set, get, api) => ({
      ...createAuthSlice(set, get, api),
      ...createWorkersSlice(set, get, api),
      ...createPostersSlice(set, get, api),
      ...createJobsSlice(set, get, api),
      ...createDisputesSlice(set, get, api),
      ...createReferralsSlice(set, get, api)
    }),
    {
      name: 'lemon_unified_store',
      version: 2,
      storage: createJSONStorage(() => resilientStorage),
      migrate: (persistedState: unknown) => {
        if (!persistedState || typeof persistedState !== 'object') return persistedState as AppState;
        const raw = persistedState as Record<string, unknown>;
        return {
          ...raw,
          referralAccounts: Array.isArray(raw.referralAccounts) ? raw.referralAccounts : [],
          dataDeletionRequests: Array.isArray(raw.dataDeletionRequests) ? raw.dataDeletionRequests : [],
          jobPaymentRequests: Array.isArray(raw.jobPaymentRequests) ? raw.jobPaymentRequests : []
        } as unknown as AppState;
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
        jobs: state.jobs.slice(0, 100).map((j) => stripHeavyBlobs(j as unknown as Record<string, unknown>)),
        workers: state.workers.slice(0, 100).map((w) => stripHeavyBlobs(w as unknown as Record<string, unknown>)),
        notifications: state.notifications.slice(0, 50),
        speechEnabled: state.speechEnabled,
        chatMessages: state.chatMessages.slice(0, 100),
        posters: state.posters.slice(0, 100).map((p) => stripHeavyBlobs(p as unknown as Record<string, unknown>)),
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
