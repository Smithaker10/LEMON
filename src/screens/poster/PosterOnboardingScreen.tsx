import React, { useState, useRef, useCallback, useEffect } from 'react';
import { motion } from 'framer-motion';
import {
  User, Building2, Phone, MapPin, Camera, CheckCircle2, RefreshCw, Briefcase
} from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { Button } from '../../components/ui/Button';
import { PosterProfile, PosterType, Gender } from '../../types';
import { compressSelfie100x100 } from '../../utils/imageCompress';
import { uploadMediaToCloud } from '../../utils/mediaUpload';
import { maskAadhaar, hashAadhaar } from '../../utils/aadhaarMask';
import { useTranslation } from 'react-i18next';

export const PosterOnboardingScreen: React.FC = () => {
  const { t } = useTranslation();
  const { posterProfile, phone, completePosterOnboarding, addCloudMediaItem, showToast } = useAppStore();

  const [name, setName] = useState(posterProfile.name || '');
  const [gender, setGender] = useState<Gender | ''>(posterProfile.gender || '');
  const [aadhaarNumber, setAadhaarNumber] = useState('');
  const [companyName, setCompanyName] = useState(posterProfile.companyName || '');
  const [contactPhone, setContactPhone] = useState(posterProfile.phone || phone || '');
  const [city, setCity] = useState(posterProfile.city || 'અમદાવાદ');
  const [posterType, setPosterType] = useState<PosterType>(posterProfile.posterType || 'business');
  const [photoUrl, setPhotoUrl] = useState<string>(posterProfile.photoUrl || '');

  // Live selfie camera state
  const [cameraActive, setCameraActive] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const nativeCameraRef = useRef<HTMLInputElement>(null);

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
        showToast('કેમેરા ઉપલબ્ધ નથી — નીચેથી ફોટો અપલોડ કરો.', 'info');
        return;
      }
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 640 } }
      });
      streamRef.current = stream;
      setCameraActive(true);
    } catch {
      showToast('કેમેરા પરવાનગી મળી નથી — નીચેથી ફોટો અપલોડ કરો.', 'info');
    }
  }, [showToast]);

  const handleNativeCapture = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const { dataUrl } = await compressSelfie100x100(file, 100 * 1024);
      setPhotoUrl(dataUrl);
      setCameraActive(false);
    } catch {
      showToast('ફોટો લોડ કરવામાં ભૂલ થઈ, ફરી પ્રયાસ કરો.', 'error');
    }
  };

  const stopCamera = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setCameraActive(false);
  }, []);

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
    ctx.save();
    ctx.translate(canvas.width, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    ctx.restore();
    setPhotoUrl(canvas.toDataURL('image/jpeg', 0.65));
    stopCamera();
  }, [stopCamera, showToast]);

  const handleComplete = async (e: React.FormEvent) => {
    e.preventDefault();
    if (name.trim().length < 2) {
      showToast('કૃપા કરીને તમારું નામ દાખલ કરો', 'error');
      return;
    }
    if (!gender) {
      showToast(t('onboarding_v2.gender_error', 'કૃપા કરીને તમારું લિંગ (Gender) પસંદ કરો'), 'error');
      return;
    }
    const cleanAadhaar = aadhaarNumber.replace(/\D/g, '');
    if (cleanAadhaar.length !== 12) {
      showToast('કૃપા કરીને માન્ય 12 અંકનો આધાર કાર્ડ નંબર દાખલ કરો (Mandatory)', 'error');
      return;
    }
    if (companyName.trim().length < 2) {
      showToast('કૃપા કરીને કંપની / વ્યવસાયનું નામ દાખલ કરો', 'error');
      return;
    }
    if (!photoUrl) {
      showToast('કૃપા કરીને લાઇવ સેલ્ફી ફોટો લો', 'error');
      return;
    }

    const cleanPhone = contactPhone.replace(/\D/g, '') || phone;
    const posterId = posterProfile.id && posterProfile.id !== 'poster-empty' ? posterProfile.id : `PST-${cleanPhone || Date.now()}`;
    let finalPhotoUrl = photoUrl;
    if (!/^https?:\/\//i.test(photoUrl)) {
      const { dataUrl: compactPhoto } = await compressSelfie100x100(photoUrl, 100 * 1024);
      const uploadRes = await uploadMediaToCloud(compactPhoto, 'poster_photos', {
        ownerId: posterId,
        ownerName: name.trim() || companyName.trim(),
        ownerPhone: cleanPhone
      });
      addCloudMediaItem(uploadRes.item);
      finalPhotoUrl = uploadRes.url || compactPhoto;
    }

    const aadhaarMasked = maskAadhaar(cleanAadhaar);
    const aadhaarHash = await hashAadhaar(cleanAadhaar);

    const completed: PosterProfile = {
      ...posterProfile,
      id: posterId,
      name: name.trim(),
      gender: (gender || 'male') as Gender,
      aadhaarNumber: aadhaarMasked,
      aadhaarMasked,
      aadhaarHash,
      companyName: companyName.trim(),
      phone: cleanPhone,
      city: city.trim() || 'અમદાવાદ',
      posterType,
      photoUrl: finalPhotoUrl,
      verified: true
    };

    completePosterOnboarding(completed);
    showToast('✓ કોન્ટ્રાક્ટર પ્રોફાઇલ તૈયાર થઈ ગઈ છે!', 'success');
  };

  return (
    <div className="min-h-screen bg-gray-50 flex flex-col items-center justify-center p-3 sm:p-4 font-body">
      <motion.form
        initial={{ opacity: 0, y: 15 }}
        animate={{ opacity: 1, y: 0 }}
        onSubmit={handleComplete}
        className="w-full max-w-md bg-white rounded-3xl shadow-xl overflow-hidden flex flex-col"
      >
        <div className="p-6 bg-primary text-white">
          <div className="flex items-center gap-2.5 mb-2">
            <Briefcase className="w-6 h-6 text-accent" />
            <span className="text-xs font-black uppercase tracking-wider text-accent">
              Contractor Onboarding
            </span>
          </div>
          <h1 className="text-2xl font-bold font-heading">
            કોન્ટ્રાક્ટર / કંપની પ્રોફાઇલ બનાવો
          </h1>
          <p className="text-xs text-gray-300 mt-1">
            તમારું નામ, કંપનીનું નામ અને લાઇવ સેલ્ફી ઉમેરો
          </p>
        </div>

        <div className="p-5 sm:p-6 space-y-4">
          {/* Live Selfie */}
          <div className="flex flex-col items-center space-y-2">
            <div className="w-28 h-28 rounded-3xl overflow-hidden bg-gray-900 border-2 border-primary relative flex items-center justify-center">
              {cameraActive ? (
                <video ref={videoRef} autoPlay playsInline muted className="w-full h-full object-cover scale-x-[-1]" />
              ) : photoUrl ? (
                <img src={photoUrl} alt="Contractor Selfie" className="w-full h-full object-cover" />
              ) : (
                <Camera className="w-8 h-8 text-gray-400" />
              )}
              <canvas ref={canvasRef} className="hidden" />
              <input
                id="poster-onboarding-photo-input"
                ref={nativeCameraRef}
                type="file"
                accept="image/*"
                className="sr-only"
                onChange={handleNativeCapture}
              />
            </div>

            {cameraActive ? (
              <button
                type="button"
                onClick={capturePhoto}
                className="px-4 py-1.5 rounded-xl bg-primary text-white text-xs font-bold"
              >
                📸 ફોટો ક્લિક કરો
              </button>
            ) : (
              <div className="flex items-center gap-2 flex-wrap justify-center">
                <button
                  type="button"
                  onClick={startCamera}
                  className="px-3.5 py-1.5 rounded-xl bg-gray-100 hover:bg-gray-200 text-primary text-xs font-bold flex items-center gap-1.5"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>{photoUrl ? 'લાઇવ સેલ્ફી ફરીથી લો' : 'લાઇવ સેલ્ફી લો *'}</span>
                </button>
                <label
                  htmlFor="poster-onboarding-photo-input"
                  className="px-3.5 py-1.5 rounded-xl bg-gray-100 hover:bg-gray-200 text-primary text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Camera className="w-3.5 h-3.5" />
                  <span>ફોટો અપલોડ કરો</span>
                </label>
              </div>
            )}
          </div>

          {/* Name */}
          <div>
            <label className="block text-xs font-bold uppercase text-gray-600 mb-1">
              તમારું પૂરું નામ (Your Name) *
            </label>
            <div className="relative">
              <User className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="દા.ત. મહેશભાઈ પટેલ"
                className="w-full pl-10 pr-4 py-3 rounded-2xl bg-gray-50 border border-gray-200 text-sm font-bold text-primary focus:border-primary outline-none"
              />
            </div>
          </div>

          {/* Gender */}
          <div>
            <label className="block text-xs font-bold uppercase text-gray-600 mb-1.5">
              {t('onboarding_v2.gender_label', 'લિંગ (Gender) *')}
            </label>
            <div className="grid grid-cols-3 gap-2">
              {[
                { id: 'male' as const, label: t('onboarding_v2.gender_male', 'પુરુષ (Male)') },
                { id: 'female' as const, label: t('onboarding_v2.gender_female', 'સ્ત્રી (Female)') },
                { id: 'other' as const, label: t('onboarding_v2.gender_other', 'અન્ય (Other)') }
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setGender(opt.id)}
                  className={`py-2.5 px-2 rounded-2xl border-2 text-xs font-bold transition-all ${
                    gender === opt.id
                      ? 'border-primary bg-primary text-accent shadow-sm'
                      : 'border-gray-200 bg-gray-50 text-gray-700 hover:border-gray-300'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Mandatory Aadhaar Card */}
          <div>
            <label className="block text-xs font-bold uppercase text-gray-600 mb-1">
              આધાર કાર્ડ નંબર (Aadhaar Number) *
            </label>
            <input
              type="tel"
              inputMode="numeric"
              maxLength={12}
              required
              value={aadhaarNumber}
              onChange={(e) => setAadhaarNumber(e.target.value.replace(/\D/g, '').slice(0, 12))}
              placeholder="12 અંકનો આધાર નંબર (દા.ત. 123456789012)"
              className="w-full px-4 py-3 rounded-2xl bg-gray-50 border border-gray-200 text-sm font-bold tracking-widest text-primary focus:border-primary outline-none"
            />
            <p className="text-[11px] text-gray-500 mt-1">
              સુરક્ષા માટે માત્ર છેલ્લા 4 અંક અને એન્ક્રિપ્ટેડ હેશ સાચવવામાં આવે છે.
            </p>
          </div>

          {/* Company Name */}
          <div>
            <label className="block text-xs font-bold uppercase text-gray-600 mb-1">
              કંપની / વ્યવસાયનું નામ (Company Name) *
            </label>
            <div className="relative">
              <Building2 className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
                placeholder="દા.ત. શિવાલય કન્સ્ટ્રક્શન"
                className="w-full pl-10 pr-4 py-3 rounded-2xl bg-gray-50 border border-gray-200 text-sm font-bold text-primary focus:border-primary outline-none"
              />
            </div>
          </div>

          {/* Phone (pre-filled) */}
          <div>
            <label className="block text-xs font-bold uppercase text-gray-600 mb-1">
              ફોન નંબર (Phone Number)
            </label>
            <div className="relative">
              <Phone className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="tel"
                maxLength={10}
                value={contactPhone}
                onChange={(e) => setContactPhone(e.target.value.replace(/\D/g, ''))}
                className="w-full pl-10 pr-4 py-3 rounded-2xl bg-gray-100 border border-gray-200 text-sm font-bold text-primary outline-none"
              />
            </div>
          </div>

          {/* City & Poster Type */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold uppercase text-gray-600 mb-1">શહેર (City)</label>
              <div className="relative">
                <MapPin className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="w-full pl-9 pr-3 py-2.5 rounded-2xl bg-gray-50 border border-gray-200 text-xs font-bold text-primary outline-none"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-bold uppercase text-gray-600 mb-1">પ્રકાર (Type)</label>
              <select
                value={posterType}
                onChange={(e) => setPosterType(e.target.value as PosterType)}
                className="w-full px-3 py-2.5 rounded-2xl bg-gray-50 border border-gray-200 text-xs font-bold text-primary outline-none"
              >
                <option value="business">બિઝનેસ / બિલ્ડર</option>
                <option value="staffing_agency">સ્ટાફિંગ એજન્સી</option>
                <option value="individual">વ્યક્તિગત ક્લાયન્ટ</option>
              </select>
            </div>
          </div>
        </div>

        <div className="p-5 sm:p-6 border-t border-gray-100">
          <Button
            variant="primary"
            size="lg"
            type="submit"
            className="w-full"
            rightIcon={<CheckCircle2 className="w-5 h-5" />}
          >
            પ્રોફાઇલ સાચવો અને આગળ વધો
          </Button>
        </div>
      </motion.form>
    </div>
  );
};
