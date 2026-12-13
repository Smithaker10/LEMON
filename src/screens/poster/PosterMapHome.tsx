import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AlertCircle, Briefcase, CheckCircle2, Clock, Copy, MapPin, Navigation, Plus, PlusCircle, Sparkles, Users, Calendar, Search, Star, X
} from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { OpenStreetMap } from '../../components/map/OpenStreetMap';
import { BottomSheet, SheetTabs, SnapPoint } from '../../components/ui/BottomSheet';
import { Button } from '../../components/ui/Button';
import { DateSelectorBar } from '../../components/ui/DateSelectorBar';
import { Job, WorkerProfile } from '../../types';
import { NakaPoint } from '../../data/nakasCatalog';
import { usePosterMenu } from '../../components/poster/PosterLayout';
import { formatDateToIso, generateDateStrip, matchesJobDate } from '../../utils/dateUtils';
import { isJobOwnedByPoster } from '../../utils/jobMatching';
import { doesWorkerBelongToNaka, toContractorSafeWorkerView } from '../../utils/workerNaka';
import { normalizeCloudPhone } from '../../services/cloudSync';
import { Dialog } from '../../components/ui/Dialog';

export const PosterMapHome: React.FC = () => {
  const { t } = useTranslation();
  const { openMenu } = usePosterMenu();
  const {
    workers,
    jobs,
    nakas,
    cloudMedia = [],
    posterProfile,
    phone,
    language,
    currentPortal,
    assignWorkerToJob,
    toggleShortlistWorker,
    setPosterTab,
    showToast,
  } = useAppStore();

  const [selectedWorker, setSelectedWorker] = useState<WorkerProfile | null>(null);
  const [selectedJob, setSelectedJob] = useState<Job | null>(null);
  const [selectedNaka, setSelectedNaka] = useState<NakaPoint | null>(null);
  const [nakaSearchQuery, setNakaSearchQuery] = useState('');
  const [previewWorkerPhoto, setPreviewWorkerPhoto] = useState<{ name: string; url: string } | null>(null);
  const [brokenPhotoIds, setBrokenPhotoIds] = useState<Record<string, boolean>>({});
  const [sheetSnap, setSheetSnap] = useState<SnapPoint>('peek');

  const activeNakas = useMemo(
    () => nakas.filter((n) => n.active !== false),
    [nakas]
  );

  const filteredNakas = useMemo(() => {
    const q = nakaSearchQuery.trim().toLowerCase();
    if (!q) return activeNakas;
    return activeNakas.filter(
      (n) =>
        n.name.toLowerCase().includes(q) ||
        (n.nameGu && n.nameGu.toLowerCase().includes(q)) ||
        (n.nameHi && n.nameHi.toLowerCase().includes(q))
    );
  }, [activeNakas, nakaSearchQuery]);

  const nakaWorkers = useMemo(() => {
    if (!selectedNaka) return [];
    return workers
      .filter((w) => doesWorkerBelongToNaka(w, selectedNaka))
      .map((w) => toContractorSafeWorkerView(w, currentPortal));
  }, [workers, selectedNaka, currentPortal]);

  const workerCountByNaka = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const naka of activeNakas) {
      counts[naka.id] = workers.filter((w) => doesWorkerBelongToNaka(w, naka)).length;
    }
    return counts;
  }, [activeNakas, workers]);

  const handleCopyWorkerId = async (workerId: string) => {
    try {
      await navigator.clipboard?.writeText(workerId);
    } catch {
      // Clipboard API may be unavailable on non-HTTPS previews
    }
    showToast(`Worker ID ${workerId} copied`, 'info');
  };

  const nextFourDays = useMemo(() => {
    return generateDateStrip(5, language).slice(1, 5);
  }, [language]);

  const resolveWorkerPhoto = (worker: WorkerProfile): string => {
    if (brokenPhotoIds[worker.id]) return '';
    if (worker.photoUrl) return worker.photoUrl;
    const wPhone = normalizeCloudPhone(worker.phone);
    const match = cloudMedia.find(
      (m) =>
        m.folder === 'worker_photos' &&
        m.dataUrl &&
        ((worker.id && m.ownerId === worker.id) || (wPhone && normalizeCloudPhone(m.ownerPhone) === wPhone))
    );
    return match?.dataUrl || '';
  };
  const [sheetTab, setSheetTab] = useState('jobs'); // default to jobs so poster immediately sees their postings
  const [mapCenter, setMapCenter] = useState<[number, number]>([
    posterProfile.locationCoords.lat,
    posterProfile.locationCoords.lng,
  ]);

  // Date selection state: default to 'today' (ISO string of current day)
  const todayIso = useMemo(() => formatDateToIso(new Date()), []);
  const [selectedDate, setSelectedDate] = useState<string>(todayIso);

  const myJobs = useMemo(
    () => jobs.filter((job) => isJobOwnedByPoster(job, posterProfile, phone)),
    [jobs, posterProfile, phone]
  );

  // Filter jobs by selected date
  const dateFilteredJobs = useMemo(() => {
    return myJobs.filter((job) => matchesJobDate(job, selectedDate));
  }, [myJobs, selectedDate]);

  // Count jobs per date for badges
  const jobCountByDate = useMemo(() => {
    const counts: Record<string, number> = {};
    const strip = generateDateStrip(14, language);
    strip.forEach((d) => {
      counts[d.dateStr] = myJobs.filter((job) => matchesJobDate(job, d.dateStr)).length;
    });
    return counts;
  }, [myJobs, language]);

  const todaysJobs = myJobs.filter((j) => matchesJobDate(j, todayIso));
  const upcomingJobs = myJobs.filter((j) => !matchesJobDate(j, todayIso));
  const pendingPaymentJobs = myJobs.filter((j) => j.paymentStatus === 'pending' || j.paymentStatus === 'pending_verification');
  const totalAssignedWorkers = myJobs.reduce((acc, j) => acc + j.workersAssignedCount, 0);

  const handleSelectWorker = (worker: WorkerProfile) => {
    setSelectedWorker(worker);
    setSelectedJob(null);
    setMapCenter([worker.locationCoords.lat, worker.locationCoords.lng]);
    setSheetSnap('half');
    setSheetTab('workers');
  };

  const handleSelectJob = (job: Job) => {
    setSelectedJob(job);
    setSelectedWorker(null);
    setMapCenter([job.mapCoords.lat, job.mapCoords.lng]);
    setSheetSnap('half');
    setSheetTab('jobs');
  };

  const handleAssign = (workerId: string) => {
    const target = selectedJob || dateFilteredJobs[0] || jobs[0];
    if (!target) return;
    assignWorkerToJob(target.id, workerId);
    showToast(t('map_home_poster.assign_worker'), 'success');
  };

  const handleLocate = () => {
    setSelectedWorker(null);
    setSelectedJob(null);
    setMapCenter([posterProfile.locationCoords.lat, posterProfile.locationCoords.lng]);
  };

  const handleSelectNaka = (naka: NakaPoint) => {
    setSelectedNaka(naka);
    setSelectedWorker(null);
    setSelectedJob(null);
    setMapCenter([naka.lat, naka.lng]);
    setSheetTab('workers');
    setSheetSnap('half');
  };

  const sheetTabs = useMemo(
    () => [
      { id: 'jobs', label: t('map_home_poster.tab_my_jobs'), badge: dateFilteredJobs.length },
      {
        id: 'workers',
        label: selectedNaka ? `${selectedNaka.name}` : 'Nakas',
        badge: selectedNaka ? nakaWorkers.length : activeNakas.length
      },
      { id: 'dashboard', label: t('map_home_poster.tab_dashboard') },
    ],
    [t, dateFilteredJobs.length, selectedNaka, nakaWorkers.length, activeNakas.length]
  );

  return (
    <div className="relative w-full h-[100dvh] overflow-hidden bg-gray-200">
      <div className="absolute inset-0">
        <OpenStreetMap
          center={mapCenter}
          zoom={13}
          workers={[]}
          nakas={filteredNakas}
          jobs={dateFilteredJobs}
          selectedNakaId={selectedNaka?.id}
          selectedJobId={selectedJob?.id}
          onSelectNaka={handleSelectNaka}
          onSelectJob={handleSelectJob}
          fullScreen
        />
      </div>

      {/* Top Header & Hotel-Booking Style Date Selector for Job Poster */}
      <div className="absolute top-0 left-0 right-0 z-20 pt-[max(10px,env(safe-area-inset-top))] px-3 pointer-events-none">
        <div className="max-w-[430px] mx-auto space-y-2">
          {/* Top Brand Bar */}
          <div className="flex items-start justify-between gap-2">
            <button
              type="button"
              onClick={openMenu}
              className="pointer-events-auto bg-white/95 backdrop-blur-md rounded-2xl shadow-soft px-3 py-2 flex items-center gap-2"
            >
              <div className="w-9 h-9 rounded-xl overflow-hidden shadow-2xs shrink-0">
                <img src="./logo.jpg" alt="Digital Labour Naka" className="w-full h-full object-cover" />
              </div>
              <div className="text-left">
                <p className="font-heading text-lg leading-none text-primary">Digital Labour Naka</p>
                <p className="text-[10px] font-bold text-secondary truncate max-w-[140px]">
                  {posterProfile.companyName || 'Job Poster'}
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setPosterTab('create_job')}
              className="pointer-events-auto flex items-center gap-1.5 px-3.5 py-2.5 rounded-2xl bg-primary text-white text-xs font-black shadow-soft hover:bg-primary/90 transition-transform active:scale-95"
            >
              <Plus className="w-4 h-4 text-accent" />
              {t('map_home_poster.create_job_fab')}
            </button>
          </div>

          {/* Hotel-Style Date Selector Strip */}
          <div className="pointer-events-auto bg-white/95 backdrop-blur-md rounded-2xl shadow-soft p-1.5 border border-white/60">
            <DateSelectorBar
              selectedDate={selectedDate}
              onSelectDate={setSelectedDate}
              showAllOption={true}
              jobCountByDate={jobCountByDate}
              compact={true}
            />
          </div>

          {/* Naka Search Bar */}
          <div className="pointer-events-auto bg-white/95 backdrop-blur-md rounded-2xl shadow-soft px-3 py-2 flex items-center gap-2 border border-white/60">
            <Search className="w-4 h-4 text-gray-400 shrink-0" />
            <input
              type="text"
              value={nakaSearchQuery}
              onChange={(e) => {
                setNakaSearchQuery(e.target.value);
                if (e.target.value.trim()) {
                  setSheetTab('workers');
                  setSheetSnap('half');
                }
              }}
              placeholder="નાકું શોધો (Search Naka: Paldi, Gurukul, Sarkhej...)"
              className="w-full bg-transparent text-xs font-bold text-primary outline-none placeholder:text-gray-400"
            />
            {nakaSearchQuery && (
              <button
                type="button"
                onClick={() => setNakaSearchQuery('')}
                className="text-gray-400 hover:text-primary"
                aria-label="Clear Naka search"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      </div>

      <button
        type="button"
        onClick={handleLocate}
        className="absolute right-3 z-20 p-3 rounded-full bg-white shadow-soft-lg"
        style={{ bottom: 186 }}
        aria-label="Locate me"
      >
        <Navigation className="w-5 h-5 text-primary" />
      </button>

      <BottomSheet
        snap={sheetSnap}
        onSnapChange={setSheetSnap}
        peekHeight={172}
        peekContent={
          <div
            onClick={() => setSheetSnap((s) => (s === 'peek' ? 'half' : 'peek'))}
            className="flex items-center justify-between cursor-pointer"
          >
            <div>
              <p className="text-sm font-black text-primary">
                {t('map_home_poster.active_jobs', { count: dateFilteredJobs.length })}
              </p>
              <p className="text-[11px] font-semibold text-secondary">
                {selectedNaka
                  ? `📍 ${selectedNaka.name}: ${nakaWorkers.length} Workers`
                  : `${activeNakas.length} Nakas on Map — Tap a Naka`}
              </p>
            </div>
            <span className="text-[10px] font-bold text-gray-400 flex items-center gap-1">
              <Sparkles className="w-3 h-3 text-accent" />
              {t('map_home.swipe_up')}
            </span>
          </div>
        }
      >
        <SheetTabs tabs={sheetTabs} activeTab={sheetTab} onTabChange={setSheetTab} />

        {sheetTab === 'jobs' && (
          <div className="space-y-2">
            {dateFilteredJobs.length === 0 ? (
              <div className="py-8 text-center space-y-3">
                <Calendar className="w-8 h-8 text-gray-300 mx-auto" />
                <p className="text-sm font-bold text-primary">આ તારીખે કોઈ જોબ પોસ્ટ કરેલ નથી</p>
                <p className="text-xs text-gray-400">
                  આ તારીખ માટે નવી જોબ બનાવો અથવા ઉપરથી બીજી તારીખ પસંદ કરો.
                </p>
                <Button size="md" onClick={() => setPosterTab('create_job')} leftIcon={<PlusCircle className="w-4 h-4 text-accent" />}>
                  {t('map_home_poster.create_job_fab')}
                </Button>
              </div>
            ) : (
              dateFilteredJobs.map((job) => (
                <button
                  key={job.id}
                  type="button"
                  onClick={() => handleSelectJob(job)}
                  className={`w-full text-left p-3.5 rounded-2xl border-2 transition-all ${
                    selectedJob?.id === job.id ? 'bg-amber-50 border-primary shadow-soft' : 'bg-white border-gray-100 hover:border-gray-200'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="text-sm font-bold text-primary truncate">{job.title}</p>
                        <span className={`text-[9px] font-bold px-2 py-0.5 rounded-full ${
                          job.paymentStatus === 'paid' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
                        }`}>
                          {job.paymentStatus === 'paid' ? 'Paid' : 'Verification Pending'}
                        </span>
                      </div>
                      <p className="text-[11px] font-semibold text-secondary flex items-center gap-1 mt-0.5">
                        <MapPin className="w-3 h-3 shrink-0" />
                        <span className="truncate">{job.location}</span>
                      </p>
                      <div className="flex items-center gap-3 mt-1.5 flex-wrap">
                        <span className="text-[11px] font-bold text-primary bg-primary/10 px-2 py-0.5 rounded-lg">
                          {job.workersAssignedCount}/{job.workersRequired} {t('poster_nav.workers')}
                        </span>
                        <span className="text-[10px] text-gray-500 font-semibold flex items-center gap-1">
                          <Clock className="w-3 h-3 text-primary" />
                          {job.date}
                        </span>
                      </div>
                    </div>
                    <p className="font-heading text-lg text-primary shrink-0">₹{job.dailyWage}</p>
                  </div>
                </button>
              ))
            )}
          </div>
        )}

        {sheetTab === 'workers' && (
          <div className="space-y-3">
            {/* Naka Selector Chips */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              {filteredNakas.map((naka) => (
                <button
                  key={naka.id}
                  type="button"
                  onClick={() => handleSelectNaka(naka)}
                  className={`px-3 py-1.5 rounded-full text-xs font-extrabold whitespace-nowrap border transition-all ${
                    selectedNaka?.id === naka.id
                      ? 'bg-primary text-accent border-primary'
                      : 'bg-white text-primary border-gray-200 hover:border-primary'
                  }`}
                >
                  📍 {naka.name} ({workerCountByNaka[naka.id] || 0})
                </button>
              ))}
            </div>

            {selectedWorker && (() => {
              const selectedPhoto = resolveWorkerPhoto(selectedWorker);
              const availSet = new Set(selectedWorker.availableDates || []);
              return (
              <div className="rounded-3xl border border-gray-200 bg-gray-50 p-4 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div
                      onClick={() =>
                        selectedPhoto &&
                        setPreviewWorkerPhoto({ name: selectedWorker.id, url: selectedPhoto })
                      }
                      className={`w-14 h-14 rounded-2xl bg-primary text-white font-heading text-lg font-bold flex items-center justify-center overflow-hidden shrink-0 ${
                        selectedPhoto ? 'cursor-pointer ring-2 ring-accent/70' : ''
                      }`}
                    >
                      {selectedPhoto ? (
                        <img
                          src={selectedPhoto}
                          alt={selectedWorker.id}
                          onError={() =>
                            setBrokenPhotoIds((prev) => ({ ...prev, [selectedWorker.id]: true }))
                          }
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        selectedWorker.name.substring(0, 2)
                      )}
                    </div>
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="font-heading text-base font-bold text-primary">
                          ID: {selectedWorker.id}
                        </p>
                        <button
                          type="button"
                          onClick={() => handleCopyWorkerId(selectedWorker.id)}
                          className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-lg bg-amber-100 text-amber-900 border border-amber-300"
                          title="Copy Worker ID"
                        >
                          <Copy className="w-3 h-3" />
                          Copy ID
                        </button>
                      </div>
                      <p className="text-xs font-bold text-gray-800 mt-0.5">
                        {selectedWorker.name}
                      </p>
                      <p className="text-xs font-semibold text-secondary capitalize">
                        📍 {selectedWorker.naka || selectedNaka?.name || selectedWorker.city} • {selectedWorker.workerType || 'worker'} • {selectedWorker.skills.join(', ')}
                      </p>
                      <p className="text-xs font-bold text-emerald-700 mt-0.5 flex items-center gap-1">
                        <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-500" />
                        <span>
                          {selectedWorker.rating} ({selectedWorker.ratingCount || 1}) •{' '}
                          {selectedWorker.completedJobsCount} Jobs Completed
                        </span>
                      </p>
                    </div>
                  </div>
                  <p className="font-heading text-lg font-bold text-primary">₹{selectedWorker.dailyWage}</p>
                </div>

                {/* 4-Day Availability Calendar Strip */}
                <div className="bg-white rounded-2xl p-2.5 border border-gray-100">
                  <p className="text-[10px] font-black uppercase text-gray-500 mb-1.5">
                    Next 4 Days Availability
                  </p>
                  <div className="grid grid-cols-4 gap-1.5">
                    {nextFourDays.map((d) => {
                      const isAvail = availSet.has(d.dateStr);
                      return (
                        <div
                          key={d.dateStr}
                          className={`py-1.5 px-1 rounded-xl text-center text-[10px] font-extrabold border ${
                            isAvail
                              ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                              : 'bg-red-50 border-red-200 text-red-700'
                          }`}
                        >
                          <div>{d.dayOfWeek}</div>
                          <div>{d.dayNumber}</div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 pt-1">
                  <Button
                    variant="outline"
                    size="md"
                    onClick={() => toggleShortlistWorker(selectedWorker.id)}
                  >
                    {selectedWorker.isShortlisted
                      ? t('map_home_poster.shortlisted_worker')
                      : t('map_home_poster.shortlist_worker')}
                  </Button>
                  <Button
                    variant="primary"
                    size="md"
                    onClick={() => handleAssign(selectedWorker.id)}
                    leftIcon={<Plus className="w-4 h-4 text-accent" />}
                  >
                    {t('map_home_poster.assign_worker')}
                  </Button>
                </div>
              </div>
              );
            })()}

            {!selectedNaka ? (
              <div className="py-4 text-center space-y-3 bg-gray-50 rounded-2xl p-4">
                <MapPin className="w-7 h-7 text-amber-500 mx-auto" />
                <div>
                  <p className="text-sm font-bold text-primary">
                    નકશા પર કોઈપણ નાકું પસંદ કરો (Select a Naka)
                  </p>
                  <p className="text-xs text-secondary mt-0.5">
                    તમે પસંદ કરેલા નાકાના રજિસ્ટર્ડ કામદારોની યાદી ID દ્વારા અહીં દેખાશે.
                  </p>
                </div>
                {filteredNakas.length > 0 && (
                  <div className="grid grid-cols-2 gap-2 text-left pt-1">
                    {filteredNakas.map((naka) => (
                      <button
                        key={naka.id}
                        type="button"
                        onClick={() => handleSelectNaka(naka)}
                        className="p-2.5 rounded-xl bg-white border border-gray-200 hover:border-primary flex items-center justify-between"
                      >
                        <span className="text-xs font-extrabold text-primary truncate">📍 {naka.name}</span>
                        <span className="text-[11px] font-black px-2 py-0.5 rounded-full bg-amber-100 text-amber-900">
                          {workerCountByNaka[naka.id] || 0}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ) : nakaWorkers.length === 0 ? (
              <p className="py-8 text-center text-sm font-semibold text-gray-400">
                આ નાકા ({selectedNaka.name}) પર હજુ કોઈ કામદાર રજિસ્ટર નથી.
              </p>
            ) : (
              nakaWorkers.map((worker) => {
                const photo = resolveWorkerPhoto(worker);
                return (
                <button
                  key={worker.id}
                  type="button"
                  onClick={() => handleSelectWorker(worker)}
                  className={`w-full text-left p-3.5 rounded-2xl border-2 flex items-center justify-between ${
                    selectedWorker?.id === worker.id
                      ? 'bg-amber-50 border-primary'
                      : 'bg-white border-gray-100'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      onClick={(e) => {
                        if (photo) {
                          e.stopPropagation();
                          setPreviewWorkerPhoto({ name: worker.id, url: photo });
                        }
                      }}
                      className="w-11 h-11 rounded-xl bg-accent/30 font-heading font-bold flex items-center justify-center text-sm shrink-0 overflow-hidden border border-accent/40"
                    >
                      {photo ? (
                        <img
                          src={photo}
                          alt={worker.id}
                          onError={() =>
                            setBrokenPhotoIds((prev) => ({ ...prev, [worker.id]: true }))
                          }
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        worker.name.substring(0, 2)
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-extrabold text-primary truncate">
                        ID: {worker.id}
                      </p>
                      <p className="text-[11px] text-secondary capitalize truncate">
                        {worker.skills[0]?.replace('_', ' ') || 'Worker'} • ★ {worker.rating}
                      </p>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-xs font-bold">₹{worker.dailyWage}</p>
                    <p className="text-[10px] font-semibold text-emerald-700">
                      {worker.completedJobsCount} Jobs
                    </p>
                  </div>
                </button>
                );
              })
            )}
          </div>
        )}

        {sheetTab === 'dashboard' && (
          <div className="space-y-4">
            <p className="text-xs font-black uppercase tracking-wide text-secondary">
              {t('map_home_poster.quick_stats')}
            </p>
            <div className="grid grid-cols-2 gap-2">
              <Stat icon={<Briefcase className="w-4 h-4" />} label={t('poster_overview.stat_todays_jobs')} value={todaysJobs.length} />
              <Stat icon={<Users className="w-4 h-4" />} label={t('poster_overview.stat_workers_assigned')} value={totalAssignedWorkers} />
              <Stat icon={<Clock className="w-4 h-4" />} label={t('poster_overview.stat_pending_confirmations')} value={1} />
              <Stat icon={<AlertCircle className="w-4 h-4 text-lemonRed" />} label={t('poster_overview.stat_payment_pending')} value={pendingPaymentJobs.length} />
              <Stat icon={<CheckCircle2 className="w-4 h-4 text-emerald-700" />} label={t('poster_overview.stat_attendance_rate')} value="97%" />
              <Stat icon={<Briefcase className="w-4 h-4" />} label={t('poster_overview.stat_upcoming_jobs')} value={upcomingJobs.length} />
            </div>

            <p className="text-xs font-black uppercase tracking-wide text-secondary">
              {t('map_home_poster.quick_actions')}
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setPosterTab('create_job')}
                className="p-4 rounded-2xl bg-primary text-white text-left text-xs font-bold h-24 flex flex-col justify-between"
              >
                <PlusCircle className="w-5 h-5 text-accent" />
                {t('poster_overview.btn_create_job')}
              </button>
              <button
                type="button"
                onClick={() => setPosterTab('workers')}
                className="p-4 rounded-2xl bg-white border border-gray-100 text-left text-xs font-bold h-24 flex flex-col justify-between shadow-soft"
              >
                <Users className="w-5 h-5 text-primary" />
                {t('poster_overview.btn_browse_workers')}
              </button>
            </div>
          </div>
        )}
      </BottomSheet>

      <Dialog
        isOpen={Boolean(previewWorkerPhoto)}
        onClose={() => setPreviewWorkerPhoto(null)}
        title={previewWorkerPhoto?.name || 'Worker Photo'}
        confirmText="બંધ કરો (Close)"
        onConfirm={() => setPreviewWorkerPhoto(null)}
      >
        {previewWorkerPhoto && (
          <div className="rounded-2xl overflow-hidden bg-black flex items-center justify-center p-2">
            <img
              src={previewWorkerPhoto.url}
              alt={previewWorkerPhoto.name}
              className="max-h-[55vh] max-w-full object-contain rounded-xl"
            />
          </div>
        )}
      </Dialog>
    </div>
  );
};

const Stat: React.FC<{ icon: React.ReactNode; label: string; value: string | number }> = ({
  icon,
  label,
  value,
}) => (
  <div className="p-3 rounded-2xl bg-white border border-gray-100 flex items-center gap-3">
    <div className="w-8 h-8 rounded-xl bg-gray-50 flex items-center justify-center text-primary">
      {icon}
    </div>
    <div>
      <p className="font-heading text-lg font-bold text-primary leading-none">{value}</p>
      <p className="text-[10px] text-secondary font-semibold mt-0.5">{label}</p>
    </div>
  </div>
);
