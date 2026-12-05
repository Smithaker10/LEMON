import React, { useState, useMemo } from 'react';
import {
  ShieldCheck, AlertTriangle, Users, Building2, Briefcase,
  IndianRupee, Check, X, Eye, Phone, Mail, Search,
  CheckCircle2, XCircle, ArrowLeft, Clock, AlertOctagon,
  RefreshCw, QrCode, Gift, UserPlus, Copy, Edit3, Trash2,
  CreditCard, MessageSquare, RotateCcw, Shield, ChevronDown, ChevronUp,
  Wifi, WifiOff, LogOut
} from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { Button } from '../../components/ui/Button';
import { Dialog } from '../../components/ui/Dialog';
import { GroupChatModal } from '../../components/jobs/GroupChatModal';
import {
  Job,
  PosterProfile,
  WorkerProfile,
  DisputeRecord,
  IdDocumentType,
  IdVerificationStatus,
  PosterType,
  GenderOption,
  SkillCategory,
  ExperienceLevel,
} from '../../types';
import { GUJARAT_CITIES } from '../../data/skillsCatalog';

type AdminTab = 'payments' | 'employees' | 'contractors' | 'referrals' | 'disputes' | 'privacy';

export const AdminDashboardScreen: React.FC = () => {
  const {
    jobs,
    workers,
    posters,
    disputes,
    referralAccounts,
    dataDeletionRequests,
    isSyncing,
    lastSyncedAt,
    syncError,
    pendingSyncQueue,
    syncFromCloud,
    approveJobPayment,
    cancelJobByAdmin,
    restoreJobByAdmin,
    updateJob,
    deleteJob,
    verifyPoster,
    adminUpdatePoster,
    adminDeletePoster,
    approveWorker,
    rejectWorker,
    adminUpdateWorker,
    adminDeleteWorker,
    adminAddReferralPerson,
    verifyReferralPayout,
    adminDeleteReferral,
    updateDisputeStatus,
    processDataDeletionRequest,
    setPortal,
    logout,
    showToast,
  } = useAppStore();

  const [activeTab, setActiveTab] = useState<AdminTab>('payments');

  // Shared Search / Filters
  const [searchTerm, setSearchTerm] = useState('');
  const [paymentFilter, setPaymentFilter] = useState<'all' | 'pending' | 'paid' | 'completed' | 'cancelled'>('all');
  const [workerFilter, setWorkerFilter] = useState<'all' | 'pending' | 'approved' | 'rejected'>('all');
  const [workerSearch, setWorkerSearch] = useState('');
  const [contractorFilter, setContractorFilter] = useState<'all' | 'verified' | 'unverified'>('all');
  const [contractorSearch, setContractorSearch] = useState('');
  const [referralFilter, setReferralFilter] = useState<'all' | 'pending_verification' | 'verified' | 'paid' | 'unverified'>('all');
  const [referralSearch, setReferralSearch] = useState('');
  const [disputeFilter, setDisputeFilter] = useState<'all' | DisputeRecord['status']>('all');
  const [expandedReferralIds, setExpandedReferralIds] = useState<Record<string, boolean>>({});

  // Referral creation form
  const [refName, setRefName] = useState('');
  const [refPhone, setRefPhone] = useState('');
  const [refCustomCode, setRefCustomCode] = useState('');
  const [refRole, setRefRole] = useState<'partner' | 'worker' | 'job_poster'>('partner');

  // Preview & Chat Modals
  const [previewImageUrl, setPreviewImageUrl] = useState<string | null>(null);
  const [previewTitle, setPreviewTitle] = useState<string>('ચકાસણી ફોટો (Verification Image)');
  const [chatJob, setChatJob] = useState<Job | null>(null);
  const [inspectWorkersJob, setInspectWorkersJob] = useState<Job | null>(null);

  // Job Cancel / Edit / Delete Modals
  const [jobToCancel, setJobToCancel] = useState<Job | null>(null);
  const [cancelReason, setCancelReason] = useState(
    'ચુકવણી ના મળવા અથવા અમાન્ય સ્ક્રીનશોટને લીધે એડમિન દ્વારા કામ રદ કરવામાં આવ્યું છે.'
  );
  const [jobToDelete, setJobToDelete] = useState<Job | null>(null);
  const [editingJob, setEditingJob] = useState<Job | null>(null);

  // Worker Reject / Edit / Delete Modals
  const [workerToReject, setWorkerToReject] = useState<WorkerProfile | null>(null);
  const [workerRejectReason, setWorkerRejectReason] = useState(
    'આધાર નંબર અથવા સેલ્ફી ફોટો સ્પષ્ટ નથી. કૃપા કરીને પ્રોફાઇલમાંથી ફરી અપલોડ કરો.'
  );
  const [editingWorker, setEditingWorker] = useState<WorkerProfile | null>(null);
  const [workerToDelete, setWorkerToDelete] = useState<WorkerProfile | null>(null);

  // Contractor Edit / Delete Modals
  const [editingPoster, setEditingPoster] = useState<PosterProfile | null>(null);
  const [posterToDelete, setPosterToDelete] = useState<PosterProfile | null>(null);

  // Dispute Note State
  const [disputeNotes, setDisputeNotes] = useState<Record<string, string>>({});

  // ── LIVE HEADCOUNT & PLATFORM METRICS ───────────────────────────────────────
  const teamMembersCount = useMemo(
    () => workers.reduce((sum, w) => sum + (w.members?.length || 0), 0),
    [workers]
  );

  // Deduplicate people by phone across workers, contractors, and referral partners
  const uniquePeopleStats = useMemo(() => {
    const phones = new Set<string>();
    let liveRegisteredWorkers = 0;
    let demoSampleWorkers = 0;

    workers.forEach((w) => {
      const p = (w.phone || '').replace(/\D/g, '');
      if (p) phones.add(p);
      if (w.id.startsWith('worker-10') && w.id.length === 10) demoSampleWorkers++;
      else liveRegisteredWorkers++;
    });

    posters.forEach((po) => {
      const p = (po.phone || '').replace(/\D/g, '');
      if (p) phones.add(p);
    });

    referralAccounts.forEach((r) => {
      const p = (r.ownerPhone || '').replace(/\D/g, '');
      if (p) phones.add(p);
    });

    return {
      totalAccounts: workers.length + posters.length,
      totalHeadcountWithTeams: workers.length + teamMembersCount + posters.length,
      uniquePhones: phones.size,
      liveRegisteredWorkers,
      demoSampleWorkers,
    };
  }, [workers, posters, referralAccounts, teamMembersCount]);

  const totalPendingPayments = jobs.filter(
    (j) =>
      j.status !== 'cancelled' &&
      (j.paymentStatus === 'pending_verification' || (j.paymentStatus === 'pending' && !j.adminApproved))
  ).length;
  const totalApprovedPayments = jobs.filter((j) => j.paymentStatus === 'paid' && j.adminApproved !== false).length;

  const getWorkerIdStatus = (w: WorkerProfile): IdVerificationStatus =>
    w.idVerificationStatus || (w.idVerified || w.approvalStatus === 'approved' ? 'verified' : 'pending');

  const totalPendingWorkers = workers.filter(
    (w) => w.approvalStatus === 'pending_approval' || getWorkerIdStatus(w) === 'pending'
  ).length;
  const totalVerifiedWorkers = workers.filter(
    (w) => w.approvalStatus === 'approved' && getWorkerIdStatus(w) === 'verified'
  ).length;
  const totalRejectedWorkers = workers.filter((w) => getWorkerIdStatus(w) === 'rejected').length;

  const totalUnverifiedPosters = posters.filter((p) => !p.verified).length;
  const totalOpenDisputes = disputes.filter((d) => d.status === 'open' || d.status === 'investigating').length;
  const totalPendingReferrals = referralAccounts.filter((r) => r.payoutStatus === 'pending_verification').length;
  const totalPendingDeletions = dataDeletionRequests.filter((d) => d.status === 'pending').length;

  const jobPostingRevenue = jobs
    .filter((j) => j.paymentStatus === 'paid')
    .reduce((sum, j) => sum + (j.platformPostingFee || j.workersRequired * 20), 0);
  const workerActivationRevenue = workers.filter(
    (w) => w.activationMethod === 'paid_50' && w.approvalStatus === 'approved'
  ).length * 50;
  const totalRevenue = jobPostingRevenue + workerActivationRevenue;

  const openImagePreview = (url: string, title: string) => {
    setPreviewImageUrl(url);
    setPreviewTitle(title);
  };

  const handleManualSync = async () => {
    const ok = await syncFromCloud();
    if (ok) {
      showToast('✓ AWS ક્લાઉડ સાથે લાઇવ ડેટા સિંક થઈ ગયો!', 'success');
    } else {
      showToast('ક્લાઉડ સિંક થઈ શક્યું નહીં — નેટવર્ક તપાસો.', 'error');
    }
  };

  const getLiveReferralCountForWorker = (w: WorkerProfile) => {
    const cleanPhone = (w.phone || '').replace(/\D/g, '');
    const acc = referralAccounts.find(
      (r) => cleanPhone.length > 0 && r.ownerPhone.replace(/\D/g, '') === cleanPhone
    );
    return acc ? acc.workersReferred + acc.contractorsReferred : w.referralCount || 0;
  };

  // Filtered lists
  const filteredJobs = jobs.filter((j) => {
    const q = searchTerm.trim().toLowerCase();
    const matchesSearch =
      !q ||
      j.title.toLowerCase().includes(q) ||
      j.company.toLowerCase().includes(q) ||
      j.location.toLowerCase().includes(q) ||
      j.id.toLowerCase().includes(q);
    if (!matchesSearch) return false;

    if (paymentFilter === 'pending') {
      return (
        j.status !== 'cancelled' &&
        (j.paymentStatus === 'pending_verification' || (j.paymentStatus === 'pending' && !j.adminApproved))
      );
    }
    if (paymentFilter === 'paid') return j.paymentStatus === 'paid' && j.status !== 'cancelled';
    if (paymentFilter === 'completed') return j.status === 'completed';
    if (paymentFilter === 'cancelled') return j.status === 'cancelled' || j.paymentStatus === 'rejected';
    return true;
  });

  const filteredWorkers = workers.filter((w) => {
    const q = workerSearch.trim().toLowerCase();
    const matchesSearch =
      !q ||
      w.name.toLowerCase().includes(q) ||
      w.phone.toLowerCase().includes(q) ||
      w.city.toLowerCase().includes(q) ||
      w.id.toLowerCase().includes(q) ||
      (w.aadhaarNumber || '').toLowerCase().includes(q) ||
      w.skills.some((s) => s.toLowerCase().includes(q));
    if (!matchesSearch) return false;

    const idSt = getWorkerIdStatus(w);
    if (workerFilter === 'pending') return w.approvalStatus === 'pending_approval' || idSt === 'pending';
    if (workerFilter === 'approved') return w.approvalStatus === 'approved' && idSt === 'verified';
    if (workerFilter === 'rejected') return idSt === 'rejected';
    return true;
  });

  const filteredPosters = posters.filter((p) => {
    const q = contractorSearch.trim().toLowerCase();
    const matchesSearch =
      !q ||
      p.companyName.toLowerCase().includes(q) ||
      p.name.toLowerCase().includes(q) ||
      p.phone.toLowerCase().includes(q) ||
      p.city.toLowerCase().includes(q) ||
      p.email.toLowerCase().includes(q);
    if (!matchesSearch) return false;

    if (contractorFilter === 'verified') return p.verified;
    if (contractorFilter === 'unverified') return !p.verified;
    return true;
  });

  const filteredReferrals = referralAccounts.filter((acc) => {
    const q = referralSearch.trim().toLowerCase();
    const matchesSearch =
      !q ||
      acc.code.toLowerCase().includes(q) ||
      acc.ownerName.toLowerCase().includes(q) ||
      acc.ownerPhone.toLowerCase().includes(q);
    if (!matchesSearch) return false;

    if (referralFilter === 'all') return true;
    return acc.payoutStatus === referralFilter;
  });

  const filteredDisputes = disputes.filter((d) =>
    disputeFilter === 'all' ? true : d.status === disputeFilter
  );

  return (
    <div className="min-h-screen bg-gray-100 text-primary pb-24 font-body">
      {/* Top Admin Navigation Header */}
      <header className="sticky top-0 z-40 bg-gray-900 text-white shadow-soft px-4 py-3 border-b border-gray-800">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-accent text-primary flex items-center justify-center font-black text-xl shadow-xs shrink-0">
              👑
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="font-heading text-base sm:text-lg font-bold tracking-tight">
                  Digital Labour Chowk Admin Control Center
                </h1>
                <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-full bg-red-600 text-white">
                  Super Admin
                </span>
                <span
                  className={`text-[10px] font-bold px-2 py-0.5 rounded-full flex items-center gap-1 ${
                    syncError
                      ? 'bg-red-500/20 text-red-300 border border-red-500/40'
                      : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                  }`}
                >
                  {syncError ? <WifiOff className="w-3 h-3" /> : <Wifi className="w-3 h-3" />}
                  <span>
                    {isSyncing
                      ? 'Syncing...'
                      : syncError
                      ? `Offline (${pendingSyncQueue.length} queued)`
                      : lastSyncedAt
                      ? `Live • ${new Date(lastSyncedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}`
                      : 'Cloud Ready'}
                  </span>
                </span>
              </div>
              <p className="text-[11px] text-gray-400">
                Live DynamoDB Sync • ID Verification • People Directory • Disputes & Payouts
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={handleManualSync}
              disabled={isSyncing}
              className="px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-xs font-black text-white transition-colors flex items-center gap-1.5 shadow-xs"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
              <span>Sync Now{pendingSyncQueue.length > 0 ? ` (${pendingSyncQueue.length})` : ''}</span>
            </button>

            <button
              onClick={() => {
                const state = useAppStore.getState();
                const backupPayload = {
                  exportedAt: new Date().toISOString(),
                  workers: state.workers,
                  posters: state.posters,
                  jobs: state.jobs,
                  referralAccounts: state.referralAccounts,
                  disputes: state.disputes,
                  dataDeletionRequests: state.dataDeletionRequests,
                };
                const blob = new Blob([JSON.stringify(backupPayload, null, 2)], {
                  type: 'application/json',
                });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = `dlc-backup-${new Date().toISOString().slice(0, 10)}.json`;
                a.click();
                URL.revokeObjectURL(url);
                showToast('✓ સંપૂર્ણ ડેટા બેકઅપ કોપી ડાઉનલોડ થઈ!', 'success');
              }}
              className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-xs font-black text-white transition-colors flex items-center gap-1.5 shadow-xs"
            >
              <span>Export JSON</span>
            </button>

            <button
              onClick={() => {
                window.location.hash = '#download';
              }}
              className="px-3 py-1.5 rounded-xl bg-accent hover:bg-accent-dark text-xs font-black text-primary transition-colors flex items-center gap-1.5 shadow-xs"
            >
              <QrCode className="w-3.5 h-3.5" />
              <span>QR Page</span>
            </button>

            <button
              onClick={() => setPortal('worker')}
              className="px-3 py-1.5 rounded-xl bg-gray-800 hover:bg-gray-700 text-xs font-bold text-gray-200 transition-colors flex items-center gap-1.5"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Worker View</span>
            </button>

            <button
              onClick={() => setPortal('job_poster')}
              className="px-3 py-1.5 rounded-xl bg-gray-800 hover:bg-gray-700 text-xs font-bold text-gray-200 transition-colors flex items-center gap-1.5"
            >
              <Building2 className="w-3.5 h-3.5" />
              <span>Poster View</span>
            </button>

            <button
              onClick={logout}
              className="p-1.5 rounded-xl bg-red-900/60 hover:bg-red-800 text-red-200 transition-colors"
              title="Logout"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Container */}
      <main className="max-w-7xl mx-auto p-4 space-y-5">
        {/* Live People & Population Breakdown Banner */}
        <div className="bg-white rounded-3xl border border-gray-200 shadow-2xs p-4 sm:p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="font-heading text-base sm:text-lg font-extrabold text-primary flex items-center gap-2">
                <Users className="w-5 h-5 text-primary" />
                <span>પ્લેટફોર્મ પર કુલ લોકો અને સ્થિતિ (Live People & Verification Overview)</span>
              </h2>
              <p className="text-xs text-secondary font-medium">
                શ્રમિકો, ટીમ સભ્યો, કોન્ટ્રાક્ટર્સ અને રેફરલ પાર્ટનર્સની લાઇવ ગણતરી
              </p>
            </div>
            <div className="flex items-center gap-2 text-xs font-bold">
              <span className="px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200">
                Real Registered: {uniquePeopleStats.liveRegisteredWorkers} Workers
              </span>
              <span className="px-2.5 py-1 rounded-full bg-gray-100 text-gray-600 border border-gray-200">
                Demo Samples: {uniquePeopleStats.demoSampleWorkers}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            <div className="bg-gray-900 text-white p-3.5 rounded-2xl">
              <span className="text-[10px] font-bold uppercase text-gray-400 block">
                Total People (Headcount)
              </span>
              <span className="font-heading text-2xl font-black text-accent block mt-0.5">
                {uniquePeopleStats.totalHeadcountWithTeams}
              </span>
              <span className="text-[10px] text-gray-300">
                {uniquePeopleStats.uniquePhones} unique phones
              </span>
            </div>

            <button
              type="button"
              onClick={() => {
                setActiveTab('employees');
                setWorkerFilter('all');
              }}
              className="bg-gray-50 hover:bg-gray-100 p-3.5 rounded-2xl border border-gray-200 text-left transition-colors"
            >
              <span className="text-[10px] font-bold uppercase text-secondary block">
                Workers (+Team)
              </span>
              <span className="font-heading text-2xl font-black text-primary block mt-0.5">
                {workers.length} <span className="text-xs text-secondary">(+{teamMembersCount})</span>
              </span>
              <span className="text-[10px] font-bold text-emerald-700">
                ✓ {totalVerifiedWorkers} Verified • ⏳ {totalPendingWorkers} Pending
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('contractors')}
              className="bg-gray-50 hover:bg-gray-100 p-3.5 rounded-2xl border border-gray-200 text-left transition-colors"
            >
              <span className="text-[10px] font-bold uppercase text-secondary block">
                Contractors
              </span>
              <span className="font-heading text-2xl font-black text-primary block mt-0.5">
                {posters.length}
              </span>
              <span className="text-[10px] font-bold text-blue-700">
                ✓ {posters.length - totalUnverifiedPosters} Verified • {totalUnverifiedPosters} Unverified
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveTab('payments');
                setPaymentFilter('pending');
              }}
              className="bg-amber-50 hover:bg-amber-100/70 p-3.5 rounded-2xl border border-amber-200 text-left transition-colors"
            >
              <span className="text-[10px] font-bold uppercase text-amber-800 block">
                Pending Job Fees
              </span>
              <span className="font-heading text-2xl font-black text-amber-700 block mt-0.5">
                {totalPendingPayments}
              </span>
              <span className="text-[10px] font-bold text-amber-800">
                {jobs.length} total jobs
              </span>
            </button>

            <div className="bg-emerald-50 p-3.5 rounded-2xl border border-emerald-200">
              <span className="text-[10px] font-bold uppercase text-emerald-800 block">
                Platform Revenue
              </span>
              <span className="font-heading text-2xl font-black text-emerald-700 block mt-0.5">
                ₹{totalRevenue}
              </span>
              <span className="text-[10px] font-bold text-emerald-800">
                Jobs ₹{jobPostingRevenue} + Reg ₹{workerActivationRevenue}
              </span>
            </div>

            <button
              type="button"
              onClick={() => setActiveTab('referrals')}
              className="bg-blue-50 hover:bg-blue-100/70 p-3.5 rounded-2xl border border-blue-200 text-left transition-colors"
            >
              <span className="text-[10px] font-bold uppercase text-blue-800 block">
                Referral Network
              </span>
              <span className="font-heading text-2xl font-black text-blue-800 block mt-0.5">
                {referralAccounts.length} Codes
              </span>
              <span className="text-[10px] font-bold text-blue-700">
                {referralAccounts.reduce((s, a) => s + a.workersReferred + a.contractorsReferred, 0)} enrolled
              </span>
            </button>
          </div>
        </div>

        {/* Tab Navigation */}
        <div className="flex items-center gap-1.5 p-1.5 bg-white rounded-2xl border border-gray-200 shadow-2xs overflow-x-auto">
          <button
            onClick={() => setActiveTab('payments')}
            className={`min-w-[140px] py-2.5 px-3 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 ${
              activeTab === 'payments'
                ? 'bg-primary text-white shadow-xs'
                : 'text-gray-600 hover:text-primary hover:bg-gray-50'
            }`}
          >
            <Briefcase className="w-4 h-4" />
            <span>જોબ્સ & પેમેન્ટ ({jobs.length})</span>
            {totalPendingPayments > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-amber-400 text-primary text-[10px] font-black">
                {totalPendingPayments}
              </span>
            )}
          </button>

          <button
            onClick={() => setActiveTab('employees')}
            className={`min-w-[160px] py-2.5 px-3 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 ${
              activeTab === 'employees'
                ? 'bg-primary text-white shadow-xs'
                : 'text-gray-600 hover:text-primary hover:bg-gray-50'
            }`}
          >
            <ShieldCheck className="w-4 h-4" />
            <span>શ્રમિકો & ID ({workers.length})</span>
            {totalPendingWorkers > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-amber-400 text-primary text-[10px] font-black">
                {totalPendingWorkers}
              </span>
            )}
          </button>

          <button
            onClick={() => setActiveTab('contractors')}
            className={`min-w-[145px] py-2.5 px-3 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 ${
              activeTab === 'contractors'
                ? 'bg-primary text-white shadow-xs'
                : 'text-gray-600 hover:text-primary hover:bg-gray-50'
            }`}
          >
            <Building2 className="w-4 h-4" />
            <span>કોન્ટ્રાક્ટર્સ ({posters.length})</span>
            {totalUnverifiedPosters > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-blue-100 text-blue-900 text-[10px] font-black">
                {totalUnverifiedPosters}
              </span>
            )}
          </button>

          <button
            onClick={() => setActiveTab('referrals')}
            className={`min-w-[150px] py-2.5 px-3 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 ${
              activeTab === 'referrals'
                ? 'bg-primary text-white shadow-xs'
                : 'text-gray-600 hover:text-primary hover:bg-gray-50'
            }`}
          >
            <Gift className="w-4 h-4 text-amber-500" />
            <span>રેફરલ ({referralAccounts.length})</span>
            {totalPendingReferrals > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-amber-400 text-primary text-[10px] font-black">
                {totalPendingReferrals}
              </span>
            )}
          </button>

          <button
            onClick={() => setActiveTab('disputes')}
            className={`min-w-[140px] py-2.5 px-3 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 ${
              activeTab === 'disputes'
                ? 'bg-primary text-white shadow-xs'
                : 'text-gray-600 hover:text-primary hover:bg-gray-50'
            }`}
          >
            <AlertOctagon className="w-4 h-4 text-red-500" />
            <span>ફરિયાદો ({disputes.length})</span>
            {totalOpenDisputes > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-red-500 text-white text-[10px] font-black">
                {totalOpenDisputes}
              </span>
            )}
          </button>

          <button
            onClick={() => setActiveTab('privacy')}
            className={`min-w-[145px] py-2.5 px-3 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 ${
              activeTab === 'privacy'
                ? 'bg-primary text-white shadow-xs'
                : 'text-gray-600 hover:text-primary hover:bg-gray-50'
            }`}
          >
            <Shield className="w-4 h-4 text-blue-500" />
            <span>ડેટા ડિલીટ ({dataDeletionRequests.length})</span>
            {totalPendingDeletions > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-red-500 text-white text-[10px] font-black">
                {totalPendingDeletions}
              </span>
            )}
          </button>
        </div>

        {/* ════════════════════════════════════════════════════════════════════ */}
        {/* TAB 1: PAYMENTS & JOBS MANAGEMENT                                   */}
        {/* ════════════════════════════════════════════════════════════════════ */}
        {activeTab === 'payments' && (
          <div className="space-y-4">
            <div className="bg-white p-3.5 rounded-3xl border border-gray-200 shadow-2xs flex flex-col md:flex-row items-center gap-3">
              <div className="relative flex-1 w-full">
                <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="જોબનું નામ, કંપની, સ્થળ અથવા ID શોધો..."
                  className="w-full bg-gray-50 border-none rounded-2xl pl-9 pr-4 py-2 text-sm text-primary focus:ring-2 focus:ring-accent outline-none"
                />
              </div>

              <div className="flex items-center gap-1.5 flex-wrap w-full md:w-auto">
                {(
                  [
                    { id: 'all', label: `All (${jobs.length})`, activeCls: 'bg-primary text-white', idleCls: 'bg-gray-100 text-gray-600' },
                    { id: 'pending', label: `Pending (${totalPendingPayments})`, activeCls: 'bg-amber-500 text-white', idleCls: 'bg-amber-50 text-amber-800' },
                    { id: 'paid', label: `Paid (${totalApprovedPayments})`, activeCls: 'bg-emerald-600 text-white', idleCls: 'bg-emerald-50 text-emerald-800' },
                    { id: 'completed', label: 'Completed', activeCls: 'bg-blue-600 text-white', idleCls: 'bg-blue-50 text-blue-800' },
                    { id: 'cancelled', label: 'Cancelled', activeCls: 'bg-red-600 text-white', idleCls: 'bg-red-50 text-red-800' },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    onClick={() => setPaymentFilter(f.id)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                      paymentFilter === f.id ? f.activeCls : f.idleCls
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-3">
              {filteredJobs.length === 0 ? (
                <div className="bg-white p-8 rounded-3xl border border-gray-200 text-center text-gray-500 font-semibold">
                  કોઈ જોબ મળી નથી.
                </div>
              ) : (
                filteredJobs.map((job) => {
                  const fee = job.platformPostingFee || job.workersRequired * 20;
                  const isPending =
                    job.status !== 'cancelled' &&
                    (job.paymentStatus === 'pending_verification' ||
                      (job.paymentStatus === 'pending' && !job.adminApproved));
                  const isPaid = job.paymentStatus === 'paid' && job.status !== 'cancelled';
                  const isCancelled = job.status === 'cancelled' || job.paymentStatus === 'rejected';

                  return (
                    <div
                      key={job.id}
                      className="bg-white p-5 rounded-3xl border border-gray-200 shadow-2xs space-y-4 hover:border-gray-300 transition-all"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                        <div>
                          <div className="flex items-center gap-2 flex-wrap mb-1">
                            <span className="text-xs font-black uppercase text-secondary tracking-wider">
                              {job.company}
                            </span>
                            <span className="text-[10px] font-bold bg-gray-100 text-gray-600 px-2 py-0.5 rounded-md font-mono">
                              {job.id}
                            </span>
                            {isPending && (
                              <span className="text-xs font-bold bg-amber-100 text-amber-800 border border-amber-300 px-2.5 py-0.5 rounded-full flex items-center gap-1">
                                <Clock className="w-3 h-3" /> પેમેન્ટ ચકાસણી બાકી
                              </span>
                            )}
                            {isPaid && (
                              <span className="text-xs font-bold bg-emerald-100 text-emerald-800 border border-emerald-300 px-2.5 py-0.5 rounded-full flex items-center gap-1">
                                <CheckCircle2 className="w-3 h-3" /> Paid & Active
                              </span>
                            )}
                            {job.status === 'completed' && (
                              <span className="text-xs font-bold bg-blue-100 text-blue-800 border border-blue-300 px-2.5 py-0.5 rounded-full">
                                ✓ Completed
                              </span>
                            )}
                            {isCancelled && (
                              <span className="text-xs font-bold bg-red-100 text-red-800 border border-red-300 px-2.5 py-0.5 rounded-full flex items-center gap-1">
                                <XCircle className="w-3 h-3" /> Cancelled / Rejected
                              </span>
                            )}
                          </div>

                          <h3 className="font-heading text-lg font-bold text-primary leading-tight">
                            {job.title}
                          </h3>
                          <p className="text-xs text-gray-600 mt-1">
                            📍 {job.location} • 📅 {job.date} ({job.time}) • ₹{job.dailyWage}/day
                          </p>
                          <p className="text-xs text-gray-500 font-semibold mt-0.5">
                            👷 શ્રમિકો: {job.workersAssignedCount} / {job.workersRequired} ફાળવેલ
                            {job.posterPhone ? ` • 📞 ${job.posterPhone}` : ''}
                          </p>
                        </div>

                        <div className="text-left sm:text-right bg-yellow-50 border border-accent/60 p-3 rounded-2xl shrink-0">
                          <p className="text-[11px] font-bold text-gray-600 uppercase">
                            પ્લેટફોર્મ ચાર્જ
                          </p>
                          <p className="font-heading text-2xl font-black text-primary leading-none mt-0.5">
                            ₹{fee}
                          </p>
                          <p className="text-[10px] text-gray-500 font-medium">
                            {job.workersRequired} શ્રમિકો × ₹20
                          </p>
                        </div>
                      </div>

                      {/* Payment Screenshot Preview Box */}
                      <div className="bg-gray-50 p-3.5 rounded-2xl border border-gray-200 flex flex-col sm:flex-row items-center justify-between gap-3">
                        <div className="flex items-center gap-3 w-full sm:w-auto">
                          {job.paymentScreenshotUrl ? (
                            <div
                              onClick={() =>
                                openImagePreview(job.paymentScreenshotUrl!, `Payment Proof — ${job.title}`)
                              }
                              className="w-16 h-16 rounded-xl overflow-hidden border border-gray-300 cursor-pointer hover:opacity-80 transition-opacity shrink-0 bg-white"
                            >
                              <img
                                src={job.paymentScreenshotUrl}
                                alt="Payment Proof"
                                className="w-full h-full object-cover"
                              />
                            </div>
                          ) : (
                            <div className="w-16 h-16 rounded-xl bg-gray-200 border border-dashed border-gray-400 flex items-center justify-center text-[10px] text-gray-500 font-bold shrink-0">
                              No image
                            </div>
                          )}

                          <div>
                            <p className="text-xs font-bold text-primary">
                              {job.paymentScreenshotUrl
                                ? 'પેમેન્ટ સ્ક્રીનશોટ ઉપલબ્ધ છે'
                                : 'સ્ક્રીનશોટ મળ્યો નથી'}
                            </p>
                            <p className="text-[11px] text-gray-500 font-medium">
                              રકમ: ₹{fee} • કુલ જોબ ખર્ચ: ₹{job.totalJobCost}
                            </p>
                            {job.cancellationReason && (
                              <p className="text-[11px] font-bold text-red-600 mt-0.5">
                                રદ કરવાનું કારણ: {job.cancellationReason}
                              </p>
                            )}
                          </div>
                        </div>

                        {job.paymentScreenshotUrl && (
                          <Button
                            variant="outline"
                            size="md"
                            onClick={() =>
                              openImagePreview(job.paymentScreenshotUrl!, `Payment Proof — ${job.title}`)
                            }
                            leftIcon={<Eye className="w-3.5 h-3.5" />}
                            className="text-xs w-full sm:w-auto"
                          >
                            View Proof
                          </Button>
                        )}
                      </div>

                      {/* Workable Admin Actions Bar */}
                      <div className="flex items-center justify-between gap-2 pt-2 border-t border-gray-100 flex-wrap">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <button
                            type="button"
                            onClick={() => setInspectWorkersJob(job)}
                            className="px-3 py-1.5 rounded-xl bg-gray-100 hover:bg-gray-200 text-xs font-bold text-primary flex items-center gap-1"
                          >
                            <Users className="w-3.5 h-3.5" />
                            <span>Workers ({job.assignedWorkers.length})</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => setChatJob(job)}
                            className="px-3 py-1.5 rounded-xl bg-blue-50 hover:bg-blue-100 text-xs font-bold text-blue-800 flex items-center gap-1"
                          >
                            <MessageSquare className="w-3.5 h-3.5" />
                            <span>Chat ({job.chatMessages?.length || 0})</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => setEditingJob({ ...job })}
                            className="px-3 py-1.5 rounded-xl bg-gray-100 hover:bg-gray-200 text-xs font-bold text-primary flex items-center gap-1"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            <span>Edit</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => setJobToDelete(job)}
                            className="px-3 py-1.5 rounded-xl bg-red-50 hover:bg-red-100 text-xs font-bold text-red-700 flex items-center gap-1"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Delete</span>
                          </button>
                        </div>

                        <div className="flex items-center gap-2 flex-wrap">
                          {isCancelled ? (
                            <button
                              type="button"
                              onClick={() => {
                                restoreJobByAdmin(job.id);
                                showToast(`✓ "${job.title}" ફરી સક્રિય કરવામાં આવ્યું!`, 'success');
                              }}
                              className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-1.5"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              <span>Restore Job</span>
                            </button>
                          ) : (
                            <>
                              {job.status !== 'completed' && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    updateJob(job.id, { status: 'completed' });
                                    showToast(`✓ "${job.title}" Completed માર્ક થયું!`, 'success');
                                  }}
                                  className="px-3 py-2 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-800 text-xs font-bold"
                                >
                                  Mark Completed
                                </button>
                              )}

                              <Button
                                variant="danger"
                                size="md"
                                onClick={() => setJobToCancel(job)}
                                leftIcon={<X className="w-4 h-4" />}
                                className="text-xs"
                              >
                                Cancel Job
                              </Button>

                              {isPending && (
                                <Button
                                  variant="success"
                                  size="md"
                                  onClick={() => {
                                    approveJobPayment(job.id);
                                    showToast(`કામ "${job.title}" નું પેમેન્ટ મંજૂર કરવામાં આવ્યું!`, 'success');
                                  }}
                                  leftIcon={<Check className="w-4 h-4 stroke-[3]" />}
                                  className="text-xs"
                                >
                                  Approve ₹{fee}
                                </Button>
                              )}
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}

        {/* ════════════════════════════════════════════════════════════════════ */}
        {/* TAB 2: WORKERS & ID VERIFICATION                                    */}
        {/* ════════════════════════════════════════════════════════════════════ */}
        {activeTab === 'employees' && (
          <div className="space-y-4">
            <div className="bg-white p-4 rounded-3xl border border-gray-200 shadow-2xs space-y-3">
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                <div>
                  <h3 className="font-heading text-lg font-bold text-primary">
                    શ્રમિક પ્રોફાઇલ અને ID વેરિફિકેશન ({workers.length} Workers • +{teamMembersCount} Team Members)
                  </h3>
                  <p className="text-xs text-gray-500">
                    આધાર/ID નંબર, સેલ્ફી ફોટો, રેફરલ અને ₹50 ફી ચકાસીને મંજૂર કે રિજેક્ટ કરો
                  </p>
                </div>

                <div className="flex items-center gap-1 bg-gray-100 p-1 rounded-2xl flex-wrap">
                  {(
                    [
                      { id: 'all', label: `બધા (${workers.length})`, cls: 'bg-primary text-white' },
                      { id: 'pending', label: `બાકી (${totalPendingWorkers})`, cls: 'bg-amber-500 text-white' },
                      { id: 'approved', label: `મંજૂર (${totalVerifiedWorkers})`, cls: 'bg-emerald-600 text-white' },
                      { id: 'rejected', label: `રદ (${totalRejectedWorkers})`, cls: 'bg-red-600 text-white' },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      onClick={() => setWorkerFilter(f.id)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                        workerFilter === f.id ? f.cls : 'text-gray-600 hover:text-primary'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="relative">
                <Search className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={workerSearch}
                  onChange={(e) => setWorkerSearch(e.target.value)}
                  placeholder="નામ, ફોન, આધાર નંબર, શહેર અથવા કુશળતા શોધો..."
                  className="w-full bg-gray-50 border border-gray-200 rounded-2xl pl-10 pr-4 py-2 text-sm text-primary outline-none focus:border-primary"
                />
              </div>
            </div>

            {filteredWorkers.length === 0 ? (
              <div className="bg-white p-8 rounded-3xl border border-gray-200 text-center text-gray-500 font-semibold">
                કોઈ શ્રમિક મળ્યો નથી.
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {filteredWorkers.map((worker: WorkerProfile) => {
                  const idStatus = getWorkerIdStatus(worker);
                  const isApproved = worker.approvalStatus === 'approved' && idStatus === 'verified';
                  const isRejected = idStatus === 'rejected';
                  const liveRefs = getLiveReferralCountForWorker(worker);

                  return (
                    <div
                      key={worker.id}
                      className={`bg-white p-5 rounded-3xl border shadow-2xs space-y-3.5 transition-all ${
                        isRejected
                          ? 'border-red-300 ring-2 ring-red-100'
                          : !isApproved
                          ? 'border-amber-300 ring-2 ring-amber-100'
                          : 'border-gray-200'
                      }`}
                    >
                      {/* Worker Header with Selfie Photo */}
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          {worker.photoUrl ? (
                            <img
                              src={worker.photoUrl}
                              alt={worker.name}
                              onClick={() => openImagePreview(worker.photoUrl, `Selfie — ${worker.name}`)}
                              className="w-14 h-14 rounded-2xl object-cover border-2 border-primary/20 cursor-pointer hover:opacity-85 shrink-0"
                              title="Click to inspect selfie"
                            />
                          ) : (
                            <div className="w-14 h-14 rounded-2xl bg-accent/30 border border-accent flex items-center justify-center font-heading text-lg font-bold text-primary shrink-0">
                              {(worker.name || 'W').substring(0, 2).toUpperCase()}
                            </div>
                          )}

                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <h4 className="font-heading text-base font-bold text-primary truncate">
                                {worker.name || 'Unnamed Worker'}
                              </h4>
                              {isApproved ? (
                                <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200 flex items-center gap-1">
                                  <CheckCircle2 className="w-3 h-3 text-emerald-600" /> ID Verified & Approved
                                </span>
                              ) : isRejected ? (
                                <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-red-100 text-red-800 border border-red-200 flex items-center gap-1">
                                  <XCircle className="w-3 h-3 text-red-600" /> ID Rejected
                                </span>
                              ) : (
                                <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200 flex items-center gap-1">
                                  <Clock className="w-3 h-3 text-amber-600" /> Pending Verification
                                </span>
                              )}
                            </div>
                            <p className="text-xs font-bold text-emerald-700 mt-0.5">
                              📞 {worker.phone} • ₹{worker.dailyWage}/day
                            </p>
                            <p className="text-[11px] text-gray-500 truncate">
                              📍 {worker.city || 'Gujarat'} • ID: <span className="font-mono">{worker.id}</span>
                            </p>
                          </div>
                        </div>

                        <div className="text-right shrink-0">
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-accent/30 text-primary uppercase">
                            {worker.workUnitType}
                            {worker.members?.length ? ` (+${worker.members.length})` : ''}
                          </span>
                          <p className="text-[11px] font-bold text-gray-500 mt-1">
                            ★ {worker.rating} • {worker.completedJobsCount} જોબ્સ
                          </p>
                          <p className="text-[10px] font-bold text-secondary mt-0.5">
                            {worker.gender === 'female' ? 'મહિલા' : worker.gender === 'other' ? 'અન્ય' : 'પુરુષ'}
                            {worker.age ? ` • ${worker.age} વર્ષ` : ''}
                            {worker.primaryCategory ? ` • ${worker.primaryCategory}` : ''}
                            {worker.experience ? ` • ${worker.experience} yrs` : ''}
                          </p>
                        </div>
                      </div>

                      {/* ID Verification & Activation Details Box */}
                      <div className="p-3 bg-gray-50 rounded-2xl border border-gray-100 text-xs space-y-2">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <span className="font-bold text-gray-600 flex items-center gap-1">
                            <CreditCard className="w-3.5 h-3.5 text-primary" />
                            <span>{(worker.idDocumentType || 'aadhaar').toUpperCase()} Number:</span>
                          </span>
                          <span className="font-mono font-black text-primary bg-white px-2.5 py-0.5 rounded-lg border border-gray-200">
                            {worker.aadhaarNumber || 'Not Provided'}
                          </span>
                        </div>

                        {worker.idDocumentPhotoUrl && (
                          <div className="flex items-center justify-between pt-1 border-t border-gray-200/60">
                            <span className="text-gray-600 font-semibold">ID કાર્ડ ફોટો:</span>
                            <button
                              type="button"
                              onClick={() =>
                                openImagePreview(worker.idDocumentPhotoUrl!, `ID Document — ${worker.name}`)
                              }
                              className="text-xs font-bold text-blue-700 hover:text-blue-800 flex items-center gap-1 underline"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              <span>ID કાર્ડ જુઓ (View ID)</span>
                            </button>
                          </div>
                        )}

                        <div className="flex items-center justify-between pt-1 border-t border-gray-200/60">
                          <span className="font-bold text-gray-600">નોંધણી પદ્ધતિ:</span>
                          {worker.activationMethod === 'referral' ? (
                            <span className="font-bold text-blue-700 bg-blue-50 px-2 py-0.5 rounded border border-blue-200">
                              👥 રેફરલ: {liveRefs} / ૪ મિત્રો
                            </span>
                          ) : worker.activationMethod === 'paid_50' ? (
                            <span className="font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                              💳 ₹50 ઓનલાઇન ફી
                            </span>
                          ) : (
                            <span className="font-bold text-gray-600 bg-gray-100 px-2 py-0.5 rounded">
                              સામાન્ય નોંધણી
                            </span>
                          )}
                        </div>

                        {worker.paymentScreenshotUrl && (
                          <div className="flex items-center justify-between pt-1 border-t border-gray-200/60">
                            <span className="text-gray-600 font-semibold">ચુકવણી રસીદ (₹50):</span>
                            <button
                              type="button"
                              onClick={() =>
                                openImagePreview(worker.paymentScreenshotUrl!, `₹50 Receipt — ${worker.name}`)
                              }
                              className="text-xs font-bold text-blue-700 hover:text-blue-800 flex items-center gap-1 underline"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              <span>સ્ક્રીનશોટ જુઓ</span>
                            </button>
                          </div>
                        )}

                        {worker.idRejectionReason && (
                          <p className="text-[11px] font-bold text-red-600 pt-1 border-t border-red-100">
                            રદ કરવાનું કારણ: {worker.idRejectionReason}
                          </p>
                        )}
                      </div>

                      {/* Skills badges */}
                      <div className="flex flex-wrap gap-1">
                        {worker.skills.map((skill, i) => (
                          <span
                            key={i}
                            className="text-[10px] font-bold bg-gray-100 text-gray-700 px-2 py-0.5 rounded-md"
                          >
                            {skill}
                          </span>
                        ))}
                      </div>

                      {/* Workable Actions Footer */}
                      <div className="flex items-center justify-between text-xs pt-2 border-t border-gray-100 flex-wrap gap-2">
                        <div className="flex items-center gap-1.5">
                          <a
                            href={`tel:${worker.phone}`}
                            className="px-2.5 py-1.5 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-800 font-bold flex items-center gap-1"
                          >
                            <Phone className="w-3.5 h-3.5 text-emerald-600" /> Call
                          </a>
                          <button
                            type="button"
                            onClick={() => setEditingWorker({ ...worker })}
                            className="px-2.5 py-1.5 rounded-xl bg-gray-100 hover:bg-gray-200 text-primary font-bold flex items-center gap-1"
                          >
                            <Edit3 className="w-3.5 h-3.5" /> Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => setWorkerToDelete(worker)}
                            className="p-1.5 rounded-xl bg-red-50 hover:bg-red-100 text-red-600"
                            title="Delete worker"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        <div className="flex items-center gap-1.5">
                          {!isRejected && (
                            <button
                              type="button"
                              onClick={() => setWorkerToReject(worker)}
                              className="px-3 py-1.5 rounded-xl bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 font-bold flex items-center gap-1"
                            >
                              <X className="w-3.5 h-3.5" />
                              <span>Reject ID</span>
                            </button>
                          )}

                          {!isApproved && (
                            <button
                              type="button"
                              onClick={() => {
                                approveWorker(worker.id);
                                showToast(`✓ ${worker.name} નું ID અને પ્રોફાઇલ મંજૂર થયા!`, 'success');
                              }}
                              className="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold flex items-center gap-1.5 shadow-xs"
                            >
                              <Check className="w-3.5 h-3.5" />
                              <span>Verify ID & Approve</span>
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ════════════════════════════════════════════════════════════════════ */}
        {/* TAB 3: CONTRACTORS / POSTERS                                        */}
        {/* ════════════════════════════════════════════════════════════════════ */}
        {activeTab === 'contractors' && (
          <div className="space-y-4">
            <div className="bg-white p-4 rounded-3xl border border-gray-200 shadow-2xs space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <h3 className="font-heading text-lg font-bold text-primary">
                  તમામ રજિસ્ટર્ડ કોન્ટ્રાક્ટર્સ / એમ્પ્લોયર્સ ({posters.length})
                </h3>
                <div className="flex items-center gap-1 bg-gray-100 p-1 rounded-2xl">
                  {(
                    [
                      { id: 'all', label: `All (${posters.length})` },
                      { id: 'verified', label: `Verified (${posters.filter((p) => p.verified).length})` },
                      { id: 'unverified', label: `Unverified (${totalUnverifiedPosters})` },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      onClick={() => setContractorFilter(f.id)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold ${
                        contractorFilter === f.id ? 'bg-primary text-white' : 'text-gray-600'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="relative">
                <Search className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={contractorSearch}
                  onChange={(e) => setContractorSearch(e.target.value)}
                  placeholder="કંપની, નામ, ફોન અથવા શહેર શોધો..."
                  className="w-full bg-gray-50 border border-gray-200 rounded-2xl pl-10 pr-4 py-2 text-sm text-primary outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {filteredPosters.map((poster: PosterProfile) => {
                const liveJobsByPoster = jobs.filter((j) => j.posterId === poster.id);
                const jobCount = Math.max(poster.totalJobsPosted || 0, liveJobsByPoster.length);

                return (
                  <div
                    key={poster.id}
                    className="bg-white p-5 rounded-3xl border border-gray-200 shadow-2xs space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-3">
                        {poster.photoUrl ? (
                          <img
                            src={poster.photoUrl}
                            alt={poster.name}
                            onClick={() => openImagePreview(poster.photoUrl!, poster.companyName)}
                            className="w-12 h-12 rounded-2xl object-cover border border-gray-200 cursor-pointer shrink-0"
                          />
                        ) : (
                          <div className="w-12 h-12 rounded-2xl bg-primary text-accent flex items-center justify-center font-heading text-lg font-bold shrink-0">
                            {(poster.companyName || poster.name || 'C').charAt(0)}
                          </div>
                        )}
                        <div>
                          <div className="flex items-center gap-1.5">
                            <h4 className="font-heading text-base font-bold text-primary">
                              {poster.companyName || 'Company'}
                            </h4>
                            {poster.verified && (
                              <CheckCircle2 className="w-4 h-4 text-blue-600 shrink-0" />
                            )}
                          </div>
                          <p className="text-xs font-semibold text-gray-600">{poster.name}</p>
                          <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-gray-100 text-gray-700 mt-1 inline-block">
                            {poster.posterType}
                          </span>
                        </div>
                      </div>

                      <div className="text-right">
                        <span className="font-heading text-lg font-bold text-primary block leading-none">
                          {jobCount}
                        </span>
                        <span className="text-[10px] font-bold text-gray-500">કુલ જોબ્સ</span>
                      </div>
                    </div>

                    <div className="p-3 bg-gray-50 rounded-2xl border border-gray-100 text-xs font-medium space-y-1">
                      <p className="flex items-center gap-1.5 text-gray-700">
                        <Phone className="w-3.5 h-3.5 text-emerald-600" />
                        <span>{poster.phone}</span>
                      </p>
                      <p className="flex items-center gap-1.5 text-gray-700">
                        <Mail className="w-3.5 h-3.5 text-blue-600" />
                        <span>{poster.email || '—'}</span>
                      </p>
                      <p className="text-[11px] text-gray-500">
                        📍 {poster.city || 'Gujarat'}
                        {poster.aadhaarNumber ? ` • ID: ${poster.aadhaarNumber}` : ''}
                      </p>
                      <p className="text-[11px] text-secondary font-semibold">
                        ⭐ {(poster.rating || 4.8).toFixed(1)} • {poster.gender === 'female' ? 'મહિલા' : poster.gender === 'other' ? 'અન્ય' : 'પુરુષ'}
                        {poster.age ? ` • ${poster.age} વર્ષ` : ''}
                        {poster.primaryCategory ? ` • ${poster.primaryCategory}` : ''}
                        {poster.experience ? ` • ${poster.experience} yrs` : ''}
                      </p>
                    </div>

                    <div className="flex items-center justify-between pt-1 flex-wrap gap-2">
                      <div className="flex items-center gap-1.5">
                        <button
                          onClick={() => {
                            verifyPoster(poster.id);
                            showToast(
                              poster.verified ? 'કોન્ટ્રાક્ટર Unverified થયા' : '✓ કોન્ટ્રાક્ટર Verified થયા!',
                              'success'
                            );
                          }}
                          className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                            poster.verified
                              ? 'bg-blue-50 text-blue-800 border border-blue-200'
                              : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                          }`}
                        >
                          {poster.verified ? '✓ Verified' : 'Verify Contractor'}
                        </button>
                        <button
                          onClick={() => setEditingPoster({ ...poster })}
                          className="px-2.5 py-1.5 rounded-xl bg-gray-100 hover:bg-gray-200 text-xs font-bold text-primary flex items-center gap-1"
                        >
                          <Edit3 className="w-3.5 h-3.5" /> Edit
                        </button>
                        <button
                          onClick={() => setPosterToDelete(poster)}
                          className="p-1.5 rounded-xl bg-red-50 hover:bg-red-100 text-red-600"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <a
                        href={`tel:${poster.phone}`}
                        className="px-3 py-1.5 rounded-xl bg-emerald-100 text-emerald-800 hover:bg-emerald-200 transition-colors flex items-center gap-1 text-xs font-bold"
                      >
                        <Phone className="w-3.5 h-3.5" /> Call
                      </a>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* ════════════════════════════════════════════════════════════════════ */}
        {/* TAB 4: REFERRALS & PAYOUTS                                          */}
        {/* ════════════════════════════════════════════════════════════════════ */}
        {activeTab === 'referrals' && (
          <div className="space-y-5">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="bg-white p-4 rounded-3xl border border-gray-200 shadow-2xs">
                <span className="text-[11px] font-bold uppercase text-secondary block">Total Referral Codes</span>
                <span className="font-heading text-2xl font-black text-primary">{referralAccounts.length}</span>
              </div>
              <div className="bg-white p-4 rounded-3xl border border-gray-200 shadow-2xs">
                <span className="text-[11px] font-bold uppercase text-secondary block">Workers Enrolled (₹20)</span>
                <span className="font-heading text-2xl font-black text-emerald-700">
                  {referralAccounts.reduce((s, a) => s + a.workersReferred, 0)}
                </span>
              </div>
              <div className="bg-white p-4 rounded-3xl border border-gray-200 shadow-2xs">
                <span className="text-[11px] font-bold uppercase text-secondary block">Contractors Enrolled (₹100)</span>
                <span className="font-heading text-2xl font-black text-blue-700">
                  {referralAccounts.reduce((s, a) => s + a.contractorsReferred, 0)}
                </span>
              </div>
              <div className="bg-white p-4 rounded-3xl border border-gray-200 shadow-2xs">
                <span className="text-[11px] font-bold uppercase text-secondary block">Total Referral Earnings</span>
                <span className="font-heading text-2xl font-black text-amber-700">
                  ₹{referralAccounts.reduce((s, a) => s + a.totalEarned, 0)}
                </span>
              </div>
            </div>

            {/* Add Person & Assign Referral Code Form */}
            <div className="bg-white p-5 rounded-3xl border border-gray-200 shadow-2xs space-y-4">
              <div className="flex items-center gap-2">
                <div className="w-9 h-9 rounded-xl bg-amber-100 text-amber-800 flex items-center justify-center">
                  <UserPlus className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-heading text-base font-extrabold text-primary">
                    નવા વ્યક્તિને રેફરલ કોડ આપો (Add Person & Assign Referral Code)
                  </h3>
                  <p className="text-xs text-secondary font-medium">
                    તેમના દ્વારા જોડાનાર મજૂર દીઠ ₹૨૦ અને કોન્ટ્રાક્ટર દીઠ ₹૧૦૦ મળશે.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-secondary uppercase mb-1">નામ (Name) *</label>
                  <input
                    type="text"
                    value={refName}
                    onChange={(e) => setRefName(e.target.value)}
                    placeholder="દા.ત. રાજેશ પટેલ"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-gray-50 border border-gray-200 text-sm font-semibold focus:border-primary outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-secondary uppercase mb-1">ફોન નંબર (Phone) *</label>
                  <input
                    type="tel"
                    maxLength={10}
                    value={refPhone}
                    onChange={(e) => setRefPhone(e.target.value.replace(/\D/g, ''))}
                    placeholder="9825012345"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-gray-50 border border-gray-200 text-sm font-semibold focus:border-primary outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-secondary uppercase mb-1">પ્રકાર (Role)</label>
                  <select
                    value={refRole}
                    onChange={(e) => setRefRole(e.target.value as 'partner' | 'worker' | 'job_poster')}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-gray-50 border border-gray-200 text-sm font-semibold focus:border-primary outline-none"
                  >
                    <option value="partner">પાર્ટનર / પ્રમોટર (Partner)</option>
                    <option value="worker">શ્રમિક (Worker)</option>
                    <option value="job_poster">કોન્ટ્રાક્ટર (Contractor)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-secondary uppercase mb-1">કસ્ટમ કોડ (Optional)</label>
                  <input
                    type="text"
                    maxLength={12}
                    value={refCustomCode}
                    onChange={(e) => setRefCustomCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
                    placeholder="ખાલી રાખો તો Auto"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-gray-50 border border-gray-200 text-sm font-bold uppercase focus:border-primary outline-none"
                  />
                </div>
              </div>

              <div className="flex justify-end">
                <Button
                  variant="primary"
                  size="md"
                  onClick={() => {
                    if (!refName.trim() || refPhone.trim().length < 10) {
                      showToast('કૃપા કરીને નામ અને 10 અંકનો ફોન નંબર દાખલ કરો', 'error');
                      return;
                    }
                    const res = adminAddReferralPerson({
                      ownerName: refName,
                      ownerPhone: refPhone,
                      ownerRole: refRole,
                      customCode: refCustomCode || undefined,
                    });
                    if (res.success) {
                      showToast(`✓ ${refName} ને રેફરલ કોડ ${res.code} આપવામાં આવ્યો!`, 'success');
                      setRefName('');
                      setRefPhone('');
                      setRefCustomCode('');
                    } else {
                      showToast(res.error || 'કોડ બનાવવામાં ભૂલ થઈ', 'error');
                    }
                  }}
                >
                  + રેફરલ કોડ બનાવો (Create & Assign Code)
                </Button>
              </div>
            </div>

            {/* Search & Filter Referrals */}
            <div className="bg-white p-3.5 rounded-3xl border border-gray-200 shadow-2xs flex flex-col sm:flex-row items-center gap-3">
              <div className="relative flex-1 w-full">
                <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={referralSearch}
                  onChange={(e) => setReferralSearch(e.target.value)}
                  placeholder="રેફરલ કોડ, નામ અથવા ફોન શોધો..."
                  className="w-full bg-gray-50 border-none rounded-2xl pl-9 pr-4 py-2 text-sm text-primary outline-none"
                />
              </div>
              <div className="flex items-center gap-1 flex-wrap">
                {(
                  [
                    { id: 'all', label: 'All' },
                    { id: 'pending_verification', label: `Pending (${totalPendingReferrals})` },
                    { id: 'verified', label: 'Verified' },
                    { id: 'paid', label: 'Paid' },
                    { id: 'unverified', label: 'Unverified' },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    onClick={() => setReferralFilter(f.id)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold ${
                      referralFilter === f.id ? 'bg-primary text-white' : 'bg-gray-100 text-gray-600'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            {/* All Referral Codes List */}
            {filteredReferrals.length === 0 ? (
              <div className="bg-white rounded-3xl p-8 border border-gray-200 text-center text-sm text-secondary font-semibold">
                કોઈ રેફરલ કોડ મળ્યો નથી.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                {filteredReferrals.map((acc) => {
                  const isExpanded = Boolean(expandedReferralIds[acc.id]);
                  return (
                    <div
                      key={acc.id}
                      className="bg-white rounded-3xl p-4 border border-gray-200 shadow-2xs space-y-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-heading text-lg font-black text-primary bg-accent/40 px-2.5 py-0.5 rounded-xl border border-accent">
                              {acc.code}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                navigator.clipboard?.writeText(acc.code);
                                showToast(`કોડ ${acc.code} કોપી થયો!`, 'success');
                              }}
                              className="p-1.5 rounded-lg bg-gray-100 hover:bg-gray-200 text-gray-700"
                              title="Copy code"
                            >
                              <Copy className="w-3.5 h-3.5" />
                            </button>
                            <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-gray-100 text-gray-600">
                              {acc.source === 'admin_assigned' ? 'Admin Assigned' : 'Profile Generated'}
                            </span>
                          </div>
                          <h4 className="font-bold text-sm text-primary mt-1.5">
                            {acc.ownerName} • <span className="text-secondary">+91 {acc.ownerPhone}</span>
                          </h4>
                        </div>

                        <span
                          className={`px-2.5 py-1 rounded-full text-[10px] font-black uppercase ${
                            acc.payoutStatus === 'paid'
                              ? 'bg-emerald-100 text-emerald-800'
                              : acc.payoutStatus === 'verified'
                              ? 'bg-green-100 text-green-800'
                              : acc.payoutStatus === 'pending_verification'
                              ? 'bg-blue-100 text-blue-800'
                              : 'bg-amber-100 text-amber-900'
                          }`}
                        >
                          {acc.payoutStatus}
                        </span>
                      </div>

                      <div className="grid grid-cols-4 gap-2 text-center bg-gray-50 p-2.5 rounded-2xl border border-gray-100">
                        <div>
                          <span className="text-[10px] font-bold text-secondary block">Workers</span>
                          <span className="font-heading text-base font-black text-emerald-700">
                            {acc.workersReferred}
                          </span>
                        </div>
                        <div>
                          <span className="text-[10px] font-bold text-secondary block">Contractors</span>
                          <span className="font-heading text-base font-black text-blue-700">
                            {acc.contractorsReferred}
                          </span>
                        </div>
                        <div>
                          <span className="text-[10px] font-bold text-secondary block">Total Joined</span>
                          <span className="font-heading text-base font-black text-primary">
                            {acc.workersReferred + acc.contractorsReferred}
                          </span>
                        </div>
                        <div>
                          <span className="text-[10px] font-bold text-secondary block">Earned</span>
                          <span className="font-heading text-base font-black text-amber-700">
                            ₹{acc.totalEarned}
                          </span>
                        </div>
                      </div>

                      {/* Expandable Enrollments Drawer */}
                      {acc.enrollments && acc.enrollments.length > 0 && (
                        <div>
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedReferralIds((prev) => ({ ...prev, [acc.id]: !isExpanded }))
                            }
                            className="w-full py-1.5 px-3 rounded-xl bg-gray-50 hover:bg-gray-100 text-xs font-bold text-primary flex items-center justify-between border border-gray-200"
                          >
                            <span>જોડાયેલા લોકોની યાદી ({acc.enrollments.length})</span>
                            {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                          </button>

                          {isExpanded && (
                            <div className="mt-2 space-y-1.5 max-h-44 overflow-y-auto pr-1">
                              {acc.enrollments.map((enr) => (
                                <div
                                  key={enr.id}
                                  className="flex items-center justify-between bg-gray-50 px-3 py-1.5 rounded-xl border border-gray-200 text-xs"
                                >
                                  <div>
                                    <p className="font-bold text-primary">{enr.name}</p>
                                    <p className="text-[10px] text-secondary">
                                      +91 {enr.phone} • {enr.role}
                                    </p>
                                  </div>
                                  <span className="font-black text-emerald-700">+₹{enr.rewardAmount}</span>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        {acc.upiScannerUrl ? (
                          <button
                            type="button"
                            onClick={() =>
                              openImagePreview(acc.upiScannerUrl!, `UPI Scanner — ${acc.ownerName} (${acc.code})`)
                            }
                            className="px-3 py-1.5 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-800 text-xs font-bold flex items-center gap-1.5 border border-blue-200"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>View UPI Scanner</span>
                          </button>
                        ) : (
                          <span className="text-[11px] font-semibold text-amber-700">
                            ⚠️ UPI સ્કેનર અપલોડ બાકી
                          </span>
                        )}

                        <div className="flex items-center gap-1.5 flex-wrap">
                          {acc.payoutStatus !== 'verified' && acc.payoutStatus !== 'paid' && (
                            <button
                              type="button"
                              onClick={() => {
                                verifyReferralPayout(acc.code, 'verified');
                                showToast(`✓ ${acc.code} નું UPI ચકાસાયું (Verified)!`, 'success');
                              }}
                              className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1"
                            >
                              <Check className="w-3.5 h-3.5" />
                              <span>Verify</span>
                            </button>
                          )}
                          {acc.payoutStatus !== 'paid' && (
                            <button
                              type="button"
                              onClick={() => {
                                verifyReferralPayout(acc.code, 'paid');
                                showToast(`✓ ${acc.code} ને પેમેન્ટ ચૂકવાયેલ તરીકે માર્ક કર્યું!`, 'success');
                              }}
                              className="px-3 py-1.5 rounded-xl bg-primary hover:bg-primary/90 text-white text-xs font-bold flex items-center gap-1"
                            >
                              <IndianRupee className="w-3.5 h-3.5" />
                              <span>Mark Paid</span>
                            </button>
                          )}
                          {acc.payoutStatus !== 'unverified' && (
                            <button
                              type="button"
                              onClick={() => {
                                verifyReferralPayout(acc.code, 'unverified');
                                showToast(`${acc.code} ને Unverified પર રીસેટ કર્યું`, 'info');
                              }}
                              className="px-2.5 py-1.5 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-700 text-xs font-bold"
                            >
                              Reset
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              adminDeleteReferral(acc.code);
                              showToast(`રેફરલ કોડ ${acc.code} ડિલીટ કર્યો`, 'info');
                            }}
                            className="p-1.5 rounded-xl bg-red-50 hover:bg-red-100 text-red-600"
                            title="Delete referral account"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ════════════════════════════════════════════════════════════════════ */}
        {/* TAB 5: DISPUTES RESOLUTION DESK                                     */}
        {/* ════════════════════════════════════════════════════════════════════ */}
        {activeTab === 'disputes' && (
          <div className="space-y-4">
            <div className="bg-white p-4 rounded-3xl border border-gray-200 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="font-heading text-lg font-bold text-primary">
                  શ્રમિક વિવાદ અને ફરિયાદો (Reported Disputes — {disputes.length})
                </h3>
                <p className="text-xs text-gray-500">
                  Dispute resolution desk for lemonabuses@gmail.com
                </p>
              </div>

              <div className="flex items-center gap-1 bg-gray-100 p-1 rounded-2xl flex-wrap">
                {(['all', 'open', 'investigating', 'resolved', 'dismissed'] as const).map((st) => (
                  <button
                    key={st}
                    onClick={() => setDisputeFilter(st)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold capitalize ${
                      disputeFilter === st ? 'bg-primary text-white' : 'text-gray-600'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
            </div>

            {filteredDisputes.length === 0 ? (
              <div className="bg-white p-8 rounded-3xl border border-gray-200 text-center text-gray-500 font-semibold">
                આ કેટેગરીમાં કોઈ ફરિયાદ નથી.
              </div>
            ) : (
              <div className="space-y-3">
                {filteredDisputes.map((disp: DisputeRecord) => {
                  const noteVal = disputeNotes[disp.id] ?? disp.adminNote ?? '';
                  return (
                    <div
                      key={disp.id}
                      className="bg-white p-5 rounded-3xl border border-red-200 shadow-2xs space-y-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-xs font-black uppercase text-red-700 bg-red-100 px-2 py-0.5 rounded">
                              {disp.ticketId}
                            </span>
                            <span
                              className={`text-[10px] font-black uppercase px-2.5 py-0.5 rounded-full ${
                                disp.status === 'resolved'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : disp.status === 'investigating'
                                  ? 'bg-amber-100 text-amber-800'
                                  : disp.status === 'dismissed'
                                  ? 'bg-gray-100 text-gray-700'
                                  : 'bg-red-100 text-red-800'
                              }`}
                            >
                              {disp.status}
                            </span>
                            <span className="text-xs font-bold text-gray-500">{disp.createdAt}</span>
                          </div>
                          <h4 className="font-heading text-base font-bold text-primary mt-1">
                            {disp.category}
                          </h4>
                          <p className="text-xs text-gray-600">
                            સંબંધિત જોબ: <strong>{disp.jobTitle}</strong> ({disp.company})
                          </p>
                        </div>

                        <div className="text-right shrink-0">
                          <span className="text-xs font-bold text-gray-500 uppercase block">
                            વિવાદિત રકમ
                          </span>
                          <span className="font-heading text-xl font-bold text-red-600">
                            ₹{disp.disputedAmount}
                          </span>
                        </div>
                      </div>

                      <div className="p-3 bg-red-50/60 rounded-2xl border border-red-100 text-xs text-gray-800 leading-relaxed space-y-1.5">
                        <p>
                          <strong>ફરિયાદી શ્રમિક:</strong> {disp.workerName} (📞 {disp.workerPhone})
                        </p>
                        <p>
                          <strong>વિગત:</strong> {disp.statement}
                        </p>
                        {disp.audioUrl && (
                          <div className="pt-1">
                            <p className="font-bold text-primary mb-1">ઓડિયો પુરાવો (Voice Note):</p>
                            <audio src={disp.audioUrl} controls className="w-full h-8" />
                          </div>
                        )}
                      </div>

                      {/* Admin Resolution Note & Status Actions */}
                      <div className="space-y-2 pt-1">
                        <div className="flex flex-col sm:flex-row gap-2">
                          <input
                            type="text"
                            value={noteVal}
                            onChange={(e) =>
                              setDisputeNotes((prev) => ({ ...prev, [disp.id]: e.target.value }))
                            }
                            placeholder="એડમિન નોંધ લખો (Admin resolution note)..."
                            className="flex-1 px-3.5 py-2 rounded-xl bg-gray-50 border border-gray-200 text-xs font-semibold text-primary outline-none"
                          />
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {(['open', 'investigating', 'resolved', 'dismissed'] as const).map(
                              (st) => (
                                <button
                                  key={st}
                                  type="button"
                                  onClick={() => {
                                    updateDisputeStatus(disp.id, st, noteVal);
                                    showToast(`✓ ટિકિટ ${disp.ticketId} નું સ્ટેટસ "${st}" થયું!`, 'success');
                                  }}
                                  className={`px-2.5 py-1.5 rounded-xl text-xs font-bold capitalize border transition-all ${
                                    disp.status === st
                                      ? 'bg-primary text-white border-primary'
                                      : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'
                                  }`}
                                >
                                  {st}
                                </button>
                              )
                            )}
                          </div>
                        </div>

                        <div className="flex items-center justify-end gap-2">
                          <a
                            href={`tel:${disp.workerPhone}`}
                            className="px-3 py-1.5 rounded-xl bg-emerald-100 text-emerald-800 text-xs font-bold flex items-center gap-1"
                          >
                            <Phone className="w-3.5 h-3.5" /> Call Worker
                          </a>
                          <a
                            href={`mailto:lemonabuses@gmail.com?subject=Resolution%20for%20${disp.ticketId}&body=Status:%20${disp.status}%0ANote:%20${encodeURIComponent(noteVal)}`}
                            className="px-3 py-1.5 rounded-xl bg-primary text-white text-xs font-bold flex items-center gap-1.5 hover:bg-primary/90"
                          >
                            <Mail className="w-3.5 h-3.5" /> Email Report
                          </a>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ════════════════════════════════════════════════════════════════════ */}
        {/* TAB 6: DATA DELETION & PRIVACY REQUESTS                             */}
        {/* ════════════════════════════════════════════════════════════════════ */}
        {activeTab === 'privacy' && (
          <div className="space-y-4">
            <div className="bg-white p-4 rounded-3xl border border-gray-200 shadow-2xs">
              <h3 className="font-heading text-lg font-bold text-primary">
                વપરાશકર્તા ડેટા ડિલીટ વિનંતીઓ (Data Deletion Requests — {dataDeletionRequests.length})
              </h3>
              <p className="text-xs text-gray-500">
                વિનંતી પ્રોસેસ કરવાથી સંબંધિત શ્રમિક/કોન્ટ્રાક્ટરનો ડેટા સિસ્ટમમાંથી હટાવી દેવામાં આવશે.
              </p>
            </div>

            {dataDeletionRequests.length === 0 ? (
              <div className="bg-white p-8 rounded-3xl border border-gray-200 text-center text-sm text-secondary font-semibold">
                હાલમાં કોઈ ડેટા ડિલીટ વિનંતી નથી.
              </div>
            ) : (
              <div className="space-y-3">
                {dataDeletionRequests.map((req) => (
                  <div
                    key={req.id}
                    className="bg-white p-5 rounded-3xl border border-gray-200 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span
                          className={`text-[10px] font-black uppercase px-2.5 py-0.5 rounded-full ${
                            req.status === 'processed'
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-amber-100 text-amber-900'
                          }`}
                        >
                          {req.status}
                        </span>
                        <span className="text-xs font-bold text-secondary uppercase">{req.role}</span>
                        <span className="text-xs text-gray-400">
                          {new Date(req.requestedAt).toLocaleString()}
                        </span>
                      </div>
                      <h4 className="font-bold text-base text-primary">
                        {req.name} • 📞 {req.phone}
                      </h4>
                      <p className="text-xs text-gray-600">{req.reason}</p>
                      {req.adminNote && (
                        <p className="text-[11px] font-bold text-emerald-700">
                          ✓ {req.adminNote}
                        </p>
                      )}
                    </div>

                    {req.status === 'pending' && (
                      <Button
                        variant="danger"
                        size="md"
                        onClick={() => {
                          processDataDeletionRequest(req.id, 'Account & profile data erased by Admin');
                          showToast(`✓ ${req.name} નો ડેટા ડિલીટ કરી વિનંતી પૂર્ણ કરી!`, 'success');
                        }}
                      >
                        Process & Delete User Data
                      </Button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </main>

      {/* ════════════════════════════════════════════════════════════════════ */}
      {/* MODALS & DIALOGS                                                    */}
      {/* ════════════════════════════════════════════════════════════════════ */}

      {/* Full Image Preview Modal */}
      <Dialog
        isOpen={!!previewImageUrl}
        onClose={() => setPreviewImageUrl(null)}
        title={previewTitle}
        confirmText="બંધ કરો (Close)"
        onConfirm={() => setPreviewImageUrl(null)}
      >
        {previewImageUrl && (
          <div className="space-y-3">
            <div className="max-h-[60vh] overflow-y-auto rounded-2xl border border-gray-200 bg-black flex items-center justify-center p-2">
              <img
                src={previewImageUrl}
                alt={previewTitle}
                className="max-h-[55vh] max-w-full object-contain rounded-lg"
              />
            </div>
          </div>
        )}
      </Dialog>

      {/* Inspect Assigned Workers Modal */}
      <Dialog
        isOpen={!!inspectWorkersJob}
        onClose={() => setInspectWorkersJob(null)}
        title={`ફાળવેલ શ્રમિકો — ${inspectWorkersJob?.title || ''}`}
        confirmText="બંધ કરો"
        onConfirm={() => setInspectWorkersJob(null)}
      >
        {inspectWorkersJob && (
          <div className="space-y-2.5 max-h-[60vh] overflow-y-auto">
            {inspectWorkersJob.assignedWorkers.length === 0 ? (
              <p className="text-xs text-gray-500 text-center py-6">હજુ કોઈ શ્રમિક જોડાયેલ નથી.</p>
            ) : (
              inspectWorkersJob.assignedWorkers.map((aw) => (
                <div
                  key={aw.workerId}
                  className="p-3 bg-gray-50 rounded-2xl border border-gray-200 flex items-center justify-between gap-2"
                >
                  <div>
                    <p className="text-sm font-bold text-primary">{aw.workerName}</p>
                    <p className="text-[11px] text-secondary">
                      {aw.skills.join(', ')} {aw.phone ? `• 📞 ${aw.phone}` : ''}
                    </p>
                    {aw.checkedInAt && (
                      <p className="text-[10px] font-bold text-purple-700">
                        ✓ Checked-in at {aw.checkedInAt}
                      </p>
                    )}
                  </div>
                  <span className="text-[11px] font-black uppercase px-2.5 py-1 rounded-full bg-white border border-gray-200 text-primary">
                    {aw.status}
                  </span>
                </div>
              ))
            )}
          </div>
        )}
      </Dialog>

      {/* Edit Job Modal */}
      <Dialog
        isOpen={!!editingJob}
        onClose={() => setEditingJob(null)}
        title="જોબ વિગત સુધારો (Edit Job)"
        confirmText="સાચવો (Save)"
        cancelText="રદ કરો"
        onConfirm={() => {
          if (!editingJob) return;
          updateJob(editingJob.id, {
            title: editingJob.title,
            company: editingJob.company,
            location: editingJob.location,
            dailyWage: editingJob.dailyWage,
            workersRequired: editingJob.workersRequired,
            date: editingJob.date,
            time: editingJob.time,
            transportProvided: editingJob.transportProvided,
            description: editingJob.description,
          });
          showToast('✓ જોબ વિગતો અપડેટ થઈ ગઈ!', 'success');
          setEditingJob(null);
        }}
      >
        {editingJob && (
          <div className="space-y-3 max-h-[60vh] overflow-y-auto pr-1 text-xs">
            <div>
              <label className="font-bold text-secondary block mb-1">Job Title</label>
              <input
                type="text"
                value={editingJob.title}
                onChange={(e) => setEditingJob({ ...editingJob, title: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-gray-50 border border-gray-200 font-bold text-primary"
              />
            </div>
            <div>
              <label className="font-bold text-secondary block mb-1">Company</label>
              <input
                type="text"
                value={editingJob.company}
                onChange={(e) => setEditingJob({ ...editingJob, company: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-gray-50 border border-gray-200 font-bold text-primary"
              />
            </div>
            <div>
              <label className="font-bold text-secondary block mb-1">Location</label>
              <input
                type="text"
                value={editingJob.location}
                onChange={(e) => setEditingJob({ ...editingJob, location: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-gray-50 border border-gray-200 font-bold text-primary"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="font-bold text-secondary block mb-1">Daily Wage (₹)</label>
                <input
                  type="number"
                  value={editingJob.dailyWage}
                  onChange={(e) =>
                    setEditingJob({ ...editingJob, dailyWage: parseInt(e.target.value) || 0 })
                  }
                  className="w-full px-3 py-2 rounded-xl bg-gray-50 border border-gray-200 font-bold text-primary"
                />
              </div>
              <div>
                <label className="font-bold text-secondary block mb-1">Workers Required</label>
                <input
                  type="number"
                  min={1}
                  value={editingJob.workersRequired}
                  onChange={(e) =>
                    setEditingJob({
                      ...editingJob,
                      workersRequired: Math.max(1, parseInt(e.target.value) || 1),
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl bg-gray-50 border border-gray-200 font-bold text-primary"
                />
              </div>
            </div>
            <div>
              <label className="font-bold text-secondary block mb-1">Description</label>
              <textarea
                rows={3}
                value={editingJob.description}
                onChange={(e) => setEditingJob({ ...editingJob, description: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-gray-50 border border-gray-200 font-semibold text-primary"
              />
            </div>
          </div>
        )}
      </Dialog>

      {/* Cancel Job Dialog */}
      <Dialog
        isOpen={!!jobToCancel}
        onClose={() => setJobToCancel(null)}
        title="કામ રદ કરવું છે? (Cancel Job)"
        confirmText="હા, કામ રદ કરો"
        confirmVariant="danger"
        cancelText="પાછા જાઓ"
        onConfirm={() => {
          if (!jobToCancel) return;
          cancelJobByAdmin(jobToCancel.id, cancelReason);
          showToast(`કામ "${jobToCancel.title}" સફળતાપૂર્વક રદ કરવામાં આવ્યું.`, 'info');
          setJobToCancel(null);
        }}
      >
        {jobToCancel && (
          <div className="space-y-3">
            <p className="text-sm text-gray-700">
              શું તમે ખરેખર <strong>"{jobToCancel.title}"</strong> ({jobToCancel.company}) રદ કરવા માંગો છો?
            </p>
            <textarea
              rows={2}
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 text-xs text-primary outline-none"
            />
          </div>
        )}
      </Dialog>

      {/* Delete Job Dialog */}
      <Dialog
        isOpen={!!jobToDelete}
        onClose={() => setJobToDelete(null)}
        title="જોબ કાયમ માટે ડિલીટ કરો?"
        confirmText="ડિલીટ કરો"
        confirmVariant="danger"
        cancelText="રદ કરો"
        onConfirm={() => {
          if (!jobToDelete) return;
          deleteJob(jobToDelete.id);
          showToast(`જોબ "${jobToDelete.title}" ડિલીટ કરવામાં આવી.`, 'info');
          setJobToDelete(null);
        }}
      >
        <p className="text-sm text-gray-700">
          શું તમે "{jobToDelete?.title}" ને તમામ ડિવાઇસીસમાંથી હટાવવા માંગો છો?
        </p>
      </Dialog>

      {/* Reject Worker ID Dialog */}
      <Dialog
        isOpen={!!workerToReject}
        onClose={() => setWorkerToReject(null)}
        title="શ્રમિક ID રદ કરો (Reject ID)"
        confirmText="Reject ID"
        confirmVariant="danger"
        cancelText="પાછા જાઓ"
        onConfirm={() => {
          if (!workerToReject) return;
          rejectWorker(workerToReject.id, workerRejectReason);
          showToast(`${workerToReject.name} નું ID રિજેક્ટ થયું.`, 'info');
          setWorkerToReject(null);
        }}
      >
        {workerToReject && (
          <div className="space-y-3">
            <p className="text-sm text-gray-700">
              શ્રમિક <strong>{workerToReject.name}</strong> ને સુધારવા માટે કારણ જણાવો:
            </p>
            <textarea
              rows={2}
              value={workerRejectReason}
              onChange={(e) => setWorkerRejectReason(e.target.value)}
              className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 text-xs text-primary outline-none"
            />
          </div>
        )}
      </Dialog>

      {/* Edit Worker Modal */}
      <Dialog
        isOpen={!!editingWorker}
        onClose={() => setEditingWorker(null)}
        title="શ્રમિક વિગત સુધારો (Edit Worker)"
        confirmText="સાચવો (Save)"
        cancelText="રદ કરો"
        onConfirm={() => {
          if (!editingWorker) return;
          adminUpdateWorker(editingWorker.id, {
            name: editingWorker.name,
            phone: editingWorker.phone,
            gender: editingWorker.gender,
            age: editingWorker.age,
            primaryCategory: editingWorker.primaryCategory,
            experience: editingWorker.experience,
            rating: editingWorker.rating,
            city: editingWorker.city,
            dailyWage: editingWorker.dailyWage,
            aadhaarNumber: editingWorker.aadhaarNumber,
            idDocumentType: editingWorker.idDocumentType,
            idVerificationStatus: editingWorker.idVerificationStatus,
            idVerified: editingWorker.idVerificationStatus === 'verified',
            approvalStatus: editingWorker.approvalStatus,
          });
          showToast(`✓ ${editingWorker.name} ની વિગતો અપડેટ થઈ!`, 'success');
          setEditingWorker(null);
        }}
      >
        {editingWorker && (
          <div className="space-y-3 max-h-[60vh] overflow-y-auto pr-1 text-xs">
            <div>
              <label className="font-bold text-secondary block mb-1">Full Name</label>
              <input
                type="text"
                value={editingWorker.name}
                onChange={(e) => setEditingWorker({ ...editingWorker, name: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-gray-50 border border-gray-200 font-bold text-primary"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="font-bold text-secondary block mb-1">Phone</label>
                <input
                  type="text"
                  value={editingWorker.phone}
                  onChange={(e) => setEditingWorker({ ...editingWorker, phone: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-gray-50 border border-gray-200 font-bold text-primary"
                />
              </div>
              <div>
                <label className="font-bold text-secondary block mb-1">Daily Wage (₹)</label>
                <input
                  type="number"
                  value={editingWorker.dailyWage}
                  onChange={(e) =>
                    setEditingWorker({
                      ...editingWorker,
                      dailyWage: parseInt(e.target.value) || 0,
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl bg-gray-50 border border-gray-200 font-bold text-primary"
                />
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="font-bold text-secondary block mb-1">Gender</label>
                <select
                  value={editingWorker.gender || 'male'}
                  onChange={(e) =>
                    setEditingWorker({ ...editingWorker, gender: e.target.value as GenderOption })
                  }
                  className="w-full px-2.5 py-2 rounded-xl bg-gray-50 border border-gray-200 font-bold text-primary"
                >
                  <option value="male">Male</option>
                  <option value="female">Female</option>
                  <option value="other">Other</option>
                </select>
              </div>
              <div>
                <label className="font-bold text-secondary block mb-1">Age</label>
                <input
                  type="number"
                  min={16}
                  max={85}
                  value={editingWorker.age || ''}
                  onChange={(e) =>
                    setEditingWorker({
                      ...editingWorker,
                      age: parseInt(e.target.value, 10) || undefined,
                    })
                  }
                  className="w-full px-2.5 py-2 rounded-xl bg-gray-50 border border-gray-200 font-bold text-primary"
                />
              </div>
              <div>
                <label className="font-bold text-secondary block mb-1">Rating</label>
                <input
                  type="number"
                  step="0.1"
                  min={1}
                  max={5}
                  value={editingWorker.rating}
                  onChange={(e) =>
                    setEditingWorker({
                      ...editingWorker,
                      rating: Math.min(5, Math.max(1, parseFloat(e.target.value) || 5)),
                    })
                  }
                  className="w-full px-2.5 py-2 rounded-xl bg-gray-50 border border-gray-200 font-bold text-primary"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="font-bold text-secondary block mb-1">Category</label>
                <select
                  value={editingWorker.primaryCategory || 'general_labour'}
                  onChange={(e) =>
                    setEditingWorker({
                      ...editingWorker,
                      primaryCategory: e.target.value as SkillCategory,
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl bg-gray-50 border border-gray-200 font-bold text-primary"
                >
                  <option value="general_labour">General Labour</option>
                  <option value="construction">Construction</option>
                  <option value="household">Household</option>
                  <option value="loading">Loading</option>
                  <option value="other">Other</option>
                </select>
              </div>
              <div>
                <label className="font-bold text-secondary block mb-1">Experience</label>
                <select
                  value={editingWorker.experience || '1-3'}
                  onChange={(e) =>
                    setEditingWorker({
                      ...editingWorker,
                      experience: e.target.value as ExperienceLevel,
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl bg-gray-50 border border-gray-200 font-bold text-primary"
                >
                  <option value="0-1">0–1 yrs</option>
                  <option value="1-3">1–3 yrs</option>
                  <option value="3-5">3–5 yrs</option>
                  <option value="5+">5+ yrs</option>
                </select>
              </div>
            </div>
            <div>
              <label className="font-bold text-secondary block mb-1">City</label>
              <select
                value={GUJARAT_CITIES.includes(editingWorker.city) ? editingWorker.city : '__custom__'}
                onChange={(e) => {
                  if (e.target.value !== '__custom__') {
                    setEditingWorker({ ...editingWorker, city: e.target.value });
                  }
                }}
                className="w-full px-3 py-2 rounded-xl bg-gray-50 border border-gray-200 font-bold text-primary"
              >
                {GUJARAT_CITIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
                {!GUJARAT_CITIES.includes(editingWorker.city) && (
                  <option value="__custom__">{editingWorker.city}</option>
                )}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="font-bold text-secondary block mb-1">ID Type</label>
                <select
                  value={editingWorker.idDocumentType || 'aadhaar'}
                  onChange={(e) =>
                    setEditingWorker({
                      ...editingWorker,
                      idDocumentType: e.target.value as IdDocumentType,
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl bg-gray-50 border border-gray-200 font-bold text-primary"
                >
                  <option value="aadhaar">Aadhaar</option>
                  <option value="voter_id">Voter ID</option>
                  <option value="pan">PAN</option>
                  <option value="driving_license">DL</option>
                </select>
              </div>
              <div>
                <label className="font-bold text-secondary block mb-1">ID Number</label>
                <input
                  type="text"
                  value={editingWorker.aadhaarNumber || ''}
                  onChange={(e) =>
                    setEditingWorker({ ...editingWorker, aadhaarNumber: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-xl bg-gray-50 border border-gray-200 font-mono font-bold text-primary"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="font-bold text-secondary block mb-1">ID Verification</label>
                <select
                  value={getWorkerIdStatus(editingWorker)}
                  onChange={(e) =>
                    setEditingWorker({
                      ...editingWorker,
                      idVerificationStatus: e.target.value as IdVerificationStatus,
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl bg-gray-50 border border-gray-200 font-bold text-primary"
                >
                  <option value="verified">Verified</option>
                  <option value="pending">Pending</option>
                  <option value="rejected">Rejected</option>
                  <option value="unverified">Unverified</option>
                </select>
              </div>
              <div>
                <label className="font-bold text-secondary block mb-1">Account Approval</label>
                <select
                  value={editingWorker.approvalStatus || 'pending_approval'}
                  onChange={(e) =>
                    setEditingWorker({
                      ...editingWorker,
                      approvalStatus: e.target.value as 'approved' | 'pending_approval',
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl bg-gray-50 border border-gray-200 font-bold text-primary"
                >
                  <option value="approved">Approved</option>
                  <option value="pending_approval">Pending Approval</option>
                </select>
              </div>
            </div>
          </div>
        )}
      </Dialog>

      {/* Delete Worker Dialog */}
      <Dialog
        isOpen={!!workerToDelete}
        onClose={() => setWorkerToDelete(null)}
        title="શ્રમિકને ડિલીટ કરવું છે?"
        confirmText="હા, ડિલીટ કરો"
        confirmVariant="danger"
        cancelText="રદ કરો"
        onConfirm={() => {
          if (!workerToDelete) return;
          adminDeleteWorker(workerToDelete.id);
          showToast(`${workerToDelete.name} ડિલીટ કરવામાં આવ્યા.`, 'info');
          setWorkerToDelete(null);
        }}
      >
        <p className="text-sm text-gray-700">
          શું તમે ખરેખર <strong>{workerToDelete?.name}</strong> ને ડિરેક્ટરીમાંથી હટાવવા માંગો છો?
        </p>
      </Dialog>

      {/* Edit Contractor Modal */}
      <Dialog
        isOpen={!!editingPoster}
        onClose={() => setEditingPoster(null)}
        title="કોન્ટ્રાક્ટર વિગત સુધારો"
        confirmText="સાચવો (Save)"
        cancelText="રદ કરો"
        onConfirm={() => {
          if (!editingPoster) return;
          adminUpdatePoster(editingPoster.id, {
            companyName: editingPoster.companyName,
            name: editingPoster.name,
            phone: editingPoster.phone,
            gender: editingPoster.gender,
            age: editingPoster.age,
            primaryCategory: editingPoster.primaryCategory,
            experience: editingPoster.experience,
            rating: editingPoster.rating,
            email: editingPoster.email,
            city: editingPoster.city,
            posterType: editingPoster.posterType,
            aadhaarNumber: editingPoster.aadhaarNumber,
          });
          showToast(`✓ ${editingPoster.companyName} અપડેટ થયું!`, 'success');
          setEditingPoster(null);
        }}
      >
        {editingPoster && (
          <div className="space-y-3 text-xs">
            <div>
              <label className="font-bold text-secondary block mb-1">Company Name</label>
              <input
                type="text"
                value={editingPoster.companyName}
                onChange={(e) =>
                  setEditingPoster({ ...editingPoster, companyName: e.target.value })
                }
                className="w-full px-3 py-2 rounded-xl bg-gray-50 border border-gray-200 font-bold text-primary"
              />
            </div>
            <div>
              <label className="font-bold text-secondary block mb-1">Contact Name</label>
              <input
                type="text"
                value={editingPoster.name}
                onChange={(e) => setEditingPoster({ ...editingPoster, name: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-gray-50 border border-gray-200 font-bold text-primary"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="font-bold text-secondary block mb-1">Phone</label>
                <input
                  type="text"
                  value={editingPoster.phone}
                  onChange={(e) => setEditingPoster({ ...editingPoster, phone: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-gray-50 border border-gray-200 font-bold text-primary"
                />
              </div>
              <div>
                <label className="font-bold text-secondary block mb-1">Type</label>
                <select
                  value={editingPoster.posterType}
                  onChange={(e) =>
                    setEditingPoster({ ...editingPoster, posterType: e.target.value as PosterType })
                  }
                  className="w-full px-3 py-2 rounded-xl bg-gray-50 border border-gray-200 font-bold text-primary"
                >
                  <option value="business">Business</option>
                  <option value="staffing_agency">Staffing Agency</option>
                  <option value="individual">Individual</option>
                </select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="font-bold text-secondary block mb-1">Email</label>
                <input
                  type="email"
                  value={editingPoster.email}
                  onChange={(e) => setEditingPoster({ ...editingPoster, email: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-gray-50 border border-gray-200 font-bold text-primary"
                />
              </div>
              <div>
                <label className="font-bold text-secondary block mb-1">City</label>
                <input
                  type="text"
                  value={editingPoster.city}
                  onChange={(e) => setEditingPoster({ ...editingPoster, city: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-gray-50 border border-gray-200 font-bold text-primary"
                />
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="font-bold text-secondary block mb-1">Gender</label>
                <select
                  value={editingPoster.gender || 'male'}
                  onChange={(e) =>
                    setEditingPoster({ ...editingPoster, gender: e.target.value as GenderOption })
                  }
                  className="w-full px-2.5 py-2 rounded-xl bg-gray-50 border border-gray-200 font-bold text-primary"
                >
                  <option value="male">Male</option>
                  <option value="female">Female</option>
                  <option value="other">Other</option>
                </select>
              </div>
              <div>
                <label className="font-bold text-secondary block mb-1">Age</label>
                <input
                  type="number"
                  min={18}
                  max={85}
                  value={editingPoster.age || ''}
                  onChange={(e) =>
                    setEditingPoster({
                      ...editingPoster,
                      age: parseInt(e.target.value, 10) || undefined,
                    })
                  }
                  className="w-full px-2.5 py-2 rounded-xl bg-gray-50 border border-gray-200 font-bold text-primary"
                />
              </div>
              <div>
                <label className="font-bold text-secondary block mb-1">Rating</label>
                <input
                  type="number"
                  step="0.1"
                  min={1}
                  max={5}
                  value={editingPoster.rating ?? 4.8}
                  onChange={(e) =>
                    setEditingPoster({
                      ...editingPoster,
                      rating: Math.min(5, Math.max(1, parseFloat(e.target.value) || 4.8)),
                    })
                  }
                  className="w-full px-2.5 py-2 rounded-xl bg-gray-50 border border-gray-200 font-bold text-primary"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="font-bold text-secondary block mb-1">Category</label>
                <select
                  value={editingPoster.primaryCategory || 'construction'}
                  onChange={(e) =>
                    setEditingPoster({
                      ...editingPoster,
                      primaryCategory: e.target.value as SkillCategory,
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl bg-gray-50 border border-gray-200 font-bold text-primary"
                >
                  <option value="construction">Construction</option>
                  <option value="general_labour">General Labour</option>
                  <option value="household">Household</option>
                  <option value="loading">Loading</option>
                  <option value="other">Other</option>
                </select>
              </div>
              <div>
                <label className="font-bold text-secondary block mb-1">Experience</label>
                <select
                  value={editingPoster.experience || '1-3'}
                  onChange={(e) =>
                    setEditingPoster({
                      ...editingPoster,
                      experience: e.target.value as ExperienceLevel,
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl bg-gray-50 border border-gray-200 font-bold text-primary"
                >
                  <option value="0-1">0–1 yrs</option>
                  <option value="1-3">1–3 yrs</option>
                  <option value="3-5">3–5 yrs</option>
                  <option value="5+">5+ yrs</option>
                </select>
              </div>
            </div>
          </div>
        )}
      </Dialog>

      {/* Delete Contractor Dialog */}
      <Dialog
        isOpen={!!posterToDelete}
        onClose={() => setPosterToDelete(null)}
        title="કોન્ટ્રાક્ટર ડિલીટ કરવું છે?"
        confirmText="હા, ડિલીટ કરો"
        confirmVariant="danger"
        cancelText="રદ કરો"
        onConfirm={() => {
          if (!posterToDelete) return;
          adminDeletePoster(posterToDelete.id);
          showToast(`${posterToDelete.companyName} ડિલીટ કરવામાં આવ્યું.`, 'info');
          setPosterToDelete(null);
        }}
      >
        <p className="text-sm text-gray-700">
          શું તમે ખરેખર <strong>{posterToDelete?.companyName}</strong> ને હટાવવા માંગો છો?
        </p>
      </Dialog>

      {/* Admin Group Chat Inspection Modal */}
      <GroupChatModal job={chatJob} isOpen={!!chatJob} onClose={() => setChatJob(null)} />
    </div>
  );
};
