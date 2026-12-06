import React, { useState, useMemo } from 'react';
import {
  Briefcase,
  MapPin,
  Phone,
  AlertOctagon,
  KeyRound,
  Navigation,
  FileText,
  Check,
  Calendar
} from 'lucide-react';
import { useAppStore } from '../store/useAppStore';
import { Job } from '../types';
import { JobCard } from '../components/jobs/JobCard';
import { DisputeModal } from '../components/jobs/DisputeModal';
import { Button } from '../components/ui/Button';
import { DateSelectorBar } from '../components/ui/DateSelectorBar';
import { formatDateToIso, generateDateStrip, matchesJobDate } from '../utils/dateUtils';
import { doesJobMatchWorker, getPosterPhoneForJob, hasJobTimeConflict } from '../utils/jobMatching';

export const JobsScreen: React.FC = () => {
  const { jobs, posters, profile, language, openJobDetails, setCheckInModalJob, acceptJob, showToast } = useAppStore();

  const [activeTab, setActiveTab] = useState<'assigned' | 'available'>('assigned');
  const [disputeJob, setDisputeJob] = useState<Job | null>(null);
  const todayIso = useMemo(() => formatDateToIso(new Date()), []);
  const [selectedAvailDate, setSelectedAvailDate] = useState<string>(todayIso);

  // Live assigned / pending-accept jobs for this worker
  const assignedJobs = useMemo(() => {
    return jobs.filter(
      (j) =>
        j.status !== 'completed' &&
        j.status !== 'cancelled' &&
        j.assignedWorkers.some(
          (w) => w.workerId === profile.id && ['applied', 'accepted', 'checked_in'].includes(w.status)
        )
    );
  }, [jobs, profile.id]);

  // All eligible open jobs (matching skill, open slots, no time conflict on that specific date)
  const allEligibleAvailableJobs = useMemo(() => {
    return jobs.filter((job) => {
      if (job.status === 'completed' || job.status === 'cancelled') return false;
      const isMine = job.assignedWorkers.some(
        (w) => w.workerId === profile.id && ['applied', 'accepted', 'checked_in'].includes(w.status)
      );
      if (isMine) return false;

      // Per-date/time conflict lock only (tomorrow job does NOT block today, today does NOT block tomorrow)
      if (assignedJobs.some((active) => hasJobTimeConflict(active, job))) {
        return false;
      }

      const filledCount = job.assignedWorkers.filter((w) =>
        ['applied', 'accepted', 'checked_in'].includes(w.status)
      ).length;
      if (filledCount >= (job.workersRequired || 1)) return false;

      return doesJobMatchWorker(job, profile);
    });
  }, [jobs, assignedJobs, profile]);

  const availableJobs = useMemo(() => {
    return allEligibleAvailableJobs.filter((job) => matchesJobDate(job, selectedAvailDate));
  }, [allEligibleAvailableJobs, selectedAvailDate]);

  const availCountByDate = useMemo(() => {
    const counts: Record<string, number> = {};
    const strip = generateDateStrip(14, language);
    strip.forEach((d) => {
      counts[d.dateStr] = allEligibleAvailableJobs.filter((job) => matchesJobDate(job, d.dateStr)).length;
    });
    return counts;
  }, [allEligibleAvailableJobs, language]);

  return (
    <div className="space-y-4 pb-24">
      <div>
        <h2 className="text-2xl font-extrabold text-primary tracking-tight font-heading">
          મારા કામ (Jobs)
        </h2>
        <p className="text-xs sm:text-sm font-semibold text-secondary">
          ફાળવેલ કામ અને ઉપલબ્ધ કામની વિગત
        </p>
      </div>

      {/* Two Tabs Only: Assigned Jobs & Available Jobs */}
      <div className="grid grid-cols-2 gap-2 bg-gray-100 p-1 rounded-2xl">
        <button
          type="button"
          onClick={() => setActiveTab('assigned')}
          className={`py-2.5 px-3 rounded-xl text-xs sm:text-sm font-extrabold transition-all flex items-center justify-center gap-1.5 ${
            activeTab === 'assigned'
              ? 'bg-primary text-white shadow-sm'
              : 'text-gray-600 hover:text-primary'
          }`}
        >
          <span>ફાળવેલ કામ (Assigned)</span>
          <span className={`px-1.5 py-0.5 rounded-full text-[10px] ${
            activeTab === 'assigned' ? 'bg-accent text-primary' : 'bg-white text-gray-700'
          }`}>
            {assignedJobs.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('available')}
          className={`py-2.5 px-3 rounded-xl text-xs sm:text-sm font-extrabold transition-all flex items-center justify-center gap-1.5 ${
            activeTab === 'available'
              ? 'bg-primary text-white shadow-sm'
              : 'text-gray-600 hover:text-primary'
          }`}
        >
          <span>ઉપલબ્ધ કામ (Available)</span>
          <span className={`px-1.5 py-0.5 rounded-full text-[10px] ${
            activeTab === 'available' ? 'bg-accent text-primary' : 'bg-white text-gray-700'
          }`}>
            {allEligibleAvailableJobs.length}
          </span>
        </button>
      </div>

      {/* TAB 1: Assigned Jobs */}
      {activeTab === 'assigned' && (
        assignedJobs.length > 0 ? (
          <div className="space-y-4">
            {assignedJobs.map((job) => {
              const myAssignment = job.assignedWorkers.find((w) => w.workerId === profile.id);
              const isPendingAccept = myAssignment?.status === 'applied';
              const isCheckedIn = myAssignment?.status === 'checked_in';
              const isLiveToday = !isPendingAccept && matchesJobDate(job, todayIso);
              const posterPhone = getPosterPhoneForJob(job, posters);
              const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${job.mapCoords.lat},${job.mapCoords.lng}`;

              return (
                <div
                  key={job.id}
                  className={`rounded-3xl p-5 border-2 shadow-soft space-y-4 ${
                    isPendingAccept
                      ? 'bg-white border-gray-300'
                      : isLiveToday
                      ? 'bg-emerald-50 border-emerald-500'
                      : 'bg-amber-50 border-amber-400'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className={`text-[11px] font-black uppercase px-2.5 py-0.5 rounded-full ${
                        isPendingAccept
                          ? 'bg-gray-100 text-gray-800'
                          : isCheckedIn
                          ? 'bg-emerald-600 text-white'
                          : isLiveToday
                          ? 'bg-emerald-200 text-emerald-900'
                          : 'bg-amber-200 text-amber-900'
                      }`}>
                        {isPendingAccept
                          ? 'સ્વીકારવાનું બાકી (Pending Accept)'
                          : isCheckedIn
                          ? '✓ હાજરી નોંધાઈ ગઈ (Checked In)'
                          : isLiveToday
                          ? 'લાઇવ કામ (Live Today)'
                          : 'આવનાર કામ (Upcoming)'}
                      </span>
                      <h3 className="text-lg font-extrabold text-primary mt-1.5">
                        {job.title}
                      </h3>
                      <p className="text-xs font-bold text-secondary">
                        {job.company} • {job.date} • {job.time}
                      </p>
                    </div>
                  </div>

                  {/* Job Description (JD) */}
                  <div className="bg-white/90 rounded-2xl p-3.5 border border-gray-100 space-y-1">
                    <div className="flex items-center gap-1.5 text-xs font-extrabold text-primary">
                      <FileText className="w-3.5 h-3.5" />
                      <span>કામની વિગત (Job Description)</span>
                    </div>
                    <p className="text-xs sm:text-sm text-gray-700 font-medium leading-relaxed">
                      {job.description}
                    </p>
                  </div>

                  {/* Poster Phone Number */}
                  {posterPhone && (
                    <a
                      href={`tel:${posterPhone}`}
                      className="flex items-center justify-between p-3 rounded-2xl bg-blue-50 border border-blue-200 text-blue-900 font-bold text-xs sm:text-sm"
                    >
                      <span className="flex items-center gap-2">
                        <Phone className="w-4 h-4 text-blue-700" />
                        <span>કોન્ટ્રાક્ટર ફોન: {posterPhone}</span>
                      </span>
                      <span className="text-[11px] underline">Call</span>
                    </a>
                  )}

                  {/* Location */}
                  <div className="flex items-start justify-between gap-2 p-3 rounded-2xl bg-white/90 border border-gray-100 text-xs font-semibold text-gray-700">
                    <div className="flex items-start gap-2">
                      <MapPin className="w-4 h-4 text-lemonRed shrink-0 mt-0.5" />
                      <span>{job.location}</span>
                    </div>
                    <a
                      href={mapsUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="shrink-0 flex items-center gap-1 text-primary font-bold underline"
                    >
                      <Navigation className="w-3.5 h-3.5" />
                      <span>Map</span>
                    </a>
                  </div>

                  {/* Actions */}
                  <div className="flex flex-col sm:flex-row gap-2 pt-1">
                    {isPendingAccept ? (
                      <Button
                        variant="primary"
                        size="lg"
                        className="flex-1"
                        onClick={() => {
                          acceptJob(job.id);
                          showToast('✓ કામ સ્વીકારી લીધું!', 'success');
                        }}
                        leftIcon={<Check className="w-4 h-4 text-accent" />}
                      >
                        કામ સ્વીકારો (Accept Job)
                      </Button>
                    ) : !isCheckedIn ? (
                      <Button
                        variant="accent"
                        size="lg"
                        className="flex-1"
                        onClick={() => setCheckInModalJob(job)}
                        leftIcon={<KeyRound className="w-4 h-4" />}
                      >
                        Check In
                      </Button>
                    ) : null}

                    <Button
                      variant="danger"
                      size="lg"
                      className="flex-1"
                      onClick={() => setDisputeJob(job)}
                      leftIcon={<AlertOctagon className="w-4 h-4" />}
                    >
                      Raise Dispute (ફરિયાદ)
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="p-12 text-center bg-card rounded-4xl border border-dashed border-gray-200 my-4">
            <Briefcase className="w-12 h-12 text-gray-300 mx-auto mb-3" />
            <h4 className="text-base font-bold text-gray-700">
              કોઈ ફાળવેલ કામ નથી (None)
            </h4>
            <p className="text-xs text-secondary mt-1">
              નવું કામ શોધવા &quot;ઉપલબ્ધ કામ (Available)&quot; ટેબમાં તારીખ પસંદ કરો.
            </p>
          </div>
        )
      )}

      {/* TAB 2: Available Jobs with Calendar */}
      {activeTab === 'available' && (
        <div className="space-y-3">
          <div className="bg-white rounded-2xl p-2 border border-gray-200 shadow-2xs">
            <div className="flex items-center gap-1.5 px-2 pb-1 text-[11px] font-black uppercase text-secondary">
              <Calendar className="w-3.5 h-3.5 text-primary" />
              <span>તારીખ મુજબ કામ જુઓ (Calendar)</span>
            </div>
            <DateSelectorBar
              selectedDate={selectedAvailDate}
              onSelectDate={setSelectedAvailDate}
              showAllOption={true}
              jobCountByDate={availCountByDate}
              compact={true}
            />
          </div>

          {availableJobs.length > 0 ? (
            <div className="space-y-4">
              {availableJobs.map((job) => (
                <JobCard key={job.id} job={job} onOpenDetails={openJobDetails} />
              ))}
            </div>
          ) : (
            <div className="p-12 text-center bg-card rounded-4xl border border-dashed border-gray-200 my-4">
              <Briefcase className="w-12 h-12 text-gray-300 mx-auto mb-3" />
              <h4 className="text-base font-bold text-gray-700">
                આ તારીખે કોઈ ઉપલબ્ધ કામ નથી (None)
              </h4>
              <p className="text-xs text-secondary mt-1">
                આવતીકાલ અથવા અન્ય તારીખ પસંદ કરીને કામ જુઓ.
              </p>
            </div>
          )}
        </div>
      )}

      {/* Dispute Modal */}
      <DisputeModal
        job={disputeJob}
        isOpen={Boolean(disputeJob)}
        onClose={() => setDisputeJob(null)}
      />
    </div>
  );
};
