import { StateCreator } from 'zustand';
import { APP_BOOT_ID, AppState, JobsSlice } from '../types';
import { INITIAL_JOBS, INITIAL_NOTIFICATIONS } from '../../data/sampleJobs';
import { Job, JobAssignment, NotificationItem, PendingJobDraft, PosterProfile, WorkerProfile } from '../../types';
import {
  checkJobPaymentStatus,
  fetchCollectionFromCloud,
  initiateJobPaymentSession,
  saveRecordToCloud
} from '../../services/cloudSync';
import { doesJobMatchWorker, generateFiveDigitJobId, hasJobTimeConflict } from '../../utils/jobMatching';
import { formatDateToIso } from '../../utils/dateUtils';

export const createJobsSlice: StateCreator<AppState, [], [], JobsSlice> = (set, get) => ({
  jobs: INITIAL_JOBS,
  pendingJobDraft: null,
  selectedJobForDetails: null,
  notifications: INITIAL_NOTIFICATIONS,
  activeTab: 'home',
  toast: null,
  speechEnabled: true,
  checkInModalJob: null,
  chatMessages: [],
  dismissedRatingJobIds: [],

  setCheckInModalJob: (job) => set({ checkInModalJob: job }),

  sendChatMessage: (message) => {
    const newMessage = {
      ...message,
      chatId: message.chatId || `chat-${message.jobId}`,
      id: `msg-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      timestamp: new Date().toISOString()
    };
    set((state) => ({ chatMessages: [...state.chatMessages, newMessage] }));
  },

  applyForJob: async (jobId: string): Promise<boolean> => {
    const state = get();
    const currentWorker = state.profile;

    let latestRemoteJob: Job | undefined;
    try {
      const remoteJobs = await fetchCollectionFromCloud<Job>('jobs');
      latestRemoteJob = remoteJobs.find((j) => j.id === jobId);
    } catch {
      // Offline fallback to local job state
    }

    const targetJob = latestRemoteJob || get().jobs.find((j) => j.id === jobId);
    if (!targetJob) return false;

    const alreadyApplied = targetJob.assignedWorkers.some(
      (w) => w.workerId === currentWorker.id && ['applied', 'accepted', 'checked_in'].includes(w.status)
    );
    if (alreadyApplied) return true;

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

    if (!doesJobMatchWorker(targetJob, currentWorker)) {
      get().showToast('આ કામ તમારી કેટેગરી/સ્કિલ મુજબ નથી.', 'error');
      return false;
    }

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

    const newAssignment: JobAssignment = {
      workerId: currentWorker.id,
      workerName: currentWorker.name,
      skills: currentWorker.skills,
      phone: currentWorker.phone,
      photoUrl: currentWorker.photoUrl,
      status: 'accepted',
      appliedAt: 'હમણાં જ (Just now)'
    };

    const acceptedCount =
      targetJob.assignedWorkers.filter((w) => ['accepted', 'checked_in'].includes(w.status)).length + 1;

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
          const updatedAssignments = job.assignedWorkers.map((w) =>
            w.workerId === state.profile.id ? { ...w, status: 'accepted' as const } : w
          );
          if (!job.assignedWorkers.some((w) => w.workerId === state.profile.id)) {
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

      const acceptedJob = updatedJobs.find((j) => j.id === jobId);
      if (acceptedJob) saveRecordToCloud('jobs', acceptedJob);
      return {
        jobs: updatedJobs,
        selectedJobForDetails: acceptedJob || null
      };
    });
  },

  declineJob: (jobId: string) => {
    set((state) => ({
      jobs: state.jobs.map((job) => (job.id === jobId ? { ...job, status: 'declined' as const } : job)),
      selectedJobForDetails: null
    }));
  },

  completeJob: (jobId: string) => {
    set((state) => {
      const completedAt = new Date().toISOString();
      const updatedJobs = state.jobs.map((job) =>
        job.id === jobId ? { ...job, status: 'completed' as const, completedAt } : job
      );
      const completed = updatedJobs.find((j) => j.id === jobId);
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
              {
                timestamp: 'આજે સવારે ૦૮:૩૦',
                event: `${state.profile.name} એ સાઇટ પર સેલ્ફી + GPS ચેક-ઇન પૂર્ણ કર્યું`
              }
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

  openJobDetails: (job: Job) => set({ selectedJobForDetails: job }),
  closeJobDetails: () => set({ selectedJobForDetails: null }),

  setPendingJobDraft: (updater) => {
    set((state) => ({
      pendingJobDraft: typeof updater === 'function' ? updater(state.pendingJobDraft) : updater
    }));
  },

  clearPendingJobDraft: () => set({ pendingJobDraft: null }),

  markPaymentCompletedWaitingExit: async () => {
    const draft = get().pendingJobDraft;
    if (!draft) return;

    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const totalWorkers = Math.max(1, draft.workerSlots.reduce((sum, s) => sum + s.count, 0));
    const fee = totalWorkers * 20;

    set((state) => {
      if (!state.pendingJobDraft) return state;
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
          statusMessage:
            'Payment completed? Please exit the app and reopen it. Then click Refresh to verify your payment and unlock Post Job.'
        }
      };
    });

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

    const coldReopened = Boolean(draft.exitGateArmedBootId && draft.exitGateArmedBootId !== APP_BOOT_ID);
    const exited = draft.hasExitedAndReopened || coldReopened;

    if (
      draft.paymentStage === 'awaiting_payment' ||
      !exited ||
      (draft.paymentStage === 'awaiting_exit' && !coldReopened)
    ) {
      const gateMsg =
        'Payment completed? Please exit the app and reopen it. Then click Refresh to verify your payment and unlock Post Job.';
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

  createJob: async (newJobData) => {
    const state = get();
    const draft = state.pendingJobDraft;
    const providedId =
      typeof newJobData.id === 'string' && /^\d{5}$/.test(newJobData.id.trim()) ? newJobData.id.trim() : '';
    const id = providedId || draft?.draftJobId || generateFiveDigitJobId(state.jobs);

    if (state.jobs.some((j) => j.id === id)) {
      return {
        ok: false,
        error: 'This job has already been posted.'
      };
    }

    const wage = newJobData.dailyWage || 1000;
    const count = newJobData.workersRequired || 1;
    const netWorkerPayout = wage * count;
    const platformFee = Math.round(netWorkerPayout * 0.1);
    const totalJobCost = netWorkerPayout + platformFee;
    const platformPostingFee = count * 20;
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
      timeline: [{ timestamp: 'હમણાં જ', event: 'નવી જોબ સફળતાપૂર્વક પોસ્ટ કરવામાં આવી (Admin ચકાસણી બાકી)' }]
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
    const targetDate =
      target.targetDate && target.targetDate > formatDateToIso(new Date()) ? target.targetDate : tomorrowIso;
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
      const updatedJobs = state.jobs.map((j) => (j.id === jobId ? { ...j, status: 'cancelled' as const } : j));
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
            timeline: [...job.timeline, { timestamp: 'હમણાં જ', event: `${worker.name} ને કામ ફાળવવામાં આવ્યું` }]
          };
        }
        return job;
      });
      return { jobs: updatedJobs };
    });
  },

  setActiveTab: (tab) => set({ activeTab: tab }),
  showToast: (message, type = 'success') => set({ toast: { message, type } }),
  hideToast: () => set({ toast: null }),
  markNotificationRead: (id) =>
    set((state) => ({
      notifications: state.notifications.map((n) => (n.id === id ? { ...n, read: true } : n))
    })),
  markAllNotificationsRead: () =>
    set((state) => ({
      notifications: state.notifications.map((n) => ({ ...n, read: true }))
    })),
  toggleSpeechEnabled: () => set((state) => ({ speechEnabled: !state.speechEnabled }))
});
