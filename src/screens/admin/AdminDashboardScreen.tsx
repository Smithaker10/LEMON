import React, { useState } from 'react';
import { 
  ShieldCheck, AlertTriangle, Users, Building2, Briefcase, 
  IndianRupee, Check, X, Eye, Phone, Mail, Search,
  Filter, CheckCircle2, XCircle, ArrowLeft, ExternalLink,
  Clock, AlertOctagon, RefreshCw, QrCode, Gift, UserPlus, Copy, FlaskConical, PlayCircle, Image as ImageIcon
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useAppStore } from '../../store/useAppStore';
import { Button } from '../../components/ui/Button';
import { Dialog } from '../../components/ui/Dialog';
import { Avatar } from '../../components/ui/Avatar';
import { normalizeCloudPhone } from '../../services/cloudSync';
import { Job, PosterProfile, WorkerProfile, DisputeRecord } from '../../types';

export const AdminDashboardScreen: React.FC = () => {
  const { t } = useTranslation();
  const { 
    jobs, 
    workers, 
    posters, 
    disputes, 
    dataDeletionRequests,
    referralAccounts = [],
    jobPaymentRequests = [],
    cloudMedia = [],
    syncFromCloud,
    approveJobPayment, 
    verifyJobPaymentRequestByAdmin,
    completeJob, 
    cancelJobByAdmin, 
    verifyPoster,
    approveWorker,
    verifyReferralPayout,
    setPortal,
    showToast 
  } = useAppStore();

  const [activeTab, setActiveTab] = useState<'payments' | 'screenshots' | 'contractors' | 'employees' | 'disputes' | 'deletion_requests' | 'test_env'>('payments');
  const [isSyncing, setIsSyncing] = useState(false);

  const handleManualSync = async () => {
    setIsSyncing(true);
    await syncFromCloud();
    setIsSyncing(false);
    showToast('✓ AWS DynamoDB માંથી તમામ ડેટા અપડેટ થયો!', 'success');
  };
  const [searchTerm, setSearchTerm] = useState('');
  const [paymentFilter, setPaymentFilter] = useState<'all' | 'pending' | 'paid' | 'cancelled'>('all');
  const [workerFilter, setWorkerFilter] = useState<'all' | 'pending' | 'approved'>('all');
  
  // Screenshot / Photo modal preview with Job ID context
  const [previewMedia, setPreviewMedia] = useState<{
    url: string;
    title: string;
    jobId?: string;
    subtitle?: string;
    amount?: number;
  } | null>(null);
  const [previewImgError, setPreviewImgError] = useState(false);

  const openPreviewMedia = (media: {
    url: string;
    title: string;
    jobId?: string;
    subtitle?: string;
    amount?: number;
  }) => {
    setPreviewImgError(false);
    setPreviewMedia(media);
  };

  const resolveJobScreenshot = (job: Job): string => {
    if (job.paymentScreenshotUrl) return job.paymentScreenshotUrl;
    const match = cloudMedia.find(
      (m) => m.folder === 'payment_proofs' && m.jobId && String(m.jobId) === String(job.id) && m.dataUrl
    );
    return match?.dataUrl || '';
  };

  const resolvePosterPhoto = (poster: PosterProfile): string => {
    if (poster.photoUrl) return poster.photoUrl;
    const pPhone = normalizeCloudPhone(poster.phone);
    const match = cloudMedia.find(
      (m) =>
        m.folder === 'poster_photos' &&
        m.dataUrl &&
        ((poster.id && m.ownerId === poster.id) || (pPhone && normalizeCloudPhone(m.ownerPhone) === pPhone))
    );
    return match?.dataUrl || '';
  };

  const resolveWorkerPhoto = (worker: WorkerProfile): string => {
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

  const resolveWorkerActivationProof = (worker: WorkerProfile): string => {
    if (worker.paymentScreenshotUrl) return worker.paymentScreenshotUrl;
    const wPhone = normalizeCloudPhone(worker.phone);
    const match = cloudMedia.find(
      (m) =>
        m.folder === 'activation_proofs' &&
        m.dataUrl &&
        ((worker.id && m.ownerId === worker.id) || (wPhone && normalizeCloudPhone(m.ownerPhone) === wPhone))
    );
    return match?.dataUrl || '';
  };
  
  // Cancellation dialog
  const [jobToCancel, setJobToCancel] = useState<Job | null>(null);
  const [cancelReason, setCancelReason] = useState('ચુકવણી ના મળવા અથવા અમાન્ય સ્ક્રીનશોટને લીધે એડમિન દ્વારા કામ રદ કરવામાં આવ્યું છે.');

  // Summary Metrics
  const pendingPaymentRequests = jobPaymentRequests.filter((r) => !r.consumed && r.status === 'pending');
  const sortedPaymentRequests = [...jobPaymentRequests]
    .filter((r) => !r.consumed)
    .sort((a, b) => {
      if (a.status === 'pending' && b.status !== 'pending') return -1;
      if (a.status !== 'pending' && b.status === 'pending') return 1;
      return new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime();
    });
  const totalPendingPayments = jobs.filter(j => j.paymentStatus === 'pending_verification' || (j.paymentStatus === 'pending' && !j.adminApproved)).length;
  const totalPendingBadgeCount = totalPendingPayments + pendingPaymentRequests.length;
  const totalApprovedPayments = jobs.filter(j => j.paymentStatus === 'paid' && j.adminApproved !== false).length;
  const totalPendingWorkers = workers.filter(w => w.approvalStatus === 'pending_approval').length;
  const totalRevenue = jobs
    .filter(j => j.paymentStatus === 'paid')
    .reduce((sum, j) => sum + (j.platformPostingFee || (j.workersRequired * 20)), 0);

  const jobsWithScreenshots = jobs.filter((j) => Boolean(resolveJobScreenshot(j)));
  const workersWithScreenshots = workers.filter((w) => Boolean(resolveWorkerActivationProof(w)));
  const referralsWithScreenshots = referralAccounts.filter((r) => Boolean(r.upiScannerUrl));
  const unmatchedCloudProofs = cloudMedia.filter(
    (m) =>
      (m.folder === 'payment_proofs' || m.folder === 'activation_proofs') &&
      Boolean(m.dataUrl) &&
      !jobsWithScreenshots.some((j) => m.jobId && String(m.jobId) === String(j.id)) &&
      !workersWithScreenshots.some((w) => m.ownerId && String(m.ownerId) === String(w.id)) &&
      !referralsWithScreenshots.some((r) => m.ownerId && String(m.ownerId) === String(r.id))
  );
  const totalScreenshotsCount =
    jobsWithScreenshots.length +
    workersWithScreenshots.length +
    referralsWithScreenshots.length +
    unmatchedCloudProofs.length;

  // Filtered jobs
  const filteredJobs = jobs.filter(j => {
    const q = searchTerm.trim().toLowerCase();
    const matchesSearch = !q ||
                          String(j.id || '').toLowerCase().includes(q) ||
                          j.title.toLowerCase().includes(q) || 
                          j.company.toLowerCase().includes(q) ||
                          j.location.toLowerCase().includes(q);
    if (!matchesSearch) return false;

    if (paymentFilter === 'pending') {
      return j.paymentStatus === 'pending_verification' || (j.paymentStatus === 'pending' && !j.adminApproved);
    }
    if (paymentFilter === 'paid') {
      return j.paymentStatus === 'paid';
    }
    if (paymentFilter === 'cancelled') {
      return j.status === 'cancelled' || j.paymentStatus === 'rejected';
    }
    return true;
  });

  const handleApprove = (jobId: string, jobTitle: string) => {
    approveJobPayment(jobId);
    showToast(`કામ "${jobTitle}" નું પેમેન્ટ મંજૂર કરવામાં આવ્યું!`, 'success');
  };

  const handleConfirmCancel = () => {
    if (!jobToCancel) return;
    cancelJobByAdmin(jobToCancel.id, cancelReason);
    showToast(`કામ "${jobToCancel.title}" સફળતાપૂર્વક રદ કરવામાં આવ્યું.`, 'info');
    setJobToCancel(null);
  };

  return (
    <div className="min-h-screen bg-gray-100 text-primary pb-24 font-body">
      {/* Top Admin Navigation Header */}
      <header className="sticky top-0 z-40 bg-gray-900 text-white shadow-soft px-4 py-3 border-b border-gray-800">
        <div className="max-w-6xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-accent text-primary flex items-center justify-center font-black text-xl shadow-xs">
              👑
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="font-heading text-lg font-bold tracking-tight">
                  Digital Labour Naka Admin Control Center
                </h1>
                <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-full bg-red-600 text-white">
                  Super Admin
                </span>
              </div>
              <p className="text-xs text-gray-400">Digital Labour Naka Governance & Verification</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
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
                const blob = new Blob([JSON.stringify(backupPayload, null, 2)], { type: 'application/json' });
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
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Export Backup</span>
            </button>

            <button
              onClick={() => { window.location.hash = '#download'; }}
              className="px-3 py-1.5 rounded-xl bg-accent hover:bg-accent-dark text-xs font-black text-primary transition-colors flex items-center gap-1.5 shadow-xs"
            >
              <QrCode className="w-3.5 h-3.5" />
              <span>QR & Download Page</span>
            </button>

            <button
              onClick={() => setPortal('worker')}
              className="px-3 py-1.5 rounded-xl bg-gray-800 hover:bg-gray-700 text-xs font-bold text-gray-200 transition-colors flex items-center gap-1.5"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Exit Admin</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Container */}
      <main className="max-w-6xl mx-auto p-4 space-y-5">
        {/* Metric Cards Row */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <div className="bg-white p-4 rounded-3xl border border-gray-200 shadow-2xs">
            <div className="flex items-center justify-between text-secondary mb-1">
              <span className="text-xs font-bold uppercase">Pending Payments</span>
              <Clock className="w-4 h-4 text-amber-500" />
            </div>
            <div className="flex items-baseline gap-2">
              <span className="font-heading text-2xl font-bold text-amber-600">
                {totalPendingPayments}
              </span>
              <span className="text-xs text-amber-700 font-semibold">ચકાસણી બાકી</span>
            </div>
          </div>

          <div className="bg-white p-4 rounded-3xl border border-gray-200 shadow-2xs">
            <div className="flex items-center justify-between text-secondary mb-1">
              <span className="text-xs font-bold uppercase">Platform Revenue</span>
              <IndianRupee className="w-4 h-4 text-emerald-600" />
            </div>
            <div className="flex items-baseline gap-2">
              <span className="font-heading text-2xl font-bold text-emerald-700">
                ₹{totalRevenue}
              </span>
              <span className="text-[11px] text-gray-500 font-medium">₹20 / worker fee</span>
            </div>
          </div>

          <div className="bg-white p-4 rounded-3xl border border-gray-200 shadow-2xs">
            <div className="flex items-center justify-between text-secondary mb-1">
              <span className="text-xs font-bold uppercase">Contractors</span>
              <Building2 className="w-4 h-4 text-primary" />
            </div>
            <div className="flex items-baseline gap-2">
              <span className="font-heading text-2xl font-bold text-primary">
                {posters.length}
              </span>
              <span className="text-xs text-gray-500 font-semibold">કંપનીઓ / શેઠ</span>
            </div>
          </div>

          <div className="bg-white p-4 rounded-3xl border border-gray-200 shadow-2xs">
            <div className="flex items-center justify-between text-secondary mb-1">
              <span className="text-xs font-bold uppercase">Employees</span>
              <Users className="w-4 h-4 text-primary" />
            </div>
            <div className="flex items-baseline gap-2">
              <span className="font-heading text-2xl font-bold text-primary">
                {workers.length}
              </span>
              <span className="text-xs text-gray-500 font-semibold">શ્રમિકો</span>
            </div>
          </div>
        </div>

        {/* Cloud Storage & Live Sync Banner */}
        <div className="bg-gradient-to-r from-gray-900 to-gray-800 text-white p-4 rounded-3xl border border-gray-700 shadow-sm flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-emerald-500/20 text-emerald-400 flex items-center justify-center font-bold text-lg shrink-0 border border-emerald-500/30">
              ☁️
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h4 className="font-heading text-sm font-bold text-white">
                  AWS DynamoDB Cloud Storage (ap-south-1)
                </h4>
                <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                  Live Connected
                </span>
              </div>
              <p className="text-xs text-gray-300 mt-0.5">
                Tables: <code className="text-accent">lemon_jobs</code>, <code className="text-accent">lemon_workers</code>, <code className="text-accent">lemon_posters</code>, <code className="text-accent">lemon_disputes</code>, <code className="text-accent">lemon_deletion_requests</code>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto">
            <button
              onClick={handleManualSync}
              disabled={isSyncing}
              className="flex-1 sm:flex-none px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white text-xs font-black flex items-center justify-center gap-1.5 transition-all shadow-xs"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
              <span>{isSyncing ? 'Syncing...' : 'Sync Cloud Data'}</span>
            </button>
            <button
              onClick={() => { window.location.hash = '#download'; }}
              className="flex-1 sm:flex-none px-3.5 py-2 rounded-xl bg-accent text-primary text-xs font-black flex items-center justify-center gap-1.5 hover:bg-accent-dark transition-all shadow-xs"
            >
              <QrCode className="w-3.5 h-3.5" />
              <span>QR & Download Page</span>
            </button>
          </div>
        </div>

        {/* Tab Navigation */}
        <div className="flex items-center gap-1.5 p-1 bg-white rounded-2xl border border-gray-200 shadow-2xs overflow-x-auto">
          <button
            onClick={() => setActiveTab('payments')}
            className={`flex-1 min-w-[140px] py-2.5 px-3 rounded-xl text-xs sm:text-sm font-bold transition-all flex items-center justify-center gap-2 ${
              activeTab === 'payments'
                ? 'bg-primary text-white shadow-xs'
                : 'text-gray-600 hover:text-primary hover:bg-gray-50'
            }`}
          >
            <Briefcase className="w-4 h-4" />
            <span>ચુકવણી & જોબ્સ ({jobs.length})</span>
            {totalPendingBadgeCount > 0 && (
              <span className="w-5 h-5 rounded-full bg-amber-400 text-primary text-[10px] font-black flex items-center justify-center">
                {totalPendingBadgeCount}
              </span>
            )}
          </button>

          <button
            onClick={() => setActiveTab('screenshots')}
            className={`flex-1 min-w-[155px] py-2.5 px-3 rounded-xl text-xs sm:text-sm font-bold transition-all flex items-center justify-center gap-2 ${
              activeTab === 'screenshots'
                ? 'bg-primary text-white shadow-xs'
                : 'text-gray-600 hover:text-primary hover:bg-gray-50'
            }`}
          >
            <ImageIcon className="w-4 h-4 text-emerald-600" />
            <span>Screenshots ({totalScreenshotsCount})</span>
          </button>

          <button
            onClick={() => setActiveTab('contractors')}
            className={`flex-1 min-w-[140px] py-2.5 px-3 rounded-xl text-xs sm:text-sm font-bold transition-all flex items-center justify-center gap-2 ${
              activeTab === 'contractors'
                ? 'bg-primary text-white shadow-xs'
                : 'text-gray-600 hover:text-primary hover:bg-gray-50'
            }`}
          >
            <Building2 className="w-4 h-4" />
            <span>કોન્ટ્રાક્ટર્સ ({posters.length})</span>
          </button>

          <button
            onClick={() => setActiveTab('employees')}
            className={`flex-1 min-w-[140px] py-2.5 px-3 rounded-xl text-xs sm:text-sm font-bold transition-all flex items-center justify-center gap-2 ${
              activeTab === 'employees'
                ? 'bg-primary text-white shadow-xs'
                : 'text-gray-600 hover:text-primary hover:bg-gray-50'
            }`}
          >
            <Users className="w-4 h-4" />
            <span className="flex items-center gap-1.5">
              <span>શ્રમિકો / Employees ({workers.length})</span>
              {totalPendingWorkers > 0 && (
                <span className="bg-amber-400 text-primary text-[10px] font-black px-1.5 py-0.2 rounded-full">
                  {totalPendingWorkers} New
                </span>
              )}
            </span>
          </button>

          <button
            onClick={() => setActiveTab('disputes')}
            className={`flex-1 min-w-[140px] py-2.5 px-3 rounded-xl text-xs sm:text-sm font-bold transition-all flex items-center justify-center gap-2 ${
              activeTab === 'disputes'
                ? 'bg-primary text-white shadow-xs'
                : 'text-gray-600 hover:text-primary hover:bg-gray-50'
            }`}
          >
            <AlertOctagon className="w-4 h-4 text-red-500" />
            <span>ફરિયાદો / Disputes ({disputes.length})</span>
          </button>

          <button
            onClick={() => setActiveTab('deletion_requests')}
            className={`flex-1 min-w-[150px] py-2.5 px-3 rounded-xl text-xs sm:text-sm font-bold transition-all flex items-center justify-center gap-2 ${
              activeTab === 'deletion_requests'
                ? 'bg-primary text-white shadow-xs'
                : 'text-gray-600 hover:text-primary hover:bg-gray-50'
            }`}
          >
            <ShieldCheck className="w-4 h-4 text-amber-500" />
            <span>ડેટા ડિલીટ વિનંતી ({dataDeletionRequests.length})</span>
          </button>

          <button
            onClick={() => setActiveTab('test_env')}
            className={`flex-1 min-w-[150px] py-2.5 px-3 rounded-xl text-xs sm:text-sm font-bold transition-all flex items-center justify-center gap-2 ${
              activeTab === 'test_env'
                ? 'bg-purple-700 text-white shadow-xs'
                : 'text-purple-700 bg-purple-50 hover:bg-purple-100'
            }`}
          >
            <FlaskConical className="w-4 h-4" />
            <span>Test Environment</span>
          </button>
        </div>

        {/* Tab 1: Payments & Jobs Approval */}
        {activeTab === 'payments' && (
          <div className="space-y-4">
            {/* Contractor Pre-Submit Payment Verification Queue (Admin Verification) */}
            {sortedPaymentRequests.length > 0 && (
              <div className="bg-white p-4 rounded-3xl border border-amber-200 shadow-2xs space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-black text-primary flex items-center gap-2">
                      <IndianRupee className="w-4 h-4 text-amber-600" />
                      <span>Contractor Payment Verification Queue ({sortedPaymentRequests.length})</span>
                    </h3>
                    <p className="text-[11px] font-semibold text-gray-500">
                      Verify contractor job fee payments here so the contractor can exit, reopen the app, and click Refresh to unlock Post Job.
                    </p>
                  </div>
                  {pendingPaymentRequests.length > 0 && (
                    <span className="px-2.5 py-1 rounded-full bg-amber-100 text-amber-800 text-[11px] font-black shrink-0">
                      {pendingPaymentRequests.length} Pending
                    </span>
                  )}
                </div>

                <div className="space-y-2.5">
                  {sortedPaymentRequests.map((req) => (
                    <div
                      key={req.id}
                      className={`p-3 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                        req.status === 'pending'
                          ? 'bg-amber-50/70 border-amber-200'
                          : req.status === 'verified'
                          ? 'bg-emerald-50/60 border-emerald-200'
                          : 'bg-red-50/60 border-red-200'
                      }`}
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-black text-primary">
                            {req.jobTitle || `Job #${req.jobId}`}
                          </span>
                          <span className="text-[10px] font-mono bg-white px-2 py-0.5 rounded-lg border border-gray-200 text-gray-700">
                            ID: {req.jobId}
                          </span>
                          <span className="px-2 py-0.5 rounded-full bg-white border border-gray-200 text-xs font-black text-primary">
                            ₹{req.amount}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase ${
                              req.status === 'pending'
                                ? 'bg-amber-200 text-amber-900'
                                : req.status === 'verified'
                                ? 'bg-emerald-200 text-emerald-900'
                                : 'bg-red-200 text-red-900'
                            }`}
                          >
                            {req.status}
                          </span>
                        </div>
                        <div className="flex items-center gap-3 flex-wrap text-xs font-semibold text-gray-600">
                          {req.posterName && <span>Contractor: {req.posterName}</span>}
                          {req.posterPhone && <span className="font-mono">{req.posterPhone}</span>}
                          <span className="font-mono text-[11px] text-gray-500">Ref: {req.paymentRef}</span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {req.status !== 'verified' && (
                          <button
                            onClick={() => verifyJobPaymentRequestByAdmin(req.id, 'verified')}
                            className="px-3 py-2 rounded-xl bg-emerald-600 text-white text-xs font-black hover:bg-emerald-700 transition-colors flex items-center gap-1.5 shadow-2xs"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>Verify Payment</span>
                          </button>
                        )}
                        {req.status !== 'failed' && (
                          <button
                            onClick={() =>
                              verifyJobPaymentRequestByAdmin(
                                req.id,
                                'failed',
                                'Payment rejected by Admin Panel verification'
                              )
                            }
                            className="px-3 py-2 rounded-xl bg-red-50 text-red-700 border border-red-200 text-xs font-black hover:bg-red-100 transition-colors flex items-center gap-1.5"
                          >
                            <X className="w-3.5 h-3.5" />
                            <span>Reject</span>
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Search and Filters */}
            <div className="bg-white p-3.5 rounded-3xl border border-gray-200 shadow-2xs flex flex-col sm:flex-row items-center gap-3">
              <div className="relative flex-1 w-full">
                <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="જોબનું નામ, કંપની અથવા સ્થળ શોધો..."
                  className="w-full bg-gray-50 border-none rounded-2xl pl-9 pr-4 py-2 text-sm text-primary focus:ring-2 focus:ring-accent outline-none"
                />
              </div>

              <div className="flex items-center gap-1.5 w-full sm:w-auto">
                <button
                  onClick={() => setPaymentFilter('all')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                    paymentFilter === 'all' ? 'bg-primary text-white' : 'bg-gray-100 text-gray-600'
                  }`}
                >
                  All ({jobs.length})
                </button>
                <button
                  onClick={() => setPaymentFilter('pending')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                    paymentFilter === 'pending' ? 'bg-amber-500 text-white' : 'bg-amber-50 text-amber-800'
                  }`}
                >
                  Pending ({totalPendingPayments})
                </button>
                <button
                  onClick={() => setPaymentFilter('paid')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                    paymentFilter === 'paid' ? 'bg-emerald-600 text-white' : 'bg-emerald-50 text-emerald-800'
                  }`}
                >
                  Paid ({totalApprovedPayments})
                </button>
                <button
                  onClick={() => setPaymentFilter('cancelled')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                    paymentFilter === 'cancelled' ? 'bg-red-600 text-white' : 'bg-red-50 text-red-800'
                  }`}
                >
                  Cancelled
                </button>
              </div>
            </div>

            {/* Jobs List */}
            <div className="space-y-3">
              {filteredJobs.length === 0 ? (
                <div className="bg-white p-8 rounded-3xl border border-gray-200 text-center text-gray-500 font-semibold">
                  કોઈ જોબ મળી નથી.
                </div>
              ) : (
                filteredJobs.map((job) => {
                  const fee = job.platformPostingFee || (job.workersRequired * 20);
                  const isPending = job.paymentStatus === 'pending_verification' || (job.paymentStatus === 'pending' && !job.adminApproved);
                  const isPaid = job.paymentStatus === 'paid';
                  const isCancelled = job.status === 'cancelled' || job.paymentStatus === 'rejected';
                  const screenshotUrl = resolveJobScreenshot(job);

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
                            <span className="text-xs font-mono font-black bg-yellow-100 text-primary border border-yellow-300 px-2.5 py-0.5 rounded-lg">
                              Job ID: #{job.id}
                            </span>
                            {isPending && (
                              <span className="text-xs font-bold bg-amber-100 text-amber-800 border border-amber-300 px-2.5 py-0.5 rounded-full flex items-center gap-1">
                                <Clock className="w-3 h-3" /> પેમેન્ટ ચકાસણી બાકી (Pending Approval)
                              </span>
                            )}
                            {isPaid && (
                              <span className="text-xs font-bold bg-emerald-100 text-emerald-800 border border-emerald-300 px-2.5 py-0.5 rounded-full flex items-center gap-1">
                                <CheckCircle2 className="w-3 h-3" /> પેમેન્ટ મંજૂર (Paid & Active)
                              </span>
                            )}
                            {isCancelled && (
                              <span className="text-xs font-bold bg-red-100 text-red-800 border border-red-300 px-2.5 py-0.5 rounded-full flex items-center gap-1">
                                <XCircle className="w-3 h-3" /> રદ કરેલ (Cancelled / Rejected)
                              </span>
                            )}
                          </div>

                          <h3 className="font-heading text-lg font-bold text-primary leading-tight">
                            {job.title}
                          </h3>
                          <p className="text-xs text-gray-600 mt-1">
                            📍 {job.location} • 📅 {job.date} ({job.time})
                          </p>
                        </div>

                        {/* Fee Badge */}
                        <div className="text-left sm:text-right bg-yellow-50 border border-accent/60 p-3 rounded-2xl shrink-0">
                          <p className="text-[11px] font-bold text-gray-600 uppercase">પ્લેટફોર્મ ચાર્જ (₹20/worker)</p>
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
                          {screenshotUrl ? (
                            <div 
                              onClick={() => openPreviewMedia({
                                url: screenshotUrl,
                                title: `Payment Screenshot • Job ID #${job.id}`,
                                jobId: job.id,
                                subtitle: `${job.company} — ${job.title}`,
                                amount: fee
                              })}
                              className="w-16 h-16 rounded-xl overflow-hidden border border-gray-300 cursor-pointer hover:opacity-80 transition-opacity shrink-0 bg-white"
                              title="Click to view full screenshot"
                            >
                              <img 
                                src={screenshotUrl} 
                                alt={`Payment Proof Job ${job.id}`} 
                                className="w-full h-full object-cover"
                              />
                            </div>
                          ) : (
                            <div className="w-16 h-16 rounded-xl bg-gray-200 border border-dashed border-gray-400 flex items-center justify-center text-xs text-gray-500 font-bold shrink-0">
                              No image
                            </div>
                          )}

                          <div>
                            <p className="text-xs font-bold text-primary">
                              {screenshotUrl ? `પેમેન્ટ સ્ક્રીનશોટ ઉપલબ્ધ છે (Job ID: #${job.id})` : `સ્ક્રીનશોટ મળ્યો નથી (Job ID: #${job.id})`}
                            </p>
                            <p className="text-[11px] text-gray-500 font-medium">
                              ચુકવણીની રકમ: ₹{fee} • રસીદ ચકાસીને મંજૂર કરો
                            </p>
                            {job.cancellationReason && (
                              <p className="text-[11px] font-bold text-red-600 mt-0.5">
                                રદ કરવાનું કારણ: {job.cancellationReason}
                              </p>
                            )}
                          </div>
                        </div>

                        {screenshotUrl && (
                          <Button
                            variant="outline"
                            size="md"
                            onClick={() => openPreviewMedia({
                              url: screenshotUrl,
                              title: `Payment Screenshot • Job ID #${job.id}`,
                              jobId: job.id,
                              subtitle: `${job.company} — ${job.title}`,
                              amount: fee
                            })}
                            leftIcon={<Eye className="w-3.5 h-3.5" />}
                            className="text-xs w-full sm:w-auto"
                          >
                            સ્ક્રીનશોટ મોટો કરો (View Proof)
                          </Button>
                        )}
                      </div>

                      {/* Admin Actions Bar */}
                      <div className="flex items-center justify-end gap-2 pt-2 border-t border-gray-100">
                        {isCancelled ? (
                          <span className="text-xs font-bold text-gray-500 italic">
                            આ કામ એડમિન દ્વારા રદ કરવામાં આવ્યું છે
                          </span>
                        ) : (
                          <>
                            {/* Cancel Job Button */}
                            <Button
                              variant="danger"
                              size="md"
                              onClick={() => setJobToCancel(job)}
                              leftIcon={<X className="w-4 h-4" />}
                              className="text-xs"
                            >
                              કામ રદ કરો (Cancel Job)
                            </Button>

                            {/* Approve Button */}
                            {isPending && (
                              <Button
                                variant="success"
                                size="md"
                                onClick={() => handleApprove(job.id, job.title)}
                                leftIcon={<Check className="w-4 h-4 stroke-[3]" />}
                                className="text-xs"
                              >
                                પેમેન્ટ મંજૂર કરો (Approve ₹{fee})
                              </Button>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}

        {/* Tab 1B: Dedicated Screenshots & Cloud Media Bucket Gallery */}
        {activeTab === 'screenshots' && (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="font-heading text-lg font-bold text-primary">
                  અપલોડ થયેલ પેમેન્ટ સ્ક્રીનશોટ્સ & Job ID લિસ્ટ ({totalScreenshotsCount})
                </h3>
                <p className="text-xs text-gray-500">
                  દરેક સ્ક્રીનશોટ તેના 5-અંકના Job ID સાથે ક્લાઉડ બકેટમાં સેવ થયેલ છે.
                </p>
              </div>
              <span className="text-xs font-bold px-3 py-1 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 self-start sm:self-auto">
                ☁️ Cloud Bucket Items: {cloudMedia.length}
              </span>
            </div>

            {totalScreenshotsCount === 0 ? (
              <div className="bg-white rounded-3xl p-10 text-center border border-gray-200 text-gray-500 text-sm">
                હજુ સુધી કોઈ પેમેન્ટ સ્ક્રીનશોટ અપલોડ થયો નથી.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {jobsWithScreenshots.map((job) => {
                  const screenshotUrl = resolveJobScreenshot(job);
                  const fee = job.platformPostingFee || job.workersRequired * 20;
                  const isPaid = job.paymentStatus === 'paid';
                  const isCancelled = job.status === 'cancelled' || job.paymentStatus === 'rejected';
                  return (
                    <div
                      key={`proof-${job.id}`}
                      className="bg-white rounded-3xl border border-gray-200 shadow-2xs overflow-hidden flex flex-col"
                    >
                      <div className="p-3 bg-gray-900 text-white flex items-center justify-between gap-2">
                        <span className="font-mono text-sm font-black text-yellow-300">
                          Job ID: #{job.id}
                        </span>
                        <span className="text-xs font-black bg-white/15 px-2 py-0.5 rounded-full">
                          ₹{fee}
                        </span>
                      </div>

                      <div
                        onClick={() =>
                          openPreviewMedia({
                            url: screenshotUrl,
                            title: `Payment Screenshot • Job ID #${job.id}`,
                            jobId: job.id,
                            subtitle: `${job.company} — ${job.title}`,
                            amount: fee
                          })
                        }
                        className="h-48 bg-gray-100 cursor-pointer overflow-hidden relative group"
                      >
                        <img
                          src={screenshotUrl}
                          alt={`Job #${job.id} Screenshot`}
                          className="w-full h-full object-contain group-hover:scale-105 transition-transform"
                        />
                        <span className="absolute bottom-2 right-2 bg-black/70 text-white text-[10px] font-bold px-2 py-1 rounded-lg flex items-center gap-1">
                          <Eye className="w-3 h-3" /> Zoom
                        </span>
                      </div>

                      <div className="p-4 space-y-2 flex-1 flex flex-col justify-between">
                        <div>
                          <p className="text-xs font-extrabold text-primary line-clamp-1">{job.title}</p>
                          <p className="text-[11px] text-gray-500 font-semibold">{job.company}</p>
                        </div>

                        <div className="flex items-center justify-between pt-2 border-t border-gray-100">
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                              isCancelled
                                ? 'bg-red-100 text-red-700'
                                : isPaid
                                ? 'bg-emerald-100 text-emerald-700'
                                : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            {isCancelled ? 'Rejected/Cancelled' : isPaid ? 'Approved ✓' : 'Pending Approval'}
                          </span>
                          {!isPaid && !isCancelled && (
                            <button
                              type="button"
                              onClick={() => handleApprove(job.id, job.title)}
                              className="text-xs font-bold px-2.5 py-1 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700"
                            >
                              મંજૂર કરો ✓
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}

                {workersWithScreenshots.map((worker) => {
                  const proofUrl = resolveWorkerActivationProof(worker);
                  return (
                    <div
                      key={`worker-proof-${worker.id}`}
                      className="bg-white rounded-3xl border border-gray-200 shadow-2xs overflow-hidden flex flex-col"
                    >
                      <div className="p-3 bg-emerald-900 text-white flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-black text-yellow-300">
                          Worker ID: {worker.id}
                        </span>
                        <span className="text-xs font-black bg-white/15 px-2 py-0.5 rounded-full">
                          ₹50 Fee
                        </span>
                      </div>
                      <div
                        onClick={() =>
                          openPreviewMedia({
                            url: proofUrl,
                            title: `Worker Activation Receipt (${worker.name})`,
                            subtitle: `ID: ${worker.id} • 📞 ${worker.phone}`,
                            amount: 50
                          })
                        }
                        className="h-48 bg-gray-100 cursor-pointer overflow-hidden relative"
                      >
                        <img
                          src={proofUrl}
                          alt={`${worker.name} Receipt`}
                          className="w-full h-full object-contain"
                        />
                      </div>
                      <div className="p-4">
                        <p className="text-xs font-extrabold text-primary">{worker.name}</p>
                        <p className="text-[11px] text-gray-500">📞 {worker.phone}</p>
                      </div>
                    </div>
                  );
                })}

                {referralsWithScreenshots.map((acc) => (
                  <div
                    key={`ref-proof-${acc.id}`}
                    className="bg-white rounded-3xl border border-gray-200 shadow-2xs overflow-hidden flex flex-col"
                  >
                    <div className="p-3 bg-indigo-900 text-white flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-black text-yellow-300">
                        Referral UPI: {acc.code}
                      </span>
                      <span className="text-xs font-black bg-white/15 px-2 py-0.5 rounded-full">
                        ₹{acc.totalEarned}
                      </span>
                    </div>
                    <div
                      onClick={() =>
                        openPreviewMedia({
                          url: acc.upiScannerUrl!,
                          title: `Referral UPI Scanner (${acc.ownerName})`,
                          subtitle: `Code: ${acc.code} • 📞 ${acc.ownerPhone}`,
                          amount: acc.totalEarned
                        })
                      }
                      className="h-48 bg-gray-100 cursor-pointer overflow-hidden relative group"
                    >
                      <img
                        src={acc.upiScannerUrl}
                        alt={`Referral ${acc.code} UPI`}
                        className="w-full h-full object-contain group-hover:scale-105 transition-transform"
                      />
                      <span className="absolute bottom-2 right-2 bg-black/70 text-white text-[10px] font-bold px-2 py-1 rounded-lg flex items-center gap-1">
                        <Eye className="w-3 h-3" /> Zoom
                      </span>
                    </div>
                    <div className="p-4 space-y-2 flex-1 flex flex-col justify-between">
                      <div>
                        <p className="text-xs font-extrabold text-primary">{acc.ownerName}</p>
                        <p className="text-[11px] text-gray-500">📞 {acc.ownerPhone}</p>
                      </div>
                      <div className="flex items-center justify-between pt-2 border-t border-gray-100">
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                          acc.payoutStatus === 'paid'
                            ? 'bg-emerald-100 text-emerald-700'
                            : acc.payoutStatus === 'verified'
                            ? 'bg-blue-100 text-blue-700'
                            : 'bg-amber-100 text-amber-800'
                        }`}>
                          {acc.payoutStatus}
                        </span>
                        {acc.payoutStatus !== 'paid' && (
                          <button
                            type="button"
                            onClick={() => {
                              verifyReferralPayout(acc.code, acc.payoutStatus === 'verified' ? 'paid' : 'verified');
                              showToast(`✓ Referral ${acc.code} updated!`, 'success');
                            }}
                            className="text-xs font-bold px-2.5 py-1 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700"
                          >
                            {acc.payoutStatus === 'verified' ? 'Mark Paid ✓' : 'Verify ✓'}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                ))}

                {unmatchedCloudProofs.map((media) => (
                  <div
                    key={media.id}
                    className="bg-white rounded-3xl border border-gray-200 shadow-2xs overflow-hidden flex flex-col"
                  >
                    <div className="p-3 bg-gray-700 text-white flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-black text-yellow-300">
                        {media.jobId ? `Job #${media.jobId} (Draft/Media)` : media.folder}
                      </span>
                      {media.amount !== undefined && (
                        <span className="text-xs font-black bg-white/15 px-2 py-0.5 rounded-full">
                          ₹{media.amount}
                        </span>
                      )}
                    </div>
                    <div
                      onClick={() =>
                        openPreviewMedia({
                          url: media.dataUrl,
                          title: `Cloud Media Screenshot (${media.folder})`,
                          jobId: media.jobId,
                          subtitle: `${media.ownerName || 'User'} • 📞 ${media.ownerPhone || ''}`,
                          amount: media.amount
                        })
                      }
                      className="h-48 bg-gray-100 cursor-pointer overflow-hidden relative group"
                    >
                      <img
                        src={media.dataUrl}
                        alt={media.id}
                        className="w-full h-full object-contain group-hover:scale-105 transition-transform"
                      />
                      <span className="absolute bottom-2 right-2 bg-black/70 text-white text-[10px] font-bold px-2 py-1 rounded-lg flex items-center gap-1">
                        <Eye className="w-3 h-3" /> Zoom
                      </span>
                    </div>
                    <div className="p-4">
                      <p className="text-xs font-extrabold text-primary">{media.ownerName || 'Uploaded Proof'}</p>
                      <p className="text-[11px] text-gray-500">
                        {media.ownerPhone ? `📞 ${media.ownerPhone}` : new Date(media.createdAt).toLocaleString()}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Tab 2: Contractors / Posters */}
        {activeTab === 'contractors' && (
          <div className="space-y-3">
            <h3 className="font-heading text-lg font-bold text-primary">
              તમામ રજિસ્ટર્ડ કોન્ટ્રાક્ટર્સ / એમ્પ્લોયર્સ ({posters.length})
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {posters.map((poster: PosterProfile) => {
                const posterPhoto = resolvePosterPhoto(poster);
                return (
                <div
                  key={poster.id}
                  className="bg-white p-5 rounded-3xl border border-gray-200 shadow-2xs space-y-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3">
                      <div
                        onClick={() =>
                          posterPhoto &&
                          openPreviewMedia({
                            url: posterPhoto,
                            title: `${poster.companyName || poster.name} — Profile Photo`,
                            subtitle: `📞 ${poster.phone} • ${poster.city}`
                          })
                        }
                        className={posterPhoto ? 'cursor-pointer shrink-0' : 'shrink-0'}
                      >
                        <Avatar
                          src={posterPhoto}
                          name={poster.name || poster.companyName || 'Contractor'}
                          size="md"
                          verified={poster.verified}
                        />
                      </div>
                      <div>
                        <div className="flex items-center gap-1.5 mb-0.5">
                          <h4 className="font-heading text-base font-bold text-primary">
                            {poster.companyName}
                          </h4>
                          {poster.verified && (
                            <span className="text-xs text-blue-600" title="Verified Contractor">✓</span>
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
                        {poster.totalJobsPosted}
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
                      <span>{poster.email}</span>
                    </p>
                    <p className="text-[11px] text-gray-500">📍 {poster.city}</p>
                  </div>

                  <div className="flex items-center justify-between pt-1">
                    <button
                      onClick={() => verifyPoster(poster.id)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                        poster.verified 
                          ? 'bg-blue-50 text-blue-800 border border-blue-200' 
                          : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                      }`}
                    >
                      {poster.verified ? '✓ ચકાસાયેલ (Verified)' : 'Verify Contractor'}
                    </button>

                    <a
                      href={`tel:${poster.phone}`}
                      className="p-2 rounded-xl bg-emerald-100 text-emerald-800 hover:bg-emerald-200 transition-colors flex items-center gap-1 text-xs font-bold"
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

        {/* Tab 3: Employees / Workers */}
        {activeTab === 'employees' && (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
              <div>
                <h3 className="font-heading text-lg font-bold text-primary">
                  શ્રમિક પ્રોફાઇલ અને વેરિફિકેશન ({workers.length})
                </h3>
                <p className="text-xs text-gray-500">
                  રેફરલ્સ અથવા ₹50 ફી ચકાસીને શ્રમિકોને કામ માટે મંજૂર કરો (Admin can approve anytime)
                </p>
              </div>

              {/* Sub-filter tabs */}
              <div className="flex items-center gap-1 bg-white p-1 rounded-2xl border border-gray-200">
                <button
                  onClick={() => setWorkerFilter('all')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                    workerFilter === 'all'
                      ? 'bg-primary text-white shadow-xs'
                      : 'text-gray-600 hover:text-primary'
                  }`}
                >
                  બધા ({workers.length})
                </button>
                <span className="text-xs font-bold text-emerald-700 bg-emerald-50 px-3 py-1.5 rounded-xl border border-emerald-200">
                  કુલ શ્રમિકો: {workers.length}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {workers
                .filter((w) =>
                  workerFilter === 'all'
                    ? true
                    : workerFilter === 'pending'
                    ? w.approvalStatus === 'pending_approval'
                    : w.approvalStatus !== 'pending_approval'
                )
                .map((worker: WorkerProfile) => {
                  const workerPhoto = resolveWorkerPhoto(worker);
                  const activationProof = resolveWorkerActivationProof(worker);
                  return (
                    <div
                      key={worker.id}
                      className="bg-white p-5 rounded-3xl border border-gray-200 shadow-2xs space-y-3.5 transition-all"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-start gap-3">
                          <div
                            onClick={() =>
                              workerPhoto &&
                              openPreviewMedia({
                                url: workerPhoto,
                                title: `${worker.name} — Live Selfie Photo`,
                                subtitle: `Worker ID: ${worker.id} • 📞 ${worker.phone}`
                              })
                            }
                            className={workerPhoto ? 'cursor-pointer shrink-0' : 'shrink-0'}
                          >
                            <Avatar
                              src={workerPhoto}
                              name={worker.name || 'Worker'}
                              size="md"
                              verified={worker.approvalStatus === 'approved'}
                            />
                          </div>
                          <div>
                            <div className="flex items-center gap-2 flex-wrap">
                              <h4 className="font-heading text-base font-bold text-primary">
                                {worker.name}
                              </h4>
                              <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200 flex items-center gap-1">
                                <CheckCircle2 className="w-3 h-3 text-emerald-600" /> Active ID
                              </span>
                            </div>
                            <p className="text-xs font-bold text-emerald-700 mt-0.5">
                              📞 {worker.phone}
                            </p>
                            <p className="text-xs text-gray-500">📍 {worker.city}</p>
                          </div>
                        </div>

                        <div className="text-right">
                          <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-accent/30 text-primary uppercase">
                            {worker.workUnitType}
                          </span>
                          <p className="text-[11px] font-bold text-gray-500 mt-1">
                            ★ {worker.rating} • {worker.completedJobsCount} જોબ્સ
                          </p>
                        </div>
                      </div>

                      {/* Verification Status Details Box */}
                      <div className="p-3 bg-gray-50 rounded-2xl border border-gray-100 text-xs space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-gray-600">નોંધણી પદ્ધતિ (Method):</span>
                          {worker.activationMethod === 'referral' ? (
                            <span className="font-bold text-blue-700 bg-blue-50 px-2 py-0.5 rounded border border-blue-200">
                              👥 રેફરલ: {worker.referralCount || 0} / ૪ મિત્રો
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

                        {activationProof && (
                          <div className="flex items-center justify-between pt-1 border-t border-gray-200/60">
                            <span className="text-gray-600 font-semibold">ચુકવણી રસીદ:</span>
                            <button
                              type="button"
                              onClick={() =>
                                openPreviewMedia({
                                  url: activationProof,
                                  title: `Worker Activation Receipt (${worker.name})`,
                                  subtitle: `Worker ID: ${worker.id} • 📞 ${worker.phone}`,
                                  amount: 50
                                })
                              }
                              className="text-xs font-bold text-blue-700 hover:text-blue-800 flex items-center gap-1 underline"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              <span>સ્ક્રીનશોટ જુઓ (View Receipt)</span>
                            </button>
                          </div>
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

                      {/* Actions footer */}
                      <div className="flex items-center justify-between text-xs pt-2 border-t border-gray-100 flex-wrap gap-2">
                        <a
                          href={`tel:${worker.phone}`}
                          className="px-3 py-1.5 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-800 transition-colors font-bold text-xs flex items-center gap-1"
                        >
                          <Phone className="w-3.5 h-3.5 text-emerald-600" /> Call
                        </a>

                        <div className="flex items-center gap-2">
                          <span className="text-xs font-bold text-emerald-700 flex items-center gap-1">
                            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                            <span>ID: {worker.id}</span>
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
            </div>
          </div>
        )}

        {/* Tab 4: Disputes */}
        {activeTab === 'disputes' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-heading text-lg font-bold text-primary">
                  શ્રમિક વિવાદ અને ફરિયાદો (Reported Disputes)
                </h3>
                <p className="text-xs text-gray-500">Dispute resolution desk for lemonabuses@gmail.com</p>
              </div>
            </div>

            <div className="space-y-3">
              {disputes.map((disp: DisputeRecord) => (
                <div
                  key={disp.id}
                  className="bg-white p-5 rounded-3xl border border-red-200 shadow-2xs space-y-3"
                >
                  <div className="flex items-start justify-between">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-black uppercase text-red-700 bg-red-100 px-2 py-0.5 rounded">
                          {disp.ticketId}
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

                    <div className="text-right">
                      <span className="text-xs font-bold text-gray-500 uppercase block">વિવાદિત રકમ</span>
                      <span className="font-heading text-xl font-bold text-red-600">
                        ₹{disp.disputedAmount}
                      </span>
                    </div>
                  </div>

                  <div className="p-3 bg-red-50/60 rounded-2xl border border-red-100 text-xs text-gray-800 leading-relaxed">
                    <strong>ફરિયાદી શ્રમિક:</strong> {disp.workerName} (📞 {disp.workerPhone})<br />
                    <strong>વિગત:</strong> {disp.statement}
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-1 flex-wrap">
                    {disp.workerPhone && (
                      <a
                        href={`tel:${disp.workerPhone}`}
                        className="px-3 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-bold flex items-center gap-1.5 hover:bg-emerald-700"
                      >
                        <Phone className="w-3.5 h-3.5" /> Call {disp.workerPhone}
                      </a>
                    )}
                    <a
                      href={`mailto:lemonabuses@gmail.com?subject=Resolution%20for%20${disp.ticketId}&body=Investigation%20status%20for%20worker%20${disp.workerName}`}
                      className="px-3 py-1.5 rounded-xl bg-primary text-white text-xs font-bold flex items-center gap-1.5 hover:bg-primary-hover"
                    >
                      <Mail className="w-3.5 h-3.5" /> Reply to lemonabuses@gmail.com
                    </a>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Tab 5: Data Deletion Requests */}
        {activeTab === 'deletion_requests' && (
          <div className="space-y-3">
            <h3 className="font-heading text-base font-extrabold text-primary px-1">
              ડેટા ડિલીટ કરવાની વિનંતીઓ (Data Deletion Requests)
            </h3>
            {dataDeletionRequests.length === 0 ? (
              <div className="bg-white rounded-3xl p-8 border border-gray-200 text-center text-sm text-secondary font-semibold">
                હજુ સુધી કોઈ ડેટા ડિલીટ કરવાની વિનંતી આવી નથી.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {dataDeletionRequests.map((req) => (
                  <div key={req.id} className="bg-white rounded-3xl p-4 border border-gray-200 shadow-2xs space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-sm text-primary">{req.name}</span>
                      <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-full bg-amber-100 text-amber-900">
                        {req.status}
                      </span>
                    </div>
                    <p className="text-xs font-semibold text-secondary">
                      Phone: +91 {req.phone} • Role: {req.role}
                    </p>
                    <p className="text-xs text-gray-700 bg-gray-50 p-2 rounded-xl">{req.reason}</p>
                    <p className="text-[10px] text-gray-400">{new Date(req.requestedAt).toLocaleString()}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Tab 6: Live Test Environment */}
        {activeTab === 'test_env' && (
          <div className="space-y-4">
            <div className="bg-purple-50 border-2 border-purple-200 rounded-3xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="font-heading text-lg font-extrabold text-purple-950 flex items-center gap-2">
                  <FlaskConical className="w-5 h-5 text-purple-700" />
                  <span>Admin Test Environment (Live Jobs Lifecycle)</span>
                </h3>
                <p className="text-xs text-purple-800 font-medium mt-0.5">
                  અહીંથી કોઈ પણ લાઇવ જોબ Approve કે Complete કરીને Worker અને Job Poster બંને માટે Rating Popup અને Post-Completion અસર ચકાસો.
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0 flex-wrap">
                <Button
                  variant="outline"
                  size="md"
                  onClick={() => setPortal('worker')}
                  leftIcon={<PlayCircle className="w-4 h-4 text-emerald-600" />}
                >
                  View Worker App
                </Button>
                <Button
                  variant="primary"
                  size="md"
                  onClick={() => setPortal('job_poster')}
                  leftIcon={<PlayCircle className="w-4 h-4 text-accent" />}
                >
                  View Job Poster App
                </Button>
              </div>
            </div>

            <div className="space-y-3">
              {jobs.filter((j) => j.status !== 'cancelled').length === 0 ? (
                <div className="bg-white rounded-3xl p-8 border border-gray-200 text-center text-sm text-secondary font-semibold">
                  કોઈ લાઇવ જોબ ઉપલબ્ધ નથી.
                </div>
              ) : (
                jobs
                  .filter((j) => j.status !== 'cancelled')
                  .map((job) => {
                    const isApproved = job.paymentStatus === 'paid' && job.adminApproved !== false;
                    const isCompleted = job.status === 'completed';
                    const workerRatingsCount = Object.keys(job.workerRatingsToPoster || {}).length;
                    const posterRatingsCount = Object.keys(job.posterRatingsToWorkers || {}).length;

                    return (
                      <div
                        key={job.id}
                        className="bg-white rounded-3xl p-5 border border-gray-200 shadow-2xs space-y-3"
                      >
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                          <div>
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-[10px] font-black uppercase bg-gray-100 text-gray-700 px-2 py-0.5 rounded">
                                {job.id}
                              </span>
                              <span className={`text-[10px] font-black uppercase px-2.5 py-0.5 rounded-full ${
                                isCompleted
                                  ? 'bg-emerald-600 text-white'
                                  : isApproved
                                  ? 'bg-blue-100 text-blue-800'
                                  : 'bg-amber-100 text-amber-800'
                              }`}>
                                {isCompleted ? 'COMPLETED' : isApproved ? 'LIVE / APPROVED' : 'PENDING APPROVAL'}
                              </span>
                              {job.attendanceQrCode && (
                                <span className="text-[10px] font-mono font-black bg-gray-900 text-accent px-2 py-0.5 rounded">
                                  Code: {job.attendanceQrCode}
                                </span>
                              )}
                            </div>
                            <h4 className="font-heading text-base font-extrabold text-primary mt-1">
                              {job.title}
                            </h4>
                            <p className="text-xs text-secondary font-semibold">
                              {job.company} • {job.date} ({job.time}) • Workers: {job.workersAssignedCount}/{job.workersRequired}
                            </p>
                          </div>

                          <div className="flex items-center gap-2 shrink-0 flex-wrap">
                            {!isApproved && !isCompleted && (
                              <Button
                                variant="primary"
                                size="md"
                                onClick={() => {
                                  approveJobPayment(job.id);
                                  showToast(`✓ [TEST] ${job.title} Approved!`, 'success');
                                }}
                                leftIcon={<Check className="w-4 h-4 text-accent" />}
                              >
                                Approve Job
                              </Button>
                            )}
                            {!isCompleted && (
                              <Button
                                variant="success"
                                size="md"
                                onClick={() => {
                                  completeJob(job.id);
                                  showToast(`✓ [TEST] ${job.title} Marked Completed!`, 'success');
                                }}
                                leftIcon={<CheckCircle2 className="w-4 h-4" />}
                              >
                                Complete Job
                              </Button>
                            )}
                          </div>
                        </div>

                        {/* Post-completion status preview for both Worker & Job Poster */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 border-t border-gray-100 text-xs">
                          <div className="p-3 rounded-2xl bg-emerald-50/70 border border-emerald-200">
                            <p className="font-extrabold text-emerald-900">👷 Worker Side Effect</p>
                            <p className="text-emerald-800 mt-0.5">
                              {isCompleted
                                ? `✓ Job completed — Rating Popup triggered for assigned workers (${workerRatingsCount} rated contractor). Moves to My Work → પૂર્ણ કામ.`
                                : 'Pending completion — Once completed, worker sees Contractor Rating Popup & availability unlocks.'}
                            </p>
                          </div>
                          <div className="p-3 rounded-2xl bg-blue-50/70 border border-blue-200">
                            <p className="font-extrabold text-blue-900">🏢 Job Poster Side Effect</p>
                            <p className="text-blue-800 mt-0.5">
                              {isCompleted
                                ? `✓ Job completed — End-of-day Worker Batch Rating Popup triggered (${posterRatingsCount} workers rated).`
                                : 'Pending completion — Once completed, contractor sees Rating Popup for all workers on this job.'}
                            </p>
                          </div>
                        </div>
                      </div>
                    );
                  })
              )}
            </div>
          </div>
        )}

      </main>

      {/* Screenshot / Profile Photo Full Image Preview Modal */}
      <Dialog
        isOpen={!!previewMedia}
        onClose={() => setPreviewMedia(null)}
        title={previewMedia?.title || 'ચુકવણી સ્ક્રીનશોટ (Payment Proof Screenshot)'}
        confirmText="બંધ કરો (Close)"
        onConfirm={() => setPreviewMedia(null)}
        maxWidthClass="max-w-2xl"
      >
        {previewMedia && (
          <div className="space-y-3">
            {(previewMedia.jobId || previewMedia.subtitle || previewMedia.amount) && (
              <div className="p-3 bg-yellow-50 border border-yellow-200 rounded-2xl flex flex-wrap items-center justify-between gap-2 text-xs">
                <div>
                  {previewMedia.jobId && (
                    <span className="font-mono font-black text-primary bg-yellow-200 px-2 py-0.5 rounded-md mr-2">
                      Job ID: #{previewMedia.jobId}
                    </span>
                  )}
                  {previewMedia.subtitle && (
                    <span className="font-bold text-gray-700">{previewMedia.subtitle}</span>
                  )}
                </div>
                {previewMedia.amount !== undefined && (
                  <span className="font-black text-emerald-700">₹{previewMedia.amount}</span>
                )}
              </div>
            )}
            <div className="max-h-[60vh] overflow-y-auto rounded-2xl border border-gray-200 bg-black flex items-center justify-center p-2">
              {previewImgError ? (
                <div className="py-12 px-4 text-center text-gray-300 space-y-2">
                  <AlertTriangle className="w-8 h-8 text-amber-400 mx-auto" />
                  <p className="text-xs font-bold">સ્ક્રીનશોટ લોડ થઈ શક્યો નથી (Image failed to load)</p>
                </div>
              ) : (
                <img 
                  src={previewMedia.url} 
                  alt={previewMedia.title} 
                  onError={() => setPreviewImgError(true)}
                  className="max-h-[55vh] max-w-full object-contain rounded-lg"
                />
              )}
            </div>
            <p className="text-xs text-gray-500 text-center font-medium">
              ખાતરી કરો કે UPI ટ્રાન્ઝેક્શન આઈડી, Job ID અને રકમ બરાબર છે.
            </p>
          </div>
        )}
      </Dialog>

      {/* Cancel Job Dialog */}
      <Dialog
        isOpen={!!jobToCancel}
        onClose={() => setJobToCancel(null)}
        title="કામ રદ કરવું છે? (Cancel Job Due to Non-Payment)"
        confirmText="હા, કામ રદ કરો (Cancel Job)"
        confirmVariant="danger"
        cancelText="પાછા જાઓ"
        onConfirm={handleConfirmCancel}
      >
        {jobToCancel && (
          <div className="space-y-3">
            <p className="text-sm text-gray-700">
              શું તમે ખરેખર <strong>"{jobToCancel.title}"</strong> ({jobToCancel.company}) નું કામ રદ કરવા માંગો છો?
            </p>
            <div className="p-3 bg-red-50 rounded-2xl border border-red-200 text-xs text-red-900 font-semibold">
              ⚠️ કામ રદ કરવાથી તે શ્રમિકોની યાદીમાંથી હટી જશે અને કોન્ટ્રાક્ટરને જાણ કરવામાં આવશે.
            </div>
            <div>
              <label className="block text-xs font-bold text-gray-700 mb-1">
                રદ કરવાનું કારણ (Reason for Cancellation):
              </label>
              <textarea
                rows={2}
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 text-xs text-primary outline-none focus:ring-2 focus:ring-red-400"
              />
            </div>
          </div>
        )}
      </Dialog>
    </div>
  );
};
