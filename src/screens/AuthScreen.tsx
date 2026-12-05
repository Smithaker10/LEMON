import React, { useState, useRef, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Phone, ArrowRight, ShieldCheck, CheckCircle2, RotateCcw, Camera, X, RefreshCw } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '../components/ui/Button';
import { useAppStore } from '../store/useAppStore';
import { compressImageFile } from '../utils/imageCompress';
import { verifyAdminLogin } from '../services/cloudSync';
import { normalizePhone10 } from '../utils/syncMerge';
import appLogo from '../assets/app-logo.jpg';

type AuthStep = 'phone' | 'otp' | 'photo';

export const AuthScreen: React.FC = () => {
  const { t } = useTranslation();
  const {
    login,
    showToast,
    setPendingAuthPhoto,
    verifyOtp,
    referralAccounts,
    setPendingReferralCode,
    enterAdminViaCode,
    syncFromCloud,
    profile,
    posterProfile,
    isOnboarded,
    isPosterOnboarded,
  } = useAppStore();

  const [step, setStep] = useState<AuthStep>('phone');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  // Camera state
  const [cameraActive, setCameraActive] = useState(false);
  const [capturedPhoto, setCapturedPhoto] = useState<string | null>(null);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const nativeCameraRef = useRef<HTMLInputElement>(null);

  // ── REFERRAL / ACCESS CODE FLOW ──────────────────────────────────────────

  const handleSendOtp = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const cleanPhone = normalizePhone10(phoneNumber);
    if (cleanPhone.length < 10) {
      showToast('કૃપા કરીને 10 અંકનો ફોન નંબર દાખલ કરો', 'error');
      return;
    }

    setIsLoading(true);
    await syncFromCloud();
    login(cleanPhone);
    setIsLoading(false);

    const restored = useAppStore.getState();
    const hasExisting =
      (restored.isOnboarded && Boolean(restored.profile.name?.trim())) ||
      (restored.isPosterOnboarded &&
        Boolean(restored.posterProfile.companyName?.trim() || restored.posterProfile.name?.trim()));

    setStep('otp');
    showToast(
      hasExisting
        ? '✓ તમારું જૂનું ખાતું મળ્યું! લોગિન કોડ દાખલ કરો (અથવા 123456 વાપરો)'
        : 'હવે રેફરલ કોડ દાખલ કરો (અથવા 123456 વાપરો)',
      hasExisting ? 'success' : 'info'
    );
  };

  const handleVerifyOtp = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const cleanPhone = phoneNumber.trim().replace(/\D/g, '');
    const cleanCode = otpCode.trim().toUpperCase();

    if (cleanCode.length < 4) {
      showToast('કૃપા કરીને માન્ય રેફરલ કોડ દાખલ કરો (અથવા 123456)', 'error');
      return;
    }

    // 1. Server-side Admin portal verification via AWS API Gateway + DynamoDB
    setIsLoading(true);
    const isAdmin = await verifyAdminLogin(cleanPhone, cleanCode);
    setIsLoading(false);
    if (isAdmin) {
      enterAdminViaCode(cleanPhone);
      showToast('✓ Admin Access Granted!', 'success');
      return;
    }

    // 2. Default universal referral code
    if (cleanCode === '123456') {
      setPendingReferralCode(null);
      setCapturedPhoto(null);
      showToast('✓ કોડ માન્ય! હવે લાઇવ ફોટો લો', 'success');
      setStep('photo');
      return;
    }

    // 3. Unique user-generated or admin-assigned referral code (sync from cloud if not cached yet)
    let matchedReferral = referralAccounts.find(
      (r) => r.code.toUpperCase() === cleanCode
    );

    if (!matchedReferral) {
      setIsLoading(true);
      await syncFromCloud();
      setIsLoading(false);
      matchedReferral = useAppStore
        .getState()
        .referralAccounts.find((r) => r.code.toUpperCase() === cleanCode);
    }

    if (matchedReferral) {
      setPendingReferralCode(matchedReferral.code);
      setCapturedPhoto(null);
      showToast(`✓ રેફરલ કોડ (${matchedReferral.code}) માન્ય! હવે લાઇવ ફોટો લો`, 'success');
      setStep('photo');
    } else {
      showToast('અમાન્ય રેફરલ કોડ. માન્ય કોડ અથવા 123456 દાખલ કરો.', 'error');
    }
  };

  // ── CAMERA FLOW ───────────────────────────────────────────────────────────

  const startCamera = useCallback(async () => {
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        nativeCameraRef.current?.click();
        return;
      }
      if (streamRef.current) {
        streamRef.current.getTracks().forEach(t => t.stop());
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode, width: { ideal: 640 }, height: { ideal: 640 } },
      });
      streamRef.current = stream;
      setCameraActive(true);
      setTimeout(async () => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          try { await videoRef.current.play(); } catch {}
        }
      }, 50);
    } catch {
      nativeCameraRef.current?.click();
    }
  }, [facingMode]);

  const handleNativeCameraCapture = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageFile(file, 480, 0.65);
      setCapturedPhoto(compressed);
      stopCamera();
    } catch {
      showToast('ફોટો લોડ કરવામાં ભૂલ થઈ, ફરી પ્રયાસ કરો.', 'error');
    }
  };

  const stopCamera = useCallback(() => {
    streamRef.current?.getTracks().forEach(t => t.stop());
    streamRef.current = null;
    setCameraActive(false);
  }, []);

  const flipCamera = useCallback(async () => {
    setFacingMode(prev => (prev === 'user' ? 'environment' : 'user'));
    stopCamera();
    setTimeout(() => startCamera(), 100);
  }, [startCamera, stopCamera]);

  const capturePhoto = useCallback(() => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas) return;

    const maxSide = 480;
    const vw = video.videoWidth || 480;
    const vh = video.videoHeight || 480;
    const scale = Math.min(1, maxSide / Math.max(vw, vh));
    canvas.width = Math.round(vw * scale);
    canvas.height = Math.round(vh * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Mirror the image for selfie (front camera)
    if (facingMode === 'user') {
      ctx.translate(canvas.width, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    const dataUrl = canvas.toDataURL('image/jpeg', 0.65);
    setCapturedPhoto(dataUrl);
    stopCamera();
  }, [facingMode, stopCamera]);

  const retakePhoto = useCallback(() => {
    setCapturedPhoto(null);
    startCamera();
  }, [startCamera]);

  const hasRestoredAccount =
    (isOnboarded && Boolean(profile.name?.trim())) ||
    (isPosterOnboarded && Boolean(posterProfile.companyName?.trim() || posterProfile.name?.trim()));

  const restoredDisplayName =
    profile.name?.trim() || posterProfile.companyName?.trim() || posterProfile.name?.trim() || '';
  const restoredPhoto = profile.photoUrl || posterProfile.photoUrl || '';

  const handleContinueRestoredAccount = () => {
    stopCamera();
    setPendingAuthPhoto(null);
    verifyOtp('authenticated');
    showToast(`✓ સ્વાગત છે ${restoredDisplayName}! તમારી બધી વિગતો લોડ થઈ ગઈ છે.`, 'success');
  };

  const handleFinishWithPhoto = async () => {
    if (!capturedPhoto) {
      showToast('કૃપા કરીને પહેલા લાઇવ સેલ્ફી ફોટો લો', 'error');
      return;
    }
    setIsLoading(true);
    try {
      setPendingAuthPhoto(capturedPhoto);
      verifyOtp('authenticated');
      showToast('✓ લાઇવ પ્રોફાઇલ ફોટો સાચવ્યો!', 'success');
    } finally {
      setIsLoading(false);
    }
  };

  const handleSkipPhoto = () => {
    stopCamera();
    verifyOtp('authenticated');
  };

  // ── RENDER ────────────────────────────────────────────────────────────────

  return (
    <div className="min-h-screen bg-background flex flex-col justify-between p-4 max-w-lg mx-auto">
      {/* Brand */}
      <div className="pt-8 pb-4 text-center">
        <motion.div
          initial={{ scale: 0.8, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          className="inline-flex items-center justify-center w-24 h-24 rounded-3xl overflow-hidden shadow-soft-lg mb-3"
        >
          <img src={appLogo} alt="Digital Labour Naka" className="w-full h-full object-cover" />
        </motion.div>
        <h1 className="font-heading text-4xl text-primary tracking-wider">{t('app.name')}</h1>
        <p className="text-lg font-bold text-primary mt-1">{t('app.tagline')}</p>
      </div>

      {/* Main Card */}
      <div className="bg-card rounded-4xl p-6 sm:p-8 border border-gray-100 shadow-soft-lg my-auto">
        <AnimatePresence mode="wait">

          {/* ── STEP 1: Phone ── */}
          {step === 'phone' && (
            <motion.form
              key="phone"
              initial={{ opacity: 0, x: -20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 20 }}
              onSubmit={handleSendOtp}
              className="space-y-6"
            >
              <div>
                <h2 className="text-2xl font-extrabold text-primary">{t('auth.phone_title')}</h2>
                <p className="text-sm font-semibold text-secondary mt-1">{t('auth.phone_subtitle')}</p>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase text-secondary tracking-wider mb-2">
                  {t('onboarding.phone_label')}
                </label>
                <div className="relative flex items-center">
                  <span className="absolute left-4 font-extrabold text-base text-gray-500 border-r border-gray-300 pr-3">+91</span>
                  <input
                    type="tel"
                    inputMode="numeric"
                    maxLength={10}
                    value={phoneNumber}
                    onChange={e => setPhoneNumber(e.target.value)}
                    placeholder="98250 12345"
                    className="w-full pl-20 pr-4 py-4 rounded-2xl bg-gray-50 border-2 border-gray-200 text-xl font-bold tracking-wider text-primary focus:border-primary focus:bg-white focus:outline-none transition-all"
                    autoFocus
                  />
                </div>
                <p className="mt-2.5 text-xs font-semibold text-amber-900 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 leading-relaxed">
                  📌 નોંધ: આ નંબરનો ઉપયોગ તમને તમારી પ્રાદેશિક ભાષામાં કામ (Jobs) આપવા માટે કરવામાં આવશે.
                  <br />
                  <span className="text-[11px] text-amber-800">
                    (Note: This number will be used to provide jobs in your regional language.)
                  </span>
                </p>
              </div>

              <Button
                variant="primary" size="xl" type="submit"
                isLoading={isLoading}
                rightIcon={<ArrowRight className="w-6 h-6" />}
              >
                આગળ વધો (Continue)
              </Button>
            </motion.form>
          )}

          {/* ── STEP 2: Referral Code / Access Code ── */}
          {step === 'otp' && (
            <motion.form
              key="otp"
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
              onSubmit={handleVerifyOtp}
              className="space-y-6"
            >
              <div>
                <h2 className="text-2xl font-extrabold text-primary">રેફરલ કોડ દાખલ કરો</h2>
                <p className="text-sm font-semibold text-secondary mt-1">
                  <span className="font-extrabold text-primary">+91 {phoneNumber}</span> — એપમાં પ્રવેશવા માટે તમારો રેફરલ કોડ દાખલ કરો
                </p>
              </div>

              <div className="space-y-2">
                <input
                  type="text"
                  maxLength={12}
                  value={otpCode}
                  onChange={e => setOtpCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
                  placeholder="123456"
                  className="w-full text-center py-4 rounded-2xl bg-gray-50 border-2 border-primary text-3xl font-heading tracking-[0.25em] text-primary focus:bg-white focus:outline-none uppercase"
                  autoFocus
                />
                <div className="flex items-center justify-between text-xs text-gray-600 pt-1 bg-amber-50/70 px-3 py-2 rounded-xl border border-amber-200">
                  <span>રેફરલ કોડ ના હોય તો:</span>
                  <button
                    type="button"
                    onClick={() => setOtpCode('123456')}
                    className="font-extrabold text-primary underline hover:text-accent-dark"
                  >
                    123456 વાપરો (Default Code)
                  </button>
                </div>
              </div>

              <Button
                variant="primary" size="xl" type="submit"
                isLoading={isLoading}
                rightIcon={<CheckCircle2 className="w-6 h-6 text-accent" />}
              >
                એપમાં પ્રવેશ કરો (Enter App)
              </Button>

              <div className="flex items-center justify-between pt-2">
                <button type="button" onClick={() => setStep('phone')}
                  className="text-xs font-bold text-secondary hover:text-primary underline">
                  નંબર બદલો (Change Number)
                </button>
              </div>
            </motion.form>
          )}

          {/* ── STEP 3: Restored Account Preview OR Live Photo ── */}
          {step === 'photo' && (
            <motion.div
              key="photo"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="space-y-5"
            >
              {hasRestoredAccount && !cameraActive && !capturedPhoto && (
                <div className="p-4 rounded-3xl bg-emerald-50 border-2 border-emerald-300 space-y-3">
                  <div className="flex items-center gap-3">
                    {restoredPhoto ? (
                      <img
                        src={restoredPhoto}
                        alt={restoredDisplayName}
                        className="w-14 h-14 rounded-2xl object-cover border-2 border-white shadow"
                      />
                    ) : (
                      <div className="w-14 h-14 rounded-2xl bg-emerald-600 text-white font-heading text-xl flex items-center justify-center shrink-0">
                        {restoredDisplayName.charAt(0)}
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <span className="text-[10px] font-black uppercase tracking-wider bg-emerald-200 text-emerald-900 px-2 py-0.5 rounded-full inline-block">
                        ✓ Account Restored From Cloud
                      </span>
                      <h3 className="text-base font-extrabold text-primary truncate mt-1">
                        {restoredDisplayName}
                      </h3>
                      <p className="text-xs font-semibold text-emerald-800 truncate">
                        +91 {phoneNumber} • {(profile.city || posterProfile.city || 'Gujarat')}
                      </p>
                    </div>
                  </div>
                  <Button
                    variant="primary"
                    size="lg"
                    onClick={handleContinueRestoredAccount}
                    rightIcon={<CheckCircle2 className="w-5 h-5 text-accent" />}
                  >
                    જૂના ખાતાથી સીધા આગળ વધો (Continue)
                  </Button>
                </div>
              )}

              <div>
                <h2 className="text-2xl font-extrabold text-primary">
                  {hasRestoredAccount ? '📸 અથવા નવો ફોટો અપડેટ કરો' : '📸 તમારો ફોટો લો'}
                </h2>
                <p className="text-sm font-semibold text-secondary mt-1">
                  {hasRestoredAccount
                    ? 'તમારો જૂનો ફોટો અને વિગતો સુરક્ષિત છે; ઇચ્છો તો જ નવો સેલ્ફી લો.'
                    : 'એક સ્પષ્ટ સેલ્ફી લો — ID ચકાસણી માટે જરૂરી છે'}
                </p>
              </div>

              <div className="relative bg-gray-900 rounded-3xl overflow-hidden aspect-square w-full max-w-xs mx-auto">
                {!cameraActive && !capturedPhoto && (
                  <div className="absolute inset-0 flex items-center justify-center bg-gray-800">
                    <button
                      onClick={startCamera}
                      className="flex flex-col items-center gap-3 text-white"
                    >
                      <div className="w-20 h-20 rounded-full bg-primary/80 flex items-center justify-center">
                        <Camera className="w-10 h-10 text-white" />
                      </div>
                      <span className="font-bold text-sm">કૅમેરા ચાલુ કરો</span>
                    </button>
                  </div>
                )}

                {cameraActive && !capturedPhoto && (
                  <>
                    <video
                      ref={videoRef}
                      autoPlay
                      playsInline
                      muted
                      className={`w-full h-full object-cover ${facingMode === 'user' ? 'scale-x-[-1]' : ''}`}
                    />
                    {/* Face guide oval */}
                    <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                      <div className="w-48 h-60 border-4 border-white/60 rounded-full" />
                    </div>
                    <button
                      onClick={flipCamera}
                      className="absolute top-3 right-3 bg-black/50 text-white p-2 rounded-full"
                    >
                      <RefreshCw className="w-5 h-5" />
                    </button>
                  </>
                )}

                {capturedPhoto && (
                  <img src={capturedPhoto} alt="Captured" className="w-full h-full object-cover" />
                )}

                <canvas ref={canvasRef} className="hidden" />
                <input
                  ref={nativeCameraRef}
                  type="file"
                  accept="image/*"
                  capture="user"
                  className="hidden"
                  onChange={handleNativeCameraCapture}
                />
              </div>

              {!cameraActive && !capturedPhoto && (
                <button
                  type="button"
                  onClick={() => nativeCameraRef.current?.click()}
                  className="w-full py-2.5 px-4 rounded-2xl bg-gray-100 hover:bg-gray-200 text-primary font-bold text-xs flex items-center justify-center gap-2"
                >
                  <Camera className="w-4 h-4" />
                  <span>ફોનનો કેમેરા સીધો ખોલો (Open Phone Camera)</span>
                </button>
              )}

              {/* Controls */}
              {cameraActive && !capturedPhoto && (
                <button
                  onClick={capturePhoto}
                  className="w-20 h-20 mx-auto flex items-center justify-center bg-white border-4 border-primary rounded-full shadow-lg active:scale-95 transition-transform"
                >
                  <div className="w-14 h-14 bg-primary rounded-full" />
                </button>
              )}

              {capturedPhoto && (
                <div className="flex gap-3">
                  <Button variant="outline" className="flex-1" onClick={retakePhoto} leftIcon={<RefreshCw className="w-4 h-4" />}>
                    ફરીથી લો
                  </Button>
                  <Button variant="primary" className="flex-1" onClick={handleFinishWithPhoto} isLoading={isLoading} rightIcon={<CheckCircle2 className="w-5 h-5" />}>
                    ✓ આ ઠીક છે
                  </Button>
                </div>
              )}

              {!capturedPhoto && (
                <p className="w-full text-center text-xs font-semibold text-amber-800 bg-amber-50 rounded-xl py-2 px-3 border border-amber-200">
                  * આગળ વધવા માટે લાઇવ સેલ્ફી ફોટો લેવો ફરજિયાત છે.
                </p>
              )}
            </motion.div>
          )}

        </AnimatePresence>
      </div>

      {/* Footer */}
      <div className="text-center py-4 text-xs font-medium text-secondary flex items-center justify-center gap-1.5">
        <ShieldCheck className="w-4 h-4 text-emerald-600" />
        <span>{t('auth.terms_note')}</span>
      </div>
    </div>
  );
};
