import React, { useState, useMemo } from 'react';
import {
  Briefcase,
  MapPin,
  Phone,
  AlertOctagon,
  CheckCircle2,
  KeyRound,
  Navigation,
  FileText
} from 'lucide-react';
import { useAppStore } from '../store/useAppStore';
import { Job } from '../types';
import { JobCard } from '../components/jobs/JobCard';
import { DisputeModal } from '../components/jobs/DisputeModal';
import { Button } from '../components/ui/Button';
import { doesJobMatchWorker, getPosterPhoneForJob, hasJobTimeConflict } from '../utils/jobMatching';

export const JobsScreen: React.FC = () => {
  const { jobs, posters, profile, openJobDetails, setCheckInModalJob } = useAppStore();

  const [activeTab, setActiveTab] = useState<'assigned' | 'available'>('assigned');
  const [disputeJob, setDisputeJob] = useState<Job | null>(null);

  // Live assigned jobs for this worker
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

  // Available jobs: only matching skills, open slots, and no time conflict with live jobs
  const availableJobs = useMemo(() => {
    return jobs.filter((job) => {
      if (job.status === 'completed' || job.status === 'cancelled') return false;
      const isMine = job.assignedWorkers.some(
        (w) => w.workerId === profile.id && ['applied', 'accepted', 'checked_in'].includes(w.status)
      );
      if (isMine) return false;

      // If worker has a live job overlapping this job's date/time, hide it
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
            {availableJobs.length}
          </span>
        </button>
      </div>

      {/* TAB 1: Assigned Jobs (Strictly JD, Poster Phone, Location, Raise Dispute, Check In button if not checked in) */}
      {activeTab === 'assigned' && (
        assignedJobs.length > 0 ? (
          <div className="space-y-4">
            {assignedJobs.map((job) => {
              const myAssignment = job.assignedWorkers.find((w) => w.workerId === profile.id);
              const isCheckedIn = myAssignment?.status === 'checked_in';
              const posterPhone = getPosterPhoneForJob(job, posters);
              const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${job.mapCoords.lat},${job.mapCoords.lng}`;

              return (
                <div
                  key={job.id}
                  className="bg-white rounded-3xl p-5 border border-gray-200 shadow-soft space-y-4"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="text-[11px] font-black uppercase text-emerald-700 bg-emerald-100 px-2.5 py-0.5 rounded-full">
                        {isCheckedIn ? '✓ હાજરી નોંધાઈ ગઈ (Checked In)' : 'ફાળવેલ કામ (Assigned)'}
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
                  <div className="bg-gray-50 rounded-2xl p-3.5 border border-gray-100 space-y-1">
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
                  <div className="flex items-start justify-between gap-2 p-3 rounded-2xl bg-gray-50 border border-gray-100 text-xs font-semibold text-gray-700">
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

                  {/* Actions: Check In (hidden once checked in) & Raise Dispute */}
                  <div className="flex flex-col sm:flex-row gap-2 pt-1">
                    {!isCheckedIn && (
                      <Button
                        variant="accent"
                        size="lg"
                        className="flex-1"
                        onClick={() => setCheckInModalJob(job)}
                        leftIcon={<KeyRound className="w-4 h-4" />}
                      >
                        Check In
                      </Button>
                    )}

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
              તમારી કેટેગરી મુજબ નવું કામ પસંદ કરવા &quot;ઉપલબ્ધ કામ&quot; ટેબ જુઓ.
            </p>
          </div>
        )
      )}

      {/* TAB 2: Available Jobs */}
      {activeTab === 'available' && (
        assignedJobs.length > 0 ? (
          <div className="p-8 text-center bg-amber-50 rounded-3xl border border-amber-200 space-y-2">
            <CheckCircle2 className="w-10 h-10 text-emerald-600 mx-auto" />
            <h4 className="text-sm font-extrabold text-primary">
              તમારું લાઇવ કામ ચાલુ છે (Live Job Active)
            </h4>
            <p className="text-xs text-amber-900 font-medium">
              જ્યાં સુધી તમારું ચાલુ કામ પૂર્ણ ન થાય ત્યાં સુધી સમાન સમયનું બીજું કામ દેખાશે નહીં. &quot;ફાળવેલ કામ&quot; ટેબમાં વિગત જુઓ.
            </p>
          </div>
        ) : availableJobs.length > 0 ? (
          <div className="space-y-4">
            {availableJobs.map((job) => (
              <JobCard key={job.id} job={job} onOpenDetails={openJobDetails} />
            ))}
          </div>
        ) : (
          <div className="p-12 text-center bg-card rounded-4xl border border-dashed border-gray-200 my-4">
            <Briefcase className="w-12 h-12 text-gray-300 mx-auto mb-3" />
            <h4 className="text-base font-bold text-gray-700">
              કોઈ ઉપલબ્ધ કામ મળ્યું નથી (None)
            </h4>
            <p className="text-xs text-secondary mt-1">
              તમારી કેટેગરી મુજબ નવું કામ આવતા જ અહીં દેખાશે.
            </p>
          </div>
        )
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
