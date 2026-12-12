import React, { useState, useMemo, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ArrowLeft, ArrowRight, Check,
  Users, User, Home, Heart, Combine,
  Car, Footprints, Mic, FileText,
  Copy, CheckCircle2, Plus, Trash2,
  IndianRupee, Calendar, ShieldCheck, ExternalLink
} from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { Button } from '../../components/ui/Button';
import { DateSelectorBar } from '../../components/ui/DateSelectorBar';
import { LocationPicker } from '../../components/ui/LocationPicker';
import { RequestedUnitType, WorkerRoleSlot, PendingJobDraft } from '../../types';
import { VoiceRecorder } from '../../components/ui/VoiceRecorder';
import { uploadMediaToS3 } from '../../utils/s3Upload';
import { generateFiveDigitJobId, isJobOwnedByPoster } from '../../utils/jobMatching';
import { formatDateToIso } from '../../utils/dateUtils';
import { calculateUniqueUpiAmount, buildUpiPaymentUri } from '../../utils/upiChecksum';
import { QRCodeSVG } from 'qrcode.react';

const UNIT_TYPES: { id: RequestedUnitType; icon: any; label: string }[] = [
  { id: 'individual', icon: User, label: 'Individuals Only' },
  { id: 'group', icon: Users, label: 'Groups' },
  { id: 'family', icon: Home, label: 'Families' },
  { id: 'friends', icon: Heart, label: 'Friends' },
  { id: 'mixed', icon: Combine, label: 'Any/Mixed' },
];

const MAJDOR_ROLES = [
  'Tiles Majdoor (ટાઇલ્સ મજૂર)',
  'Chantar Majdoor (ચણતર મજૂર)',
  'Plaster Majdoor (પ્લાસ્ટર મજૂર)',
  'Saliya Majdoor (સળિયા મજૂર)',
  'Senting Majdoor (સેન્ટિંગ મજૂર)',
  'Bharai Majdoor (ભરાઈ મજૂર)',
  'Casting Majdoor (કાસ્ટિંગ મજૂર)',
  'RCC Majdoor (આરસીસી મજૂર)',
  'Colour kaam Majdoor (કલર કામ મજૂર)',
  'Other Majdoor (અન્ય મજૂર)',
];

const KARIGAR_ROLES = [
  'Tiles Karigar (ટાઇલ્સ કારીગર)',
  'Chantar Karigar (ચણતર કારીગર)',
  'Plaster Karigar (પ્લાસ્ટર કારીગર)',
  'Saliya Karigar (સળિયા કારીગર)',
  'Senting Karigar (સેન્ટિંગ કારીગર)',
  'Bharai Karigar (ભરાઈ કારીગર)',
  'Colour kaam Karigar (કલર કામ કારીગર)',
  'Other Karigar (અન્ય કારીગર)',
];

const TIME_OPTIONS = [
  '07:00 AM', '07:30 AM', '08:00 AM', '08:30 AM', '09:00 AM', '09:30 AM', '10:00 AM',
  '12:00 PM', '01:00 PM', '02:00 PM', '04:00 PM', '05:00 PM', '05:30 PM', '06:00 PM', '06:30 PM', '07:00 PM'
];

const UPI_ID = 'koshtiyatharth7777-1@okicici';

export const PosterCreateJobScreen: React.FC = () => {
  const { i18n } = useTranslation();
  const currentLang = i18n.language || 'gu';
  const {
    createJob,
    setPosterTab,
    showToast,
    workers,
    jobs,
    posterProfile,
    phone,
    pendingJobDraft,
    setPendingJobDraft,
    clearPendingJobDraft,
    syncPendingDraftBootLifecycle
  } = useAppStore();

  // Job Poster can only post for tomorrow or future dates (never today)
  const todayIso = useMemo(() => formatDateToIso(new Date()), []);
  const tomorrowIso = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    return formatDateToIso(d);
  }, []);

  const [step, setStep] = useState<number>(() => pendingJobDraft?.step || 1);
  const [draftNonce, setDraftNonce] = useState(0);
  const draftJobId = useMemo(
    () => pendingJobDraft?.draftJobId || generateFiveDigitJobId(jobs),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [draftNonce]
  );

  const handleResetDraft = () => {
    clearPendingJobDraft();
    setStep(1);
    setTitle('');
    setLocation('');
    setMapCoords({ lat: 23.0225, lng: 72.5714 });
    setUnitTypes(['any']);
    setTransportProvided(true);
    setTargetDate(tomorrowIso);
    setStartTime('09:00 AM');
    setEndTime('05:00 PM');
    setWorkerSlots([{ role: MAJDOR_ROLES[0], count: 1, dailyWage: 600 }]);
    setVoiceUrl('');
    setTextDescription('');
    setSelectedPrevWorkerIds([]);
    setDraftNonce((n) => n + 1);
    showToast('New job draft started.', 'info');
  };

  // ── Step 1: Job basics ─────────────────────────────────────────────────
  const [title, setTitle] = useState(() => pendingJobDraft?.title || '');
  const [location, setLocation] = useState(() => pendingJobDraft?.location || '');
  const [mapCoords, setMapCoords] = useState<{ lat: number; lng: number }>(
    () => pendingJobDraft?.mapCoords || { lat: 23.0225, lng: 72.5714 }
  );
  const [unitTypes, setUnitTypes] = useState<RequestedUnitType[]>(
    () => pendingJobDraft?.unitTypes || ['any']
  );
  const [transportProvided, setTransportProvided] = useState<boolean>(
    () => pendingJobDraft?.transportProvided ?? true
  );

  const [targetDate, setTargetDate] = useState<string>(() =>
    pendingJobDraft?.targetDate && pendingJobDraft.targetDate > todayIso
      ? pendingJobDraft.targetDate
      : tomorrowIso
  );
  const [startTime, setStartTime] = useState<string>(() => pendingJobDraft?.startTime || '09:00 AM');
  const [endTime, setEndTime] = useState<string>(() => pendingJobDraft?.endTime || '05:00 PM');

  // ── Step 2: Workers & Roles ────────────────────────────────────────────
  // Each slot = { role, count, dailyWage }
  const [workerSlots, setWorkerSlots] = useState<WorkerRoleSlot[]>(() =>
    pendingJobDraft?.workerSlots?.length
      ? pendingJobDraft.workerSlots
      : [{ role: MAJDOR_ROLES[0], count: 1, dailyWage: 600 }]
  );

  const totalWorkers = workerSlots.reduce((sum, s) => sum + s.count, 0);
  const basePlatformFee = totalWorkers * 20;
  const platformPostingFee = calculateUniqueUpiAmount(totalWorkers, draftJobId);
  const blendedDailyWage = totalWorkers > 0
    ? Math.round(workerSlots.reduce((sum, s) => sum + s.count * s.dailyWage, 0) / totalWorkers)
    : 0;

  const addSlot = () => setWorkerSlots(prev => [...prev, { role: MAJDOR_ROLES[0], count: 1, dailyWage: 500 }]);
  const removeSlot = (i: number) => setWorkerSlots(prev => prev.filter((_, idx) => idx !== i));
  const updateSlot = (i: number, update: Partial<WorkerRoleSlot>) =>
    setWorkerSlots(prev => prev.map((s, idx) => idx === i ? { ...s, ...update } : s));

  // ── Step 3: Description ────────────────────────────────────────────────
  const [voiceUrl, setVoiceUrl] = useState(() => pendingJobDraft?.voiceUrl || '');
  const [textDescription, setTextDescription] = useState(() => pendingJobDraft?.textDescription || '');

  // ── Step 4: Previous Workers Notification & Fill Mode ──────────────────
  const previousWorkersList = useMemo(() => {
    const validWorkers = workers.filter((w) => w.id !== 'worker-empty' && Boolean(w.name && w.name.trim()));
    const workedIds = new Set<string>();
    jobs.forEach(j => {
      if (isJobOwnedByPoster(j, posterProfile, phone)) {
        j.assignedWorkers.forEach(aw => workedIds.add(aw.workerId));
      }
    });
    return validWorkers.filter(w => workedIds.has(w.id));
  }, [workers, jobs, posterProfile, phone]);

  const [notifyPreviousWorkers, setNotifyPreviousWorkers] = useState(
    () => pendingJobDraft?.notifyPreviousWorkers ?? previousWorkersList.length > 0
  );
  const [selectedPrevWorkerIds, setSelectedPrevWorkerIds] = useState<string[]>(
    () => pendingJobDraft?.selectedPrevWorkerIds || []
  );
  const [fillMode, setFillMode] = useState<'previous_only' | 'mixed'>(
    () => pendingJobDraft?.fillMode || 'mixed'
  );

  const togglePrevWorker = (id: string) => {
    setSelectedPrevWorkerIds(prev =>
      prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]
    );
  };

  // ── Step 5: Unique UPI Payment & App-Switch Return Gate ───────────────────
  const [copiedUpi, setCopiedUpi] = useState(false);
  const [isSubmittingJob, setIsSubmittingJob] = useState(false);
  const [leftAppForUpi, setLeftAppForUpi] = useState(false);
  const [returnedFromUpi, setReturnedFromUpi] = useState(
    () => Boolean(pendingJobDraft?.hasExitedAndReopened)
  );
  const [processingMessage, setProcessingMessage] = useState('');

  useEffect(() => {
    if (pendingJobDraft?.hasExitedAndReopened) {
      setReturnedFromUpi(true);
    }
  }, [pendingJobDraft?.hasExitedAndReopened]);

  useEffect(() => {
    if (step !== 5) return;
    let exited = leftAppForUpi;
    const onHide = () => {
      exited = true;
      setLeftAppForUpi(true);
    };
    const onShow = () => {
      if (exited) {
        setReturnedFromUpi(true);
      }
    };
    const onVisibility = () => {
      if (document.hidden) onHide();
      else onShow();
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('blur', onHide);
    window.addEventListener('focus', onShow);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('blur', onHide);
      window.removeEventListener('focus', onShow);
    };
  }, [step, leftAppForUpi]);

  // Sync boot lifecycle on mount and persist draft changes so exit + reopen restores exact step & data
  useEffect(() => {
    syncPendingDraftBootLifecycle();
  }, [syncPendingDraftBootLifecycle]);

  useEffect(() => {
    setPendingJobDraft((prev): PendingJobDraft => {
      const prevWorkers = prev?.workerSlots?.reduce((sum, s) => sum + s.count, 0);
      const feeChanged = prev && typeof prevWorkers === 'number' && prevWorkers !== totalWorkers && prev.paymentStage !== 'awaiting_payment';
      return {
        draftJobId: prev?.draftJobId || draftJobId,
        step,
        title,
        location,
        mapCoords,
        unitTypes,
        transportProvided,
        targetDate,
        startTime,
        endTime,
        workerSlots,
        voiceUrl,
        textDescription,
        notifyPreviousWorkers,
        selectedPrevWorkerIds,
        fillMode,
        paymentStage: feeChanged ? 'awaiting_payment' : (prev?.paymentStage || 'awaiting_payment'),
        paymentStatus: feeChanged ? 'idle' : (prev?.paymentStatus || 'idle'),
        paymentRef: feeChanged ? undefined : prev?.paymentRef,
        paymentVerificationToken: feeChanged ? undefined : prev?.paymentVerificationToken,
        paymentInitiatedAt: feeChanged ? undefined : prev?.paymentInitiatedAt,
        exitGateArmedBootId: feeChanged ? undefined : prev?.exitGateArmedBootId,
        exitGateArmedAt: feeChanged ? undefined : prev?.exitGateArmedAt,
        backgroundedAt: feeChanged ? undefined : prev?.backgroundedAt,
        hasExitedAndReopened: feeChanged ? false : (prev?.hasExitedAndReopened ?? false),
        reopenedBootId: feeChanged ? undefined : prev?.reopenedBootId,
        lastCheckedAt: feeChanged ? undefined : prev?.lastCheckedAt,
        statusMessage: feeChanged ? 'Worker count changed — please complete payment for the updated fee.' : prev?.statusMessage
      };
    });
  }, [
    draftJobId,
    step,
    title,
    location,
    mapCoords,
    unitTypes,
    transportProvided,
    targetDate,
    startTime,
    endTime,
    workerSlots,
    totalWorkers,
    voiceUrl,
    textDescription,
    notifyPreviousWorkers,
    selectedPrevWorkerIds,
    fillMode,
    setPendingJobDraft
  ]);

  const upiDeepLink = buildUpiPaymentUri({
    upiId: UPI_ID,
    payeeName: 'Digital Labour Naka',
    amount: platformPostingFee,
    jobId: draftJobId
  });

  const handleNext = () => setStep(s => Math.min(5, s + 1));
  const handleBack = () => {
    if (step === 1) setPosterTab('overview');
    else setStep(s => s - 1);
  };

  const toggleUnitType = (id: RequestedUnitType) => {
    setUnitTypes(prev => prev.includes(id) ? prev.filter(t => t !== id) : [...prev, id]);
  };

  const handleCopyUpi = () => {
    navigator.clipboard?.writeText(UPI_ID);
    setCopiedUpi(true);
    showToast(`UPI ID copied: ${UPI_ID}`, 'info');
    setTimeout(() => setCopiedUpi(false), 2000);
  };

  // Convert targetDate to friendly display string
  const formatFriendlyDate = (isoStr: string) => {
    const today = formatDateToIso(new Date());
    const tmrwDate = new Date();
    tmrwDate.setDate(tmrwDate.getDate() + 1);
    const tmrw = formatDateToIso(tmrwDate);

    if (isoStr === today) {
      return currentLang === 'gu' ? 'આજે (Today)' : currentLang === 'hi' ? 'आज (Today)' : 'Today';
    }
    if (isoStr === tmrw) {
      return currentLang === 'gu' ? 'આવતીકાલે (Tomorrow)' : currentLang === 'hi' ? 'कल (Tomorrow)' : 'Tomorrow';
    }
    return isoStr;
  };

  const publishJob = async () => {
    if (isSubmittingJob) return;
    if (!title.trim()) {
      showToast('Job નું નામ ભૂલ્યા?', 'error');
      return;
    }
    if (targetDate <= todayIso) {
      showToast('આજના દિવસની જોબ પોસ્ટ કરી શકાતી નથી — આવતીકાલ કે આગળની તારીખ પસંદ કરો.', 'error');
      return;
    }

    const invitedAssignments = notifyPreviousWorkers
      ? previousWorkersList
          .filter(w => selectedPrevWorkerIds.includes(w.id))
          .map(w => ({
            workerId: w.id,
            workerName: w.name,
            skills: w.skills,
            status: 'invited' as const,
          }))
      : [];

    setIsSubmittingJob(true);
    setProcessingMessage('Submitting job details & recording expected UPI amount...');
    try {
      await new Promise((r) => setTimeout(r, 900));
      setProcessingMessage('Sending to Admin Verification queue...');
      const result = await createJob({
        id: draftJobId,
        title: title || 'General Labour Required',
        dailyWage: blendedDailyWage,
        workersRequired: totalWorkers,
        requestedUnitTypes: unitTypes.length ? unitTypes : ['any'],
        transportProvided,
        voiceDescriptionUrl: voiceUrl || undefined,
        description: `${textDescription || 'Job description not provided.'}${
          notifyPreviousWorkers
            ? ` [${fillMode === 'previous_only' ? 'Only Previous Workers' : 'Mix of Previous & New Workers'}]`
            : ''
        }`,
        paymentStatus: 'pending_verification',
        platformPostingFee,
        expectedAmount: platformPostingFee,
        upiNote: `Job ID ${draftJobId}`,
        adminApproved: false,
        workerRoles: workerSlots,
        assignedWorkers: invitedAssignments,
        location: location || 'Location TBD',
        mapCoords: {
          lat: mapCoords.lat,
          lng: mapCoords.lng,
          address: location || 'Ahmedabad, Gujarat'
        },
        targetDate: targetDate,
        date: formatFriendlyDate(targetDate),
        time: `${startTime} - ${endTime}`,
      });

      if (!result.ok) {
        showToast(result.error || 'Unable to post job. Please try again.', 'error');
        return;
      }

      clearPendingJobDraft();
      showToast(
        notifyPreviousWorkers && invitedAssignments.length > 0
          ? `✓ Job #${draftJobId} posted (Pending Admin Verification)! ${invitedAssignments.length} workers notified.`
          : `✓ Job #${draftJobId} posted! Submitted for Admin Verification (₹${platformPostingFee.toFixed(2)}).`,
        'success'
      );
      setPosterTab('jobs');
    } finally {
      setProcessingMessage('');
      setIsSubmittingJob(false);
    }
  };

  const TOTAL_STEPS = 5;

  return (
    <div className="bg-gray-50 min-h-screen pb-52">
      {/* Header */}
      <div className="bg-white px-4 py-3 flex items-center gap-3 border-b border-gray-100 sticky top-0 z-10">
        <button onClick={handleBack} className="w-10 h-10 rounded-2xl bg-gray-100 flex items-center justify-center">
          <ArrowLeft className="w-5 h-5 text-primary" />
        </button>
        <div className="flex-1">
          <h1 className="font-heading text-lg font-bold text-primary">Job Post કરો</h1>
          <div className="flex gap-1 mt-1">
            {Array.from({ length: TOTAL_STEPS }).map((_, i) => (
              <div key={i} className={`h-1.5 flex-1 rounded-full transition-all ${i + 1 <= step ? 'bg-primary' : 'bg-gray-200'}`} />
            ))}
          </div>
        </div>
        <span className="text-xs font-bold text-secondary bg-gray-100 px-2 py-1 rounded-lg">
          {step}/{TOTAL_STEPS}
        </span>
        {(title.trim() || step > 1) && (
          <button
            type="button"
            onClick={handleResetDraft}
            className="text-[11px] font-bold text-gray-600 hover:text-primary bg-gray-100 hover:bg-gray-200 px-2.5 py-1 rounded-lg"
          >
            New Draft
          </button>
        )}
      </div>

      <div className="p-4 max-w-lg mx-auto space-y-4">
        <AnimatePresence mode="wait">

          {/* ── STEP 1: Job Basics & Date Selection ── */}
          {step === 1 && (
            <motion.div key="step1" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }} className="space-y-4">
              <div className="bg-white rounded-3xl p-5 shadow-sm border border-gray-100 space-y-4">
                <h2 className="font-heading font-bold text-xl text-primary">📋 Job Details</h2>

                {/* Hotel-Style Date Selector */}
                <div>
                  <label className="text-xs font-bold text-gray-500 uppercase tracking-wide mb-1.5 flex items-center justify-between">
                    <span className="flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5 text-primary" />
                      કામની તારીખ (Work Date) *
                    </span>
                    <span className="text-primary font-black text-xs">
                      {formatFriendlyDate(targetDate)}
                    </span>
                  </label>
                  <div className="bg-gray-50/70 p-2 rounded-2xl border border-gray-200">
                    <DateSelectorBar
                      selectedDate={targetDate}
                      onSelectDate={setTargetDate}
                      showAllOption={false}
                      compact={true}
                      minOffsetDays={1}
                    />
                  </div>
                  <p className="text-[11px] text-amber-800 font-semibold mt-1">
                    નોંધ: માત્ર આવતીકાલ કે આગળના દિવસની જોબ પોસ્ટ કરી શકાય છે (આજની જોબ પોસ્ટ થશે નહીં).
                  </p>
                </div>

                {/* Work Time Picker */}
                <div>
                  <label className="text-xs font-bold text-gray-500 uppercase tracking-wide mb-1.5 block">
                    ⏰ કામનો સમય (Work Timing) *
                  </label>
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <span className="text-[10px] font-bold text-gray-500 block mb-1">શરૂ સમય (Start)</span>
                      <select
                        value={startTime}
                        onChange={(e) => setStartTime(e.target.value)}
                        className="w-full px-3 py-2.5 rounded-2xl bg-gray-50 border-2 border-gray-200 text-xs font-bold text-primary outline-none focus:border-primary"
                      >
                        {TIME_OPTIONS.map((tm) => (
                          <option key={`start-${tm}`} value={tm}>{tm}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <span className="text-[10px] font-bold text-gray-500 block mb-1">પૂર્ણ સમય (End)</span>
                      <select
                        value={endTime}
                        onChange={(e) => setEndTime(e.target.value)}
                        className="w-full px-3 py-2.5 rounded-2xl bg-gray-50 border-2 border-gray-200 text-xs font-bold text-primary outline-none focus:border-primary"
                      >
                        {TIME_OPTIONS.map((tm) => (
                          <option key={`end-${tm}`} value={tm}>{tm}</option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>

                {/* Title */}
                <div>
                  <label className="text-xs font-bold text-gray-500 uppercase tracking-wide mb-1.5 block">Job નું નામ *</label>
                  <input
                    type="text"
                    value={title}
                    onChange={e => setTitle(e.target.value)}
                    placeholder="e.g. Raj Mistri for Construction"
                    className="w-full px-4 py-3 rounded-2xl bg-gray-50 border-2 border-gray-200 focus:border-primary focus:bg-white font-semibold text-primary outline-none"
                  />
                </div>

                {/* Location with Google Maps Autocomplete & Drop Pin */}
                <div>
                  <label className="text-xs font-bold text-gray-500 uppercase tracking-wide mb-1.5 block">
                    📍 સાઇટનું સરનામું (Job Location) *
                  </label>
                  <LocationPicker
                    initialAddress={location}
                    initialCoords={mapCoords}
                    onLocationSelect={(addr, c) => {
                      setLocation(addr);
                      setMapCoords(c);
                    }}
                  />
                </div>

                {/* Transport */}
                <div>
                  <label className="text-xs font-bold text-gray-500 uppercase tracking-wide mb-2 block">🚌 Transport</label>
                  <div className="grid grid-cols-2 gap-3">
                    {[
                      { val: true, icon: Car, label: 'Transport Included', sub: 'Employer arranges', color: 'emerald' },
                      { val: false, icon: Footprints, label: 'Worker Arranges', sub: 'Worker comes own', color: 'red' },
                    ].map(opt => (
                      <button
                        key={String(opt.val)}
                        onClick={() => setTransportProvided(opt.val)}
                        className={`p-3 rounded-2xl border-2 flex flex-col items-center gap-1 text-center transition-all ${
                          transportProvided === opt.val
                            ? opt.color === 'emerald'
                              ? 'border-emerald-500 bg-emerald-50'
                              : 'border-red-500 bg-red-50'
                            : 'border-gray-200 bg-white'
                        }`}
                      >
                        <opt.icon className={`w-6 h-6 ${transportProvided === opt.val ? (opt.color === 'emerald' ? 'text-emerald-600' : 'text-red-600') : 'text-gray-400'}`} />
                        <span className={`text-xs font-bold ${transportProvided === opt.val ? (opt.color === 'emerald' ? 'text-emerald-700' : 'text-red-700') : 'text-gray-500'}`}>{opt.label}</span>
                        <span className="text-[10px] text-gray-400">{opt.sub}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Unit types */}
                <div>
                  <label className="text-xs font-bold text-gray-500 uppercase tracking-wide mb-2 block">👥 Worker Type Accepted</label>
                  <div className="flex flex-wrap gap-2">
                    {UNIT_TYPES.map(u => (
                      <button
                        key={u.id}
                        onClick={() => toggleUnitType(u.id)}
                        className={`px-3 py-1.5 rounded-xl border-2 text-xs font-bold flex items-center gap-1.5 transition-all ${
                          unitTypes.includes(u.id) ? 'border-primary bg-primary/10 text-primary' : 'border-gray-200 bg-white text-gray-500'
                        }`}
                      >
                        <u.icon className="w-3.5 h-3.5" />
                        {u.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </motion.div>
          )}

          {/* ── STEP 2: Workers & Per-Role Wages ── */}
          {step === 2 && (
            <motion.div key="step2" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }} className="space-y-4">
              <div className="bg-white rounded-3xl p-5 shadow-sm border border-gray-100 space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="font-heading font-bold text-xl text-primary">👷 Workers & Wages</h2>
                  <div className="text-right">
                    <p className="text-2xl font-bold text-primary">{totalWorkers}</p>
                    <p className="text-xs text-gray-400">Total Workers</p>
                  </div>
                </div>

                <p className="text-sm text-gray-500">
                  દરેક role ની સંખ્યા અને wages અલગ-અલગ set કરો.
                </p>

                {/* Role Slots */}
                <div className="space-y-3">
                  {workerSlots.map((slot, i) => (
                    <div key={i} className="bg-gray-50 border border-gray-200 rounded-2xl p-4 space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-gray-500 uppercase">Role {i + 1}</span>
                        {workerSlots.length > 1 && (
                          <button onClick={() => removeSlot(i)} className="text-red-400 hover:text-red-500">
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>

                      {/* Exact Majdoor vs Karigar Two-Step Role Selector */}
                      <div className="space-y-2.5">
                        <label className="text-xs font-semibold text-gray-500 block">
                          વર્ગ પસંદ કરો (Worker Type) *
                        </label>
                        {(() => {
                          const isKarigar =
                            KARIGAR_ROLES.includes(slot.role) ||
                            slot.role.toLowerCase().includes('karigar') ||
                            slot.role.startsWith('Karigar:');
                          const activeList = isKarigar ? KARIGAR_ROLES : MAJDOR_ROLES;
                          return (
                            <>
                              <div className="grid grid-cols-2 gap-2">
                                <button
                                  type="button"
                                  onClick={() => updateSlot(i, { role: MAJDOR_ROLES[0] })}
                                  className={`py-2.5 px-3 rounded-xl border-2 text-xs font-black transition-all ${
                                    !isKarigar
                                      ? 'bg-primary text-accent border-primary'
                                      : 'bg-white text-gray-700 border-gray-200'
                                  }`}
                                >
                                  મજૂર (Majdoor)
                                </button>
                                <button
                                  type="button"
                                  onClick={() => updateSlot(i, { role: KARIGAR_ROLES[0] })}
                                  className={`py-2.5 px-3 rounded-xl border-2 text-xs font-black transition-all ${
                                    isKarigar
                                      ? 'bg-primary text-accent border-primary'
                                      : 'bg-white text-gray-700 border-gray-200'
                                  }`}
                                >
                                  કારીગર (Kaarigar)
                                </button>
                              </div>

                              <div className="bg-amber-50/70 border border-amber-200 rounded-xl p-2.5 space-y-2">
                                <span className="text-[11px] font-bold text-amber-900 block">
                                  {isKarigar ? 'કારીગર કેટેગરી પસંદ કરો:' : 'મજૂર કેટેગરી પસંદ કરો:'}
                                </span>
                                <div className="flex flex-wrap gap-1.5">
                                  {activeList.map((sub) => {
                                    const isOther = sub.startsWith('Other');
                                    const prefix = isKarigar ? 'Karigar: ' : 'Majdoor: ';
                                    const isSelected = isOther
                                      ? slot.role.startsWith(prefix)
                                      : slot.role === sub;
                                    return (
                                      <button
                                        key={sub}
                                        type="button"
                                        onClick={() => updateSlot(i, { role: isOther ? prefix : sub })}
                                        className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition-all ${
                                          isSelected
                                            ? 'bg-primary text-white border-primary'
                                            : 'bg-white text-gray-700 border-gray-200 hover:border-primary'
                                        }`}
                                      >
                                        {sub}
                                      </button>
                                    );
                                  })}
                                </div>
                                {(slot.role.startsWith('Karigar: ') || slot.role.startsWith('Majdoor: ')) && (
                                  <input
                                    type="text"
                                    value={slot.role.replace(/^(Karigar|Majdoor):\s*/, '')}
                                    onChange={(e) =>
                                      updateSlot(i, {
                                        role: `${isKarigar ? 'Karigar: ' : 'Majdoor: '}${e.target.value}`
                                      })
                                    }
                                    placeholder="અન્ય કેટેગરી લખો..."
                                    className="w-full px-3 py-2 rounded-xl bg-white border border-amber-300 text-xs font-bold text-primary outline-none"
                                  />
                                )}
                              </div>
                            </>
                          );
                        })()}
                      </div>

                      {/* Count + Wage row */}
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="text-xs font-semibold text-gray-400 mb-1 block">Count (સંખ્યા)</label>
                          <div className="flex items-center gap-2 bg-white border-2 border-gray-200 rounded-xl px-3 py-2">
                            <button
                              onClick={() => updateSlot(i, { count: Math.max(1, slot.count - 1) })}
                              className="w-7 h-7 rounded-lg bg-gray-100 flex items-center justify-center font-bold text-primary text-lg leading-none"
                            >−</button>
                            <span className="flex-1 text-center font-bold text-xl text-primary">{slot.count}</span>
                            <button
                              onClick={() => updateSlot(i, { count: slot.count + 1 })}
                              className="w-7 h-7 rounded-lg bg-primary/10 flex items-center justify-center font-bold text-primary text-lg leading-none"
                            >+</button>
                          </div>
                        </div>

                        <div>
                          <label className="text-xs font-semibold text-gray-400 mb-1 block">Daily Wage (₹/day)</label>
                          <div className="flex items-center bg-white border-2 border-gray-200 rounded-xl px-3 py-2 gap-1">
                            <IndianRupee className="w-4 h-4 text-gray-400" />
                            <input
                              type="number"
                              value={slot.dailyWage}
                              onChange={e => updateSlot(i, { dailyWage: parseInt(e.target.value) || 0 })}
                              className="flex-1 outline-none font-bold text-primary text-lg bg-transparent min-w-0"
                              min={0}
                            />
                          </div>
                        </div>
                      </div>

                      {/* Subtotal */}
                      <div className="bg-primary/5 rounded-xl px-3 py-2 text-xs font-bold text-primary flex justify-between">
                        <span>{slot.role} × {slot.count}</span>
                        <span>₹{(slot.count * slot.dailyWage).toLocaleString('en-IN')}/day</span>
                      </div>
                    </div>
                  ))}
                </div>

                <Button variant="outline" className="w-full" onClick={addSlot} leftIcon={<Plus className="w-4 h-4" />}>
                  બીજો Role ઉમેરો (Add Another Role)
                </Button>

                {/* Summary */}
                <div className="bg-primary/10 rounded-2xl p-4 space-y-2">
                  <h3 className="font-bold text-primary text-sm">Summary</h3>
                  {workerSlots.map((s, i) => (
                    <div key={i} className="flex justify-between text-xs font-semibold text-gray-700">
                      <span>{s.role} × {s.count}</span>
                      <span>₹{(s.count * s.dailyWage).toLocaleString('en-IN')}/day</span>
                    </div>
                  ))}
                  <div className="border-t border-primary/20 pt-2 flex justify-between font-bold text-primary">
                    <span>Total: {totalWorkers} workers</span>
                    <span>₹{(workerSlots.reduce((sum, s) => sum + s.count * s.dailyWage, 0)).toLocaleString('en-IN')}/day</span>
                  </div>
                </div>
              </div>
            </motion.div>
          )}

          {/* ── STEP 3: Description ── */}
          {step === 3 && (
            <motion.div key="step3" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }} className="space-y-4">
              <div className="bg-white rounded-3xl p-5 shadow-sm border border-gray-100 space-y-4">
                <h2 className="font-heading font-bold text-xl text-primary">📝 Job Description</h2>

                {/* Voice recording */}
                <div>
                  <label className="text-xs font-bold text-gray-500 uppercase tracking-wide mb-2 block flex items-center gap-1">
                    <Mic className="w-3.5 h-3.5" /> Voice Description (Voice JD)
                  </label>
                  <VoiceRecorder
                    onRecordingComplete={async (blob, url) => {
                      if (blob && blob.size > 0) {
                        setVoiceUrl(url);
                        try {
                          const cloudVoiceUrl = await uploadMediaToS3(blob, 'voice_jds', {
                            jobId: draftJobId,
                            ownerId: posterProfile.id,
                            ownerPhone: posterProfile.phone
                          });
                          if (cloudVoiceUrl) setVoiceUrl(cloudVoiceUrl);
                        } catch {}
                      } else {
                        setVoiceUrl(url);
                      }
                    }}
                  />
                  {voiceUrl && (
                    <div className="mt-2 bg-emerald-50 border border-emerald-200 rounded-xl p-3">
                      <audio src={voiceUrl} controls className="w-full h-8" />
                    </div>
                  )}
                </div>

                {/* Text description */}
                <div>
                  <label className="text-xs font-bold text-gray-500 uppercase tracking-wide mb-2 block flex items-center gap-1">
                    <FileText className="w-3.5 h-3.5" /> Text Description (Optional)
                  </label>
                  <textarea
                    value={textDescription}
                    onChange={e => setTextDescription(e.target.value)}
                    rows={4}
                    placeholder="Job ની વિગત અહીં લખો..."
                    className="w-full px-4 py-3 rounded-2xl bg-gray-50 border-2 border-gray-200 focus:border-primary focus:bg-white font-medium text-primary outline-none resize-none"
                  />
                </div>
              </div>
            </motion.div>
          )}

          {/* ── STEP 4: Notify Previous Workers & Fill Mode ── */}
          {step === 4 && (
            <motion.div key="step4" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }} className="space-y-4">
              <div className="bg-white rounded-3xl p-5 shadow-sm border border-gray-100 space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="font-heading font-bold text-xl text-primary">👷 જૂના શ્રમિકોને નોટિફાય કરો</h2>
                    <p className="text-xs text-gray-500 mt-0.5">
                      તમે પહેલાં સાથે કામ કરેલ ઉપલબ્ધ શ્રમિકોને ({formatFriendlyDate(targetDate)}) સીધું આમંત્રણ મોકલો
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setNotifyPreviousWorkers(!notifyPreviousWorkers)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                      notifyPreviousWorkers ? 'bg-emerald-600 text-white' : 'bg-gray-200 text-gray-600'
                    }`}
                  >
                    {notifyPreviousWorkers ? 'ચાલુ (ON)' : 'બંધ (OFF)'}
                  </button>
                </div>

                {notifyPreviousWorkers && (
                  previousWorkersList.length === 0 ? (
                    <div className="p-4 rounded-2xl bg-gray-50 border border-gray-200 text-xs text-gray-600 font-semibold text-center">
                      હજુ સુધી તમારા કોઈ જૂના શ્રમિકો નથી — તમારી જોબ નજીકના ઉપલબ્ધ શ્રમિકોને બતાવવામાં આવશે.
                    </div>
                  ) : (
                  <>
                    <div className="flex items-center justify-between text-xs bg-gray-50 px-3 py-2 rounded-xl border border-gray-200">
                      <span className="font-bold text-primary">
                        પસંદ કરેલ: {selectedPrevWorkerIds.length} / {previousWorkersList.length} શ્રમિકો
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedPrevWorkerIds(
                            selectedPrevWorkerIds.length === previousWorkersList.length
                              ? []
                              : previousWorkersList.map(w => w.id)
                          )
                        }
                        className="font-extrabold text-primary underline"
                      >
                        {selectedPrevWorkerIds.length === previousWorkersList.length ? 'બધા અનચેક કરો' : 'બધા પસંદ કરો (Select All)'}
                      </button>
                    </div>

                    <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                      {previousWorkersList.map((w) => {
                        const checked = selectedPrevWorkerIds.includes(w.id);
                        return (
                          <label
                            key={w.id}
                            className={`flex items-center justify-between p-3 rounded-2xl border cursor-pointer transition-all ${
                              checked ? 'bg-emerald-50/70 border-emerald-400' : 'bg-gray-50 border-gray-200'
                            }`}
                          >
                            <div className="flex items-center gap-3">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => togglePrevWorker(w.id)}
                                className="w-4 h-4 accent-emerald-600"
                              />
                              <div>
                                <p className="text-sm font-bold text-primary">{w.name}</p>
                                <p className="text-[11px] font-semibold text-gray-500">
                                  ID: <span className="font-mono text-primary">{w.id}</span> • ★ {w.rating} • ₹{w.dailyWage}/દિવસ
                                </p>
                              </div>
                            </div>
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                              Available
                            </span>
                          </label>
                        );
                      })}
                    </div>

                    {/* Fill Mode Selection */}
                    <div className="space-y-2 pt-2 border-t border-gray-100">
                      <label className="text-xs font-bold text-gray-600 uppercase block">
                        કામ ભરવાનો પ્રકાર (Job Fill Option):
                      </label>
                      <div className="grid grid-cols-1 gap-2">
                        <button
                          type="button"
                          onClick={() => setFillMode('previous_only')}
                          className={`p-3 rounded-2xl border-2 text-left transition-all ${
                            fillMode === 'previous_only'
                              ? 'border-primary bg-primary/5'
                              : 'border-gray-200 bg-white'
                          }`}
                        >
                          <p className="text-xs font-extrabold text-primary">
                            માત્ર જૂના શ્રમિકોથી કામ ભરો (Only Previous Workers)
                          </p>
                          <p className="text-[11px] text-gray-500">
                            માત્ર ઉપર પસંદ કરેલ તમારા વિશ્વાસુ શ્રમિકોને જ કામ આપો.
                          </p>
                        </button>

                        <button
                          type="button"
                          onClick={() => setFillMode('mixed')}
                          className={`p-3 rounded-2xl border-2 text-left transition-all ${
                            fillMode === 'mixed'
                              ? 'border-primary bg-primary/5'
                              : 'border-gray-200 bg-white'
                          }`}
                        >
                          <p className="text-xs font-extrabold text-primary">
                            જૂના અને નવા બંને શ્રમિકો (Mix of Previous & New Workers)
                          </p>
                          <p className="text-[11px] text-gray-500">
                            પહેલાં જૂના શ્રમિકોને નોટિફાય કરો અને બાકીની જગ્યા નવા શ્રમિકોથી ભરો.
                          </p>
                        </button>
                      </div>
                    </div>
                  </>
                  )
                )}
              </div>
            </motion.div>
          )}

          {/* ── STEP 5: Payment ── */}
          {step === 5 && (
            <motion.div key="step4" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }} className="space-y-4">
              <div className="bg-white rounded-3xl p-5 shadow-sm border border-gray-100 space-y-5">
                <h2 className="font-heading font-bold text-xl text-primary">💳 Platform Fee Payment</h2>

                {/* Fee summary */}
                <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 text-center">
                  <p className="text-xs text-amber-700 font-bold uppercase tracking-wide mb-1">
                    Unique Platform Fee (with Job ID Checksum)
                  </p>
                  <p className="text-4xl font-black text-primary">₹{platformPostingFee.toFixed(2)}</p>
                  <p className="text-xs text-amber-700 mt-1">
                    {totalWorkers} worker{totalWorkers !== 1 ? 's' : ''} × ₹20 = ₹{basePlatformFee} + unique ID paise → ₹{platformPostingFee.toFixed(2)}
                  </p>
                </div>

                {/* Dynamic UPI QR Code with Job ID & Exact Amount */}
                <div className="flex flex-col items-center gap-3">
                  <div className="bg-white border-2 border-primary/20 rounded-2xl p-4 shadow-sm flex flex-col items-center gap-2">
                    <QRCodeSVG
                      value={upiDeepLink}
                      size={200}
                      level="H"
                      includeMargin={true}
                    />
                    <div className="text-center">
                      <span className="text-[11px] font-black text-primary bg-accent/40 px-2.5 py-0.5 rounded-full">
                        Job ID: {draftJobId} • ₹{platformPostingFee.toFixed(2)}
                      </span>
                    </div>
                  </div>
                  <p className="text-xs text-gray-500 font-medium text-center">
                    Google Pay / PhonePe / Paytm — સ્કેન કરતા જ ₹{platformPostingFee.toFixed(2)} અને Job ID આપમેળે ભરાઈ જશે
                  </p>
                </div>

                {/* UPI ID copy & Pay Now link */}
                <div className="space-y-2.5">
                  <div className="flex items-center gap-2 bg-gray-50 border-2 border-gray-200 rounded-2xl px-4 py-3">
                    <span className="flex-1 font-bold text-primary text-sm">{UPI_ID}</span>
                    <button
                      type="button"
                      onClick={handleCopyUpi}
                      className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${copiedUpi ? 'bg-emerald-100 text-emerald-700' : 'bg-gray-200 text-gray-700 hover:bg-primary/20'}`}
                    >
                      {copiedUpi ? <CheckCircle2 className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      {copiedUpi ? 'Copied!' : 'Copy'}
                    </button>
                  </div>

                  <a
                    href={upiDeepLink}
                    onClick={() => setLeftAppForUpi(true)}
                    className="w-full py-3.5 px-4 rounded-2xl bg-primary text-accent font-extrabold text-sm flex items-center justify-center gap-2 shadow-sm hover:bg-primary-hover transition-colors"
                  >
                    <ExternalLink className="w-4 h-4" />
                    <span>Open UPI App &amp; Pay ₹{platformPostingFee.toFixed(2)}</span>
                  </a>
                </div>

                <div className="flex items-center justify-center gap-2 text-xs font-extrabold text-primary bg-yellow-100/80 border border-yellow-300 rounded-xl py-1.5 px-3">
                  <span>Job ID: <span className="font-mono text-sm">#{draftJobId}</span></span>
                  <span>•</span>
                  <span>₹{platformPostingFee.toFixed(2)}</span>
                </div>

                {/* App-Switch Return Gate Notice */}
                <div className={`p-4 rounded-2xl border-2 flex items-start gap-2.5 ${
                  returnedFromUpi
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-950'
                    : 'border-amber-300 bg-amber-50 text-amber-950'
                }`}>
                  <ShieldCheck className={`w-5 h-5 shrink-0 mt-0.5 ${returnedFromUpi ? 'text-emerald-600' : 'text-amber-600'}`} />
                  <div className="space-y-1 text-xs">
                    <p className="font-extrabold text-sm">
                      {returnedFromUpi
                        ? '✓ UPI App Return Detected — Ready to Submit'
                        : 'Step 1: Open UPI App & Pay • Step 2: Return to Unlock Submit'}
                    </p>
                    <p className="font-semibold leading-relaxed">
                      {returnedFromUpi
                        ? 'Submit દબાવો — તમારી જોબ Admin Verification Queue માં જશે અને આ જ અનોખી રકમ (₹' + platformPostingFee.toFixed(2) + ') દ્વારા Admin ચકાસણી કરશે.'
                        : 'UPI એપમાં ₹' + platformPostingFee.toFixed(2) + ' ની ચુકવણી કરીને એપમાં પાછા આવો, ત્યાર બાદ Submit બટન ચાલુ થશે.'}
                    </p>
                  </div>
                </div>

                {processingMessage && (
                  <div className="p-3.5 rounded-2xl bg-primary text-accent text-xs font-extrabold text-center animate-pulse">
                    ⏳ {processingMessage}
                  </div>
                )}
              </div>
            </motion.div>
          )}

        </AnimatePresence>
      </div>

      {/* Bottom Action (positioned above PosterLayout's 64px bottom tab bar) */}
      <div className="fixed bottom-16 left-0 right-0 bg-white/95 backdrop-blur-md p-3.5 border-t border-gray-200 z-30 shadow-[0_-4px_12px_rgba(0,0,0,0.06)]">
        <div className="max-w-md mx-auto flex gap-3">
          {step < 5 ? (
            <Button
              variant="primary"
              className="w-full h-14 text-lg font-bold"
              onClick={handleNext}
              rightIcon={<ArrowRight />}
              disabled={step === 1 && !title.trim()}
            >
              {step === 4 ? `ચુકવણી કરવા આગળ વધો (Pay ₹${platformPostingFee.toFixed(2)})` : 'આગળ (Next)'}
            </Button>
          ) : (
            <Button
              variant="primary"
              className="w-full h-14 text-lg font-bold transition-all"
              onClick={publishJob}
              isLoading={isSubmittingJob}
              disabled={isSubmittingJob || !returnedFromUpi}
              leftIcon={<Check className="w-5 h-5 text-accent" />}
            >
              {returnedFromUpi
                ? `Submit & Post Job (₹${platformPostingFee.toFixed(2)})`
                : `Open UPI App & Return to Submit`}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
};
