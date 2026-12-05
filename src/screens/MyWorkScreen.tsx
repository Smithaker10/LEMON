import React, { useState, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { CalendarCheck, CheckCircle2, Clock, IndianRupee, Star } from 'lucide-react';
import { useAppStore } from '../store/useAppStore';
import { JobCard } from '../components/jobs/JobCard';
import { SpeechButton } from '../components/ui/SpeechButton';
import { formatDateToIso } from '../utils/dateUtils';

export const MyWorkScreen: React.FC = () => {
  const { t } = useTranslation();
  const { jobs, profile, openJobDetails } = useAppStore();

  const [activeSubTab, setActiveSubTab] = useState<'today' | 'upcoming' | 'completed' | 'cancelled'>('today');

  const todayIso = formatDateToIso(new Date());

  const myJobs = useMemo(
    () =>
      jobs.filter((j) =>
        j.assignedWorkers.some((w) => w.workerId === profile.id)
      ),
    [jobs, profile.id]
  );

  const workStats = useMemo(() => {
    const completed = myJobs.filter((j) => j.status === 'completed');
    const active = myJobs.filter((j) => {
      const mine = j.assignedWorkers.find((w) => w.workerId === profile.id);
      return j.status !== 'completed' && j.status !== 'cancelled' && mine?.status !== 'declined';
    });
    const earned = myJobs
      .filter((j) => {
        const mine = j.assignedWorkers.find((w) => w.workerId === profile.id);
        return j.status === 'completed' || mine?.status === 'checked_in';
      })
      .reduce((sum, j) => sum + (j.dailyWage || 0), 0);
    return {
      activeCount: active.length,
      completedCount: Math.max(completed.length, profile.completedJobsCount || 0),
      earned,
    };
  }, [myJobs, profile.id, profile.completedJobsCount]);

  const getJobsByTab = () => {
    const pool = myJobs.length > 0 ? myJobs : jobs;
    switch (activeSubTab) {
      case 'today':
        return pool.filter((j) => {
          const mine = j.assignedWorkers.find((w) => w.workerId === profile.id);
          const isToday = j.targetDate === todayIso || j.date.includes('આજે') || j.date.includes('Today');
          return isToday && j.status !== 'declined' && j.status !== 'cancelled' && mine?.status !== 'declined';
        });
      case 'upcoming':
        return pool.filter((j) => {
          const mine = j.assignedWorkers.find((w) => w.workerId === profile.id);
          const isToday = j.targetDate === todayIso || j.date.includes('આજે') || j.date.includes('Today');
          return !isToday && j.status !== 'declined' && j.status !== 'cancelled' && j.status !== 'completed' && mine?.status !== 'declined';
        });
      case 'completed':
        return pool.filter((j) => j.status === 'completed');
      case 'cancelled':
        return pool.filter((j) => {
          const mine = j.assignedWorkers.find((w) => w.workerId === profile.id);
          return j.status === 'declined' || j.status === 'cancelled' || mine?.status === 'declined';
        });
      default:
        return [];
    }
  };

  const displayedJobs = getJobsByTab();

  return (
    <div className="space-y-4 pb-24">
      {/* Title */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-extrabold text-primary tracking-tight font-heading">
            {t('my_work.title')}
          </h2>
          <p className="text-xs sm:text-sm font-semibold text-secondary">
            તમારું દૈનિક અને પૂર્ણ થયેલ કામ (Work History)
          </p>
        </div>
        <SpeechButton textToSpeak={t('my_work.title')} size="sm" />
      </div>

      {/* Quick Work History Summary */}
      <div className="grid grid-cols-3 gap-2.5">
        <div className="bg-card rounded-2xl p-3 border border-gray-100 shadow-2xs text-center">
          <Clock className="w-4 h-4 text-primary mx-auto mb-1" />
          <span className="font-heading text-xl text-primary block leading-none">{workStats.activeCount}</span>
          <span className="text-[10px] font-bold text-secondary">સક્રિય કામ</span>
        </div>
        <div className="bg-card rounded-2xl p-3 border border-gray-100 shadow-2xs text-center">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 mx-auto mb-1" />
          <span className="font-heading text-xl text-emerald-700 block leading-none">{workStats.completedCount}</span>
          <span className="text-[10px] font-bold text-secondary">પૂર્ણ થયેલ</span>
        </div>
        <div className="bg-card rounded-2xl p-3 border border-gray-100 shadow-2xs text-center">
          <IndianRupee className="w-4 h-4 text-amber-600 mx-auto mb-1" />
          <span className="font-heading text-xl text-primary block leading-none">₹{workStats.earned.toLocaleString('en-IN')}</span>
          <span className="text-[10px] font-bold text-secondary flex items-center justify-center gap-0.5">
            <Star className="w-2.5 h-2.5 fill-amber-500 text-amber-500" /> {(profile.rating || 5.0).toFixed(1)}
          </span>
        </div>
      </div>

      {/* Sub Tabs */}
      <div className="grid grid-cols-4 gap-1.5 p-1 bg-gray-200/70 rounded-2xl">
        {[
          { id: 'today', labelKey: 'my_work.tab_today' },
          { id: 'upcoming', labelKey: 'my_work.tab_upcoming' },
          { id: 'completed', labelKey: 'my_work.tab_completed' },
          { id: 'cancelled', labelKey: 'my_work.tab_cancelled' }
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
              {t(tab.labelKey)}
            </button>
          );
        })}
      </div>

      {/* Content Feed */}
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
            {t('my_work.no_work_in_tab')}
          </h4>
          <p className="text-xs text-secondary mt-1">
            નવું કામ સ્વીકારવા માટે હોમ સ્ક્રીન પર ફાળવેલ કામ જુઓ.
          </p>
        </div>
      )}
    </div>
  );
};
