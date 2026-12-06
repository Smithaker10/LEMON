import React, { useState, useRef, useCallback, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Phone, ArrowRight, ShieldCheck, CheckCircle2, Camera, RefreshCw, MapPin, Lock } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '../components/ui/Button';
import { useAppStore } from '../store/useAppStore';
import { compressImageUnderLimit, compressDataUrlUnderLimit } from '../utils/imageCompress';
import { uploadMediaToCloud } from '../utils/s3Upload';
import { verifyAdminLogin, findExistingUserByPhone, normalizeCloudPhone } from '../services/cloudSync';

type AuthStep = 'phone' | 'naka' | 'photo';

const NAKAS = [
  { id: 'akhbarnagar', labelKey: 'naka.akhbarnagar', fallback: 'Akhbarnagar (Kitli Circle)' },
  { id: 'paldi', labelKey: 'naka.paldi', fallback: 'Paldi' },
  { id: 'ghatlodia', labelKey: 'naka.ghatlodia', fallback: 'Ghatlodia' }
];

export const AuthScreen: React.FC = () => {
  const { t } = useTranslation();
  const {
    login,
    showToast,
    updateProfile,
    updatePosterProfile,
    verifyOtp,
    enterAdminViaCode,
    restoreFoundProfile,
    addCloudMediaItem,
    profile,
    posterProfile,
    phone,
    workers,
    posters
  } = useAppStore();

  const [step, setStep] = useState<AuthStep>('phone');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [selectedNaka, setSelectedNaka] = useState<string>('');
  const [adminMode, setAdminMode] = useState(false);
  const [adminPassword, setAdminPassword] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  // Camera state
  const [cameraActive, setCameraActive] = useState(false);
  const [capturedPhoto, setCapturedPhoto] = useState<string | null>(null);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const nativeCameraRef = useRef<HTMLInputElement>(null);

  // ── NAKA & ADMIN ACCESS FLOW ─────────────────────────────────────────────

  const handleSendOtp = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const cleanPhone = phoneNumber.trim().replace(/\D/g, '');
    if (cleanPhone.length < 10) {
      showToast(t('auth.enter_valid_phone', 'કૃપા કરીને 10 અંકનો ફોન નંબર દાખલ કરો'), 'error');
      return;
    }

    setIsLoading(true);
    try {
      // Check if an existing profile already exists for this phone number (local or cloud)
      const normalizedClean = normalizeCloudPhone(cleanPhone);
      const localWorker = workers.find(
        (w) => normalizeCloudPhone(w.phone) === normalizedClean && w.name
      );
      const localPoster = posters.find(
        (p) => normalizeCloudPhone(p.phone) === normalizedClean && p.name
      );

      if (localWorker) {
        restoreFoundProfile('worker', localWorker, localPoster);
        showToast('✓ પ્રોફાઇલ મળી! (Profile Found)', 'success');
        return;
      }
      if (localPoster) {
        restoreFoundProfile('job_poster', localPoster, localWorker);
        showToast('✓ પ્રોફાઇલ મળી! (Profile Found)', 'success');
        return;
      }

      const cloudMatch = await findExistingUserByPhone(cleanPhone);
      if (cloudMatch) {
        const partner =
          cloudMatch.type === 'worker' ? cloudMatch.posterRecord : cloudMatch.workerRecord;
        restoreFoundProfile(cloudMatch.type, cloudMatch.record, partner);
        showToast('✓ પ્રોફાઇલ મળી! (Profile Found)', 'success');
        return;
      }
    } finally {
      setIsLoading(false);
    }

    login(cleanPhone);
    setAdminMode(false);
    setAdminPassword('');
    setStep('naka');
  };

  const handleConfirmNaka = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const cleanPhone = phoneNumber.trim().replace(/\D/g, '');

    if (adminMode) {
      setIsLoading(true);
      const isAdmin = await verifyAdminLogin(cleanPhone, adminPassword);
      setIsLoading(false);
      if (isAdmin) {
        enterAdminViaCode(cleanPhone);
        showToast('✓ Admin Access Granted!', 'success');
      } else {
        showToast(t('auth.invalid_admin', 'અમાન્ય પાસવર્ડ'), 'error');
      }
      return;
    }

    if (!selectedNaka) {
      showToast(t('naka.select_error', 'કૃપા કરીને તમારું નાકું પસંદ કરો'), 'error');
      return;
    }

    updateProfile({ naka: selectedNaka, city: selectedNaka });
    updatePosterProfile({ city: selectedNaka });
    setCapturedPhoto(null);
    setStep('photo');
  };

  // ── CAMERA FLOW ───────────────────────────────────────────────────────────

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

  const startCamera = useCallback(async () => {
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        showToast('કેમેરા ઉપલબ્ધ નથી — નીચેથી ફોટો/ફાઇલ અપલોડ કરો.', 'info');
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
    } catch {
      showToast('કેમેરા પરવાનગી મળી નથી — નીચેના બટનથી ફોટો અપલોડ કરો.', 'info');
    }
  }, [facingMode, showToast]);

  const handleNativeCameraCapture = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const compressed = await compressImageUnderLimit(file, 480, 70000);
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
    if (video.readyState < 2 || !video.videoWidth || !video.videoHeight) {
      showToast('કેમેરા લોડ થઈ રહ્યો છે, કૃપા કરીને એક સેકન્ડ રાહ જુઓ.', 'info');
      return;
    }

    const maxSide = 480;
    const vw = video.videoWidth;
    const vh = video.videoHeight;
    const scale = Math.min(1, maxSide / Math.max(vw, vh));
    canvas.width = Math.round(vw * scale);
    canvas.height = Math.round(vh * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Mirror the image for selfie (front camera)
    ctx.save();
    if (facingMode === 'user') {
      ctx.translate(canvas.width, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    ctx.restore();

    const dataUrl = canvas.toDataURL('image/jpeg', 0.65);
    setCapturedPhoto(dataUrl);
    stopCamera();
  }, [facingMode, stopCamera, showToast]);

  const retakePhoto = useCallback(() => {
    setCapturedPhoto(null);
    startCamera();
  }, [startCamera]);

  const handleFinishWithPhoto = async () => {
    if (!capturedPhoto) {
      showToast('કૃપા કરીને પહેલા લાઇવ સેલ્ફી ફોટો લો', 'error');
      return;
    }
    setIsLoading(true);
    try {
      const compactPhoto = await compressDataUrlUnderLimit(capturedPhoto, 480, 70000);
      const cleanUserPhone = normalizeCloudPhone(phone || phoneNumber);
      const [workerUpload, posterUpload] = await Promise.all([
        uploadMediaToCloud(compactPhoto, 'worker_photos', {
          ownerId: profile.id,
          ownerName: profile.name || `Worker ${cleanUserPhone}`,
          ownerPhone: cleanUserPhone
        }),
        uploadMediaToCloud(compactPhoto, 'poster_photos', {
          ownerId: posterProfile.id,
          ownerName: posterProfile.name || posterProfile.companyName || `Poster ${cleanUserPhone}`,
          ownerPhone: cleanUserPhone
        })
      ]);
      addCloudMediaItem(workerUpload.item);
      addCloudMediaItem(posterUpload.item);
      updateProfile({ photoUrl: workerUpload.url || compactPhoto });
      updatePosterProfile({ photoUrl: posterUpload.url || compactPhoto });
      // Mark as authenticated — App.tsx will route to onboarding/home
      verifyOtp('authenticated');
      showToast('✓ લાઇવ પ્રોફાઇલ ફોટો ક્લાઉડમાં સાચવ્યો!', 'success');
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
          <img src="./logo.jpg" alt="Digital Labour Naka" className="w-full h-full object-cover" />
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

          {/* ── STEP 2: Naka Selection (or Admin Login) ── */}
          {step === 'naka' && (
            <motion.form
              key="naka"
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
              onSubmit={handleConfirmNaka}
              className="space-y-5"
            >
              {!adminMode ? (
                <>
                  <div>
                    <h2 className="text-2xl font-extrabold text-primary">
                      {t('naka.title', 'તમે કયા નાકાના છો?')}
                    </h2>
                    <p className="text-sm font-semibold text-secondary mt-1">
                      <span className="font-extrabold text-primary">+91 {phoneNumber}</span> — {t('naka.subtitle', 'તમારું નજીકનું નાકું પસંદ કરો')}
                    </p>
                  </div>

                  <div className="space-y-2.5">
                    {NAKAS.map((naka) => {
                      const label = t(naka.labelKey, naka.fallback);
                      const isSelected = selectedNaka === naka.fallback;
                      return (
                        <button
                          key={naka.id}
                          type="button"
                          onClick={() => setSelectedNaka(naka.fallback)}
                          className={`w-full p-4 rounded-2xl border-2 text-left font-bold flex items-center justify-between transition-all ${
                            isSelected
                              ? 'border-primary bg-yellow-50 text-primary shadow-sm'
                              : 'border-gray-200 bg-gray-50 text-gray-700 hover:border-gray-300'
                          }`}
                        >
                          <div className="flex items-center gap-3">
                            <MapPin className={`w-5 h-5 ${isSelected ? 'text-primary' : 'text-gray-400'}`} />
                            <span className="text-base">{label}</span>
                          </div>
                          {isSelected && <CheckCircle2 className="w-5 h-5 text-emerald-600" />}
                        </button>
                      );
                    })}
                  </div>
                </>
              ) : (
                <div className="space-y-4">
                  <div>
                    <h2 className="text-xl font-extrabold text-primary flex items-center gap-2">
                      <Lock className="w-5 h-5" />
                      <span>Admin Verification</span>
                    </h2>
                    <p className="text-xs font-semibold text-secondary mt-1">
                      +91 {phoneNumber}
                    </p>
                  </div>
                  <input
                    type="password"
                    value={adminPassword}
                    onChange={(e) => setAdminPassword(e.target.value)}
                    placeholder="Enter Password"
                    className="w-full px-4 py-4 rounded-2xl bg-gray-50 border-2 border-primary text-lg font-bold text-primary focus:bg-white focus:outline-none"
                    autoFocus
                  />
                </div>
              )}

              <Button
                variant="primary" size="xl" type="submit"
                isLoading={isLoading}
                rightIcon={<ArrowRight className="w-6 h-6 text-accent" />}
              >
                {adminMode ? 'Login' : t('common.continue', 'આગળ વધો (Continue)')}
              </Button>

              <div className="flex items-center justify-between pt-2">
                <button type="button" onClick={() => setStep('phone')}
                  className="text-xs font-bold text-secondary hover:text-primary underline">
                  {t('auth.change_number', 'નંબર બદલો (Change Number)')}
                </button>
                <button
                  type="button"
                  onClick={() => setAdminMode(!adminMode)}
                  className="text-[11px] font-bold text-gray-400 hover:text-primary underline"
                >
                  {adminMode ? 'Back to Naka' : 'Admin?'}
                </button>
              </div>
            </motion.form>
          )}

          {/* ── STEP 3: Live Photo ── */}
          {step === 'photo' && (
            <motion.div
              key="photo"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="space-y-5"
            >
              <div>
                <h2 className="text-2xl font-extrabold text-primary">📸 તમારો ફોટો લો</h2>
                <p className="text-sm font-semibold text-secondary mt-1">
                  એક સ્પષ્ટ સેલ્ફી લો — ID ચકાસણી માટે જરૂરી છે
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
                  id="auth-photo-file-input"
                  ref={nativeCameraRef}
                  type="file"
                  accept="image/*"
                  className="sr-only"
                  onChange={handleNativeCameraCapture}
                />
              </div>

              {!cameraActive && !capturedPhoto && (
                <label
                  htmlFor="auth-photo-file-input"
                  className="w-full py-2.5 px-4 rounded-2xl bg-gray-100 hover:bg-gray-200 text-primary font-bold text-xs flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Camera className="w-4 h-4" />
                  <span>ફોન/ડિવાઇસમાંથી ફોટો પસંદ કરો (Upload Photo / Camera)</span>
                </label>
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
