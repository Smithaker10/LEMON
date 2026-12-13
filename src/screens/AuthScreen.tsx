import React, { useState, useRef, useCallback, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Phone,
  ArrowRight,
  ShieldCheck,
  CheckCircle2,
  Camera,
  RefreshCw,
  Briefcase,
  HardHat,
  Mail,
  Lock,
  Eye,
  EyeOff
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '../components/ui/Button';
import { useAppStore } from '../store/useAppStore';
import { compressSelfie100x100 } from '../utils/imageCompress';
import { uploadMediaToCloud } from '../utils/mediaUpload';
import {
  findExistingUserByPhone,
  normalizeCloudPhone,
  saveRecordToCloud,
  verifyAdminLogin
} from '../services/cloudSync';
import {
  registerWithEmailPassword,
  signInWithEmailPassword
} from '../services/otpService';
import { ADMIN_EMAILS, db } from '../config/firebase';
import { doc, setDoc } from 'firebase/firestore';

type AuthStep = 'email' | 'phone' | 'role' | 'photo';

export const AuthScreen: React.FC = () => {
  const { t } = useTranslation();
  const {
    login,
    showToast,
    setPortal,
    completeRoleSelection,
    setPosterType,
    updateProfile,
    updatePosterProfile,
    verifyOtp,
    enterAdminViaCode,
    restoreFoundProfile,
    addCloudMediaItem,
    setGoogleSession,
    googleEmail,
    firebaseUid,
    currentPortal,
    profile,
    posterProfile,
    phone,
    workers,
    posters
  } = useAppStore();

  const [step, setStep] = useState<AuthStep>(googleEmail ? 'phone' : 'email');
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [emailInput, setEmailInput] = useState(googleEmail || '');
  const [passwordInput, setPasswordInput] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [phoneNumber, setPhoneNumber] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  // Camera state
  const [cameraActive, setCameraActive] = useState(false);
  const [capturedPhoto, setCapturedPhoto] = useState<string | null>(null);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const nativeCameraRef = useRef<HTMLInputElement>(null);

  const linkEmailToPhoneRecords = useCallback(
    async (
      cleanPhone: string,
      email: string,
      uid: string,
      role: 'worker' | 'job_poster',
      record: any,
      partnerRecord?: any
    ) => {
      const normalizedEmail = email.trim().toLowerCase();
      const existingEmails: string[] = Array.isArray(record?.associatedEmails)
        ? record.associatedEmails
        : [];
      const associatedEmails = normalizedEmail
        ? Array.from(new Set([...existingEmails, normalizedEmail]))
        : existingEmails;

      const updatedPrimary = {
        ...record,
        associatedEmails,
        firebaseUid: uid || record?.firebaseUid || ''
      };

      const workerId = role === 'worker' ? record?.id : partnerRecord?.id;
      const posterId = role === 'job_poster' ? record?.id : partnerRecord?.id;

      await Promise.allSettled([
        saveRecordToCloud(role === 'worker' ? 'workers' : 'posters', updatedPrimary),
        db && uid
          ? setDoc(
              doc(db, 'users', uid),
              {
                uid,
                phone: cleanPhone,
                primaryEmail: normalizedEmail,
                associatedEmails,
                role: role === 'job_poster' ? 'poster' : 'worker',
                ...(workerId ? { workerId } : {}),
                ...(posterId ? { posterId } : {}),
                updatedAt: new Date().toISOString()
              },
              { merge: true }
            )
          : Promise.resolve(),
        db
          ? setDoc(
              doc(db, 'phoneIndex', cleanPhone),
              {
                uid: uid || record?.firebaseUid || '',
                role: role === 'job_poster' ? 'poster' : 'worker',
                ...(workerId ? { workerId } : {}),
                ...(posterId ? { posterId } : {}),
                associatedEmails,
                updatedAt: new Date().toISOString()
              },
              { merge: true }
            )
          : Promise.resolve()
      ]);

      return updatedPrimary;
    },
    []
  );

  // ── STEP 1: GMAIL ID & PASSWORD AUTH (NO GOOGLE OAUTH) ──────────────────

  const handleEmailAuth = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setIsLoading(true);
    try {
      const res =
        authMode === 'register'
          ? await registerWithEmailPassword(emailInput, passwordInput)
          : await signInWithEmailPassword(emailInput, passwordInput);
      if (!res.success || !res.email) {
        showToast(res.error || 'Email authentication failed. Please try again.', 'error');
        return;
      }
      setGoogleSession(res.email, res.uid || '');
      showToast(`✓ Signed in as ${res.email}`, 'success');
      setStep('phone');
    } finally {
      setIsLoading(false);
    }
  };

  const handleEnterAdmin = async () => {
    setIsLoading(true);
    try {
      const isAdmin = await verifyAdminLogin(googleEmail);
      if (isAdmin) {
        enterAdminViaCode(phoneNumber || googleEmail);
        showToast('✓ Admin Access Granted!', 'success');
      } else {
        showToast('This email account is not authorized as Admin.', 'error');
      }
    } finally {
      setIsLoading(false);
    }
  };

  // ── STEP 2: PHONE + OTP + PROFILE LINKING ────────────────────────────────

  const resolvePhoneAndProceed = async (cleanPhone: string) => {
    const normalizedClean = normalizeCloudPhone(cleanPhone);
    const localWorker = workers.find(
      (w) => normalizeCloudPhone(w.phone) === normalizedClean && w.name
    );
    const localPoster = posters.find(
      (p) => normalizeCloudPhone(p.phone) === normalizedClean && p.name
    );

    if (localWorker) {
      const linked = await linkEmailToPhoneRecords(
        normalizedClean,
        googleEmail,
        firebaseUid,
        'worker',
        localWorker,
        localPoster
      );
      restoreFoundProfile('worker', linked, localPoster);
      showToast('✓ Profile found & email linked!', 'success');
      return;
    }

    if (localPoster) {
      const linked = await linkEmailToPhoneRecords(
        normalizedClean,
        googleEmail,
        firebaseUid,
        'job_poster',
        localPoster,
        localWorker
      );
      restoreFoundProfile('job_poster', linked, localWorker);
      showToast('✓ Profile found & email linked!', 'success');
      return;
    }

    const cloudMatch = await findExistingUserByPhone(normalizedClean);
    if (cloudMatch) {
      const partner =
        cloudMatch.type === 'worker' ? cloudMatch.posterRecord : cloudMatch.workerRecord;
      const linked = await linkEmailToPhoneRecords(
        normalizedClean,
        googleEmail,
        firebaseUid,
        cloudMatch.type,
        cloudMatch.record,
        partner
      );
      restoreFoundProfile(cloudMatch.type, linked, partner);
      showToast('✓ Profile found & email linked!', 'success');
      return;
    }

    login(normalizedClean);
    updateProfile({
      firebaseUid,
      associatedEmails: googleEmail ? [googleEmail.toLowerCase()] : []
    });
    updatePosterProfile({
      firebaseUid,
      email: googleEmail || '',
      associatedEmails: googleEmail ? [googleEmail.toLowerCase()] : []
    });
    setStep('role');
  };

  const handleContinueWithPhone = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const cleanPhone = phoneNumber.trim().replace(/\D/g, '').slice(-10);
    if (cleanPhone.length !== 10) {
      showToast(t('auth.enter_valid_phone', 'કૃપા કરીને 10 અંકનો ફોન નંબર દાખલ કરો'), 'error');
      return;
    }

    setIsLoading(true);
    try {
      await resolvePhoneAndProceed(cleanPhone);
    } finally {
      setIsLoading(false);
    }
  };

  // ── STEP 3: ROLE SELECTION ───────────────────────────────────────────────

  const handleSelectRole = (selectedRole: 'worker' | 'job_poster') => {
    setPortal(selectedRole);
    completeRoleSelection();
    if (selectedRole === 'job_poster') {
      setPosterType('business');
    }
    setCapturedPhoto(null);
    setStep('photo');
  };

  // ── STEP 4: LIVE SELFIE (<100KB, 100x100) ────────────────────────────────

  useEffect(() => {
    if (cameraActive && videoRef.current && streamRef.current) {
      videoRef.current.srcObject = streamRef.current;
      videoRef.current.play().catch(() => {});
    }
  }, [cameraActive]);

  useEffect(() => {
    return () => {
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    };
  }, []);

  const stopCamera = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setCameraActive(false);
  }, []);

  const startCamera = useCallback(async () => {
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        showToast('કેમેરા ઉપલબ્ધ નથી — નીચેથી ફોટો અપલોડ કરો.', 'info');
        return;
      }
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode, width: { ideal: 480 }, height: { ideal: 480 } }
      });
      streamRef.current = stream;
      setCameraActive(true);
    } catch {
      showToast('કેમેરા પરવાનગી મળી નથી — નીચેથી ફોટો અપલોડ કરો.', 'info');
    }
  }, [facingMode, showToast]);

  const handleNativeCameraCapture = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const { dataUrl } = await compressSelfie100x100(file, 100 * 1024);
      setCapturedPhoto(dataUrl);
      stopCamera();
    } catch {
      showToast('ફોટો લોડ કરવામાં ભૂલ થઈ, ફરી પ્રયાસ કરો.', 'error');
    }
  };

  const flipCamera = useCallback(async () => {
    setFacingMode((prev) => (prev === 'user' ? 'environment' : 'user'));
    stopCamera();
    setTimeout(() => startCamera(), 100);
  }, [startCamera, stopCamera]);

  const capturePhoto = useCallback(async () => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas) return;
    if (video.readyState < 2 || !video.videoWidth || !video.videoHeight) {
      showToast('કેમેરા લોડ થઈ રહ્યો છે, કૃપા કરીને એક સેકન્ડ રાહ જુઓ.', 'info');
      return;
    }

    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    if (facingMode === 'user') {
      ctx.translate(canvas.width, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    ctx.restore();

    const rawUrl = canvas.toDataURL('image/jpeg', 0.85);
    const { dataUrl } = await compressSelfie100x100(rawUrl, 100 * 1024);
    setCapturedPhoto(dataUrl);
    stopCamera();
  }, [facingMode, stopCamera, showToast]);

  const retakePhoto = useCallback(() => {
    setCapturedPhoto(null);
    stopCamera();
  }, [stopCamera]);

  const handleFinishWithPhoto = async () => {
    if (!capturedPhoto) {
      showToast('કૃપા કરીને પહેલા લાઇવ સેલ્ફી ફોટો લો', 'error');
      return;
    }
    setIsLoading(true);
    try {
      const { dataUrl } = await compressSelfie100x100(capturedPhoto, 100 * 1024);
      const cleanUserPhone = normalizeCloudPhone(phone || phoneNumber);
      const folder = currentPortal === 'job_poster' ? 'poster_photos' : 'worker_photos';
      const ownerId = currentPortal === 'job_poster' ? posterProfile.id : profile.id;
      const upload = await uploadMediaToCloud(dataUrl, folder, {
        ownerId,
        ownerName: profile.name || posterProfile.name || cleanUserPhone,
        ownerPhone: cleanUserPhone
      });
      addCloudMediaItem(upload.item);
      const finalUrl = upload.url || dataUrl;
      updateProfile({ photoUrl: finalUrl });
      updatePosterProfile({ photoUrl: finalUrl });
      verifyOtp('authenticated');
      showToast('✓ લાઇવ ફોટો (100x100, <100KB) સાચવ્યો!', 'success');
    } finally {
      setIsLoading(false);
    }
  };

  const isAdminGoogleAccount = ADMIN_EMAILS.includes((googleEmail || '').trim().toLowerCase());

  return (
    <div className="min-h-screen bg-background flex flex-col justify-between p-4 max-w-lg mx-auto">
      {/* Brand */}
      <div className="pt-8 pb-4 text-center">
        <motion.div
          initial={{ scale: 0.8, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          className="inline-flex items-center justify-center w-24 h-24 rounded-3xl overflow-hidden shadow-soft-lg mb-3"
        >
          <img src="./logo.jpg" alt="Digital Labour Naka" className="w-full h-full object-cover" />
        </motion.div>
        <h1 className="font-heading text-4xl text-primary tracking-wider">{t('app.name')}</h1>
        <p className="text-lg font-bold text-primary mt-1">{t('app.tagline')}</p>
      </div>

      {/* Main Card */}
      <div className="bg-card rounded-4xl p-6 sm:p-8 border border-gray-100 shadow-soft-lg my-auto">
        <AnimatePresence mode="wait">
          {/* ── STEP 1: Gmail ID & Password Login / Register ── */}
          {step === 'email' && (
            <motion.form
              key="email"
              initial={{ opacity: 0, x: -20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 20 }}
              onSubmit={handleEmailAuth}
              className="space-y-5"
            >
              <div>
                <h2 className="text-2xl font-extrabold text-primary">
                  {authMode === 'login'
                    ? 'Gmail ID અને Password થી લોગિન કરો'
                    : 'નવું Gmail એકાઉન્ટ બનાવો (Register)'}
                </h2>
                <p className="text-sm font-semibold text-secondary mt-1">
                  {authMode === 'login'
                    ? 'Sign in with your registered Gmail address and password'
                    : 'Register using your Gmail address and a password (min 6 characters)'}
                </p>
              </div>

              <div className="flex rounded-2xl bg-gray-100 p-1">
                <button
                  type="button"
                  onClick={() => setAuthMode('login')}
                  className={`flex-1 py-2 rounded-xl text-xs font-extrabold transition-all ${
                    authMode === 'login' ? 'bg-primary text-white shadow-xs' : 'text-gray-600'
                  }`}
                >
                  Login (Sign In)
                </button>
                <button
                  type="button"
                  onClick={() => setAuthMode('register')}
                  className={`flex-1 py-2 rounded-xl text-xs font-extrabold transition-all ${
                    authMode === 'register' ? 'bg-primary text-white shadow-xs' : 'text-gray-600'
                  }`}
                >
                  Create Account
                </button>
              </div>

              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-bold uppercase text-secondary tracking-wider mb-1.5">
                    Gmail / Email ID
                  </label>
                  <div className="relative flex items-center">
                    <Mail className="w-4 h-4 text-gray-400 absolute left-3.5" />
                    <input
                      type="email"
                      value={emailInput}
                      onChange={(e) => setEmailInput(e.target.value)}
                      placeholder="yourname@gmail.com"
                      required
                      autoComplete="email"
                      className="w-full pl-10 pr-4 py-3.5 rounded-2xl bg-gray-50 border-2 border-gray-200 text-sm font-bold text-primary focus:border-primary focus:bg-white focus:outline-none transition-all"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase text-secondary tracking-wider mb-1.5">
                    Password
                  </label>
                  <div className="relative flex items-center">
                    <Lock className="w-4 h-4 text-gray-400 absolute left-3.5" />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      value={passwordInput}
                      onChange={(e) => setPasswordInput(e.target.value)}
                      placeholder="••••••••"
                      required
                      minLength={6}
                      autoComplete={authMode === 'login' ? 'current-password' : 'new-password'}
                      className="w-full pl-10 pr-11 py-3.5 rounded-2xl bg-gray-50 border-2 border-gray-200 text-sm font-bold text-primary focus:border-primary focus:bg-white focus:outline-none transition-all"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-3 text-gray-400 hover:text-primary p-1"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              </div>

              <Button
                variant="primary"
                size="xl"
                type="submit"
                isLoading={isLoading}
                leftIcon={<Mail className="w-5 h-5" />}
                rightIcon={<ArrowRight className="w-5 h-5" />}
              >
                {authMode === 'login' ? 'Login with Gmail & Password' : 'Register & Continue'}
              </Button>
            </motion.form>
          )}

          {/* ── STEP 2: Phone Number (No OTP) ── */}
          {step === 'phone' && (
            <motion.form
              key="phone"
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
              onSubmit={handleContinueWithPhone}
              className="space-y-5"
            >
              {googleEmail && (
                <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-bold text-emerald-800">
                  <span className="truncate">✓ {googleEmail}</span>
                  {isAdminGoogleAccount && (
                    <button
                      type="button"
                      onClick={handleEnterAdmin}
                      className="px-2.5 py-1 rounded-lg bg-gray-900 text-white text-[11px] font-extrabold shrink-0"
                    >
                      Admin
                    </button>
                  )}
                </div>
              )}

              <div>
                <h2 className="text-2xl font-extrabold text-primary">{t('auth.phone_title')}</h2>
                <p className="text-sm font-semibold text-secondary mt-1">
                  તમારો 10 અંકનો મોબાઇલ નંબર દાખલ કરો
                </p>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase text-secondary tracking-wider mb-2">
                  {t('onboarding.phone_label')}
                </label>
                <div className="relative flex items-center">
                  <span className="absolute left-4 font-extrabold text-base text-gray-500 border-r border-gray-300 pr-3">
                    +91
                  </span>
                  <input
                    type="tel"
                    inputMode="numeric"
                    maxLength={10}
                    value={phoneNumber}
                    onChange={(e) => setPhoneNumber(e.target.value)}
                    placeholder="98250 12345"
                    className="w-full pl-20 pr-4 py-4 rounded-2xl bg-gray-50 border-2 border-gray-200 text-xl font-bold tracking-wider text-primary focus:border-primary focus:bg-white focus:outline-none transition-all"
                    autoFocus
                  />
                </div>
                <p className="mt-2.5 text-xs font-semibold text-amber-900 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 leading-relaxed">
                  📌 નોંધ: આ ફોન નંબરનો ઉપયોગ આગળના સંપર્ક માટે કરવામાં આવશે.
                  <br />
                  <span className="text-[11px] text-amber-800">
                    (Note: This phone number will be used for further communication.)
                  </span>
                </p>
              </div>

              <Button
                variant="primary"
                size="xl"
                type="submit"
                isLoading={isLoading}
                leftIcon={<Phone className="w-5 h-5" />}
                rightIcon={<ArrowRight className="w-6 h-6" />}
              >
                {t('auth.continue', 'આગળ વધો (Continue)')}
              </Button>
            </motion.form>
          )}

          {/* ── STEP 3: Role Selection ── */}
          {step === 'role' && (
            <motion.div
              key="role"
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
              className="space-y-4"
            >
              <div>
                <h2 className="text-2xl font-extrabold text-primary">
                  {t('role.title', 'તમે કોણ છો? (Select Role)')}
                </h2>
                <p className="text-sm font-semibold text-secondary mt-1">
                  {t('role.subtitle', 'કામ શોધવું છે કે કામદાર રાખવા છે?')}
                </p>
              </div>

              <button
                type="button"
                onClick={() => handleSelectRole('worker')}
                className="w-full p-5 rounded-3xl border-2 border-gray-200 hover:border-primary bg-gray-50 hover:bg-amber-50/40 text-left flex items-center gap-4 transition-all"
              >
                <div className="w-12 h-12 rounded-2xl bg-accent/20 text-primary flex items-center justify-center shrink-0">
                  <HardHat className="w-6 h-6" />
                </div>
                <div className="flex-1">
                  <div className="font-extrabold text-base text-primary">
                    હું કામદાર છું (I am a Worker)
                  </div>
                  <div className="text-xs font-semibold text-secondary">
                    મજૂર / કારીગર — કામ શોધો અને રોજગારી મેળવો
                  </div>
                </div>
                <ArrowRight className="w-5 h-5 text-primary" />
              </button>

              <button
                type="button"
                onClick={() => handleSelectRole('job_poster')}
                className="w-full p-5 rounded-3xl border-2 border-gray-200 hover:border-primary bg-gray-50 hover:bg-amber-50/40 text-left flex items-center gap-4 transition-all"
              >
                <div className="w-12 h-12 rounded-2xl bg-emerald-100 text-emerald-800 flex items-center justify-center shrink-0">
                  <Briefcase className="w-6 h-6" />
                </div>
                <div className="flex-1">
                  <div className="font-extrabold text-base text-primary">
                    મારે કામદારો જોઈએ છે (Job Poster)
                  </div>
                  <div className="text-xs font-semibold text-secondary">
                    કોન્ટ્રાક્ટર / માલિક — કામ પોસ્ટ કરો અને ટીમ મેળવો
                  </div>
                </div>
                <ArrowRight className="w-5 h-5 text-primary" />
              </button>
            </motion.div>
          )}

          {/* ── STEP 4: Live Selfie Photo ── */}
          {step === 'photo' && (
            <motion.div
              key="photo"
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
              className="space-y-4"
            >
              <div className="text-center">
                <h2 className="text-2xl font-extrabold text-primary">લાઇવ સેલ્ફી ફોટો લો</h2>
                <p className="text-xs font-semibold text-secondary mt-1">
                  તમારો ચહેરો સ્પષ્ટ દેખાય તેવો ફોટો લો (100×100, &lt;100KB સુરક્ષિત)
                </p>
              </div>

              <canvas ref={canvasRef} className="hidden" />
              <input
                ref={nativeCameraRef}
                type="file"
                accept="image/*"
                capture="user"
                onChange={handleNativeCameraCapture}
                className="hidden"
              />

              <div className="relative mx-auto w-56 h-56 rounded-3xl overflow-hidden bg-gray-900 border-4 border-gray-200 shadow-inner flex items-center justify-center">
                {capturedPhoto ? (
                  <img
                    src={capturedPhoto}
                    alt="Selfie Preview"
                    className="w-full h-full object-cover"
                  />
                ) : cameraActive ? (
                  <video
                    ref={videoRef}
                    autoPlay
                    playsInline
                    muted
                    className={`w-full h-full object-cover ${
                      facingMode === 'user' ? 'scale-x-[-1]' : ''
                    }`}
                  />
                ) : (
                  <div className="flex flex-col items-center justify-center text-gray-400 p-4 text-center">
                    <Camera className="w-14 h-14 mb-2 text-gray-500" />
                    <span className="text-xs font-bold text-gray-400">
                      નીચે "કેમેરા ખોલો" દબાવો
                    </span>
                  </div>
                )}

                {capturedPhoto && (
                  <div className="absolute top-2.5 right-2.5 bg-emerald-600 text-white px-2.5 py-1 rounded-full text-[11px] font-extrabold flex items-center gap-1 shadow">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    OK
                  </div>
                )}
              </div>

              {!capturedPhoto && !cameraActive && (
                <div className="space-y-2.5">
                  <Button
                    variant="primary"
                    size="xl"
                    type="button"
                    onClick={startCamera}
                    leftIcon={<Camera className="w-5 h-5" />}
                  >
                    કેમેરા ખોલો (Open Camera)
                  </Button>
                  <button
                    type="button"
                    onClick={() => nativeCameraRef.current?.click()}
                    className="w-full py-3 rounded-2xl bg-gray-100 hover:bg-gray-200 text-primary font-bold text-xs transition-all"
                  >
                    📷 ગેલેરી / ફોન કેમેરાથી ફોટો લો
                  </button>
                </div>
              )}

              {cameraActive && !capturedPhoto && (
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={flipCamera}
                    className="p-4 rounded-2xl bg-gray-100 hover:bg-gray-200 text-primary font-bold"
                    title="Flip Camera"
                  >
                    <RefreshCw className="w-5 h-5" />
                  </button>
                  <Button
                    variant="primary"
                    size="xl"
                    type="button"
                    onClick={capturePhoto}
                    className="flex-1"
                    leftIcon={<Camera className="w-5 h-5" />}
                  >
                    ફોટો પાડો (Capture)
                  </Button>
                </div>
              )}

              {capturedPhoto && (
                <div className="space-y-2.5">
                  <Button
                    variant="primary"
                    size="xl"
                    type="button"
                    onClick={handleFinishWithPhoto}
                    isLoading={isLoading}
                    rightIcon={<ArrowRight className="w-6 h-6" />}
                  >
                    આગળ વધો (Continue)
                  </Button>
                  <button
                    type="button"
                    onClick={retakePhoto}
                    className="w-full py-2.5 rounded-2xl bg-gray-100 hover:bg-gray-200 text-primary font-bold text-xs flex items-center justify-center gap-1.5"
                  >
                    <RefreshCw className="w-3.5 h-3.5" /> ફરીથી ફોટો લો (Retake)
                  </button>
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Trust Footer */}
      <div className="pb-6 text-center space-y-2">
        <div className="inline-flex items-center gap-1.5 text-xs font-bold text-secondary">
          <ShieldCheck className="w-4 h-4 text-lemonGreen" />
          <span>{t('auth.secure_notice', '100% સુરક્ષિત — Gmail ID & Password Protected')}</span>
        </div>
      </div>
    </div>
  );
};
