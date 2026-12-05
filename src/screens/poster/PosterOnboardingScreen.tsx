import React, { useState, useRef, useCallback } from 'react';
import { motion } from 'framer-motion';
import {
  User, Building2, Phone, MapPin, Camera, CheckCircle2, RefreshCw, Briefcase
} from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { Button } from '../../components/ui/Button';
import { ExperienceLevel, GenderOption, PosterProfile, PosterType, SkillCategory } from '../../types';
import { compressImageFile } from '../../utils/imageCompress';
import { normalizePhone10 } from '../../utils/syncMerge';

export const PosterOnboardingScreen: React.FC = () => {
  const {
    posterProfile,
    phone,
    pendingAuthPhoto,
    setPendingAuthPhoto,
    pendingReferralCode,
    updateReferralEnrollmentName,
    completePosterOnboarding,
    showToast
  } = useAppStore();

  const [name, setName] = useState(posterProfile.name || '');
  const [companyName, setCompanyName] = useState(posterProfile.companyName || '');
  const [contactPhone, setContactPhone] = useState(posterProfile.phone || phone || '');
  const [city, setCity] = useState(posterProfile.city || 'અમદાવાદ');
  const [posterType, setPosterType] = useState<PosterType>(posterProfile.posterType || 'business');
  const [gender, setGender] = useState<GenderOption>(posterProfile.gender || 'male');
  const [age, setAge] = useState<string>(posterProfile.age ? String(posterProfile.age) : '');
  const [primaryCategory, setPrimaryCategory] = useState<SkillCategory>(
    posterProfile.primaryCategory || 'construction'
  );
  const [experience, setExperience] = useState<ExperienceLevel>(posterProfile.experience || '1-3');
  const [photoUrl, setPhotoUrl] = useState<string>(posterProfile.photoUrl || pendingAuthPhoto || '');
  const [aadhaarNumber, setAadhaarNumber] = useState<string>(posterProfile.aadhaarNumber || '');

  // Live selfie camera state
  const [cameraActive, setCameraActive] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const nativeCameraRef = useRef<HTMLInputElement>(null);

  const startCamera = useCallback(async () => {
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        nativeCameraRef.current?.click();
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
      setTimeout(async () => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          try { await videoRef.current.play(); } catch {}
        }
      }, 50);
    } catch {
      nativeCameraRef.current?.click();
    }
  }, []);

  const handleNativeCapture = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageFile(file, 480, 0.65);
      setPhotoUrl(compressed);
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
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.translate(canvas.width, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(video, 0, 0);
    setPhotoUrl(canvas.toDataURL('image/jpeg', 0.85));
    stopCamera();
  }, [stopCamera]);

  const handleComplete = (e: React.FormEvent) => {
    e.preventDefault();
    if (name.trim().length < 2) {
      showToast('કૃપા કરીને તમારું નામ દાખલ કરો', 'error');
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

    const cleanPhone = normalizePhone10(contactPhone) || normalizePhone10(phone);
    const cleanAadhaar = aadhaarNumber.replace(/\D/g, '');
    const completed: PosterProfile = {
      ...posterProfile,
      id: posterProfile.id && posterProfile.id !== 'poster-empty' ? posterProfile.id : `poster-${cleanPhone || Date.now()}`,
      name: name.trim(),
      companyName: companyName.trim(),
      phone: cleanPhone,
      city: city.trim() || 'અમદાવાદ',
      posterType,
      gender,
      age: age ? parseInt(age, 10) : undefined,
      primaryCategory,
      experience,
      photoUrl,
      aadhaarNumber: cleanAadhaar || undefined,
      idVerificationStatus: cleanAadhaar.length === 12 ? 'pending' : 'unverified',
      verified: false
    };

    completePosterOnboarding(completed);
    setPendingAuthPhoto(null);
    if (pendingReferralCode) {
      updateReferralEnrollmentName(pendingReferralCode, cleanPhone, companyName.trim() || name.trim());
    }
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
                ref={nativeCameraRef}
                type="file"
                accept="image/*"
                capture="user"
                className="hidden"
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
              <button
                type="button"
                onClick={startCamera}
                className="px-3.5 py-1.5 rounded-xl bg-gray-100 hover:bg-gray-200 text-primary text-xs font-bold flex items-center gap-1.5"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>{photoUrl ? 'લાઇવ સેલ્ફી ફરીથી લો' : 'લાઇવ સેલ્ફી લો *'}</span>
              </button>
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

          {/* Aadhaar / ID for Contractor Verification */}
          <div>
            <label className="block text-xs font-bold uppercase text-gray-600 mb-1">
              આધાર / ID નંબર (Optional ID Verification)
            </label>
            <input
              type="tel"
              maxLength={14}
              value={aadhaarNumber}
              onChange={(e) => {
                const digits = e.target.value.replace(/\D/g, '').slice(0, 12);
                setAadhaarNumber(digits.replace(/(\d{4})(?=\d)/g, '$1 '));
              }}
              placeholder="1234 5678 9012"
              className="w-full px-4 py-2.5 rounded-2xl bg-gray-50 border border-gray-200 text-sm font-bold tracking-wider text-primary outline-none"
            />
          </div>

          {/* Gender, Age, Category & Experience */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold uppercase text-gray-600 mb-1">જાતિ (Gender)</label>
              <select
                value={gender}
                onChange={(e) => setGender(e.target.value as GenderOption)}
                className="w-full px-3 py-2.5 rounded-2xl bg-gray-50 border border-gray-200 text-xs font-bold text-primary outline-none"
              >
                <option value="male">પુરુષ (Male)</option>
                <option value="female">મહિલા (Female)</option>
                <option value="other">અન્ય (Other)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold uppercase text-gray-600 mb-1">ઉંમર (Age)</label>
              <input
                type="number"
                min={18}
                max={85}
                value={age}
                onChange={(e) => setAge(e.target.value)}
                placeholder="દા.ત. 38"
                className="w-full px-3 py-2.5 rounded-2xl bg-gray-50 border border-gray-200 text-sm font-bold text-primary outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-bold uppercase text-gray-600 mb-1">કેટેગરી (Category)</label>
              <select
                value={primaryCategory}
                onChange={(e) => setPrimaryCategory(e.target.value as SkillCategory)}
                className="w-full px-3 py-2.5 rounded-2xl bg-gray-50 border border-gray-200 text-xs font-bold text-primary outline-none"
              >
                <option value="construction">બાંધકામ (Construction)</option>
                <option value="general_labour">સામાન્ય મજૂરી</option>
                <option value="household">ઘરકામ સેવા</option>
                <option value="loading">લોડિંગ / ટ્રાન્સપોર્ટ</option>
                <option value="other">અન્ય</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold uppercase text-gray-600 mb-1">અનુભવ (Experience)</label>
              <select
                value={experience}
                onChange={(e) => setExperience(e.target.value as ExperienceLevel)}
                className="w-full px-3 py-2.5 rounded-2xl bg-gray-50 border border-gray-200 text-xs font-bold text-primary outline-none"
              >
                <option value="0-1">0–1 વર્ષ</option>
                <option value="1-3">1–3 વર્ષ</option>
                <option value="3-5">3–5 વર્ષ</option>
                <option value="5+">5+ વર્ષ</option>
              </select>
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
