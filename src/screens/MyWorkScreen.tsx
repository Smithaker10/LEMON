import React, { useState, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { CalendarCheck } from 'lucide-react';
import { useAppStore } from '../store/useAppStore';
import { JobCard } from '../components/jobs/JobCard';
import { SpeechButton } from '../components/ui/SpeechButton';
import { formatDateToIso, matchesJobDate } from '../utils/dateUtils';

export const MyWorkScreen: React.FC = () => {
  const { t } = useTranslation();
  const { jobs, profile, openJobDetails } = useAppStore();

  const [activeSubTab, setActiveSubTab] = useState<'today' | 'completed' | 'upcoming' | 'cancelled'>('today');
  const todayIso = useMemo(() => formatDateToIso(new Date()), []);

  const myJobs = useMemo(() => {
    return jobs.filter((j) =>
      j.assignedWorkers.some((w) => w.workerId === profile.id && w.status !== 'declined')
    );
  }, [jobs, profile.id]);

  const getJobsByTab = () => {
    switch (activeSubTab) {
      case 'today':
        return myJobs.filter(
          (j) =>
            j.status !== 'completed' &&
            j.status !== 'cancelled' &&
            matchesJobDate(j, todayIso)
        );
      case 'completed':
        return myJobs.filter((j) => j.status === 'completed');
      case 'upcoming':
        return myJobs.filter(
          (j) =>
            j.status !== 'completed' &&
            j.status !== 'cancelled' &&
            !matchesJobDate(j, todayIso)
        );
      case 'cancelled':
        return myJobs.filter((j) => j.status === 'declined' || j.status === 'cancelled');
      default:
        return [];
    }
  };

  const displayedJobs = getJobsByTab();

  return (
    <div className="space-y-4 pb-24">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-extrabold text-primary tracking-tight font-heading">
            {t('my_work.title', 'મારું કામ (My Work)')}
          </h2>
          <p className="text-xs sm:text-sm font-semibold text-secondary">
            આજનું લાઇવ કામ અને પૂર્ણ થયેલ કામની વિગત
          </p>
        </div>
        <SpeechButton textToSpeak={t('my_work.title', 'મારું કામ')} size="sm" />
      </div>

      {/* Sub Tabs */}
      <div className="grid grid-cols-4 gap-1.5 p-1 bg-gray-200/70 rounded-2xl">
        {[
          { id: 'today', label: 'આજનું લાઇવ' },
          { id: 'completed', label: 'પૂર્ણ કામ' },
          { id: 'upcoming', label: 'આવનાર' },
          { id: 'cancelled', label: 'રદ' }
        ].map((tab) => {
          const isActive = activeSubTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveSubTab(tab.id as any)}
              className={`py-2 px-1 rounded-xl text-xs font-bold transition-all text-center select-none truncate ${
                isActive
                  ? 'bg-white text-primary shadow-xs'
                  : 'text-secondary-dark hover:text-primary'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {displayedJobs.length > 0 ? (
        <div className="space-y-4">
          {displayedJobs.map((job) => (
            <JobCard key={job.id} job={job} onOpenDetails={openJobDetails} />
          ))}
        </div>
      ) : (
        <div className="p-12 text-center bg-card rounded-4xl border border-dashed border-gray-200 my-6">
          <CalendarCheck className="w-12 h-12 text-gray-300 mx-auto mb-3" />
          <h4 className="text-base font-bold text-gray-700">
            {t('my_work.no_work_in_tab', 'આ વિભાગમાં કોઈ કામ નથી')}
          </h4>
          <p className="text-xs text-secondary mt-1">
            નવું કામ જોવા માટે &quot;કામ (Jobs)&quot; ટેબ જુઓ.
          </p>
        </div>
      )}
    </div>
  );
};
