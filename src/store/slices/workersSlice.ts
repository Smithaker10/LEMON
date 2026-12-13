import { StateCreator } from 'zustand';
import { AppState, DEFAULT_PROFILE, WorkersSlice } from '../types';
import { SAMPLE_WORKERS } from '../../data/sampleWorkers';
import { WorkerProfile } from '../../types';
import { deleteRecordFromCloud, saveRecordToCloud } from '../../services/cloudSync';
import { getWorkerBusySummary } from '../../utils/jobMatching';

export const createWorkersSlice: StateCreator<AppState, [], [], WorkersSlice> = (set, get) => ({
  workers: SAMPLE_WORKERS,
  profile: DEFAULT_PROFILE,
  isAvailableToday: true,

  setWorkUnitType: (type) => set((state) => ({ profile: { ...state.profile, workUnitType: type } })),
  setUnitName: (name) => set((state) => ({ profile: { ...state.profile, unitName: name } })),
  addGroupMember: (member) =>
    set((state) => ({
      profile: { ...state.profile, members: [...state.profile.members, member] }
    })),
  updateGroupMember: (memberId, updates) =>
    set((state) => ({
      profile: {
        ...state.profile,
        members: state.profile.members.map((m) => (m.id === memberId ? { ...m, ...updates } : m))
      }
    })),
  removeGroupMember: (memberId) =>
    set((state) => ({
      profile: { ...state.profile, members: state.profile.members.filter((m) => m.id !== memberId) }
    })),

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
      newProfile.id && newProfile.id !== 'worker-001' ? newProfile.id : `WRK-${cleanPhone || Date.now()}`;
    const profileWithApproval: WorkerProfile = {
      ...newProfile,
      id: ensuredId,
      approvalStatus: newProfile.approvalStatus || 'approved'
    };
    saveRecordToCloud('workers', profileWithApproval);
    set((state) => {
      const existingIdx = state.workers.findIndex((w) => w.id === profileWithApproval.id);
      const updatedWorkers =
        existingIdx >= 0
          ? state.workers.map((w, i) => (i === existingIdx ? profileWithApproval : w))
          : [profileWithApproval, ...state.workers];
      return {
        profile: profileWithApproval,
        workers: updatedWorkers,
        isOnboarded: true,
        activeTab: 'home'
      };
    });
  },

  submitWorkerActivation: (method, screenshotUrl) => {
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
      const existingIdx = state.workers.findIndex((w) => w.id === updatedProfile.id);
      const updatedWorkers =
        existingIdx >= 0
          ? state.workers.map((w, i) => (i === existingIdx ? updatedProfile : w))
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

  approveWorker: (workerId: string) => {
    set((state) => {
      const updatedWorkers = state.workers.map((w) =>
        w.id === workerId ? { ...w, approvalStatus: 'approved' as const } : w
      );
      const target = updatedWorkers.find((w) => w.id === workerId);
      if (target) saveRecordToCloud('workers', target);
      return {
        workers: updatedWorkers,
        profile:
          state.profile.id === workerId
            ? { ...state.profile, approvalStatus: 'approved' as const }
            : state.profile
      };
    });
  },

  deleteWorkerByAdmin: async (workerId: string) => {
    const state = get();
    if (state.currentPortal !== 'admin' || !workerId?.trim()) {
      return false;
    }

    const target = state.workers.find((w) => w.id === workerId);
    set((prev) => ({
      workers: prev.workers.filter((w) => w.id !== workerId),
      profile: prev.profile.id === workerId ? { ...DEFAULT_PROFILE } : prev.profile,
      jobs: prev.jobs.map((job) => {
        if (!job.assignedWorkers?.some((aw) => aw.workerId === workerId)) return job;
        const nextAssigned = job.assignedWorkers.filter((aw) => aw.workerId !== workerId);
        return {
          ...job,
          assignedWorkers: nextAssigned,
          workersAssignedCount: nextAssigned.length
        };
      })
    }));

    const deletedInCloud = await deleteRecordFromCloud('workers', workerId);
    if (!deletedInCloud && target) {
      await saveRecordToCloud('workers', { ...target, deleted: true });
    }
    return true;
  }
});
