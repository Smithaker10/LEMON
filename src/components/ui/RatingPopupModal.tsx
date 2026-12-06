import React, { useState, useMemo, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Star, X, CheckCircle2, Users, Briefcase } from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { Button } from './Button';

export const RatingPopupModal: React.FC = () => {
  const {
    currentPortal,
    isAuthenticated,
    isOnboarded,
    isPosterOnboarded,
    profile,
    posterProfile,
    jobs,
    dismissedRatingJobIds,
    dismissRatingForJob,
    ratePosterForJob,
    rateWorkersForJob,
    showToast
  } = useAppStore();

  // Determine the next pending completed job that needs a rating popup
  const pendingWorkerJob = useMemo(() => {
    if (!isAuthenticated || currentPortal !== 'worker' || !isOnboarded) return null;
    return jobs.find((job) => {
      if (job.status !== 'completed') return false;
      if (dismissedRatingJobIds.includes(job.id)) return false;
      const myAssignment = job.assignedWorkers.find((w) => w.workerId === profile.id);
      if (!myAssignment || myAssignment.status === 'declined') return false;
      if (job.workerRatingsToPoster?.[profile.id]) return false;
      return true;
    }) || null;
  }, [isAuthenticated, currentPortal, isOnboarded, jobs, dismissedRatingJobIds, profile.id]);

  const pendingPosterJob = useMemo(() => {
    if (!isAuthenticated || currentPortal !== 'job_poster' || !isPosterOnboarded) return null;
    return jobs.find((job) => {
      if (job.status !== 'completed') return false;
      if (dismissedRatingJobIds.includes(job.id)) return false;
      const isMine = job.posterId === posterProfile.id || (posterProfile.phone && job.posterPhone === posterProfile.phone);
      if (!isMine) return false;
      const rateableWorkers = job.assignedWorkers.filter((w) => w.status !== 'declined');
      if (rateableWorkers.length === 0) return false;
      const existingRatings = job.posterRatingsToWorkers || {};
      const hasUnrated = rateableWorkers.some((w) => !existingRatings[w.workerId]);
      return hasUnrated;
    }) || null;
  }, [isAuthenticated, currentPortal, isPosterOnboarded, jobs, dismissedRatingJobIds, posterProfile.id, posterProfile.phone]);

  const activeJob = pendingWorkerJob || pendingPosterJob;

  const [posterStar, setPosterStar] = useState<number>(5);
  const [posterComment, setPosterComment] = useState<string>('');
  const [workerStars, setWorkerStars] = useState<Record<string, number>>({});

  useEffect(() => {
    if (!activeJob) return;
    setPosterStar(5);
    setPosterComment('');
    if (pendingPosterJob) {
      const initial: Record<string, number> = {};
      pendingPosterJob.assignedWorkers
        .filter((w) => w.status !== 'declined' && !pendingPosterJob.posterRatingsToWorkers?.[w.workerId])
        .forEach((w) => {
          initial[w.workerId] = 5;
        });
      setWorkerStars(initial);
    }
  }, [activeJob?.id, pendingPosterJob]);

  if (!activeJob) return null;

  const handleClose = () => {
    dismissRatingForJob(activeJob.id);
  };

  const handleWorkerSubmit = () => {
    ratePosterForJob(activeJob.id, posterStar, posterComment);
    showToast('✓ રેટિંગ બદલ આભાર! (Rating submitted)', 'success');
  };

  const handlePosterSubmit = () => {
    const payload: Record<string, { rating: number }> = {};
    for (const [wId, star] of Object.entries(workerStars)) {
      payload[wId] = { rating: star };
    }
    rateWorkersForJob(activeJob.id, payload);
    showToast('✓ બધા શ્રમિકોનું રેટિંગ અપડેટ થઈ ગયું છે!', 'success');
  };

  const rateableWorkers = pendingPosterJob
    ? pendingPosterJob.assignedWorkers.filter(
        (w) => w.status !== 'declined' && !pendingPosterJob.posterRatingsToWorkers?.[w.workerId]
      )
    : [];

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-[95] flex items-center justify-center p-4">
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={handleClose}
          className="fixed inset-0 bg-black/75 backdrop-blur-xs"
        />

        <motion.div
          initial={{ opacity: 0, scale: 0.92, y: 16 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.92, y: 16 }}
          className="relative w-full max-w-md bg-white rounded-3xl shadow-2xl p-6 z-10 border border-gray-100 overflow-hidden"
        >
          {/* Close Button */}
          <button
            type="button"
            onClick={handleClose}
            className="absolute top-4 right-4 p-2 rounded-full text-gray-400 hover:text-gray-700 hover:bg-gray-100 transition-colors"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>

          {pendingWorkerJob ? (
            <div className="space-y-4">
              <div className="flex flex-col items-center text-center pt-1">
                <div className="w-12 h-12 rounded-2xl bg-amber-100 text-amber-600 flex items-center justify-center mb-2">
                  <Briefcase className="w-6 h-6" />
                </div>
                <h3 className="font-heading text-lg font-extrabold text-primary">
                  કામ પૂર્ણ થયું! કોન્ટ્રાક્ટરને રેટિંગ આપો
                </h3>
                <p className="text-xs text-gray-500 mt-0.5">
                  {activeJob.title} • {activeJob.company}
                </p>
              </div>

              <div className="flex justify-center gap-2 py-2">
                {[1, 2, 3, 4, 5].map((star) => (
                  <button
                    key={star}
                    type="button"
                    onClick={() => setPosterStar(star)}
                    className="p-1.5 transition-transform active:scale-90"
                  >
                    <Star
                      className={`w-9 h-9 ${
                        star <= posterStar ? 'fill-amber-400 text-amber-400' : 'text-gray-300'
                      }`}
                    />
                  </button>
                ))}
              </div>

              <textarea
                rows={2}
                value={posterComment}
                onChange={(e) => setPosterComment(e.target.value)}
                placeholder="કામ અને પેમેન્ટ અંગે તમારો અનુભવ લખો (વૈકલ્પિક)..."
                className="w-full p-3 rounded-2xl bg-gray-50 border border-gray-200 text-xs font-medium text-primary outline-none focus:border-primary resize-none"
              />

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={handleClose}
                  className="px-4 py-3 rounded-2xl border border-gray-200 text-xs font-bold text-gray-600 hover:bg-gray-50"
                >
                  બંધ કરો
                </button>
                <Button
                  variant="primary"
                  size="lg"
                  className="flex-1"
                  onClick={handleWorkerSubmit}
                  leftIcon={<CheckCircle2 className="w-4 h-4 text-accent" />}
                >
                  રેટિંગ સબમિટ કરો ({posterStar}★)
                </Button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-col items-center text-center pt-1">
                <div className="w-12 h-12 rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center mb-2">
                  <Users className="w-6 h-6" />
                </div>
                <h3 className="font-heading text-lg font-extrabold text-primary">
                  દિવસ પૂર્ણ! શ્રમિકોને રેટિંગ આપો
                </h3>
                <p className="text-xs text-gray-500 mt-0.5">
                  {activeJob.title} ({rateableWorkers.length} શ્રમિકો)
                </p>
              </div>

              <div className="max-h-64 overflow-y-auto space-y-2.5 pr-1">
                {rateableWorkers.map((worker) => {
                  const selected = workerStars[worker.workerId] ?? 5;
                  return (
                    <div
                      key={worker.workerId}
                      className="p-3 rounded-2xl bg-gray-50 border border-gray-200 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-extrabold text-primary truncate">
                          {worker.workerName}
                        </p>
                        <p className="text-[10px] text-gray-500 truncate">
                          {worker.skills.slice(0, 2).join(', ')}
                        </p>
                      </div>
                      <div className="flex items-center gap-0.5 shrink-0">
                        {[1, 2, 3, 4, 5].map((star) => (
                          <button
                            key={star}
                            type="button"
                            onClick={() =>
                              setWorkerStars((prev) => ({ ...prev, [worker.workerId]: star }))
                            }
                            className="p-0.5"
                          >
                            <Star
                              className={`w-5 h-5 ${
                                star <= selected ? 'fill-amber-400 text-amber-400' : 'text-gray-300'
                              }`}
                            />
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={handleClose}
                  className="px-4 py-3 rounded-2xl border border-gray-200 text-xs font-bold text-gray-600 hover:bg-gray-50"
                >
                  બંધ કરો
                </button>
                <Button
                  variant="primary"
                  size="lg"
                  className="flex-1"
                  onClick={handlePosterSubmit}
                  leftIcon={<CheckCircle2 className="w-4 h-4 text-accent" />}
                >
                  બધા રેટિંગ સેવ કરો
                </Button>
              </div>
            </div>
          )}
        </motion.div>
      </div>
    </AnimatePresence>
  );
};
