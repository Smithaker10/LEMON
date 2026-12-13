import { StateCreator } from 'zustand';
import { AppState, hydrateEntitiesWithMedia, mergeById, ReferralsSlice } from '../types';
import { ReferralAccount, ReferralEnrollment, WorkerProfile } from '../../types';
import {
  fetchCollectionFromCloud,
  normalizeCloudPhone,
  saveRecordToCloud,
  syncAllFromCloud,
  syncJobsAndPostersFromCloud
} from '../../services/cloudSync';

const generateUniqueCode = (existingCodes: string[]): string => {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code: string;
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

export const createReferralsSlice: StateCreator<AppState, [], [], ReferralsSlice> = (set, get) => ({
  referralAccounts: [],
  pendingReferralCode: null,
  cloudMedia: [],

  setPendingReferralCode: (code) => set({ pendingReferralCode: code }),

  addCloudMediaItem: (item) =>
    set((state) => ({
      cloudMedia: [item, ...state.cloudMedia.filter((m) => m.id !== item.id)].slice(0, 120)
    })),

  generateMyReferralCode: (ownerName, ownerPhone, ownerRole) => {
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

  creditReferralEnrollment: (code, enrolledPhone, enrolledName, role) => {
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

  uploadReferralUpiScanner: (code, scannerUrl) => {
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

  verifyReferralPayout: (code, status) => {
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

  syncPublicFromCloud: async () => {
    try {
      const currentPortal = get().currentPortal;
      const [remote, remoteWorkers] = await Promise.all([
        syncJobsAndPostersFromCloud(),
        currentPortal === 'job_poster' ? fetchCollectionFromCloud<WorkerProfile>('workers') : Promise.resolve([])
      ]);

      set((state) => {
        const nextCloudMedia = mergeById(state.cloudMedia || [], remote.mediaItems || []);
        const mergedJobs = mergeById(state.jobs, remote.jobs);
        const mergedPosters = mergeById(state.posters, remote.posters);
        const mergedWorkers =
          remoteWorkers.length > 0 ? mergeById(state.workers, remoteWorkers) : state.workers;

        const hydrated = hydrateEntitiesWithMedia(mergedJobs, mergedWorkers, mergedPosters, nextCloudMedia);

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
          nakas: mergeById(state.nakas, remote.nakas || []),
          referralAccounts: mergeById(state.referralAccounts, remote.referralAccounts || []),
          jobPaymentRequests: mergeById(state.jobPaymentRequests, remote.paymentRequests || []),
          jobs: hydrated.jobs.filter((j) => !j.deleted),
          posters: hydrated.posters.filter((p) => !p.deleted),
          workers: hydrated.workers.filter((w) => !w.deleted),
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
        const hydrated = hydrateEntitiesWithMedia(mergedJobs, mergedWorkers, mergedPosters, nextCloudMedia);
        return {
          cloudMedia: nextCloudMedia,
          nakas: mergeById(state.nakas, remote.nakas || []),
          referralAccounts: mergeById(state.referralAccounts, remote.referralAccounts || []),
          jobPaymentRequests: mergeById(state.jobPaymentRequests, remote.paymentRequests || []),
          jobs: hydrated.jobs.filter((j) => !j.deleted),
          workers: hydrated.workers.filter((w) => !w.deleted),
          posters: hydrated.posters.filter((p) => !p.deleted),
          disputes: mergeById(state.disputes, remote.disputes),
          dataDeletionRequests: mergeById(state.dataDeletionRequests, remote.dataDeletionRequests)
        };
      });
    } catch (err) {
      console.warn('[CloudSync] syncFromCloud error:', err);
    }
  }
});
