import { StateCreator } from 'zustand';
import { AppState, DEFAULT_POSTER, PostersSlice } from '../types';
import { SAMPLE_POSTERS } from '../../data/samplePosters';
import { PosterProfile } from '../../types';
import { deleteRecordFromCloud, saveRecordToCloud } from '../../services/cloudSync';

export const createPostersSlice: StateCreator<AppState, [], [], PostersSlice> = (set, get) => ({
  posters: SAMPLE_POSTERS,
  isPosterOnboarded: false,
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
        companyName:
          type === 'staffing_agency'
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

  completePosterOnboarding: (newPosterProfile: PosterProfile) => {
    const cleanPhone = (newPosterProfile.phone || get().phone || '').replace(/\D/g, '');
    const ensuredId =
      newPosterProfile.id && !['poster-empty', 'poster-01'].includes(newPosterProfile.id)
        ? newPosterProfile.id
        : `PST-${cleanPhone || Date.now()}`;
    const finalPoster: PosterProfile = { ...newPosterProfile, id: ensuredId };
    saveRecordToCloud('posters', finalPoster);
    set((state) => {
      const existingIdx = state.posters.findIndex((p) => p.id === finalPoster.id);
      const updatedPosters =
        existingIdx >= 0
          ? state.posters.map((p, i) => (i === existingIdx ? finalPoster : p))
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

  toggleShortlistWorker: (workerId) => {
    set((state) => ({
      workers: state.workers.map((w) => (w.id === workerId ? { ...w, isShortlisted: !w.isShortlisted } : w))
    }));
  },

  verifyPoster: (posterId: string) => {
    set((state) => {
      const updated = state.posters.map((p) => (p.id === posterId ? { ...p, verified: !p.verified } : p));
      const target = updated.find((p) => p.id === posterId);
      if (target) saveRecordToCloud('posters', target);
      return { posters: updated };
    });
  },

  deletePosterByAdmin: async (posterId: string) => {
    const state = get();
    if (state.currentPortal !== 'admin' || !posterId?.trim()) {
      return false;
    }

    const target = state.posters.find((p) => p.id === posterId);
    set((prev) => ({
      posters: prev.posters.filter((p) => p.id !== posterId),
      posterProfile: prev.posterProfile.id === posterId ? { ...DEFAULT_POSTER } : prev.posterProfile,
      isPosterOnboarded: prev.posterProfile.id === posterId ? false : prev.isPosterOnboarded
    }));

    const deletedInCloud = await deleteRecordFromCloud('posters', posterId);
    if (!deletedInCloud && target) {
      await saveRecordToCloud('posters', { ...target, deleted: true });
    }
    return true;
  }
});
