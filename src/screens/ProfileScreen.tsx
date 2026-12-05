import React, { useState, useRef, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import {
  User, Phone, MapPin, Award, CheckCircle2, Clock,
  Briefcase, Settings, Edit3, Users, Camera, Plus, Trash2,
  ShieldCheck, ShieldAlert, XCircle, Upload, CreditCard, Check, X, Save,
  Star, History, Calendar, ChevronRight
} from 'lucide-react';
import { useAppStore } from '../store/useAppStore';
import { Avatar } from '../components/ui/Avatar';
import { SpeechButton } from '../components/ui/SpeechButton';
import { ReferralProfileSection } from '../components/ui/ReferralProfileSection';
import { Button } from '../components/ui/Button';
import { Dialog } from '../components/ui/Dialog';
import { SKILLS_CATALOG, GUJARAT_CITIES, PRESET_WAGES } from '../data/skillsCatalog';
import {
  AvailabilitySlot,
  ExperienceLevel,
  GenderOption,
  GroupMember,
  IdDocumentType,
  Job,
  Language,
  SkillCategory,
  WorkUnitType,
} from '../types';
import { compressImageFile } from '../utils/imageCompress';

interface ProfileScreenProps {
  onOpenSettings: () => void;
}

const ALL_AVAILABILITY_SLOTS: AvailabilitySlot[] = [
  'morning',
  'afternoon',
  'evening',
  'night',
  'weekdays',
  'weekends',
  'anytime',
];

const EXPERIENCE_LEVELS: { id: ExperienceLevel; label: string }[] = [
  { id: '0-1', label: '0–1 વર્ષ (નવા)' },
  { id: '1-3', label: '1–3 વર્ષ' },
  { id: '3-5', label: '3–5 વર્ષ (અનુભવી)' },
  { id: '5+', label: '5+ વર્ષ (માસ્ટર કારીગર)' },
];

const ID_DOC_TYPES: { id: IdDocumentType; label: string }[] = [
  { id: 'aadhaar', label: 'આધાર કાર્ડ (Aadhaar Card)' },
  { id: 'voter_id', label: 'ચૂંટણી કાર્ડ (Voter ID)' },
  { id: 'pan', label: 'પાન કાર્ડ (PAN Card)' },
  { id: 'driving_license', label: 'ડ્રાઇવિંગ લાયસન્સ (DL)' },
];

const CATEGORY_OPTIONS: { id: SkillCategory; label: string }[] = [
  { id: 'construction', label: 'બાંધકામ (Construction)' },
  { id: 'general_labour', label: 'સામાન્ય મજૂરી (General Labour)' },
  { id: 'household', label: 'ઘરકામ સેવા (Household)' },
  { id: 'loading', label: 'લોડિંગ / અનલોડિંગ (Loading)' },
  { id: 'other', label: 'અન્ય કુશળ કામ (Other Skilled)' },
];

const GENDER_OPTIONS: { id: GenderOption; label: string }[] = [
  { id: 'male', label: 'પુરુષ (Male)' },
  { id: 'female', label: 'મહિલા (Female)' },
  { id: 'other', label: 'અન્ય (Other)' },
];

const GENDER_LABELS: Record<GenderOption, string> = {
  male: 'પુરુષ (Male)',
  female: 'મહિલા (Female)',
  other: 'અન્ય (Other)',
};

export const ProfileScreen: React.FC<ProfileScreenProps> = ({ onOpenSettings }) => {
  const { t } = useTranslation();
  const {
    profile,
    phone,
    jobs,
    isAvailableToday,
    toggleAvailability,
    updateProfile,
    submitWorkerActivation,
    referralAccounts,
    openJobDetails,
    setActiveTab,
    ratePoster,
    showToast,
  } = useAppStore();

  // Edit modals / sections
  const [editBasicOpen, setEditBasicOpen] = useState(false);
  const [editSkillsOpen, setEditSkillsOpen] = useState(false);
  const [editTeamOpen, setEditTeamOpen] = useState(false);
  const [editIdOpen, setEditIdOpen] = useState(false);
  const [ratingJob, setRatingJob] = useState<Job | null>(null);
  const [ratingStars, setRatingStars] = useState<number>(5);
  const [ratingComment, setRatingComment] = useState<string>('');

  // Basic Info form state
  const [nameInput, setNameInput] = useState(profile.name);
  const [genderInput, setGenderInput] = useState<GenderOption>(profile.gender || 'male');
  const [ageInput, setAgeInput] = useState<string>(profile.age ? String(profile.age) : '');
  const [bioInput, setBioInput] = useState<string>(profile.bio || '');
  const [cityInput, setCityInput] = useState(profile.city || GUJARAT_CITIES[0]);
  const [wageInput, setWageInput] = useState<number>(profile.dailyWage || 800);
  const [categoryInput, setCategoryInput] = useState<SkillCategory>(
    profile.primaryCategory || 'general_labour'
  );
  const [expInput, setExpInput] = useState<ExperienceLevel>(profile.experience || '1-3');
  const [langsInput, setLangsInput] = useState<Language[]>(
    profile.languages?.length ? profile.languages : ['gu']
  );
  const [photoInput, setPhotoInput] = useState(profile.photoUrl || '');

  // Skills & Availability form state
  const [skillsInput, setSkillsInput] = useState<string[]>(profile.skills || []);
  const [availInput, setAvailInput] = useState<AvailabilitySlot[]>(profile.availability || []);

  // Team / Work Unit form state
  const [unitTypeInput, setUnitTypeInput] = useState<WorkUnitType>(
    profile.workUnitType || 'individual'
  );
  const [unitNameInput, setUnitNameInput] = useState(profile.unitName || '');
  const [membersInput, setMembersInput] = useState<GroupMember[]>(profile.members || []);

  // ID Verification form state
  const [idTypeInput, setIdTypeInput] = useState<IdDocumentType>(
    profile.idDocumentType || 'aadhaar'
  );
  const [aadhaarInput, setAadhaarInput] = useState(profile.aadhaarNumber || '');
  const [idDocPhotoInput, setIdDocPhotoInput] = useState(profile.idDocumentPhotoUrl || '');

  const photoFileRef = useRef<HTMLInputElement>(null);
  const idDocFileRef = useRef<HTMLInputElement>(null);
  const feeScreenshotRef = useRef<HTMLInputElement>(null);

  const cleanWorkerPhone = (profile.phone || phone || '').replace(/\D/g, '');
  const myReferralAccount = useMemo(
    () =>
      referralAccounts.find(
        (r) => cleanWorkerPhone.length > 0 && r.ownerPhone.replace(/\D/g, '') === cleanWorkerPhone
      ),
    [referralAccounts, cleanWorkerPhone]
  );
  const liveReferralCount = myReferralAccount
    ? myReferralAccount.workersReferred + myReferralAccount.contractorsReferred
    : profile.referralCount || 0;

  const getSkillObject = (id: string) => SKILLS_CATALOG.find((s) => s.id === id);

  const myWorkHistory = useMemo(() => {
    return jobs.filter((job) =>
      job.assignedWorkers.some((w) => w.workerId === profile.id)
    );
  }, [jobs, profile.id]);

  const completedHistoryJobs = myWorkHistory.filter((j) => j.status === 'completed');
  const activeHistoryJobs = myWorkHistory.filter((j) => {
    const mine = j.assignedWorkers.find((w) => w.workerId === profile.id);
    return (
      j.status !== 'completed' &&
      j.status !== 'cancelled' &&
      mine?.status !== 'declined'
    );
  });
  const totalEstimatedEarnings = myWorkHistory
    .filter((j) => {
      const mine = j.assignedWorkers.find((w) => w.workerId === profile.id);
      return j.status === 'completed' || mine?.status === 'checked_in';
    })
    .reduce((sum, j) => sum + (j.dailyWage || 0), 0);

  const openBasicModal = () => {
    setNameInput(profile.name || '');
    setGenderInput(profile.gender || 'male');
    setAgeInput(profile.age ? String(profile.age) : '');
    setBioInput(profile.bio || '');
    setCityInput(profile.city || GUJARAT_CITIES[0]);
    setWageInput(profile.dailyWage || 800);
    setCategoryInput(profile.primaryCategory || 'general_labour');
    setExpInput(profile.experience || '1-3');
    setLangsInput(profile.languages?.length ? profile.languages : ['gu']);
    setPhotoInput(profile.photoUrl || '');
    setEditBasicOpen(true);
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageFile(file, 360, 0.65);
      setPhotoInput(compressed);
      showToast('✓ ફોટો તૈયાર છે (Save દબાવો)', 'info');
    } catch {
      showToast('ફોટો લોડ કરવામાં ભૂલ થઈ', 'error');
    }
  };

  const handleSaveBasic = () => {
    if (nameInput.trim().length < 2) {
      showToast('કૃપા કરીને તમારું પૂરું નામ દાખલ કરો', 'error');
      return;
    }
    const parsedAge = ageInput.trim() ? parseInt(ageInput.trim(), 10) : undefined;
    if (parsedAge !== undefined && (Number.isNaN(parsedAge) || parsedAge < 16 || parsedAge > 85)) {
      showToast('કૃપા કરીને માન્ય ઉંમર (16–85) દાખલ કરો', 'error');
      return;
    }
    updateProfile({
      name: nameInput.trim(),
      gender: genderInput,
      age: parsedAge,
      bio: bioInput.trim() || undefined,
      primaryCategory: categoryInput,
      city: cityInput.trim() || GUJARAT_CITIES[0],
      dailyWage: Math.max(100, Number(wageInput) || 500),
      experience: expInput,
      languages: langsInput.length ? langsInput : ['gu'],
      photoUrl: photoInput,
    });
    setEditBasicOpen(false);
    showToast('✓ પ્રોફાઇલ વિગતો સેવ અને સિંક થઈ ગઈ!', 'success');
  };

  const openSkillsModal = () => {
    setCategoryInput(profile.primaryCategory || 'general_labour');
    setSkillsInput(profile.skills || []);
    setAvailInput(profile.availability || []);
    setExpInput(profile.experience || '1-3');
    setEditSkillsOpen(true);
  };

  const handleSaveSkills = () => {
    if (skillsInput.length === 0) {
      showToast('ઓછામાં ઓછી ૧ કુશળતા પસંદ કરો', 'error');
      return;
    }
    updateProfile({
      primaryCategory: categoryInput,
      skills: skillsInput,
      experience: expInput,
      availability: availInput,
    });
    setEditSkillsOpen(false);
    showToast('✓ કેટેગરી, કુશળતા અને અનુભવ અપડેટ થયા!', 'success');
  };

  const openTeamModal = () => {
    setUnitTypeInput(profile.workUnitType || 'individual');
    setUnitNameInput(profile.unitName || '');
    setMembersInput(profile.members || []);
    setEditTeamOpen(true);
  };

  const handleAddMemberRow = () => {
    setMembersInput((prev) => [
      ...prev,
      {
        id: `mem-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        name: '',
        role: 'Helper',
        wage: 600,
      },
    ]);
  };

  const handleSaveTeam = () => {
    const cleanMembers =
      unitTypeInput === 'individual'
        ? []
        : membersInput
            .filter((m) => m.name.trim().length > 0)
            .map((m) => ({ ...m, name: m.name.trim() }));

    updateProfile({
      workUnitType: unitTypeInput,
      unitName: unitTypeInput === 'individual' ? '' : unitNameInput.trim() || 'મારી ટીમ',
      members: cleanMembers,
    });
    setEditTeamOpen(false);
    showToast('✓ ટીમ અને સભ્યોની વિગત અપડેટ થઈ!', 'success');
  };

  const openIdModal = () => {
    setIdTypeInput(profile.idDocumentType || 'aadhaar');
    setAadhaarInput(profile.aadhaarNumber || '');
    setIdDocPhotoInput(profile.idDocumentPhotoUrl || '');
    setEditIdOpen(true);
  };

  const handleIdDocUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageFile(file, 480, 0.65);
      setIdDocPhotoInput(compressed);
      showToast('✓ ID ડોક્યુમેન્ટ ફોટો જોડાયો!', 'success');
    } catch {
      showToast('ફોટો લોડ કરવામાં ભૂલ થઈ', 'error');
    }
  };

  const handleSaveIdVerification = () => {
    const cleanId = aadhaarInput.replace(/\s+/g, '').trim();
    if (idTypeInput === 'aadhaar') {
      const digits = cleanId.replace(/\D/g, '');
      if (digits.length !== 12) {
        showToast('કૃપા કરીને 12 અંકનો સાચો આધાર નંબર દાખલ કરો', 'error');
        return;
      }
      updateProfile({
        idDocumentType: 'aadhaar',
        aadhaarNumber: digits,
        idDocumentPhotoUrl: idDocPhotoInput || undefined,
        idVerificationStatus: 'pending',
        idVerified: false,
        idRejectionReason: undefined,
      });
    } else {
      if (cleanId.length < 5) {
        showToast('માન્ય ID નંબર દાખલ કરો', 'error');
        return;
      }
      updateProfile({
        idDocumentType: idTypeInput,
        aadhaarNumber: cleanId.toUpperCase(),
        idDocumentPhotoUrl: idDocPhotoInput || undefined,
        idVerificationStatus: 'pending',
        idVerified: false,
        idRejectionReason: undefined,
      });
    }
    setEditIdOpen(false);
    showToast('✓ ID ચકાસણી માટે એડમિનને મોકલાયેલ છે!', 'success');
  };

  const handleFeeScreenshotUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageFile(file, 480, 0.65);
      submitWorkerActivation('paid_50', compressed);
      showToast('✓ ₹50 ચુકવણી સ્ક્રીનશોટ એડમિન ચકાસણી માટે મોકલાયો!', 'success');
    } catch {
      showToast('સ્ક્રીનશોટ અપલોડ કરવામાં ભૂલ થઈ', 'error');
    }
  };

  const idStatus =
    profile.idVerificationStatus ||
    (profile.idVerified || profile.approvalStatus === 'approved' ? 'verified' : 'pending');

  const maskedId = profile.aadhaarNumber
    ? profile.aadhaarNumber.length === 12
      ? `XXXX XXXX ${profile.aadhaarNumber.slice(-4)}`
      : profile.aadhaarNumber
    : 'ઉમેરેલ નથી';

  const profileSpeechSummary = `શ્રમિક પ્રોફાઇલ: ${profile.name}। ફોન: ${profile.phone}। શહેર: ${profile.city}। દૈનિક વેતન: ₹${profile.dailyWage}। હાજરી: ${profile.attendanceRate} ટકા। પૂરા થયેલ કામ: ${profile.completedJobsCount}।`;

  return (
    <div className="space-y-4 pb-24">
      {/* Top Bar */}
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="text-2xl font-extrabold text-primary tracking-tight font-heading">
            {t('profile.title')}
          </h2>
          <p className="text-xs sm:text-sm font-semibold text-secondary">
            તમારું ડિજિટલ લેબર નાકા ઓળખ પત્ર
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={openBasicModal}
            className="px-3 py-2.5 rounded-2xl bg-primary text-white hover:bg-primary/90 active:scale-95 transition-all flex items-center gap-1.5 font-bold text-xs shadow-2xs"
          >
            <Edit3 className="w-3.5 h-3.5 text-accent" />
            <span>{t('profile.edit_profile', 'સુધારો')}</span>
          </button>

          <button
            onClick={onOpenSettings}
            className="p-2.5 rounded-2xl bg-gray-100 hover:bg-gray-200 active:bg-gray-300 text-primary transition-colors flex items-center gap-1.5 font-bold text-xs shadow-2xs"
            title={t('settings.title')}
          >
            <Settings className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Main Profile Card */}
      <div className="bg-card rounded-4xl p-6 border border-gray-100 shadow-soft text-center relative overflow-hidden">
        <div className="absolute top-0 left-0 right-0 h-2 bg-accent" />

        <div className="relative inline-block mb-3">
          <Avatar
            src={profile.photoUrl}
            name={profile.name || 'Worker'}
            size="xl"
            verified={idStatus === 'verified' && profile.approvalStatus === 'approved'}
          />
          <button
            type="button"
            onClick={openBasicModal}
            className="absolute -bottom-1 -right-1 w-8 h-8 rounded-full bg-primary text-accent border-2 border-white shadow-md flex items-center justify-center hover:scale-105 transition-transform"
            title="Edit photo & details"
          >
            <Camera className="w-4 h-4" />
          </button>
        </div>

        <h3 className="text-2xl font-extrabold text-primary tracking-tight">
          {profile.name || 'નામ ઉમેરો'}
        </h3>

        <div className="flex items-center justify-center gap-1.5 text-secondary text-sm font-semibold mt-1 flex-wrap">
          <Phone className="w-3.5 h-3.5 text-primary" />
          <span>+91 {profile.phone || phone}</span>
          <span className="text-gray-300">•</span>
          <MapPin className="w-3.5 h-3.5 text-lemonRed" />
          <span>{profile.city || 'શહેર પસંદ કરો'}</span>
        </div>

        {/* Gender, Age, Category & Rating Pills */}
        <div className="mt-2.5 flex flex-wrap items-center justify-center gap-1.5 text-xs font-bold">
          <span className="px-2.5 py-1 rounded-full bg-amber-50 border border-amber-200 text-amber-900 inline-flex items-center gap-1">
            <Star className="w-3.5 h-3.5 fill-amber-500 text-amber-500" />
            <span>
              {(profile.rating || 5.0).toFixed(1)}
              {(profile.ratingCount || profile.ratingsReceived?.length)
                ? ` (${profile.ratingCount || profile.ratingsReceived?.length})`
                : ''}
            </span>
          </span>
          <span className="px-2.5 py-1 rounded-full bg-gray-100 text-primary border border-gray-200">
            {profile.gender ? GENDER_LABELS[profile.gender] : 'જાતિ ઉમેરો'}
          </span>
          <span className="px-2.5 py-1 rounded-full bg-gray-100 text-primary border border-gray-200">
            {profile.age ? `ઉંમર: ${profile.age} વર્ષ` : 'ઉંમર ઉમેરો'}
          </span>
          <span className="px-2.5 py-1 rounded-full bg-blue-50 text-blue-900 border border-blue-200">
            {CATEGORY_OPTIONS.find((c) => c.id === (profile.primaryCategory || 'general_labour'))?.label}
          </span>
        </div>

        {profile.bio && (
          <p className="mt-2 text-xs font-medium text-gray-600 max-w-sm mx-auto">
            {profile.bio}
          </p>
        )}

        {/* Status Badges */}
        <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
          {idStatus === 'verified' && profile.approvalStatus === 'approved' ? (
            <span className="inline-flex items-center gap-1.5 bg-emerald-50 text-emerald-800 border border-emerald-200 px-3.5 py-1 rounded-full text-xs font-black">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              <span>ID Verified & Approved (ID: {profile.id})</span>
            </span>
          ) : idStatus === 'rejected' ? (
            <span className="inline-flex items-center gap-1.5 bg-red-50 text-red-800 border border-red-200 px-3.5 py-1 rounded-full text-xs font-black">
              <XCircle className="w-4 h-4 text-red-600" />
              <span>ID ચકાસણી રદ થઈ — ફરી અપલોડ કરો</span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 bg-amber-50 text-amber-800 border border-amber-200 px-3.5 py-1 rounded-full text-xs font-black">
              <Clock className="w-4 h-4 text-amber-600" />
              <span>ચકાસણી બાકી (Pending Admin Verification)</span>
            </span>
          )}
        </div>

        {/* Online / Available Today Quick Toggle */}
        <div className="mt-4 pt-4 border-t border-gray-100 flex items-center justify-between gap-3">
          <div className="text-left">
            <p className="text-xs font-extrabold text-primary">આજની કામ ઉપલબ્ધતા (Availability)</p>
            <p className="text-[11px] text-secondary font-medium">
              {isAvailableToday ? 'તમે નવા કામ માટે ઓનલાઇન છો' : 'હાલમાં ઓફલાઇન (રજા પર)'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              toggleAvailability();
              showToast(
                !isAvailableToday ? '✓ તમે ઓનલાઇન છો!' : 'તમે ઓફલાઇન થયા છો',
                !isAvailableToday ? 'success' : 'info'
              );
            }}
            className={`px-3.5 py-1.5 rounded-full text-xs font-black transition-all flex items-center gap-1.5 ${
              isAvailableToday
                ? 'bg-emerald-600 text-white shadow-xs'
                : 'bg-gray-200 text-gray-700'
            }`}
          >
            <span
              className={`w-2 h-2 rounded-full ${isAvailableToday ? 'bg-accent animate-pulse' : 'bg-gray-500'}`}
            />
            <span>{isAvailableToday ? 'Available' : 'Offline'}</span>
          </button>
        </div>

        <div className="mt-3 flex justify-center">
          <SpeechButton textToSpeak={profileSpeechSummary} size="sm" />
        </div>
      </div>

      {/* ID Verification & Activation Status Card (Editable) */}
      <div
        className={`rounded-3xl p-5 border shadow-soft space-y-3 ${
          idStatus === 'verified'
            ? 'bg-emerald-50/50 border-emerald-200'
            : idStatus === 'rejected'
            ? 'bg-red-50/60 border-red-200'
            : 'bg-amber-50/60 border-amber-200'
        }`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div
              className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 ${
                idStatus === 'verified'
                  ? 'bg-emerald-100 text-emerald-700'
                  : idStatus === 'rejected'
                  ? 'bg-red-100 text-red-700'
                  : 'bg-amber-100 text-amber-800'
              }`}
            >
              {idStatus === 'verified' ? (
                <ShieldCheck className="w-5 h-5" />
              ) : (
                <ShieldAlert className="w-5 h-5" />
              )}
            </div>
            <div>
              <h4 className="text-sm font-extrabold text-primary">
                ઓળખ ચકાસણી (ID Verification)
              </h4>
              <p className="text-xs font-semibold text-gray-600">
                {(profile.idDocumentType || 'aadhaar').toUpperCase()}: <span className="font-mono font-bold text-primary">{maskedId}</span>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={openIdModal}
            className="px-3 py-1.5 rounded-xl bg-white border border-gray-200 text-xs font-bold text-primary hover:bg-gray-50 flex items-center gap-1 shrink-0"
          >
            <Edit3 className="w-3.5 h-3.5" />
            <span>સુધારો</span>
          </button>
        </div>

        {idStatus === 'rejected' && profile.idRejectionReason && (
          <div className="p-2.5 bg-white rounded-xl border border-red-200 text-xs font-bold text-red-700">
            કારણ: {profile.idRejectionReason}
          </div>
        )}

        {profile.idDocumentPhotoUrl && (
          <div className="flex items-center gap-3 bg-white p-2.5 rounded-2xl border border-gray-200">
            <img
              src={profile.idDocumentPhotoUrl}
              alt="ID Document"
              className="w-14 h-10 object-cover rounded-lg border border-gray-200"
            />
            <span className="text-xs font-bold text-gray-700">ID કાર્ડ ફોટો અપલોડ કરેલ છે ✓</span>
          </div>
        )}

        {profile.approvalStatus !== 'approved' && (
          <div className="bg-white/90 rounded-2xl p-3 border border-amber-200 space-y-2">
            <div className="flex items-center justify-between text-xs font-bold">
              <span className="text-primary">એકાઉન્ટ એક્ટિવેશન (Activation):</span>
              <span className="text-amber-800">
                {profile.activationMethod === 'paid_50'
                  ? '₹50 ફી સ્ક્રીનશોટ મોકલાયો'
                  : `રેફરલ: ${Math.min(4, liveReferralCount)} / 4 મિત્રો`}
              </span>
            </div>
            <input
              ref={feeScreenshotRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={handleFeeScreenshotUpload}
            />
            <button
              type="button"
              onClick={() => feeScreenshotRef.current?.click()}
              className="w-full py-2 px-3 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-950 font-bold text-xs flex items-center justify-center gap-1.5"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>
                {profile.paymentScreenshotUrl
                  ? '₹50 ફી સ્ક્રીનશોટ બદલો'
                  : 'ઝડપી મંજૂરી માટે ₹50 ચુકવણી સ્ક્રીનશોટ અપલોડ કરો'}
              </span>
            </button>
          </div>
        )}
      </div>

      {/* Key Metrics: Rating, Attendance, Completed Jobs */}
      <div className="grid grid-cols-3 gap-2.5">
        <div className="bg-card rounded-3xl p-3.5 border border-gray-100 shadow-soft text-center">
          <div className="w-9 h-9 rounded-2xl bg-yellow-100 text-amber-800 flex items-center justify-center mx-auto mb-1.5">
            <Star className="w-4 h-4 fill-amber-500 text-amber-600" />
          </div>
          <span className="text-[11px] font-bold text-secondary block">રેટિંગ (Rating)</span>
          <span className="font-heading text-2xl text-primary block mt-0.5">
            {(profile.rating || 5.0).toFixed(1)} ★
          </span>
          <span className="text-[10px] font-semibold text-gray-500">
            {profile.ratingCount || profile.ratingsReceived?.length || 0} રિવ્યૂ
          </span>
        </div>

        <div className="bg-card rounded-3xl p-3.5 border border-gray-100 shadow-soft text-center">
          <div className="w-9 h-9 rounded-2xl bg-emerald-100 text-emerald-800 flex items-center justify-center mx-auto mb-1.5">
            <CheckCircle2 className="w-4 h-4" />
          </div>
          <span className="text-[11px] font-bold text-secondary block">
            {t('profile.attendance')}
          </span>
          <span className="font-heading text-2xl text-emerald-700 block mt-0.5">
            {profile.attendanceRate}%
          </span>
          <span className="text-[10px] font-semibold text-gray-500">સમયસર હાજરી</span>
        </div>

        <div className="bg-card rounded-3xl p-3.5 border border-gray-100 shadow-soft text-center">
          <div className="w-9 h-9 rounded-2xl bg-amber-100 text-amber-900 flex items-center justify-center mx-auto mb-1.5">
            <Award className="w-4 h-4" />
          </div>
          <span className="text-[11px] font-bold text-secondary block">
            {t('profile.completed_jobs')}
          </span>
          <span className="font-heading text-2xl text-primary block mt-0.5">
            {Math.max(profile.completedJobsCount || 0, completedHistoryJobs.length)}
          </span>
          <span className="text-[10px] font-semibold text-gray-500">સફળ કામો</span>
        </div>
      </div>

      {/* Daily Wage Card (Editable) */}
      <div className="bg-card rounded-3xl p-4 border border-gray-100 shadow-soft flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-yellow-50 border border-accent/60 flex items-center justify-center">
            <span className="font-heading text-2xl text-primary">₹</span>
          </div>
          <div>
            <span className="text-xs font-bold text-secondary block">
              {t('profile.daily_wage')}
            </span>
            <span className="font-heading text-2xl text-primary">
              ₹{profile.dailyWage} / દિવસ
            </span>
          </div>
        </div>
        <button
          type="button"
          onClick={openBasicModal}
          className="text-xs font-bold text-primary bg-gray-100 hover:bg-gray-200 px-3 py-1.5 rounded-xl flex items-center gap-1"
        >
          <Edit3 className="w-3.5 h-3.5" />
          <span>બદલો</span>
        </button>
      </div>

      {/* Work Team / Group Unit Card (Editable for Everyone) */}
      <div className="bg-amber-50/70 rounded-3xl p-4 border border-accent/60 shadow-soft space-y-2.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Users className="w-5 h-5 text-primary" />
            <div>
              <h4 className="text-sm font-extrabold text-primary">
                {profile.workUnitType === 'individual'
                  ? 'વ્યક્તિગત શ્રમિક (Individual)'
                  : profile.unitName || 'મારી શ્રમિક ટીમ'}
              </h4>
              <p className="text-[11px] font-semibold text-secondary capitalize">
                પ્રકાર: {profile.workUnitType} • {(profile.members?.length || 0) + 1} કુલ વ્યક્તિ
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={openTeamModal}
            className="px-3 py-1.5 rounded-xl bg-white border border-amber-300 text-xs font-bold text-primary hover:bg-amber-100 flex items-center gap-1"
          >
            <Edit3 className="w-3.5 h-3.5" />
            <span>ટીમ સુધારો</span>
          </button>
        </div>

        {profile.workUnitType !== 'individual' && (
          <>
            <div className="grid grid-cols-2 gap-2 text-xs font-semibold text-gray-800 bg-white/80 p-2.5 rounded-2xl">
              <div>
                <span className="text-secondary">{t('profile.team_member_count')} </span>
                <span className="font-bold">{profile.members.length + 1} સભ્યો</span>
              </div>
              <div>
                <span className="text-secondary">{t('profile.team_total_wage')} </span>
                <span className="font-bold">
                  ₹{profile.dailyWage + profile.members.reduce((acc, m) => acc + m.wage, 0)}
                </span>
              </div>
            </div>
            {profile.members.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {profile.members.map((m) => (
                  <span
                    key={m.id}
                    className="text-[11px] font-bold bg-white px-2.5 py-1 rounded-xl border border-amber-200 text-primary"
                  >
                    {m.name} ({m.role} • ₹{m.wage})
                  </span>
                ))}
              </div>
            )}
          </>
        )}
      </div>

      {/* Skills Section (Editable) */}
      <div className="bg-card rounded-3xl p-5 border border-gray-100 shadow-soft space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Briefcase className="w-4 h-4 text-primary" />
            <h4 className="text-sm font-extrabold text-primary">{t('profile.skills')}</h4>
            <span className="text-xs font-bold text-secondary">
              ({profile.skills.length})
            </span>
          </div>
          <button
            type="button"
            onClick={openSkillsModal}
            className="px-3 py-1.5 rounded-xl bg-gray-100 hover:bg-gray-200 text-xs font-bold text-primary flex items-center gap-1"
          >
            <Edit3 className="w-3.5 h-3.5" />
            <span>સુધારો</span>
          </button>
        </div>

        <div className="flex flex-wrap gap-2">
          {profile.skills.length === 0 ? (
            <span className="text-xs text-gray-400">કોઈ કુશળતા પસંદ કરેલ નથી — સુધારો પર ક્લિક કરો</span>
          ) : (
            profile.skills.map((skillId) => {
              const skill = getSkillObject(skillId);
              return (
                <span
                  key={skillId}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-2xl bg-gray-50 border border-gray-200 text-xs font-bold text-primary"
                >
                  <span>{skill?.icon || '👷'}</span>
                  <span>{skill ? t(skill.titleKey) : skillId}</span>
                </span>
              );
            })
          )}
        </div>
      </div>

      {/* Experience & Availability Details (Editable) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div
          onClick={openBasicModal}
          className="bg-card rounded-3xl p-4 border border-gray-100 shadow-soft cursor-pointer hover:border-gray-300 transition-colors"
        >
          <div className="flex items-center justify-between mb-1">
            <span className="text-xs font-bold text-secondary">{t('profile.experience')}</span>
            <Edit3 className="w-3.5 h-3.5 text-gray-400" />
          </div>
          <span className="text-base font-extrabold text-primary">
            {t(`experience.${(profile.experience || '0-1').replace('-', '_').replace('+', '_plus')}`)}
          </span>
        </div>

        <div
          onClick={openSkillsModal}
          className="bg-card rounded-3xl p-4 border border-gray-100 shadow-soft cursor-pointer hover:border-gray-300 transition-colors"
        >
          <div className="flex items-center justify-between mb-1">
            <span className="text-xs font-bold text-secondary">{t('profile.availability')}</span>
            <Edit3 className="w-3.5 h-3.5 text-gray-400" />
          </div>
          <div className="flex flex-wrap gap-1 mt-1">
            {profile.availability.length === 0 ? (
              <span className="text-xs text-gray-400">શિફ્ટ પસંદ કરો</span>
            ) : (
              profile.availability.map((slot) => (
                <span
                  key={slot}
                  className="text-[11px] font-bold bg-gray-100 px-2 py-0.5 rounded-md text-gray-700"
                >
                  {t(`availability.${slot}`)}
                </span>
              ))
            )}
          </div>
        </div>
      </div>

      {/* My Work & Work History inside Profile */}
      <div className="bg-card rounded-3xl p-5 border border-gray-100 shadow-soft space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-primary" />
            <div>
              <h4 className="text-sm font-extrabold text-primary">
                મારું કામ અને કાર્ય ઇતિહાસ (My Work & Work History)
              </h4>
              <p className="text-[11px] font-semibold text-secondary">
                સક્રિય: {activeHistoryJobs.length} • પૂર્ણ: {completedHistoryJobs.length} • કુલ કમાણી: ₹{totalEstimatedEarnings.toLocaleString('en-IN')}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setActiveTab('my_work')}
            className="text-xs font-bold text-primary bg-gray-100 hover:bg-gray-200 px-3 py-1.5 rounded-xl flex items-center gap-1 shrink-0"
          >
            <span>બધું જુઓ</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {myWorkHistory.length === 0 ? (
          <div className="p-4 rounded-2xl bg-gray-50 border border-dashed border-gray-200 text-center text-xs font-semibold text-gray-500">
            હજુ સુધી કોઈ કામનો ઇતિહાસ નથી. Jobs ટેબમાંથી કામ સ્વીકારો.
          </div>
        ) : (
          <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
            {myWorkHistory.slice(0, 8).map((job) => {
              const mine = job.assignedWorkers.find((w) => w.workerId === profile.id);
              const myStatus =
                job.status === 'cancelled'
                  ? 'cancelled'
                  : job.status === 'completed'
                  ? 'completed'
                  : mine?.status || job.status;
              const statusLabel =
                myStatus === 'completed'
                  ? { text: '✓ પૂર્ણ (Completed)', cls: 'bg-emerald-100 text-emerald-800' }
                  : myStatus === 'checked_in'
                  ? { text: '✓ હાજરી (Checked In)', cls: 'bg-purple-100 text-purple-900' }
                  : myStatus === 'accepted'
                  ? { text: 'સ્વીકારેલ (Accepted)', cls: 'bg-blue-100 text-blue-900' }
                  : myStatus === 'cancelled' || myStatus === 'declined'
                  ? { text: 'રદ (Cancelled)', cls: 'bg-red-100 text-red-700' }
                  : { text: 'બાકી / અરજી (Pending)', cls: 'bg-amber-100 text-amber-900' };

              return (
                <div
                  key={job.id}
                  className="p-3 rounded-2xl bg-gray-50 border border-gray-200 flex items-center justify-between gap-2"
                >
                  <div
                    onClick={() => openJobDetails(job)}
                    className="min-w-0 flex-1 cursor-pointer"
                  >
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className={`text-[10px] font-black px-2 py-0.5 rounded-full ${statusLabel.cls}`}>
                        {statusLabel.text}
                      </span>
                      <span className="text-[10px] font-bold text-gray-500 flex items-center gap-0.5">
                        <Calendar className="w-3 h-3" /> {job.date}
                      </span>
                    </div>
                    <p className="text-xs font-extrabold text-primary truncate mt-1">
                      {job.title}
                    </p>
                    <p className="text-[11px] font-semibold text-secondary truncate">
                      {job.company} • ₹{job.dailyWage}/દિવસ
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {(job.status === 'completed' || mine?.status === 'checked_in') && job.posterId && (
                      <button
                        type="button"
                        onClick={() => {
                          setRatingJob(job);
                          setRatingStars(5);
                          setRatingComment('');
                        }}
                        className="px-2.5 py-1.5 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-900 text-[11px] font-black flex items-center gap-1"
                      >
                        <Star className="w-3 h-3 fill-amber-500 text-amber-600" />
                        <span>Rate</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => openJobDetails(job)}
                      className="p-1.5 rounded-xl bg-white border border-gray-200 text-primary"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Ratings received */}
        {profile.ratingsReceived && profile.ratingsReceived.length > 0 && (
          <div className="pt-3 border-t border-gray-100 space-y-2">
            <h5 className="text-xs font-extrabold text-primary flex items-center gap-1.5">
              <Star className="w-3.5 h-3.5 fill-amber-500 text-amber-500" />
              <span>તમને મળેલા રિવ્યૂ ({profile.ratingsReceived.length})</span>
            </h5>
            <div className="space-y-1.5 max-h-40 overflow-y-auto">
              {profile.ratingsReceived.slice(0, 5).map((r) => (
                <div key={r.id} className="p-2.5 rounded-xl bg-amber-50/70 border border-amber-200 text-xs">
                  <div className="flex items-center justify-between font-bold text-primary">
                    <span>{r.raterName}</span>
                    <span className="text-amber-700">{'★'.repeat(r.stars)} ({r.stars}/5)</span>
                  </div>
                  {r.comment && <p className="text-[11px] text-gray-700 mt-0.5">{r.comment}</p>}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Refer & Earn Section */}
      <ReferralProfileSection
        ownerName={profile.name || 'Worker'}
        ownerPhone={profile.phone || phone}
        ownerRole="worker"
      />

      {/* ── MODAL 1: EDIT BASIC PROFILE & PHOTO ─────────────────────────────── */}
      <Dialog
        isOpen={editBasicOpen}
        onClose={() => setEditBasicOpen(false)}
        title="પ્રોફાઇલ સુધારો (Edit Profile)"
        confirmText="સાચવો (Save)"
        cancelText="રદ કરો"
        onConfirm={handleSaveBasic}
      >
        <div className="space-y-4 max-h-[65vh] overflow-y-auto pr-1">
          {/* Profile Photo */}
          <div className="flex items-center gap-3 bg-gray-50 p-3 rounded-2xl border border-gray-200">
            <Avatar src={photoInput} name={nameInput || 'Worker'} size="lg" />
            <div className="flex-1">
              <p className="text-xs font-bold text-primary mb-1">પ્રોફાઇલ ફોટો</p>
              <input
                ref={photoFileRef}
                type="file"
                accept="image/*"
                capture="user"
                className="hidden"
                onChange={handlePhotoUpload}
              />
              <button
                type="button"
                onClick={() => photoFileRef.current?.click()}
                className="px-3 py-1.5 rounded-xl bg-white border border-gray-300 text-xs font-bold text-primary hover:bg-gray-100 flex items-center gap-1.5"
              >
                <Camera className="w-3.5 h-3.5" />
                <span>ફોટો બદલો / સેલ્ફી લો</span>
              </button>
            </div>
          </div>

          {/* Name */}
          <div>
            <label className="block text-xs font-bold text-secondary uppercase mb-1">
              પૂરું નામ (Full Name) *
            </label>
            <input
              type="text"
              value={nameInput}
              onChange={(e) => setNameInput(e.target.value)}
              placeholder="દા.ત. રમેશભાઈ પરમાર"
              className="w-full px-3.5 py-2.5 rounded-2xl bg-gray-50 border border-gray-200 text-sm font-bold text-primary outline-none focus:border-primary"
            />
          </div>

          {/* Gender & Age */}
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-xs font-bold text-secondary uppercase mb-1">
                જાતિ (Gender) *
              </label>
              <select
                value={genderInput}
                onChange={(e) => setGenderInput(e.target.value as GenderOption)}
                className="w-full px-3 py-2.5 rounded-2xl bg-gray-50 border border-gray-200 text-xs font-bold text-primary outline-none focus:border-primary"
              >
                {GENDER_OPTIONS.map((g) => (
                  <option key={g.id} value={g.id}>{g.label}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-secondary uppercase mb-1">
                ઉંમર (Age - વર્ષ) *
              </label>
              <input
                type="number"
                min={16}
                max={85}
                value={ageInput}
                onChange={(e) => setAgeInput(e.target.value)}
                placeholder="દા.ત. 32"
                className="w-full px-3 py-2.5 rounded-2xl bg-gray-50 border border-gray-200 text-sm font-bold text-primary outline-none focus:border-primary"
              />
            </div>
          </div>

          {/* Primary Work Category */}
          <div>
            <label className="block text-xs font-bold text-secondary uppercase mb-1">
              કામની મુખ્ય કેટેગરી (Category)
            </label>
            <select
              value={categoryInput}
              onChange={(e) => setCategoryInput(e.target.value as SkillCategory)}
              className="w-full px-3.5 py-2.5 rounded-2xl bg-gray-50 border border-gray-200 text-xs font-bold text-primary outline-none focus:border-primary"
            >
              {CATEGORY_OPTIONS.map((c) => (
                <option key={c.id} value={c.id}>{c.label}</option>
              ))}
            </select>
          </div>

          {/* Bio / About */}
          <div>
            <label className="block text-xs font-bold text-secondary uppercase mb-1">
              ટૂંકી ઓળખ / વિશેષ નોંધ (Bio)
            </label>
            <input
              type="text"
              value={bioInput}
              onChange={(e) => setBioInput(e.target.value)}
              placeholder="દા.ત. ૫ વર્ષનો બાંધકામ અને ટાઇલ્સનો અનુભવ"
              className="w-full px-3.5 py-2.5 rounded-2xl bg-gray-50 border border-gray-200 text-xs font-bold text-primary outline-none focus:border-primary"
            />
          </div>

          {/* City */}
          <div>
            <label className="block text-xs font-bold text-secondary uppercase mb-1">
              શહેર (City)
            </label>
            <select
              value={GUJARAT_CITIES.includes(cityInput) ? cityInput : '__custom__'}
              onChange={(e) => {
                if (e.target.value !== '__custom__') setCityInput(e.target.value);
              }}
              className="w-full px-3.5 py-2.5 rounded-2xl bg-gray-50 border border-gray-200 text-sm font-bold text-primary outline-none focus:border-primary"
            >
              {GUJARAT_CITIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
              {!GUJARAT_CITIES.includes(cityInput) && (
                <option value="__custom__">{cityInput}</option>
              )}
            </select>
            <input
              type="text"
              value={cityInput}
              onChange={(e) => setCityInput(e.target.value)}
              placeholder="અથવા શહેરનું નામ લખો"
              className="w-full mt-1.5 px-3.5 py-2 rounded-xl bg-white border border-gray-200 text-xs font-semibold text-primary outline-none"
            />
          </div>

          {/* Daily Wage */}
          <div>
            <label className="block text-xs font-bold text-secondary uppercase mb-1">
              અપેક્ષિત દૈનિક વેતન (₹ / દિવસ)
            </label>
            <div className="flex flex-wrap gap-1.5 mb-2">
              {PRESET_WAGES.map((w) => (
                <button
                  key={w}
                  type="button"
                  onClick={() => setWageInput(w)}
                  className={`px-3 py-1 rounded-xl text-xs font-bold border ${
                    wageInput === w
                      ? 'bg-primary text-white border-primary'
                      : 'bg-gray-50 text-gray-700 border-gray-200'
                  }`}
                >
                  ₹{w}
                </button>
              ))}
            </div>
            <input
              type="number"
              min={100}
              value={wageInput}
              onChange={(e) => setWageInput(parseInt(e.target.value) || 0)}
              className="w-full px-3.5 py-2.5 rounded-2xl bg-gray-50 border border-gray-200 text-sm font-bold text-primary outline-none focus:border-primary"
            />
          </div>

          {/* Experience */}
          <div>
            <label className="block text-xs font-bold text-secondary uppercase mb-1">
              અનુભવ (Experience)
            </label>
            <div className="grid grid-cols-2 gap-1.5">
              {EXPERIENCE_LEVELS.map((exp) => (
                <button
                  key={exp.id}
                  type="button"
                  onClick={() => setExpInput(exp.id)}
                  className={`p-2 rounded-xl text-xs font-bold border text-left ${
                    expInput === exp.id
                      ? 'bg-amber-50 border-primary text-primary'
                      : 'bg-white border-gray-200 text-gray-600'
                  }`}
                >
                  {exp.label}
                </button>
              ))}
            </div>
          </div>

          {/* Languages */}
          <div>
            <label className="block text-xs font-bold text-secondary uppercase mb-1">
              ભાષાઓ (Languages)
            </label>
            <div className="flex gap-2">
              {(
                [
                  { id: 'gu', label: 'ગુજરાતી' },
                  { id: 'hi', label: 'हिन्दी' },
                  { id: 'en', label: 'English' },
                ] as { id: Language; label: string }[]
              ).map((l) => {
                const active = langsInput.includes(l.id);
                return (
                  <button
                    key={l.id}
                    type="button"
                    onClick={() =>
                      setLangsInput((prev) =>
                        prev.includes(l.id) ? prev.filter((x) => x !== l.id) : [...prev, l.id]
                      )
                    }
                    className={`flex-1 py-2 rounded-xl text-xs font-bold border ${
                      active
                        ? 'bg-primary text-white border-primary'
                        : 'bg-gray-50 text-gray-700 border-gray-200'
                    }`}
                  >
                    {l.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </Dialog>

      {/* ── MODAL 2: EDIT SKILLS & AVAILABILITY ─────────────────────────────── */}
      <Dialog
        isOpen={editSkillsOpen}
        onClose={() => setEditSkillsOpen(false)}
        title="કુશળતા અને સમય સુધારો (Skills & Shifts)"
        confirmText="સાચવો (Save)"
        cancelText="રદ કરો"
        onConfirm={handleSaveSkills}
      >
        <div className="space-y-4 max-h-[65vh] overflow-y-auto pr-1">
          <div>
            <label className="block text-xs font-bold text-secondary uppercase mb-1.5">
              મુખ્ય કેટેગરી (Category)
            </label>
            <select
              value={categoryInput}
              onChange={(e) => setCategoryInput(e.target.value as SkillCategory)}
              className="w-full px-3.5 py-2.5 rounded-2xl bg-gray-50 border border-gray-200 text-xs font-bold text-primary outline-none"
            >
              {CATEGORY_OPTIONS.map((c) => (
                <option key={c.id} value={c.id}>{c.label}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-bold text-secondary uppercase mb-1.5">
              અનુભવ (Experience)
            </label>
            <div className="grid grid-cols-2 gap-1.5">
              {EXPERIENCE_LEVELS.map((exp) => (
                <button
                  key={exp.id}
                  type="button"
                  onClick={() => setExpInput(exp.id)}
                  className={`p-2 rounded-xl text-xs font-bold border text-left ${
                    expInput === exp.id
                      ? 'bg-amber-50 border-primary text-primary'
                      : 'bg-white border-gray-200 text-gray-600'
                  }`}
                >
                  {exp.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-secondary uppercase mb-2">
              તમારા કામ / કુશળતા પસંદ કરો ({skillsInput.length} પસંદ)
            </label>
            <div className="flex flex-wrap gap-1.5">
              {SKILLS_CATALOG.map((skill) => {
                const selected = skillsInput.includes(skill.id);
                return (
                  <button
                    key={skill.id}
                    type="button"
                    onClick={() =>
                      setSkillsInput((prev) =>
                        prev.includes(skill.id)
                          ? prev.filter((id) => id !== skill.id)
                          : [...prev, skill.id]
                      )
                    }
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold border flex items-center gap-1.5 transition-all ${
                      selected
                        ? 'bg-accent border-primary text-primary'
                        : 'bg-gray-50 border-gray-200 text-gray-600'
                    }`}
                  >
                    <span>{skill.icon}</span>
                    <span>{t(skill.titleKey)}</span>
                    {selected && <Check className="w-3 h-3" />}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="pt-2 border-t border-gray-100">
            <label className="block text-xs font-bold text-secondary uppercase mb-2">
              કામ માટે ઉપલબ્ધ સમય (Availability Shifts)
            </label>
            <div className="flex flex-wrap gap-1.5">
              {ALL_AVAILABILITY_SLOTS.map((slot) => {
                const selected = availInput.includes(slot);
                return (
                  <button
                    key={slot}
                    type="button"
                    onClick={() =>
                      setAvailInput((prev) =>
                        prev.includes(slot) ? prev.filter((s) => s !== slot) : [...prev, slot]
                      )
                    }
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all ${
                      selected
                        ? 'bg-primary text-white border-primary'
                        : 'bg-gray-50 text-gray-600 border-gray-200'
                    }`}
                  >
                    {t(`availability.${slot}`)}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </Dialog>

      {/* ── MODAL 3: EDIT WORK UNIT & TEAM MEMBERS ──────────────────────────── */}
      <Dialog
        isOpen={editTeamOpen}
        onClose={() => setEditTeamOpen(false)}
        title="કામ કરવાનો પ્રકાર અને ટીમ (Team Setup)"
        confirmText="ટીમ સાચવો (Save)"
        cancelText="રદ કરો"
        onConfirm={handleSaveTeam}
      >
        <div className="space-y-4 max-h-[65vh] overflow-y-auto pr-1">
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                { id: 'individual', label: 'વ્યક્તિગત (Individual)' },
                { id: 'group', label: 'જૂથ (Group)' },
                { id: 'family', label: 'પરિવાર (Family)' },
                { id: 'friends', label: 'મિત્રો (Friends)' },
              ] as { id: WorkUnitType; label: string }[]
            ).map((ut) => (
              <button
                key={ut.id}
                type="button"
                onClick={() => setUnitTypeInput(ut.id)}
                className={`p-2.5 rounded-2xl text-xs font-bold border-2 transition-all ${
                  unitTypeInput === ut.id
                    ? 'bg-amber-50 border-primary text-primary'
                    : 'bg-white border-gray-200 text-gray-600'
                }`}
              >
                {ut.label}
              </button>
            ))}
          </div>

          {unitTypeInput !== 'individual' && (
            <>
              <div>
                <label className="block text-xs font-bold text-secondary uppercase mb-1">
                  ટીમનું નામ (Team Name)
                </label>
                <input
                  type="text"
                  value={unitNameInput}
                  onChange={(e) => setUnitNameInput(e.target.value)}
                  placeholder="દા.ત. જય અંબે ટાઇલ્સ ટીમ"
                  className="w-full px-3.5 py-2.5 rounded-2xl bg-gray-50 border border-gray-200 text-sm font-bold text-primary outline-none"
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-secondary uppercase">
                    ટીમના સભ્યો ({membersInput.length})
                  </span>
                  <button
                    type="button"
                    onClick={handleAddMemberRow}
                    className="px-3 py-1 rounded-xl bg-primary text-white text-xs font-bold flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" /> સભ્ય ઉમેરો
                  </button>
                </div>

                {membersInput.length === 0 ? (
                  <p className="text-xs text-gray-400 text-center py-4 bg-gray-50 rounded-2xl border border-dashed border-gray-200">
                    કોઈ સભ્ય ઉમેરેલ નથી. "સભ્ય ઉમેરો" દબાવો.
                  </p>
                ) : (
                  membersInput.map((mem, idx) => (
                    <div
                      key={mem.id}
                      className="p-3 bg-gray-50 rounded-2xl border border-gray-200 space-y-2"
                    >
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={mem.name}
                          onChange={(e) =>
                            setMembersInput((prev) =>
                              prev.map((m, i) => (i === idx ? { ...m, name: e.target.value } : m))
                            )
                          }
                          placeholder="સભ્યનું નામ"
                          className="flex-1 px-2.5 py-1.5 rounded-xl bg-white border border-gray-200 text-xs font-bold text-primary outline-none"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setMembersInput((prev) => prev.filter((_, i) => i !== idx))
                          }
                          className="p-1.5 text-red-500 hover:bg-red-50 rounded-lg"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <select
                          value={mem.role}
                          onChange={(e) =>
                            setMembersInput((prev) =>
                              prev.map((m, i) => (i === idx ? { ...m, role: e.target.value } : m))
                            )
                          }
                          className="px-2.5 py-1.5 rounded-xl bg-white border border-gray-200 text-xs font-semibold text-primary"
                        >
                          <option value="Mistri">Mistri</option>
                          <option value="Karigar">Karigar</option>
                          <option value="Helper">Helper</option>
                          <option value="Majdoor">Majdoor</option>
                        </select>
                        <input
                          type="number"
                          min={100}
                          value={mem.wage}
                          onChange={(e) =>
                            setMembersInput((prev) =>
                              prev.map((m, i) =>
                                i === idx ? { ...m, wage: parseInt(e.target.value) || 0 } : m
                              )
                            )
                          }
                          placeholder="₹ વેતન"
                          className="px-2.5 py-1.5 rounded-xl bg-white border border-gray-200 text-xs font-bold text-primary"
                        />
                      </div>
                    </div>
                  ))
                )}
              </div>
            </>
          )}
        </div>
      </Dialog>

      {/* ── MODAL 4: ID VERIFICATION UPDATE ─────────────────────────────────── */}
      <Dialog
        isOpen={editIdOpen}
        onClose={() => setEditIdOpen(false)}
        title="ઓળખ પત્ર ચકાસણી (ID Verification)"
        confirmText="ચકાસણી માટે મોકલો"
        cancelText="રદ કરો"
        onConfirm={handleSaveIdVerification}
      >
        <div className="space-y-4">
          <div>
            <label className="block text-xs font-bold text-secondary uppercase mb-1.5">
              ID પ્રકાર (Document Type)
            </label>
            <select
              value={idTypeInput}
              onChange={(e) => setIdTypeInput(e.target.value as IdDocumentType)}
              className="w-full px-3.5 py-2.5 rounded-2xl bg-gray-50 border border-gray-200 text-sm font-bold text-primary outline-none"
            >
              {ID_DOC_TYPES.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-bold text-secondary uppercase mb-1.5">
              ID નંબર (Document Number) *
            </label>
            <div className="relative">
              <CreditCard className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={aadhaarInput}
                onChange={(e) => {
                  if (idTypeInput === 'aadhaar') {
                    const digits = e.target.value.replace(/\D/g, '').slice(0, 12);
                    setAadhaarInput(digits.replace(/(\d{4})(?=\d)/g, '$1 '));
                  } else {
                    setAadhaarInput(e.target.value.toUpperCase());
                  }
                }}
                placeholder={idTypeInput === 'aadhaar' ? '1234 5678 9012' : 'ID Number'}
                className="w-full pl-10 pr-4 py-3 rounded-2xl bg-gray-50 border border-gray-200 text-sm font-bold tracking-wider text-primary outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-secondary uppercase mb-1.5">
              ID કાર્ડ ફોટો (Optional Photo Proof)
            </label>
            <input
              ref={idDocFileRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={handleIdDocUpload}
            />
            {idDocPhotoInput && (
              <div className="mb-2 rounded-2xl overflow-hidden border border-gray-200 bg-gray-50 p-2">
                <img
                  src={idDocPhotoInput}
                  alt="ID Preview"
                  className="max-h-36 mx-auto object-contain rounded-xl"
                />
              </div>
            )}
            <button
              type="button"
              onClick={() => idDocFileRef.current?.click()}
              className="w-full py-2.5 px-4 rounded-2xl bg-gray-50 hover:bg-gray-100 border-2 border-dashed border-gray-300 text-xs font-bold text-primary flex items-center justify-center gap-2"
            >
              <Upload className="w-4 h-4" />
              <span>{idDocPhotoInput ? 'ID ફોટો બદલો' : 'ID કાર્ડનો ફોટો અપલોડ કરો'}</span>
            </button>
          </div>
        </div>
      </Dialog>

      {/* ── MODAL 5: RATE CONTRACTOR ───────────────────────────────────────── */}
      <Dialog
        isOpen={Boolean(ratingJob)}
        onClose={() => setRatingJob(null)}
        title="કોન્ટ્રાક્ટરને રેટિંગ આપો (Rate Contractor)"
        confirmText="રેટિંગ સાચવો"
        cancelText="રદ કરો"
        onConfirm={() => {
          if (!ratingJob) return;
          ratePoster(ratingJob.posterId, ratingJob.id, ratingStars, ratingComment);
          showToast('✓ રેટિંગ સાચવીને સિંક કરવામાં આવ્યું!', 'success');
          setRatingJob(null);
        }}
      >
        {ratingJob && (
          <div className="space-y-3">
            <div className="p-3 rounded-2xl bg-gray-50 border border-gray-200">
              <p className="text-xs font-bold text-secondary">{ratingJob.company}</p>
              <p className="text-sm font-extrabold text-primary">{ratingJob.title}</p>
            </div>
            <div>
              <label className="block text-xs font-bold text-secondary uppercase mb-1.5">
                સ્ટાર રેટિંગ (Stars)
              </label>
              <div className="flex items-center gap-2">
                {[1, 2, 3, 4, 5].map((star) => (
                  <button
                    key={star}
                    type="button"
                    onClick={() => setRatingStars(star)}
                    className={`p-2 rounded-xl border ${
                      ratingStars >= star
                        ? 'bg-amber-100 border-amber-400 text-amber-600'
                        : 'bg-gray-50 border-gray-200 text-gray-400'
                    }`}
                  >
                    <Star className={`w-6 h-6 ${ratingStars >= star ? 'fill-amber-500' : ''}`} />
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label className="block text-xs font-bold text-secondary uppercase mb-1">
                ટિપ્પણી (Optional Comment)
              </label>
              <textarea
                rows={2}
                value={ratingComment}
                onChange={(e) => setRatingComment(e.target.value)}
                placeholder="સમયસર પગાર અને સારો વ્યવહાર..."
                className="w-full px-3 py-2 rounded-xl bg-gray-50 border border-gray-200 text-xs font-semibold text-primary outline-none"
              />
            </div>
          </div>
        )}
      </Dialog>
    </div>
  );
};
