import React, { useState, useRef, useMemo, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Building2, Mail, Phone, MapPin, ShieldCheck, LogOut, Edit3, Check,
  Briefcase, Users, IndianRupee, CheckCircle2, Camera, Star, History,
  Calendar, Upload, Award
} from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { Button } from '../../components/ui/Button';
import { Dialog } from '../../components/ui/Dialog';
import { ReferralProfileSection } from '../../components/ui/ReferralProfileSection';
import { Avatar } from '../../components/ui/Avatar';
import {
  ExperienceLevel,
  GenderOption,
  IdDocumentType,
  SkillCategory,
} from '../../types';
import { SKILLS_CATALOG, GUJARAT_CITIES } from '../../data/skillsCatalog';
import { compressImageFile } from '../../utils/imageCompress';

interface PosterProfileScreenProps {
  onOpenRoleModal: () => void;
}

const CATEGORY_OPTIONS: { id: SkillCategory; label: string }[] = [
  { id: 'construction', label: 'બાંધકામ (Construction)' },
  { id: 'general_labour', label: 'સામાન્ય મજૂરી (General Labour)' },
  { id: 'household', label: 'ઘરકામ સેવા (Household)' },
  { id: 'loading', label: 'લોડિંગ / અનલોડિંગ (Loading)' },
  { id: 'other', label: 'અન્ય કુશળ કામ (Other Skilled)' },
];

const EXPERIENCE_LEVELS: { id: ExperienceLevel; label: string }[] = [
  { id: '0-1', label: '0–1 વર્ષ' },
  { id: '1-3', label: '1–3 વર્ષ' },
  { id: '3-5', label: '3–5 વર્ષ' },
  { id: '5+', label: '5+ વર્ષ (અનુભવી)' },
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

export const PosterProfileScreen: React.FC<PosterProfileScreenProps> = ({ onOpenRoleModal }) => {
  const { t } = useTranslation();
  const { posterProfile, phone, jobs, setPosterTab, updatePosterProfile, logout, showToast } = useAppStore();

  const myPostedJobs = useMemo(() => {
    const owned = jobs.filter(
      (j) =>
        j.posterId === posterProfile.id ||
        (posterProfile.phone && j.posterPhone && j.posterPhone.replace(/\D/g, '') === posterProfile.phone.replace(/\D/g, ''))
    );
    return owned.length > 0 ? owned : jobs;
  }, [jobs, posterProfile.id, posterProfile.phone]);

  const liveJobsCount = myPostedJobs.filter(
    (j) => j.status === 'upcoming' || j.status === 'assigned' || j.status === 'accepted'
  ).length;
  const completedJobsCount = myPostedJobs.filter((j) => j.status === 'completed').length;
  const totalAssignedWorkers = myPostedJobs.reduce(
    (sum, j) => sum + (j.workersAssignedCount || j.assignedWorkers?.length || 0),
    0
  );
  const totalSpent = myPostedJobs
    .filter((j) => j.paymentStatus === 'paid')
    .reduce((sum, j) => sum + (j.totalJobCost || 0), 0);

  const [isEditing, setIsEditing] = useState(false);
  const [name, setName] = useState(posterProfile.name || '');
  const [companyName, setCompanyName] = useState(posterProfile.companyName || '');
  const [gender, setGender] = useState<GenderOption>(posterProfile.gender || 'male');
  const [age, setAge] = useState<string>(posterProfile.age ? String(posterProfile.age) : '');
  const [primaryCategory, setPrimaryCategory] = useState<SkillCategory>(
    posterProfile.primaryCategory || 'construction'
  );
  const [selectedSkills, setSelectedSkills] = useState<string[]>(posterProfile.skills || []);
  const [experience, setExperience] = useState<ExperienceLevel>(posterProfile.experience || '1-3');
  const [bio, setBio] = useState(posterProfile.bio || '');
  const [email, setEmail] = useState(posterProfile.email || '');
  const [city, setCity] = useState(posterProfile.city || GUJARAT_CITIES[0]);
  const [photoUrl, setPhotoUrl] = useState(posterProfile.photoUrl || '');
  const [idDocType, setIdDocType] = useState<IdDocumentType>(posterProfile.idDocumentType || 'aadhaar');
  const [aadhaarNumber, setAadhaarNumber] = useState(posterProfile.aadhaarNumber || '');
  const [gstOrPanNumber, setGstOrPanNumber] = useState(posterProfile.gstOrPanNumber || '');
  const [idDocPhotoUrl, setIdDocPhotoUrl] = useState(posterProfile.idDocumentPhotoUrl || '');

  const [logoutOpen, setLogoutOpen] = useState(false);
  const photoInputRef = useRef<HTMLInputElement>(null);
  const idDocInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isEditing) {
      setName(posterProfile.name || '');
      setCompanyName(posterProfile.companyName || '');
      setGender(posterProfile.gender || 'male');
      setAge(posterProfile.age ? String(posterProfile.age) : '');
      setPrimaryCategory(posterProfile.primaryCategory || 'construction');
      setSelectedSkills(posterProfile.skills || []);
      setExperience(posterProfile.experience || '1-3');
      setBio(posterProfile.bio || '');
      setEmail(posterProfile.email || '');
      setCity(posterProfile.city || GUJARAT_CITIES[0]);
      setPhotoUrl(posterProfile.photoUrl || '');
      setIdDocType(posterProfile.idDocumentType || 'aadhaar');
      setAadhaarNumber(posterProfile.aadhaarNumber || '');
      setGstOrPanNumber(posterProfile.gstOrPanNumber || '');
      setIdDocPhotoUrl(posterProfile.idDocumentPhotoUrl || '');
    }
  }, [posterProfile, isEditing]);

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageFile(file, 360, 0.65);
      setPhotoUrl(compressed);
      showToast('✓ પ્રોફાઇલ ફોટો તૈયાર છે (Save દબાવો)', 'info');
    } catch {
      showToast('ફોટો લોડ કરવામાં ભૂલ થઈ', 'error');
    }
  };

  const handleIdDocUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageFile(file, 480, 0.65);
      setIdDocPhotoUrl(compressed);
      showToast('✓ ID ડોક્યુમેન્ટ ફોટો જોડાયો!', 'success');
    } catch {
      showToast('ID ફોટો લોડ કરવામાં ભૂલ થઈ', 'error');
    }
  };

  const handleSave = () => {
    if (name.trim().length < 2 || companyName.trim().length < 2) {
      showToast('કૃપા કરીને તમારું નામ અને કંપનીનું નામ દાખલ કરો', 'error');
      return;
    }
    const parsedAge = age.trim() ? parseInt(age.trim(), 10) : undefined;
    if (parsedAge !== undefined && (Number.isNaN(parsedAge) || parsedAge < 18 || parsedAge > 85)) {
      showToast('કૃપા કરીને માન્ય ઉંમર (18–85) દાખલ કરો', 'error');
      return;
    }
    const cleanId =
      idDocType === 'aadhaar'
        ? aadhaarNumber.replace(/\D/g, '')
        : aadhaarNumber.replace(/\s+/g, '').trim().toUpperCase();

    updatePosterProfile({
      name: name.trim(),
      companyName: companyName.trim(),
      gender,
      age: parsedAge,
      primaryCategory,
      skills: selectedSkills,
      experience,
      bio: bio.trim() || undefined,
      email: email.trim(),
      city: city.trim() || GUJARAT_CITIES[0],
      photoUrl,
      idDocumentType: idDocType,
      aadhaarNumber: cleanId || undefined,
      gstOrPanNumber: gstOrPanNumber.trim().toUpperCase() || undefined,
      idDocumentPhotoUrl: idDocPhotoUrl || undefined,
      idVerificationStatus:
        cleanId.length >= 6
          ? posterProfile.verified
            ? 'verified'
            : 'pending'
          : posterProfile.idVerificationStatus,
    });
    setIsEditing(false);
    showToast('✓ કોન્ટ્રાક્ટર પ્રોફાઇલ સેવ અને સિંક થઈ ગઈ!', 'success');
  };

  return (
    <div className="space-y-5 pb-20 font-body max-w-xl mx-auto">
      <div>
        <h2 className="text-2xl font-extrabold text-primary font-heading tracking-tight">
          કંપની પ્રોફાઇલ (Poster Profile)
        </h2>
        <p className="text-xs sm:text-sm text-secondary font-medium">
          તમારી વ્યાવસાયિક વિગતો અને સેટિંગ્સ
        </p>
      </div>

      {/* Main Profile Card */}
      <div className="bg-card rounded-4xl p-6 border border-gray-100 shadow-soft space-y-4 relative overflow-hidden">
        <div className="absolute top-0 left-0 right-0 h-2 bg-accent" />
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="relative shrink-0">
              <Avatar
                src={photoUrl || posterProfile.photoUrl || ''}
                name={posterProfile.name || posterProfile.companyName || 'Contractor'}
                size="lg"
                verified={posterProfile.verified}
              />
              {isEditing && (
                <>
                  <input
                    ref={photoInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={handlePhotoUpload}
                  />
                  <button
                    type="button"
                    onClick={() => photoInputRef.current?.click()}
                    className="absolute -bottom-1 -right-1 w-7 h-7 rounded-full bg-primary text-accent border-2 border-white flex items-center justify-center shadow"
                  >
                    <Camera className="w-3.5 h-3.5" />
                  </button>
                </>
              )}
            </div>
            <div className="min-w-0">
              <h3 className="text-xl font-extrabold text-primary truncate">
                {posterProfile.companyName || 'મારી કંપની'}
              </h3>
              <span className="text-xs font-bold text-secondary block truncate">
                સંપર્ક વ્યક્તિ: {posterProfile.name || 'Contractor'}
              </span>
              <div className="flex flex-wrap items-center gap-1.5 mt-1">
                <span
                  className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black border ${
                    posterProfile.verified
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                      : 'bg-amber-50 text-amber-800 border-amber-200'
                  }`}
                >
                  <CheckCircle2 className="w-3 h-3" />
                  <span>
                    {posterProfile.verified ? '✓ Verified Contractor' : 'Pending Verification'} • ID: {posterProfile.id}
                  </span>
                </span>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black bg-amber-50 text-amber-900 border border-amber-200">
                  <Star className="w-3 h-3 fill-amber-500 text-amber-500" />
                  {(posterProfile.rating || 4.8).toFixed(1)}
                  {(posterProfile.ratingCount || posterProfile.ratingsReceived?.length)
                    ? ` (${posterProfile.ratingCount || posterProfile.ratingsReceived?.length})`
                    : ''}
                </span>
              </div>
            </div>
          </div>

          <button
            onClick={() => setIsEditing(!isEditing)}
            className="p-2.5 rounded-2xl bg-gray-100 hover:bg-gray-200 text-primary transition-colors text-xs font-bold flex items-center gap-1 shrink-0"
          >
            <Edit3 className="w-4 h-4" />
            <span>{isEditing ? 'રદ કરો' : 'સુધારો'}</span>
          </button>
        </div>

        {/* Metadata Badges (Gender, Age, Category, Experience) */}
        {!isEditing && (
          <div className="flex flex-wrap gap-1.5 text-[11px] font-bold">
            <span className="px-2.5 py-1 rounded-full bg-gray-100 text-primary border border-gray-200">
              {posterProfile.gender ? GENDER_LABELS[posterProfile.gender] : 'જાતિ ઉમેરો'}
            </span>
            <span className="px-2.5 py-1 rounded-full bg-gray-100 text-primary border border-gray-200">
              {posterProfile.age ? `ઉંમર: ${posterProfile.age} વર્ષ` : 'ઉંમર ઉમેરો'}
            </span>
            <span className="px-2.5 py-1 rounded-full bg-blue-50 text-blue-900 border border-blue-200">
              {CATEGORY_OPTIONS.find((c) => c.id === (posterProfile.primaryCategory || 'construction'))?.label}
            </span>
            <span className="px-2.5 py-1 rounded-full bg-amber-50 text-amber-900 border border-amber-200">
              અનુભવ: {posterProfile.experience || '1-3'} વર્ષ
            </span>
          </div>
        )}

        {/* Poster Role Badge with change button */}
        <div className="p-3.5 bg-yellow-50 rounded-2xl border border-accent/60 flex items-center justify-between">
          <div>
            <span className="text-[10px] font-black uppercase text-amber-900 block">
              પ્રોફાઇલ પ્રકાર (Poster Type)
            </span>
            <span className="text-xs font-bold text-primary capitalize">
              {posterProfile.posterType === 'staffing_agency' 
                ? 'સ્ટાફિંગ એજન્સી (Staffing Agency)' 
                : posterProfile.posterType === 'individual' 
                ? 'વ્યક્તિગત ક્લાયન્ટ (Individual)' 
                : 'બિઝનેસ / બિલ્ડર (Business)'}
            </span>
          </div>

          <button
            onClick={onOpenRoleModal}
            className="text-xs font-extrabold text-primary underline hover:text-accent-dark"
          >
            બદલો
          </button>
        </div>

        {/* Contact info list or Edit fields */}
        {isEditing ? (
          <div className="space-y-3 pt-2">
            <div>
              <label className="block text-xs font-bold text-secondary uppercase mb-1">કંપનીનું નામ *</label>
              <input
                type="text"
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
                className="w-full px-4 py-2.5 rounded-2xl bg-gray-50 border text-sm font-bold"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-secondary uppercase mb-1">સંપર્ક વ્યક્તિનું નામ *</label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-4 py-2.5 rounded-2xl bg-gray-50 border text-sm font-bold"
              />
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-bold text-secondary uppercase mb-1">જાતિ (Gender)</label>
                <select
                  value={gender}
                  onChange={(e) => setGender(e.target.value as GenderOption)}
                  className="w-full px-3 py-2.5 rounded-2xl bg-gray-50 border text-xs font-bold text-primary"
                >
                  {GENDER_OPTIONS.map((g) => (
                    <option key={g.id} value={g.id}>{g.label}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-secondary uppercase mb-1">ઉંમર (Age - વર્ષ)</label>
                <input
                  type="number"
                  min={18}
                  max={85}
                  value={age}
                  onChange={(e) => setAge(e.target.value)}
                  placeholder="દા.ત. 40"
                  className="w-full px-3 py-2.5 rounded-2xl bg-gray-50 border text-sm font-bold"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-bold text-secondary uppercase mb-1">મુખ્ય કેટેગરી (Category)</label>
                <select
                  value={primaryCategory}
                  onChange={(e) => setPrimaryCategory(e.target.value as SkillCategory)}
                  className="w-full px-3 py-2.5 rounded-2xl bg-gray-50 border text-xs font-bold text-primary"
                >
                  {CATEGORY_OPTIONS.map((c) => (
                    <option key={c.id} value={c.id}>{c.label}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-secondary uppercase mb-1">અનુભવ (Experience)</label>
                <select
                  value={experience}
                  onChange={(e) => setExperience(e.target.value as ExperienceLevel)}
                  className="w-full px-3 py-2.5 rounded-2xl bg-gray-50 border text-xs font-bold text-primary"
                >
                  {EXPERIENCE_LEVELS.map((exp) => (
                    <option key={exp.id} value={exp.id}>{exp.label}</option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-secondary uppercase mb-1.5">
                તમારા કામની કુશળતા / વિભાગો ({selectedSkills.length})
              </label>
              <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto p-2 bg-gray-50 rounded-2xl border">
                {SKILLS_CATALOG.map((sk) => {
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
                      className={`px-2.5 py-1 rounded-xl text-[11px] font-bold border ${
                        active ? 'bg-primary text-white border-primary' : 'bg-white text-gray-700 border-gray-200'
                      }`}
                    >
                      {sk.icon} {t(sk.titleKey)}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-secondary uppercase mb-1">કંપની વિશે ટૂંકી નોંધ (Bio)</label>
              <input
                type="text"
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                placeholder="દા.ત. અમદાવાદમાં ૧૦ વર્ષથી બાંધકામ કોન્ટ્રાક્ટર"
                className="w-full px-4 py-2.5 rounded-2xl bg-gray-50 border text-xs font-bold"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-secondary uppercase mb-1">ઈમેઇલ</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-4 py-2.5 rounded-2xl bg-gray-50 border text-sm font-bold"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-secondary uppercase mb-1">શહેર (City)</label>
              <select
                value={GUJARAT_CITIES.includes(city) ? city : '__custom__'}
                onChange={(e) => {
                  if (e.target.value !== '__custom__') setCity(e.target.value);
                }}
                className="w-full mb-1.5 px-3 py-2.5 rounded-2xl bg-gray-50 border text-xs font-bold text-primary"
              >
                {GUJARAT_CITIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
                {!GUJARAT_CITIES.includes(city) && <option value="__custom__">{city}</option>}
              </select>
              <input
                type="text"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="w-full px-4 py-2 rounded-2xl bg-gray-50 border text-xs font-bold"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-bold text-secondary uppercase mb-1">ID પ્રકાર</label>
                <select
                  value={idDocType}
                  onChange={(e) => setIdDocType(e.target.value as IdDocumentType)}
                  className="w-full px-3 py-2.5 rounded-2xl bg-gray-50 border text-xs font-bold text-primary"
                >
                  <option value="aadhaar">Aadhaar</option>
                  <option value="pan">PAN Card</option>
                  <option value="voter_id">Voter ID</option>
                  <option value="driving_license">Driving License</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-secondary uppercase mb-1">ID નંબર</label>
                <input
                  type="text"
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
                  className="w-full px-3 py-2.5 rounded-2xl bg-gray-50 border text-xs font-bold tracking-wider"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-secondary uppercase mb-1">GST / PAN નંબર (Optional)</label>
              <input
                type="text"
                value={gstOrPanNumber}
                onChange={(e) => setGstOrPanNumber(e.target.value.toUpperCase())}
                placeholder="દા.ત. 24ABCDE1234F1Z5"
                className="w-full px-4 py-2.5 rounded-2xl bg-gray-50 border text-xs font-bold uppercase"
              />
            </div>

            <div>
              <input
                ref={idDocInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={handleIdDocUpload}
              />
              {idDocPhotoUrl && (
                <img src={idDocPhotoUrl} alt="ID Proof" className="max-h-28 rounded-xl border mb-2 mx-auto" />
              )}
              <button
                type="button"
                onClick={() => idDocInputRef.current?.click()}
                className="w-full py-2 px-3 rounded-xl bg-gray-50 border border-dashed border-gray-300 text-xs font-bold text-primary flex items-center justify-center gap-1.5"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>{idDocPhotoUrl ? 'ID ફોટો બદલો ✓' : 'ID ડોક્યુમેન્ટ ફોટો અપલોડ કરો'}</span>
              </button>
            </div>

            <Button variant="primary" size="lg" onClick={handleSave} leftIcon={<Check className="w-4 h-4" />}>
              સાચવો (Save & Sync Changes)
            </Button>
          </div>
        ) : (
          <div className="space-y-2.5 pt-2 text-xs font-semibold text-gray-700">
            {posterProfile.bio && (
              <p className="p-2.5 bg-blue-50/60 rounded-xl text-primary font-medium">{posterProfile.bio}</p>
            )}
            <div className="flex items-center gap-2.5 p-2.5 bg-gray-50 rounded-xl">
              <Mail className="w-4 h-4 text-secondary" />
              <span>{posterProfile.email || 'ઈમેઇલ ઉમેરેલ નથી'}</span>
            </div>
            <div className="flex items-center gap-2.5 p-2.5 bg-gray-50 rounded-xl">
              <Phone className="w-4 h-4 text-secondary" />
              <span>+91 {posterProfile.phone || phone}</span>
            </div>
            <div className="flex items-center gap-2.5 p-2.5 bg-gray-50 rounded-xl">
              <MapPin className="w-4 h-4 text-lemonRed" />
              <span>{posterProfile.city || 'અમદાવાદ'}</span>
            </div>
            {posterProfile.skills && posterProfile.skills.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {posterProfile.skills.map((sid) => {
                  const sk = SKILLS_CATALOG.find((x) => x.id === sid);
                  return (
                    <span key={sid} className="px-2.5 py-1 rounded-xl bg-gray-100 border border-gray-200 text-[11px] font-bold text-primary">
                      {sk?.icon || '🛠️'} {sk ? t(sk.titleKey) : sid}
                    </span>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Contractor Dashboard & Live Jobs Metrics */}
      <div className="grid grid-cols-3 gap-2.5">
        <button
          type="button"
          onClick={() => setPosterTab('jobs')}
          className="bg-card rounded-3xl p-3.5 border border-gray-100 shadow-soft text-center hover:border-primary transition-all"
        >
          <div className="w-9 h-9 rounded-2xl bg-emerald-100 text-emerald-800 flex items-center justify-center mx-auto mb-1.5">
            <Briefcase className="w-4 h-4" />
          </div>
          <span className="text-[11px] font-bold text-secondary block">લાઇવ જોબ્સ</span>
          <span className="font-heading text-2xl text-emerald-700 block mt-0.5">{liveJobsCount}</span>
        </button>

        <div className="bg-card rounded-3xl p-3.5 border border-gray-100 shadow-soft text-center">
          <div className="w-9 h-9 rounded-2xl bg-amber-100 text-amber-900 flex items-center justify-center mx-auto mb-1.5">
            <Users className="w-4 h-4" />
          </div>
          <span className="text-[11px] font-bold text-secondary block">શ્રમિકો</span>
          <span className="font-heading text-2xl text-primary block mt-0.5">{totalAssignedWorkers}</span>
        </div>

        <div className="bg-card rounded-3xl p-3.5 border border-gray-100 shadow-soft text-center">
          <div className="w-9 h-9 rounded-2xl bg-yellow-100 text-amber-800 flex items-center justify-center mx-auto mb-1.5">
            <Award className="w-4 h-4" />
          </div>
          <span className="text-[11px] font-bold text-secondary block">પૂર્ણ કામ</span>
          <span className="font-heading text-2xl text-primary block mt-0.5">{completedJobsCount}</span>
        </div>
      </div>

      {/* My Work & Project Work History inside Contractor Profile */}
      <div className="bg-card rounded-3xl p-5 border border-gray-100 shadow-soft space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-primary" />
            <div>
              <h4 className="text-sm font-extrabold text-primary">
                મારા પ્રોજેક્ટ્સ અને કાર્ય ઇતિહાસ (My Work History)
              </h4>
              <p className="text-[11px] font-semibold text-secondary">
                કુલ કામ: {myPostedJobs.length} • લાઇવ: {liveJobsCount} • પૂર્ણ: {completedJobsCount}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setPosterTab('jobs')}
            className="text-xs font-bold text-primary bg-gray-100 hover:bg-gray-200 px-3 py-1.5 rounded-xl"
          >
            બધું જુઓ
          </button>
        </div>

        {myPostedJobs.length === 0 ? (
          <div className="p-4 rounded-2xl bg-gray-50 border border-dashed border-gray-200 text-center text-xs font-semibold text-gray-500">
            હજુ કોઈ જોબ પોસ્ટ કરેલ નથી.
          </div>
        ) : (
          <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
            {myPostedJobs.slice(0, 8).map((job) => (
              <div
                key={job.id}
                onClick={() => setPosterTab('jobs')}
                className="p-3 rounded-2xl bg-gray-50 border border-gray-200 cursor-pointer hover:border-primary/40 flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span
                      className={`text-[10px] font-black px-2 py-0.5 rounded-full ${
                        job.status === 'completed'
                          ? 'bg-emerald-100 text-emerald-800'
                          : job.status === 'cancelled'
                          ? 'bg-red-100 text-red-700'
                          : 'bg-blue-100 text-blue-900'
                      }`}
                    >
                      {job.status}
                    </span>
                    <span className="text-[10px] font-bold text-gray-500 flex items-center gap-0.5">
                      <Calendar className="w-3 h-3" /> {job.date}
                    </span>
                  </div>
                  <p className="text-xs font-extrabold text-primary truncate mt-1">{job.title}</p>
                  <p className="text-[11px] font-semibold text-secondary">
                    જરૂરી: {job.workersAssignedCount}/{job.workersRequired} શ્રમિકો • ₹{job.dailyWage}/દિવસ
                  </p>
                </div>
                <span className="text-[11px] font-black text-primary bg-white px-2.5 py-1 rounded-xl border border-gray-200 shrink-0">
                  {job.paymentStatus === 'paid' ? '✓ Paid' : job.paymentStatus}
                </span>
              </div>
            ))}
          </div>
        )}

        {posterProfile.ratingsReceived && posterProfile.ratingsReceived.length > 0 && (
          <div className="pt-3 border-t border-gray-100 space-y-2">
            <h5 className="text-xs font-extrabold text-primary flex items-center gap-1.5">
              <Star className="w-3.5 h-3.5 fill-amber-500 text-amber-500" />
              <span>શ્રમિકો દ્વારા મળેલ રેટિંગ ({posterProfile.ratingsReceived.length})</span>
            </h5>
            <div className="space-y-1.5 max-h-36 overflow-y-auto">
              {posterProfile.ratingsReceived.slice(0, 5).map((r) => (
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

      <div className="bg-card rounded-3xl p-4 border border-gray-100 shadow-soft flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-yellow-50 border border-accent/60 flex items-center justify-center">
            <IndianRupee className="w-6 h-6 text-primary" />
          </div>
          <div>
            <span className="text-xs font-bold text-secondary block">કુલ ખર્ચ (Total Spent)</span>
            <span className="font-heading text-2xl text-primary">₹{totalSpent.toLocaleString()}</span>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setPosterTab('overview')}
          className="text-xs font-bold text-primary bg-gray-100 hover:bg-gray-200 px-3 py-1.5 rounded-xl"
        >
          ડેશબોર્ડ જુઓ
        </button>
      </div>

      {/* Refer & Earn Section */}
      <ReferralProfileSection
        ownerName={posterProfile.name || posterProfile.companyName || 'Contractor'}
        ownerPhone={posterProfile.phone || phone}
        ownerRole="job_poster"
      />

      {/* Logout button */}
      <div className="pt-2">
        <Button
          variant="danger"
          size="lg"
          onClick={() => setLogoutOpen(true)}
          leftIcon={<LogOut className="w-5 h-5" />}
        >
          {t('settings.logout')}
        </Button>
      </div>

      {/* Logout Confirmation */}
      <Dialog
        isOpen={logoutOpen}
        onClose={() => setLogoutOpen(false)}
        title="લોગઆઉટ કરવું છે?"
        confirmText="હા, લોગઆઉટ"
        cancelText="રદ કરો"
        confirmVariant="danger"
        onConfirm={() => {
          setLogoutOpen(false);
          logout();
        }}
      >
        <p className="text-sm font-semibold text-gray-800">
          શું તમે ખરેખર જોબ પોસ્ટર ખાતામાંથી બહાર નીકળવા માંગો છો?
        </p>
      </Dialog>
    </div>
  );
};
