import React, { useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  User, Users, ArrowRight, ArrowLeft, CheckCircle2,
  Share2, Copy, Upload, QrCode, ShieldAlert, Check, CreditCard, MapPin, Briefcase
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { useAppStore } from '../store/useAppStore';
import { Button } from '../components/ui/Button';
import { ExperienceLevel, GenderOption, IdDocumentType, SkillCategory, WorkerProfile } from '../types';
import { SKILLS_CATALOG, GUJARAT_CITIES } from '../data/skillsCatalog';
import { compressImageFile } from '../utils/imageCompress';
import { normalizePhone10 } from '../utils/syncMerge';

export const OnboardingScreen: React.FC = () => {
  const {
    profile,
    phone,
    pendingAuthPhoto,
    setPendingAuthPhoto,
    referralAccounts,
    pendingReferralCode,
    generateMyReferralCode,
    updateReferralEnrollmentName,
    completeOnboarding,
    showToast
  } = useAppStore();

  const [step, setStep] = useState<1 | 2>(1);
  const [fullName, setFullName] = useState(profile.name || '');
  const [gender, setGender] = useState<GenderOption>(profile.gender || 'male');
  const [age, setAge] = useState<string>(profile.age ? String(profile.age) : '');
  const [primaryCategory, setPrimaryCategory] = useState<SkillCategory>(
    profile.primaryCategory || 'general_labour'
  );
  const [experience, setExperience] = useState<ExperienceLevel>(profile.experience || '1-3');
  const [city, setCity] = useState(profile.city || GUJARAT_CITIES[0]);
  const [selectedSkills, setSelectedSkills] = useState<string[]>(
    profile.skills?.length ? profile.skills : ['general_labour']
  );
  const [dailyWage, setDailyWage] = useState<number>(profile.dailyWage || 700);
  const [idDocType, setIdDocType] = useState<IdDocumentType>(profile.idDocumentType || 'aadhaar');
  const [aadhaarNumber, setAadhaarNumber] = useState(profile.aadhaarNumber || '');
  const [idDocPhotoUrl, setIdDocPhotoUrl] = useState<string>(profile.idDocumentPhotoUrl || '');

  // Verification & Activation state
  const [activationMethod, setActivationMethod] = useState<'referral' | 'paid_50'>('referral');
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedUpi, setCopiedUpi] = useState(false);
  const [paymentScreenshot, setPaymentScreenshot] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const idDocInputRef = useRef<HTMLInputElement>(null);

  const workerPhone = (profile.phone || phone || '').replace(/\D/g, '');
  const existingReferral = referralAccounts.find(
    (r) => workerPhone.length > 0 && r.ownerPhone.replace(/\D/g, '') === workerPhone
  );
  const [myReferralCode, setMyReferralCode] = useState<string>(existingReferral?.code || '');

  useEffect(() => {
    if (step === 2 && !myReferralCode) {
      const code = generateMyReferralCode(fullName.trim() || 'Worker', workerPhone || '0000000000', 'worker');
      setMyReferralCode(code);
    }
  }, [step, myReferralCode, fullName, workerPhone, generateMyReferralCode]);

  const currentAccount = referralAccounts.find(
    (r) => r.code.toUpperCase() === myReferralCode.toUpperCase()
  );
  const referralCount = currentAccount
    ? currentAccount.workersReferred + currentAccount.contractorsReferred
    : 0;

  const appDownloadUrl = typeof window !== 'undefined' && window.location.hostname !== 'localhost' && window.location.protocol !== 'file:'
    ? `${window.location.origin}${window.location.pathname}#download`
    : 'https://smithaker10.github.io/LEMON/#download';
  const upiId = 'koshtiyatharth7777-1@okicici';
  const upiPayload = `upi://pay?pa=${upiId}&pn=Yatharth%20Koshti&am=50&cu=INR&tn=Digital Labour Chowk%20Worker%20Registration%20Fee`;

  const handleStep1Next = () => {
    const cleanId = aadhaarNumber.replace(/\s+/g, '').trim();
    if (fullName.trim().length < 2) {
      showToast('કૃપા કરીને તમારું પૂરું નામ દાખલ કરો', 'error');
      return;
    }
    const parsedAge = age.trim() ? parseInt(age.trim(), 10) : 0;
    if (!parsedAge || parsedAge < 16 || parsedAge > 85) {
      showToast('કૃપા કરીને તમારી સાચી ઉંમર (16–85 વર્ષ) દાખલ કરો', 'error');
      return;
    }
    if (idDocType === 'aadhaar' && cleanId.replace(/\D/g, '').length !== 12) {
      showToast('કૃપા કરીને 12 અંકનો સાચો આધાર કાર્ડ નંબર દાખલ કરો', 'error');
      return;
    }
    if (idDocType !== 'aadhaar' && cleanId.length < 5) {
      showToast('કૃપા કરીને માન્ય ID નંબર દાખલ કરો', 'error');
      return;
    }
    setStep(2);
  };

  const handleCopyCode = () => {
    if (!myReferralCode) return;
    navigator.clipboard?.writeText(myReferralCode);
    setCopiedCode(true);
    showToast(`રેફરલ કોડ ${myReferralCode} કોપી થયો!`, 'info');
    setTimeout(() => setCopiedCode(false), 2000);
  };

  const handleShareWhatsApp = () => {
    const text = encodeURIComponent(
      `નમસ્તે! Digital Labour Chowk એપ પર દરરોજ રોકડ કામ મેળવો.\nડાઉનલોડ લિંક: ${appDownloadUrl}\nજોડાતી વખતે મારો રેફરલ કોડ દાખલ કરો: ${myReferralCode}`
    );
    window.open(`https://api.whatsapp.com/send?text=${text}`, '_blank');
  };

  const handleCopyUpi = () => {
    navigator.clipboard?.writeText(upiId);
    setCopiedUpi(true);
    showToast('UPI ID કોપી થયો: ' + upiId, 'info');
    setTimeout(() => setCopiedUpi(false), 2000);
  };

  const handleIdDocChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageFile(file, 480, 0.65);
      setIdDocPhotoUrl(compressed);
      showToast('✓ ID કાર્ડ ફોટો જોડવામાં આવ્યો છે!', 'success');
    } catch {
      showToast('ID ફોટો લોડ કરવામાં ભૂલ થઈ', 'error');
    }
  };

  const handleScreenshotChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      try {
        const compressed = await compressImageFile(file, 480, 0.65);
        setPaymentScreenshot(compressed);
        showToast('ચુકવણી સ્ક્રીનશોટ જોડવામાં આવ્યો છે!', 'success');
      } catch {
        showToast('ફોટો લોડ કરવામાં ભૂલ થઈ', 'error');
      }
    }
  };

  const finishOnboarding = () => {
    const cleanId = idDocType === 'aadhaar'
      ? aadhaarNumber.replace(/\D/g, '')
      : aadhaarNumber.replace(/\s+/g, '').trim().toUpperCase();
    const cleanPhone = normalizePhone10(profile.phone || phone);

    const completedProfile: WorkerProfile = {
      ...profile,
      id: profile.id && profile.id !== 'worker-empty' ? profile.id : `worker-${cleanPhone || Date.now()}`,
      name: fullName.trim() || 'નવો શ્રમિક (Worker)',
      phone: cleanPhone,
      photoUrl: profile.photoUrl || pendingAuthPhoto || '',
      gender,
      age: parseInt(age, 10) || 25,
      primaryCategory,
      experience,
      idDocumentType: idDocType,
      aadhaarNumber: cleanId,
      idDocumentPhotoUrl: idDocPhotoUrl || undefined,
      idVerificationStatus: 'pending',
      idVerified: false,
      skills: selectedSkills.length > 0 ? selectedSkills : ['general_labour'],
      dailyWage: Math.max(100, dailyWage || 700),
      city: city || GUJARAT_CITIES[0],
      workUnitType: 'individual',
      approvalStatus: 'pending_approval',
      activationMethod,
      referralCount: activationMethod === 'referral' ? referralCount : 0,
      paymentScreenshotUrl: activationMethod === 'paid_50' ? (paymentScreenshot || undefined) : undefined,
    };

    completeOnboarding(completedProfile);
    setPendingAuthPhoto(null);
    if (pendingReferralCode) {
      updateReferralEnrollmentName(pendingReferralCode, cleanPhone, completedProfile.name);
    }
    showToast('પ્રોફાઇલ અને ID એડમિન ચકાસણી માટે મોકલાયેલ છે!', 'success');
  };

  return (
    <div className="min-h-screen bg-gray-50 flex flex-col items-center justify-center p-3 sm:p-4">
      <div className="w-full max-w-md bg-white rounded-3xl shadow-xl overflow-hidden flex flex-col">
        {/* Header Progress */}
        <div className="p-6 bg-primary text-white">
          <div className="flex gap-2 mb-4">
            {[1, 2].map((i) => (
              <div
                key={i}
                className={`h-2 flex-1 rounded-full transition-all duration-300 ${
                  step >= i ? 'bg-accent' : 'bg-white/20'
                }`}
              />
            ))}
          </div>
          <h1 className="text-2xl font-bold font-heading">
            {step === 1 ? 'તમારી ઓળખ વિગત (Your Details)' : 'પ્રોફાઇલ સક્રિય કરો (Activate Profile)'}
          </h1>
          <p className="text-xs text-gray-300 mt-1">
            {step === 1
              ? 'તમારું નામ અને આધાર કાર્ડ નંબર દાખલ કરો'
              : '૪ મિત્રોને રેફરલ કોડથી જોડો અથવા ₹૫૦ ચૂકવો'}
          </p>
        </div>

        {/* Form Body */}
        <div className="p-5 sm:p-6 flex-1 overflow-y-auto">
          <AnimatePresence mode="wait">
            {step === 1 && (
              <motion.div
                key="step-1"
                initial={{ opacity: 0, x: -20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 20 }}
                className="space-y-5"
              >
                <div>
                  <label className="block text-xs font-bold uppercase text-gray-600 mb-1.5">
                    પૂરું નામ (Full Name) *
                  </label>
                  <div className="relative">
                    <User className="w-5 h-5 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="દા.ત. રમેશભાઈ પરમાર"
                      className="w-full pl-11 pr-4 py-3.5 rounded-2xl bg-gray-50 border-2 border-gray-200 text-base font-bold text-primary focus:border-primary focus:bg-white outline-none"
                      autoFocus
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase text-gray-600 mb-1.5">
                    ઓળખ પત્ર પ્રકાર અને નંબર (ID Verification) *
                  </label>
                  <select
                    value={idDocType}
                    onChange={(e) => {
                      setIdDocType(e.target.value as IdDocumentType);
                      setAadhaarNumber('');
                    }}
                    className="w-full mb-2 px-3.5 py-2.5 rounded-2xl bg-gray-50 border border-gray-200 text-xs font-bold text-primary outline-none"
                  >
                    <option value="aadhaar">આધાર કાર્ડ (Aadhaar Card - 12 Digits)</option>
                    <option value="voter_id">ચૂંટણી કાર્ડ (Voter ID)</option>
                    <option value="pan">પાન કાર્ડ (PAN Card)</option>
                    <option value="driving_license">ડ્રાઇવિંગ લાયસન્સ (Driving License)</option>
                  </select>
                  <div className="relative">
                    <CreditCard className="w-5 h-5 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type={idDocType === 'aadhaar' ? 'tel' : 'text'}
                      maxLength={idDocType === 'aadhaar' ? 14 : 20}
                      value={aadhaarNumber}
                      onChange={(e) => {
                        if (idDocType === 'aadhaar') {
                          const digits = e.target.value.replace(/\D/g, '').slice(0, 12);
                          setAadhaarNumber(digits.replace(/(\d{4})(?=\d)/g, '$1 '));
                        } else {
                          setAadhaarNumber(e.target.value.toUpperCase());
                        }
                      }}
                      placeholder={idDocType === 'aadhaar' ? '1234 5678 9012' : 'ID Number'}
                      className="w-full pl-11 pr-4 py-3.5 rounded-2xl bg-gray-50 border-2 border-gray-200 text-lg font-bold tracking-widest text-primary focus:border-primary focus:bg-white outline-none"
                    />
                  </div>
                  <input
                    ref={idDocInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={handleIdDocChange}
                  />
                  <button
                    type="button"
                    onClick={() => idDocInputRef.current?.click()}
                    className="mt-2 w-full py-2 px-3 rounded-xl bg-gray-50 hover:bg-gray-100 border border-dashed border-gray-300 text-xs font-bold text-primary flex items-center justify-center gap-1.5"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>{idDocPhotoUrl ? '✓ ID ફોટો અપલોડ કરેલ છે (બદલો)' : 'ID કાર્ડ ફોટો અપલોડ કરો (Optional)'}</span>
                  </button>
                  <p className="text-[11px] text-gray-500 font-medium mt-1">
                    તમારી ઓળખ માત્ર એડમિન ચકાસણી માટે સુરક્ષિત રાખવામાં આવશે.
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold uppercase text-gray-600 mb-1">
                      જાતિ (Gender) *
                    </label>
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
                    <label className="block text-xs font-bold uppercase text-gray-600 mb-1">
                      ઉંમર (Age - વર્ષ) *
                    </label>
                    <input
                      type="number"
                      min={16}
                      max={85}
                      value={age}
                      onChange={(e) => setAge(e.target.value)}
                      placeholder="દા.ત. 28"
                      className="w-full px-3 py-2.5 rounded-2xl bg-gray-50 border border-gray-200 text-sm font-bold text-primary outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold uppercase text-gray-600 mb-1">
                      મુખ્ય કેટેગરી (Category)
                    </label>
                    <select
                      value={primaryCategory}
                      onChange={(e) => setPrimaryCategory(e.target.value as SkillCategory)}
                      className="w-full px-3 py-2.5 rounded-2xl bg-gray-50 border border-gray-200 text-xs font-bold text-primary outline-none"
                    >
                      <option value="general_labour">સામાન્ય મજૂરી</option>
                      <option value="construction">બાંધકામ (Construction)</option>
                      <option value="household">ઘરકામ (Household)</option>
                      <option value="loading">લોડિંગ (Loading)</option>
                      <option value="other">અન્ય કુશળ (Other)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold uppercase text-gray-600 mb-1">
                      અનુભવ (Experience)
                    </label>
                    <select
                      value={experience}
                      onChange={(e) => setExperience(e.target.value as ExperienceLevel)}
                      className="w-full px-3 py-2.5 rounded-2xl bg-gray-50 border border-gray-200 text-xs font-bold text-primary outline-none"
                    >
                      <option value="0-1">0–1 વર્ષ (નવા)</option>
                      <option value="1-3">1–3 વર્ષ</option>
                      <option value="3-5">3–5 વર્ષ (અનુભવી)</option>
                      <option value="5+">5+ વર્ષ (માસ્ટર)</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold uppercase text-gray-600 mb-1">
                      શહેર (City)
                    </label>
                    <select
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      className="w-full px-3 py-2.5 rounded-2xl bg-gray-50 border border-gray-200 text-xs font-bold text-primary outline-none"
                    >
                      {GUJARAT_CITIES.map((c) => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold uppercase text-gray-600 mb-1">
                      દૈનિક વેતન (₹/day)
                    </label>
                    <input
                      type="number"
                      min={100}
                      value={dailyWage}
                      onChange={(e) => setDailyWage(parseInt(e.target.value) || 0)}
                      className="w-full px-3 py-2.5 rounded-2xl bg-gray-50 border border-gray-200 text-sm font-bold text-primary outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase text-gray-600 mb-1.5">
                    તમારું મુખ્ય કામ (Skills)
                  </label>
                  <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
                    {SKILLS_CATALOG.slice(0, 12).map((sk) => {
                      const active = selectedSkills.includes(sk.id);
                      return (
                        <button
                          key={sk.id}
                          type="button"
                          onClick={() =>
                            setSelectedSkills((prev) =>
                              prev.includes(sk.id) ? prev.filter((x) => x !== sk.id) : [...prev, sk.id]
                            )
                          }
                          className={`px-2.5 py-1 rounded-xl text-[11px] font-bold border flex items-center gap-1 ${
                            active
                              ? 'bg-accent border-primary text-primary'
                              : 'bg-gray-50 border-gray-200 text-gray-600'
                          }`}
                        >
                          <span>{sk.icon}</span>
                          <span>{sk.id.replace('_', ' ')}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </motion.div>
            )}

            {step === 2 && (
              <motion.div
                key="step-2"
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -20 }}
                className="space-y-4"
              >
                {/* Notice Card */}
                <div className="bg-amber-50 border border-amber-200 rounded-2xl p-3.5 flex items-start gap-2.5">
                  <ShieldAlert className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                  <div className="text-xs text-amber-900 leading-snug">
                    <p className="font-bold">એકાઉન્ટ મંજૂરી જરૂરી છે (Admin Approval Required)</p>
                    <p className="text-amber-800 mt-0.5">
                      કામ મેળવવા માટે નીચેનામાંથી એક વિકલ્પ પસંદ કરો. એડમિન ચકાસણી પછી તમારું પ્રોફાઇલ મંજૂર કરવામાં આવશે.
                    </p>
                  </div>
                </div>

                {/* Switcher: Referral vs Pay ₹50 */}
                <div className="grid grid-cols-2 gap-2 bg-gray-100 p-1.5 rounded-2xl">
                  <button
                    type="button"
                    onClick={() => setActivationMethod('referral')}
                    className={`py-2 px-3 rounded-xl text-xs font-black transition-all flex items-center justify-center gap-1.5 ${
                      activationMethod === 'referral'
                        ? 'bg-white text-primary shadow-xs'
                        : 'text-gray-600 hover:text-primary'
                    }`}
                  >
                    <Users className="w-3.5 h-3.5 text-accent-dark" />
                    <span>૪ મિત્રોને જોડો</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setActivationMethod('paid_50')}
                    className={`py-2 px-3 rounded-xl text-xs font-black transition-all flex items-center justify-center gap-1.5 ${
                      activationMethod === 'paid_50'
                        ? 'bg-white text-primary shadow-xs'
                        : 'text-gray-600 hover:text-primary'
                    }`}
                  >
                    <QrCode className="w-3.5 h-3.5 text-emerald-600" />
                    <span>₹૫૦ ફી ચૂકવો</span>
                  </button>
                </div>

                {/* Option 1: Unique Referral Code (matches Profile section) */}
                {activationMethod === 'referral' && (
                  <div className="space-y-4 bg-gray-50 p-4 rounded-3xl border border-gray-200/80">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-gray-700">રેફરલ પ્રગતિ (Referral Goal):</span>
                      <span className="text-xs font-black text-primary px-2.5 py-0.5 rounded-full bg-accent">
                        {Math.min(4, referralCount)} / ૪ મિત્રો
                      </span>
                    </div>

                    <div className="h-3 w-full bg-gray-200 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-emerald-500 transition-all duration-300"
                        style={{ width: `${(Math.min(4, referralCount) / 4) * 100}%` }}
                      />
                    </div>

                    {/* Referral Code Card */}
                    <div className="bg-gray-900 text-white rounded-2xl p-4 flex items-center justify-between">
                      <div>
                        <span className="text-[10px] font-bold uppercase tracking-wider text-gray-400 block">
                          તમારો યુનિક રેફરલ કોડ (Your Referral Code)
                        </span>
                        <span className="font-heading text-2xl font-black tracking-widest text-accent">
                          {myReferralCode || '...'}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={handleCopyCode}
                        className="px-3 py-2 rounded-xl bg-gray-800 hover:bg-gray-700 text-xs font-bold text-white flex items-center gap-1.5"
                      >
                        {copiedCode ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                        <span>{copiedCode ? 'Copied' : 'Copy'}</span>
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={handleShareWhatsApp}
                      className="w-full py-3 px-4 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center justify-center gap-2 shadow-xs"
                    >
                      <Share2 className="w-4 h-4" />
                      <span>WhatsApp પર કોડ શેર કરો (Share Code)</span>
                    </button>

                    <p className="text-[11px] text-gray-500 italic text-center">
                      * તમારા મિત્રો એપમાં લોગિન કરતી વખતે આ કોડ નાખશે એટલે તમારો રેફરલ ગણાશે.
                    </p>
                  </div>
                )}

                {/* Option 2: Pay ₹50 via UPI */}
                {activationMethod === 'paid_50' && (
                  <div className="space-y-4 bg-gray-50 p-4 rounded-3xl border border-gray-200/80">
                    <div className="text-center space-y-1">
                      <span className="inline-block text-[10px] font-black uppercase tracking-wider bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-full">
                        વન-ટાઇમ રજીસ્ટ્રેશન ચુકવણી
                      </span>
                      <h4 className="font-heading text-xl font-extrabold text-primary">
                        માત્ર ₹50 ચૂકવો
                      </h4>
                      <p className="text-xs text-gray-500">
                        નીચે આપેલ QR કોડ સ્કેન કરી ₹50 ની ચુકવણી કરો:
                      </p>
                    </div>

                    <div className="bg-white p-3.5 rounded-3xl border border-gray-200 shadow-2xs flex flex-col items-center">
                      <QRCodeSVG
                        value={upiPayload}
                        size={170}
                        level="H"
                        includeMargin={false}
                        className="rounded-xl"
                      />
                      <div className="mt-3 flex items-center gap-2 bg-gray-100 px-3 py-1.5 rounded-xl border border-gray-200 w-full justify-between">
                        <span className="text-xs font-mono font-bold text-primary truncate">
                          {upiId}
                        </span>
                        <button
                          type="button"
                          onClick={handleCopyUpi}
                          className="text-[11px] font-bold text-emerald-700 flex items-center gap-1 hover:underline shrink-0"
                        >
                          {copiedUpi ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                          <span>{copiedUpi ? 'Copied' : 'Copy'}</span>
                        </button>
                      </div>
                    </div>

                    <div className="space-y-2">
                      <label className="text-xs font-bold text-gray-700 block">
                        ચુકવણીનો સ્ક્રીનશોટ અપલોડ કરો:
                      </label>
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={handleScreenshotChange}
                      />

                      {paymentScreenshot ? (
                        <div className="relative rounded-2xl overflow-hidden border border-emerald-300 bg-emerald-50 p-2 flex items-center justify-between">
                          <div className="flex items-center gap-2 truncate">
                            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                            <span className="text-xs font-bold text-emerald-900 truncate">
                              સ્ક્રીનશોટ જોડાયેલ છે
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => fileInputRef.current?.click()}
                            className="text-xs font-bold text-blue-600 underline shrink-0 ml-2"
                          >
                            બદલો
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          className="w-full py-3 px-4 border-2 border-dashed border-gray-300 hover:border-accent rounded-2xl text-xs font-bold text-gray-600 flex items-center justify-center gap-2 transition-all bg-white"
                        >
                          <Upload className="w-4 h-4 text-gray-400" />
                          <span>સ્ક્રીનશોટ પસંદ કરો (ગૅલેરી અથવા કેમેરા)</span>
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Footer Navigation Buttons */}
        <div className="p-5 sm:p-6 border-t border-gray-100 flex gap-3">
          {step === 2 && (
            <Button variant="secondary" size="md" onClick={() => setStep(1)} className="px-4">
              <ArrowLeft className="w-5 h-5" />
            </Button>
          )}
          <Button
            variant="primary"
            size="lg"
            className="flex-1"
            onClick={step === 1 ? handleStep1Next : finishOnboarding}
            rightIcon={step === 1 ? <ArrowRight className="w-5 h-5" /> : <CheckCircle2 className="w-5 h-5" />}
          >
            {step === 1 ? 'આગળ વધો (Continue)' : 'પ્રોફાઇલ ચકાસણી માટે મોકલો'}
          </Button>
        </div>
      </div>
    </div>
  );
};
