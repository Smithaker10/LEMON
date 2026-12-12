import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import {
  User, ArrowRight, ArrowLeft, CheckCircle2,
  Check, CreditCard, HardHat, Wrench
} from 'lucide-react';
import { useAppStore } from '../store/useAppStore';
import { Button } from '../components/ui/Button';
import { WorkerProfile, Gender } from '../types';
import { maskAadhaar, hashAadhaar } from '../utils/aadhaarMask';

const MAJUR_CATEGORY_KEYS = [
  { id: 'tiles_majur', key: 'worker_categories.majur_tiles', fallback: 'Tiles Majur' },
  { id: 'chantar', key: 'worker_categories.majur_chantar', fallback: 'Chantar' },
  { id: 'plaster', key: 'worker_categories.majur_plaster', fallback: 'Plaster' },
  { id: 'saliya', key: 'worker_categories.majur_saliya', fallback: 'Saliya' },
  { id: 'senting', key: 'worker_categories.majur_senting', fallback: 'Senting' },
  { id: 'bharai', key: 'worker_categories.majur_bharai', fallback: 'Bharai' },
  { id: 'casting', key: 'worker_categories.majur_casting', fallback: 'Casting' },
  { id: 'color', key: 'worker_categories.majur_color', fallback: 'Color kaam' },
  { id: 'rcc', key: 'worker_categories.majur_rcc', fallback: 'RCC' },
  { id: 'OTHER_MAJUR', key: 'worker_categories.majur_other', fallback: 'Other (Majur)' }
];

const KAARIGAR_CATEGORY_KEYS = [
  { id: 'tile_karigar', key: 'worker_categories.kaarigar_tiles', fallback: 'Tiles Kaarigar' },
  { id: 'chantar', key: 'worker_categories.kaarigar_chantar', fallback: 'Chantar' },
  { id: 'plaster', key: 'worker_categories.kaarigar_plaster', fallback: 'Plaster' },
  { id: 'saliya', key: 'worker_categories.kaarigar_saliya', fallback: 'Saliya' },
  { id: 'senting', key: 'worker_categories.kaarigar_senting', fallback: 'Senting' },
  { id: 'bharai', key: 'worker_categories.kaarigar_bharai', fallback: 'Bharai' },
  { id: 'color', key: 'worker_categories.kaarigar_color', fallback: 'Colour kaam' },
  { id: 'OTHER_KARIGAR', key: 'worker_categories.kaarigar_other', fallback: 'Other (Karigar)' }
];

export const OnboardingScreen: React.FC = () => {
  const { t } = useTranslation();
  const {
    profile,
    phone,
    nakas,
    setWorkUnitType,
    updateProfile,
    completeOnboarding,
    showToast
  } = useAppStore();

  const activeNakas = nakas.filter((n) => n.active !== false);
  const [step, setStep] = useState<1 | 2>(1);
  const [fullName, setFullName] = useState(profile.name || '');
  const [selectedNakaId, setSelectedNakaId] = useState(profile.nakaId || activeNakas[0]?.id || 'akhbarnagar');
  const [gender, setGender] = useState<Gender | ''>(profile.gender || '');
  const [aadhaarNumber, setAadhaarNumber] = useState('');
  const [workerType, setWorkerType] = useState<'majur' | 'kaarigar' | null>(profile.workerType || null);
  const [selectedCategories, setSelectedCategories] = useState<string[]>(profile.skills || []);
  const [customCategory, setCustomCategory] = useState('');

  const handleStep1Next = () => {
    const cleanAadhaar = aadhaarNumber.replace(/\D/g, '');
    if (fullName.trim().length < 2) {
      showToast(t('onboarding_v2.name_error', 'કૃપા કરીને તમારું પૂરું નામ દાખલ કરો'), 'error');
      return;
    }
    if (!selectedNakaId) {
      showToast(t('naka.select_error', 'કૃપા કરીને તમારું નાકું પસંદ કરો'), 'error');
      return;
    }
    if (!gender) {
      showToast(t('onboarding_v2.gender_error', 'કૃપા કરીને તમારું લિંગ (Gender) પસંદ કરો'), 'error');
      return;
    }
    if (cleanAadhaar.length > 0 && cleanAadhaar.length !== 12) {
      showToast(t('onboarding_v2.aadhaar_error', 'આધાર નંબર 12 અંકનો હોવો જોઈએ (અથવા ખાલી રાખો)'), 'error');
      return;
    }
    setStep(2);
  };

  const toggleCategory = (catId: string) => {
    setSelectedCategories((prev) =>
      prev.includes(catId) ? prev.filter((c) => c !== catId) : [...prev, catId]
    );
  };

  const finishOnboarding = async () => {
    if (!workerType) {
      showToast(t('worker_categories.select_type_error', 'કૃપા કરીને પસંદ કરો કે તમે મજૂર છો કે કારીગર'), 'error');
      return;
    }
    if (selectedCategories.length === 0) {
      showToast(t('worker_categories.select_cat_error', 'કૃપા કરીને ઓછામાં ઓછી એક કામની કેટેગરી પસંદ કરો'), 'error');
      return;
    }
    const hasOther = selectedCategories.includes('OTHER_MAJUR') || selectedCategories.includes('OTHER_KARIGAR');
    if (hasOther && customCategory.trim().length < 2) {
      showToast(t('worker_categories.enter_other_error', 'કૃપા કરીને અન્ય (Other) કામનું નામ લખો'), 'error');
      return;
    }

    const cleanAadhaar = aadhaarNumber.replace(/\D/g, '');
    const aadhaarMasked = cleanAadhaar.length === 12 ? maskAadhaar(cleanAadhaar) : undefined;
    const aadhaarHash = cleanAadhaar.length === 12 ? await hashAadhaar(cleanAadhaar) : undefined;
    const chosenNaka = activeNakas.find((n) => n.id === selectedNakaId) || activeNakas[0];
    setWorkUnitType('individual');

    const activeList = workerType === 'majur' ? MAJUR_CATEGORY_KEYS : KAARIGAR_CATEGORY_KEYS;
    const finalSkills = selectedCategories.map((c) => {
      if (c === 'OTHER_MAJUR' || c === 'OTHER_KARIGAR') {
        return customCategory.trim();
      }
      const found = activeList.find((item) => item.id === c);
      return found ? t(found.key, found.fallback) : c;
    });

    const completedProfile: WorkerProfile = {
      ...profile,
      name: fullName.trim(),
      phone: profile.phone || phone,
      gender: (gender || 'male') as Gender,
      aadhaarNumber: aadhaarMasked,
      aadhaarMasked,
      aadhaarHash,
      workerType,
      skills: finalSkills.length > 0 ? finalSkills : ['general_labour'],
      dailyWage: profile.dailyWage || 500,
      nakaId: chosenNaka?.id || selectedNakaId,
      naka: chosenNaka?.name || profile.naka || 'Akhbar Nagar',
      city: chosenNaka?.name || profile.naka || profile.city || 'Akhbar Nagar',
      locationCoords: chosenNaka
        ? { lat: chosenNaka.lat, lng: chosenNaka.lng }
        : profile.locationCoords,
      workUnitType: 'individual',
      approvalStatus: 'approved',
      activationMethod: 'referral'
    };

    updateProfile(completedProfile);
    completeOnboarding(completedProfile);
    showToast(t('onboarding_v2.profile_ready', '✓ તમારી પ્રોફાઇલ તૈયાર છે!'), 'success');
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
            {step === 1
              ? t('onboarding_v2.step1_title', 'તમારી ઓળખ વિગત')
              : t('worker_categories.step_title', 'તમે મજૂર છો કે કારીગર?')}
          </h1>
          <p className="text-xs text-gray-300 mt-1">
            {step === 1
              ? t('onboarding_v2.step1_subtitle', 'તમારું નામ અને આધાર કાર્ડ નંબર (વૈકલ્પિક) દાખલ કરો')
              : t('worker_categories.step_subtitle', 'તમારો કામનો પ્રકાર અને કેટેગરી પસંદ કરો')}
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
                    {t('onboarding_v2.full_name_label', 'પૂરું નામ *')}
                  </label>
                  <div className="relative">
                    <User className="w-5 h-5 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder={t('onboarding_v2.full_name_placeholder', 'દા.ત. રમેશભાઈ પરમાર')}
                      className="w-full pl-11 pr-4 py-3.5 rounded-2xl bg-gray-50 border-2 border-gray-200 text-base font-bold text-primary focus:border-primary focus:bg-white outline-none"
                      autoFocus
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase text-gray-600 mb-1.5">
                    {t('naka.title', 'તમારું નાકું પસંદ કરો (Select Your Naka) *')}
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    {activeNakas.map((naka) => (
                      <button
                        key={naka.id}
                        type="button"
                        onClick={() => setSelectedNakaId(naka.id)}
                        className={`py-2.5 px-3 rounded-2xl border-2 text-xs font-bold text-left transition-all ${
                          selectedNakaId === naka.id
                            ? 'border-primary bg-primary text-accent shadow-sm'
                            : 'border-gray-200 bg-gray-50 text-gray-700 hover:border-gray-300'
                        }`}
                      >
                        <div>{naka.name}</div>
                        {naka.nameGu && (
                          <div className="text-[10px] opacity-80">{naka.nameGu}</div>
                        )}
                      </button>
                    ))}
                  </div>
                </div>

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

                <div>
                  <label className="block text-xs font-bold uppercase text-gray-600 mb-1.5">
                    {t('onboarding_v2.aadhaar_optional_label', 'આધાર કાર્ડ નંબર (વૈકલ્પિક / Optional)')}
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
                    {t('onboarding_v2.aadhaar_optional_hint', 'આધાર નંબર આપવો ફરજિયાત નથી (Optional).')}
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
                    {t('worker_categories.choose_role', 'તમે શું કામ કરો છો? *')}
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
                      <span className="font-heading text-lg font-extrabold text-primary">
                        {t('worker_categories.majur_title', 'મજૂર')}
                      </span>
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
                      <span className="font-heading text-lg font-extrabold text-primary">
                        {t('worker_categories.kaarigar_title', 'કારીગર')}
                      </span>
                    </button>
                  </div>
                </div>

                {workerType && (
                  <div className="space-y-2.5 pt-1">
                    <label className="block text-xs font-bold uppercase text-gray-600">
                      {workerType === 'majur'
                        ? t('worker_categories.which_majur', 'કયા મજૂર છો? (પસંદ કરો) *')
                        : t('worker_categories.which_kaarigar', 'કયા કારીગર છો? (પસંદ કરો) *')}
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      {(workerType === 'majur' ? MAJUR_CATEGORY_KEYS : KAARIGAR_CATEGORY_KEYS).map((cat) => {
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
                            <span>{t(cat.key, cat.fallback)}</span>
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
                          placeholder={t('worker_categories.other_placeholder', 'કામનું નામ લખો...')}
                          className="w-full px-4 py-3 rounded-2xl bg-gray-50 border-2 border-primary/50 text-sm font-bold text-primary focus:bg-white outline-none"
                        />
                      </div>
                    )}
                  </div>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Footer Navigation Buttons */}
        <div className="p-5 sm:p-6 border-t border-gray-100 flex gap-3">
          {step === 2 && (
            <Button
              variant="secondary"
              size="md"
              onClick={() => setStep(1)}
              className="px-4"
            >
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
            {step === 1
              ? t('common.continue', 'આગળ વધો (Continue)')
              : t('onboarding_v2.finish_btn', 'પ્રોફાઇલ પૂર્ણ કરો')}
          </Button>
        </div>
      </div>
    </div>
  );
};
