import React, { useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  User, Users, ArrowRight, ArrowLeft, CheckCircle2,
  Share2, Copy, Upload, QrCode, ShieldAlert, Check, CreditCard, HardHat, Wrench
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { useAppStore } from '../store/useAppStore';
import { Button } from '../components/ui/Button';
import { WorkerProfile } from '../types';

const MAJUR_CATEGORIES = [
  { id: 'મજૂર - ચણતર (Chantar)', label: 'ચણતર મજૂર (Chantar)' },
  { id: 'મજૂર - પ્લાસ્ટર (Plaster)', label: 'પ્લાસ્ટર મજૂર (Plaster)' },
  { id: 'મજૂર - સળિયા (Saliya)', label: 'સળિયા મજૂર (Saliya)' },
  { id: 'મજૂર - સેન્ટિંગ (Senting)', label: 'સેન્ટિંગ મજૂર (Senting)' },
  { id: 'મજૂર - ભરાઈ (Bharai)', label: 'ભરાઈ મજૂર (Bharai)' },
  { id: 'મજૂર - કાસ્ટિંગ (Casting)', label: 'કાસ્ટિંગ મજૂર (Casting)' },
  { id: 'મજૂર - કલર કામ (Color kaam)', label: 'કલર કામ મજૂર (Color kaam)' },
  { id: 'મજૂર - આર.સી.સી. (RCC)', label: 'આર.સી.સી. મજૂર (RCC)' },
  { id: 'OTHER_MAJUR', label: 'અન્ય મજૂર (Other Majur)' }
];

const KAARIGAR_CATEGORIES = [
  { id: 'કારીગર - ચણતર (Chantar)', label: 'ચણતર કારીગર (Chantar)' },
  { id: 'કારીગર - પ્લાસ્ટર (Plaster)', label: 'પ્લાસ્ટર કારીગર (Plaster)' },
  { id: 'કારીગર - આર.સી.સી. (RCC)', label: 'આર.સી.સી. કારીગર (RCC)' },
  { id: 'કારીગર - સળિયા (Saliya)', label: 'સળિયા કારીગર (Saliya)' },
  { id: 'કારીગર - સેન્ટિંગ (Senting)', label: 'સેન્ટિંગ કારીગર (Senting)' },
  { id: 'કારીગર - કલર (Color)', label: 'કલર કારીગર (Color)' },
  { id: 'OTHER_KARIGAR', label: 'અન્ય કારીગર (Other Karigar)' }
];

export const OnboardingScreen: React.FC = () => {
  const {
    profile,
    phone,
    referralAccounts,
    generateMyReferralCode,
    setWorkUnitType,
    updateProfile,
    completeOnboarding,
    showToast
  } = useAppStore();

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [fullName, setFullName] = useState(profile.name || '');
  const [aadhaarNumber, setAadhaarNumber] = useState(profile.aadhaarNumber || '');
  const [workerType, setWorkerType] = useState<'majur' | 'kaarigar' | null>(profile.workerType || null);
  const [selectedCategories, setSelectedCategories] = useState<string[]>(profile.skills || []);
  const [customCategory, setCustomCategory] = useState('');

  // Verification & Activation state
  const [activationMethod, setActivationMethod] = useState<'referral' | 'paid_50'>('referral');
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedUpi, setCopiedUpi] = useState(false);
  const [paymentScreenshot, setPaymentScreenshot] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const workerPhone = (profile.phone || phone || '').replace(/\D/g, '');
  const existingReferral = referralAccounts.find(
    (r) => workerPhone.length > 0 && r.ownerPhone.replace(/\D/g, '') === workerPhone
  );
  const [myReferralCode, setMyReferralCode] = useState<string>(existingReferral?.code || '');

  useEffect(() => {
    if (step === 3 && !myReferralCode) {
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

  const appDownloadUrl = 'https://yatharthkoshti.github.io/LEMON/';
  const upiId = 'koshtiyatharth7777-1@okicici';
  const upiPayload = `upi://pay?pa=${upiId}&pn=Yatharth%20Koshti&am=50&cu=INR&tn=Digital Labour Chowk%20Worker%20Registration%20Fee`;

  const handleStep1Next = () => {
    const cleanAadhaar = aadhaarNumber.replace(/\D/g, '');
    if (fullName.trim().length < 2) {
      showToast('કૃપા કરીને તમારું પૂરું નામ દાખલ કરો', 'error');
      return;
    }
    if (cleanAadhaar.length !== 12) {
      showToast('કૃપા કરીને 12 અંકનો સાચો આધાર કાર્ડ નંબર દાખલ કરો', 'error');
      return;
    }
    setStep(2);
  };

  const toggleCategory = (catId: string) => {
    setSelectedCategories((prev) =>
      prev.includes(catId) ? prev.filter((c) => c !== catId) : [...prev, catId]
    );
  };

  const handleStep2Next = () => {
    if (!workerType) {
      showToast('કૃપા કરીને પસંદ કરો કે તમે મજૂર છો કે કારીગર', 'error');
      return;
    }
    if (selectedCategories.length === 0) {
      showToast('કૃપા કરીને ઓછામાં ઓછી એક કામની કેટેગરી પસંદ કરો', 'error');
      return;
    }
    const hasOther = selectedCategories.includes('OTHER_MAJUR') || selectedCategories.includes('OTHER_KARIGAR');
    if (hasOther && customCategory.trim().length < 2) {
      showToast('કૃપા કરીને અન્ય (Other) કામનું નામ લખો', 'error');
      return;
    }
    setStep(3);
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

  const handleScreenshotChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => {
        setPaymentScreenshot(reader.result as string);
        showToast('ચુકવણી સ્ક્રીનશોટ જોડવામાં આવ્યો છે!', 'success');
      };
      reader.readAsDataURL(file);
    }
  };

  const finishOnboarding = () => {
    const cleanAadhaar = aadhaarNumber.replace(/\D/g, '');
    setWorkUnitType('individual');

    const finalSkills = selectedCategories.map((c) => {
      if (c === 'OTHER_MAJUR') return `મજૂર - ${customCategory.trim()}`;
      if (c === 'OTHER_KARIGAR') return `કારીગર - ${customCategory.trim()}`;
      return c;
    });

    const completedProfile: WorkerProfile = {
      ...profile,
      name: fullName.trim() || 'નવો શ્રમિક (Worker)',
      phone: profile.phone || phone,
      aadhaarNumber: cleanAadhaar,
      workerType: workerType || 'majur',
      skills: finalSkills.length > 0 ? finalSkills : ['general_labour'],
      dailyWage: profile.dailyWage || 500,
      city: profile.city || 'અમદાવાદ',
      workUnitType: 'individual',
      approvalStatus: 'pending_approval',
      activationMethod,
      referralCount: activationMethod === 'referral' ? referralCount : 0,
      paymentScreenshotUrl: activationMethod === 'paid_50' ? (paymentScreenshot || undefined) : undefined,
    };

    updateProfile(completedProfile);
    completeOnboarding(completedProfile);
    showToast('પ્રોફાઇલ એડમિન ચકાસણી માટે મોકલાયેલ છે!', 'success');
  };

  return (
    <div className="min-h-screen bg-gray-50 flex flex-col items-center justify-center p-3 sm:p-4">
      <div className="w-full max-w-md bg-white rounded-3xl shadow-xl overflow-hidden flex flex-col">
        {/* Header Progress */}
        <div className="p-6 bg-primary text-white">
          <div className="flex gap-2 mb-4">
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className={`h-2 flex-1 rounded-full transition-all duration-300 ${
                  step >= i ? 'bg-accent' : 'bg-white/20'
                }`}
              />
            ))}
          </div>
          <h1 className="text-2xl font-bold font-heading">
            {step === 1
              ? 'તમારી ઓળખ વિગત (Your Details)'
              : step === 2
              ? 'તમે મજૂર છો કે કારીગર?'
              : 'પ્રોફાઇલ સક્રિય કરો (Activate Profile)'}
          </h1>
          <p className="text-xs text-gray-300 mt-1">
            {step === 1
              ? 'તમારું નામ અને આધાર કાર્ડ નંબર દાખલ કરો'
              : step === 2
              ? 'તમારો કામનો પ્રકાર અને કેટેગરી પસંદ કરો'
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
                    આધાર કાર્ડ નંબર (Aadhaar Card Number) *
                  </label>
                  <div className="relative">
                    <CreditCard className="w-5 h-5 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="tel"
                      inputMode="numeric"
                      maxLength={14}
                      value={aadhaarNumber}
                      onChange={(e) => {
                        const digits = e.target.value.replace(/\D/g, '').slice(0, 12);
                        const formatted = digits.replace(/(\d{4})(?=\d)/g, '$1 ');
                        setAadhaarNumber(formatted);
                      }}
                      placeholder="1234 5678 9012"
                      className="w-full pl-11 pr-4 py-3.5 rounded-2xl bg-gray-50 border-2 border-gray-200 text-lg font-bold tracking-widest text-primary focus:border-primary focus:bg-white outline-none"
                    />
                  </div>
                  <p className="text-[11px] text-gray-500 font-medium mt-1.5">
                    ૧૨ અંકનો આધાર નંબર માત્ર ઓળખ ચકાસણી માટે સુરક્ષિત રાખવામાં આવશે.
                  </p>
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
                <div>
                  <label className="block text-xs font-bold uppercase text-gray-600 mb-2">
                    તમે શું કામ કરો છો? (પસંદ કરો) *
                  </label>
                  <div className="grid grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        setWorkerType('majur');
                        setSelectedCategories([]);
                        setCustomCategory('');
                      }}
                      className={`p-4 rounded-2xl border-2 flex flex-col items-center gap-2 transition-all ${
                        workerType === 'majur'
                          ? 'border-primary bg-yellow-50 shadow-sm'
                          : 'border-gray-200 bg-white hover:border-gray-300'
                      }`}
                    >
                      <div className={`w-12 h-12 rounded-2xl flex items-center justify-center ${
                        workerType === 'majur' ? 'bg-primary text-accent' : 'bg-gray-100 text-gray-600'
                      }`}>
                        <HardHat className="w-6 h-6" />
                      </div>
                      <span className="font-heading text-lg font-extrabold text-primary">મજૂર</span>
                      <span className="text-[11px] font-semibold text-gray-500">(Majur / Helper)</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setWorkerType('kaarigar');
                        setSelectedCategories([]);
                        setCustomCategory('');
                      }}
                      className={`p-4 rounded-2xl border-2 flex flex-col items-center gap-2 transition-all ${
                        workerType === 'kaarigar'
                          ? 'border-primary bg-yellow-50 shadow-sm'
                          : 'border-gray-200 bg-white hover:border-gray-300'
                      }`}
                    >
                      <div className={`w-12 h-12 rounded-2xl flex items-center justify-center ${
                        workerType === 'kaarigar' ? 'bg-primary text-accent' : 'bg-gray-100 text-gray-600'
                      }`}>
                        <Wrench className="w-6 h-6" />
                      </div>
                      <span className="font-heading text-lg font-extrabold text-primary">કારીગર</span>
                      <span className="text-[11px] font-semibold text-gray-500">(Kaarigar / Mistri)</span>
                    </button>
                  </div>
                </div>

                {workerType && (
                  <div className="space-y-2.5 pt-1">
                    <label className="block text-xs font-bold uppercase text-gray-600">
                      {workerType === 'majur'
                        ? 'કયા મજૂર છો? (કેટેગરી પસંદ કરો) *'
                        : 'કયા કારીગર છો? (કેટેગરી પસંદ કરો) *'}
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      {(workerType === 'majur' ? MAJUR_CATEGORIES : KAARIGAR_CATEGORIES).map((cat) => {
                        const isSelected = selectedCategories.includes(cat.id);
                        return (
                          <button
                            key={cat.id}
                            type="button"
                            onClick={() => toggleCategory(cat.id)}
                            className={`p-3 rounded-xl border-2 text-left text-xs font-bold transition-all flex items-center justify-between gap-1.5 ${
                              isSelected
                                ? 'border-emerald-600 bg-emerald-50 text-emerald-900'
                                : 'border-gray-200 bg-gray-50 text-gray-700 hover:border-gray-300'
                            }`}
                          >
                            <span>{cat.label}</span>
                            {isSelected && <Check className="w-4 h-4 text-emerald-600 shrink-0" />}
                          </button>
                        );
                      })}
                    </div>

                    {(selectedCategories.includes('OTHER_MAJUR') ||
                      selectedCategories.includes('OTHER_KARIGAR')) && (
                      <div className="pt-1">
                        <input
                          type="text"
                          value={customCategory}
                          onChange={(e) => setCustomCategory(e.target.value)}
                          placeholder={
                            workerType === 'majur'
                              ? 'અન્ય મજૂરનું કામ લખો...'
                              : 'અન્ય કારીગરનું કામ લખો...'
                          }
                          className="w-full px-4 py-3 rounded-2xl bg-gray-50 border-2 border-primary/50 text-sm font-bold text-primary focus:bg-white outline-none"
                        />
                      </div>
                    )}
                  </div>
                )}
              </motion.div>
            )}

            {step === 3 && (
              <motion.div
                key="step-3"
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
          {step > 1 && (
            <Button
              variant="secondary"
              size="md"
              onClick={() => setStep(step === 3 ? 2 : 1)}
              className="px-4"
            >
              <ArrowLeft className="w-5 h-5" />
            </Button>
          )}
          <Button
            variant="primary"
            size="lg"
            className="flex-1"
            onClick={step === 1 ? handleStep1Next : step === 2 ? handleStep2Next : finishOnboarding}
            rightIcon={step < 3 ? <ArrowRight className="w-5 h-5" /> : <CheckCircle2 className="w-5 h-5" />}
          >
            {step < 3 ? 'આગળ વધો (Continue)' : 'પ્રોફાઇલ ચકાસણી માટે મોકલો'}
          </Button>
        </div>
      </div>
    </div>
  );
};
