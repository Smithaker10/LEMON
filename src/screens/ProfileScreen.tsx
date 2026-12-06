import React, { useState, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { 
  User, Phone, MapPin, Award, CheckCircle2, Clock, 
  IndianRupee, Briefcase, Settings, Edit3, Users, Star, Sparkles, Camera, CalendarCheck, AlertOctagon, HardHat, Wrench, Check
} from 'lucide-react';
import { useAppStore } from '../store/useAppStore';
import { Avatar } from '../components/ui/Avatar';
import { SpeechButton } from '../components/ui/SpeechButton';
import { DisputeModal } from '../components/jobs/DisputeModal';
import { Button } from '../components/ui/Button';
import { compressImageUnderLimit } from '../utils/imageCompress';
import { uploadMediaToCloud } from '../utils/s3Upload';
import { SKILLS_CATALOG } from '../data/skillsCatalog';

const MAJUR_CATEGORY_KEYS = [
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
  { id: 'chantar', key: 'worker_categories.kaarigar_chantar', fallback: 'Chantar' },
  { id: 'plaster', key: 'worker_categories.kaarigar_plaster', fallback: 'Plaster' },
  { id: 'saliya', key: 'worker_categories.kaarigar_saliya', fallback: 'Saliya' },
  { id: 'senting', key: 'worker_categories.kaarigar_senting', fallback: 'Senting' },
  { id: 'bharai', key: 'worker_categories.kaarigar_bharai', fallback: 'Bharai' },
  { id: 'color', key: 'worker_categories.kaarigar_color', fallback: 'Colour kaam' },
  { id: 'OTHER_KARIGAR', key: 'worker_categories.kaarigar_other', fallback: 'Other (Karigar)' }
];

interface ProfileScreenProps {
  onOpenSettings: () => void;
}

export const ProfileScreen: React.FC<ProfileScreenProps> = ({ onOpenSettings }) => {
  const { t } = useTranslation();
  const { profile, phone, updateProfile, addCloudMediaItem, showToast } = useAppStore();
  const liveCameraRef = useRef<HTMLInputElement>(null);
  const [isEditingCategory, setIsEditingCategory] = useState(false);
  const [editWorkerType, setEditWorkerType] = useState<'majur' | 'kaarigar'>(profile.workerType || 'majur');
  const [editCatIds, setEditCatIds] = useState<string[]>([]);
  const [editCustomCat, setEditCustomCat] = useState('');
  const [disputeOpen, setDisputeOpen] = useState(false);

  const openCategoryEditor = () => {
    setEditWorkerType(profile.workerType || 'majur');
    setEditCatIds([]);
    setEditCustomCat('');
    setIsEditingCategory(true);
  };

  const toggleEditCat = (id: string) => {
    setEditCatIds((prev) => (prev.includes(id) ? prev.filter((c) => c !== id) : [...prev, id]));
  };

  const saveCategoryChanges = () => {
    if (editCatIds.length === 0) {
      showToast('કૃપા કરીને ઓછામાં ઓછી એક કેટેગરી પસંદ કરો', 'error');
      return;
    }
    const hasOther = editCatIds.includes('OTHER_MAJUR') || editCatIds.includes('OTHER_KARIGAR');
    if (hasOther && editCustomCat.trim().length < 2) {
      showToast('કૃપા કરીને અન્ય (Other) કામનું નામ લખો', 'error');
      return;
    }
    const list = editWorkerType === 'majur' ? MAJUR_CATEGORY_KEYS : KAARIGAR_CATEGORY_KEYS;
    const nextSkills = editCatIds.map((c) => {
      if (c === 'OTHER_MAJUR' || c === 'OTHER_KARIGAR') return editCustomCat.trim();
      const found = list.find((item) => item.id === c);
      return found ? t(found.key, found.fallback) : c;
    });
    updateProfile({ workerType: editWorkerType, skills: nextSkills });
    setIsEditingCategory(false);
    showToast('✓ કેટેગરી અને કામની વિગત અપડેટ થઈ ગઈ!', 'success');
  };

  const handleLiveSelfieChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const compressed = await compressImageUnderLimit(file, 480, 70000);
      updateProfile({ photoUrl: compressed });
      const uploadRes = await uploadMediaToCloud(compressed, 'worker_photos', {
        ownerId: profile.id,
        ownerName: profile.name || 'Worker',
        ownerPhone: profile.phone || phone
      });
      addCloudMediaItem(uploadRes.item);
      if (uploadRes.url) {
        updateProfile({ photoUrl: uploadRes.url });
      }
      showToast(
        uploadRes.cloudSaved
          ? '✓ પ્રોફાઇલ ફોટો ક્લાઉડ બકેટમાં સેવ થયો!'
          : t('profile.photo_updated', '✓ લાઇવ પ્રોફાઇલ ફોટો અપડેટ થયો!'),
        'success'
      );
    } catch {
      showToast('ફોટો અપડેટ કરવામાં ભૂલ થઈ', 'error');
    }
  };

  const getSkillObject = (id: string) => {
    return SKILLS_CATALOG.find((s) => s.id === id);
  };

  const profileSpeechSummary = `શ્રમિક પ્રોફાઇલ: ${profile.name}। ફોન: ${profile.phone}। શહેર: ${profile.city}। દૈનિક વેતન: ₹${profile.dailyWage}। હાજરી: ${profile.attendanceRate} ટકા। પૂરા થયેલ કામ: ${profile.completedJobsCount}।`;

  return (
    <div className="space-y-4 pb-24">
      {/* Top Bar with Settings Link */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-extrabold text-primary tracking-tight font-heading">
            {t('profile.title')}
          </h2>
          <p className="text-xs sm:text-sm font-semibold text-secondary">
            ડિજિટલ લેબર નાકા • ID: <span className="font-mono font-bold text-primary">{profile.id}</span>
          </p>
        </div>

        <button
          onClick={onOpenSettings}
          className="p-2.5 rounded-2xl bg-gray-100 hover:bg-gray-200 active:bg-gray-300 text-primary transition-colors flex items-center gap-1.5 font-bold text-xs shadow-2xs"
        >
          <Settings className="w-4 h-4" />
          <span>{t('settings.title')}</span>
        </button>
      </div>

      {/* Main Profile Card */}
      <div className="bg-card rounded-4xl p-6 border border-gray-100 shadow-soft text-center relative overflow-hidden">
        {/* Yellow Header accent */}
        <div className="absolute top-0 left-0 right-0 h-2 bg-accent" />

        <div className="flex flex-col items-center mb-3 gap-2">
          <Avatar
            src={profile.photoUrl}
            name={profile.name}
            size="xl"
            verified={true}
          />
          <input
            id="worker-profile-selfie-input"
            ref={liveCameraRef}
            type="file"
            accept="image/*"
            className="sr-only"
            onChange={handleLiveSelfieChange}
          />
          <label
            htmlFor="worker-profile-selfie-input"
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-gray-100 hover:bg-gray-200 text-xs font-bold text-primary transition-colors cursor-pointer"
          >
            <Camera className="w-3.5 h-3.5" />
            <span>{t('profile.change_live_selfie', 'લાઇવ સેલ્ફી બદલો (Change Photo)')}</span>
          </label>
        </div>

        <h3 className="text-2xl font-extrabold text-primary tracking-tight">
          {profile.name}
        </h3>

        <div className="flex items-center justify-center gap-1.5 text-secondary text-sm font-semibold mt-1">
          <Phone className="w-3.5 h-3.5 text-primary" />
          <span>+91 {profile.phone}</span>
          <span className="text-gray-300">•</span>
          <MapPin className="w-3.5 h-3.5 text-lemonRed" />
          <span>{profile.city}</span>
        </div>

        {/* Verification badge + Worker Type */}
        <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
          <div className="inline-flex items-center gap-1.5 bg-emerald-50 text-emerald-800 border border-emerald-200 px-3.5 py-1 rounded-full text-xs font-black">
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            <span>{t('profile.verified_worker')} (Digital Labour Naka ID: {profile.id})</span>
          </div>
          {profile.workerType && (
            <span className="inline-flex items-center gap-1 bg-amber-50 text-amber-900 border border-amber-300 px-3 py-1 rounded-full text-xs font-black">
              {profile.workerType === 'majur' ? 'મજૂર (Majur)' : 'કારીગર (Kaarigar)'}
            </span>
          )}
        </div>

        <div className="mt-3 flex justify-center">
          <SpeechButton textToSpeak={profileSpeechSummary} size="sm" />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="bg-card rounded-3xl p-4 border border-gray-100 shadow-soft text-center">
          <div className="w-10 h-10 rounded-2xl bg-emerald-100 text-emerald-800 flex items-center justify-center mx-auto mb-2">
            <CheckCircle2 className="w-5 h-5" />
          </div>
          <span className="text-xs font-bold text-secondary block">
            {t('profile.attendance')}
          </span>
          <span className="font-heading text-3xl text-emerald-700 block mt-0.5">
            {profile.attendanceRate}%
          </span>
          <span className="text-[11px] font-semibold text-gray-500">
            સમયસર હાજરી
          </span>
        </div>

        <div className="bg-card rounded-3xl p-4 border border-gray-100 shadow-soft text-center">
          <div className="w-10 h-10 rounded-2xl bg-amber-100 text-amber-900 flex items-center justify-center mx-auto mb-2">
            <Award className="w-5 h-5" />
          </div>
          <span className="text-xs font-bold text-secondary block">
            {t('profile.completed_jobs')}
          </span>
          <span className="font-heading text-3xl text-primary block mt-0.5">
            {profile.completedJobsCount}
          </span>
          <span className="text-[11px] font-semibold text-gray-500">
            સફળ કામો
          </span>
        </div>
      </div>

      {/* Daily Wage Card */}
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
        <span className="text-xs font-bold text-emerald-700 bg-emerald-50 px-3 py-1 rounded-full border border-emerald-200">
          ફિક્સ દૈનિક દર
        </span>
      </div>

      {/* Work Team Details (if group) */}
      {(profile.workUnitType !== 'individual') && (
        <div className="bg-amber-50/70 rounded-3xl p-4 border border-accent/60 shadow-soft space-y-2">
          <div className="flex items-center gap-2">
            <Users className="w-5 h-5 text-primary" />
            <h4 className="text-sm font-extrabold text-primary">
              {(profile.unitName || 'My Team') || 'શ્રમિક ટીમ'}
            </h4>
          </div>
          <div className="grid grid-cols-2 gap-2 text-xs font-semibold text-gray-800">
            <div>
              <span className="text-secondary">{t('profile.team_member_count')} </span>
              <span className="font-bold">{(profile.members.length + 1)} સભ્યો</span>
            </div>
            <div>
              <span className="text-secondary">{t('profile.team_total_wage')} </span>
              <span className="font-bold">₹{(profile.dailyWage + profile.members.reduce((acc, m) => acc + m.wage, 0))}</span>
            </div>
          </div>
        </div>
      )}

      {/* Skills & Category Section (Editable Majur / Kaarigar + Sub-categories) */}
      <div className="bg-card rounded-3xl p-5 border border-gray-100 shadow-soft space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Briefcase className="w-4 h-4 text-primary" />
            <h4 className="text-sm font-extrabold text-primary">
              {t('profile.skills')} ({profile.workerType === 'kaarigar' ? 'કારીગર / Kaarigar' : 'મજૂર / Majur'})
            </h4>
          </div>
          <button
            type="button"
            onClick={() => (isEditingCategory ? setIsEditingCategory(false) : openCategoryEditor())}
            className="text-xs font-extrabold text-primary bg-accent/40 hover:bg-accent/60 px-3 py-1 rounded-xl flex items-center gap-1"
          >
            <Edit3 className="w-3.5 h-3.5" />
            <span>{isEditingCategory ? 'રદ કરો' : 'કેટેગરી બદલો'}</span>
          </button>
        </div>

        {isEditingCategory ? (
          <div className="space-y-3 pt-1">
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => { setEditWorkerType('majur'); setEditCatIds([]); }}
                className={`p-3 rounded-2xl border-2 flex items-center justify-center gap-2 text-xs font-black ${
                  editWorkerType === 'majur' ? 'border-primary bg-primary text-accent' : 'border-gray-200 bg-gray-50 text-gray-700'
                }`}
              >
                <HardHat className="w-4 h-4" />
                <span>મજૂર (Majur)</span>
              </button>
              <button
                type="button"
                onClick={() => { setEditWorkerType('kaarigar'); setEditCatIds([]); }}
                className={`p-3 rounded-2xl border-2 flex items-center justify-center gap-2 text-xs font-black ${
                  editWorkerType === 'kaarigar' ? 'border-primary bg-primary text-accent' : 'border-gray-200 bg-gray-50 text-gray-700'
                }`}
              >
                <Wrench className="w-4 h-4" />
                <span>કારીગર (Kaarigar)</span>
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {(editWorkerType === 'majur' ? MAJUR_CATEGORY_KEYS : KAARIGAR_CATEGORY_KEYS).map((cat) => {
                const selected = editCatIds.includes(cat.id);
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => toggleEditCat(cat.id)}
                    className={`p-2.5 rounded-xl border text-xs font-bold flex items-center justify-between ${
                      selected ? 'border-primary bg-primary text-white' : 'border-gray-200 bg-gray-50 text-gray-700'
                    }`}
                  >
                    <span>{t(cat.key, cat.fallback)}</span>
                    {selected && <Check className="w-3.5 h-3.5 text-accent" />}
                  </button>
                );
              })}
            </div>

            {(editCatIds.includes('OTHER_MAJUR') || editCatIds.includes('OTHER_KARIGAR')) && (
              <input
                type="text"
                value={editCustomCat}
                onChange={(e) => setEditCustomCat(e.target.value)}
                placeholder="અન્ય કામનું નામ લખો..."
                className="w-full px-3 py-2.5 rounded-xl bg-gray-50 border border-gray-300 text-xs font-bold text-primary outline-none"
              />
            )}

            <Button variant="primary" size="md" className="w-full" onClick={saveCategoryChanges}>
              કેટેગરી સેવ કરો (Save Category)
            </Button>
          </div>
        ) : (
          <div className="flex flex-wrap gap-2">
            {profile.skills.map((skillId) => {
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
            })}
          </div>
        )}
      </div>

      {/* Raise Dispute Section */}
      <div className="bg-red-50/70 rounded-3xl p-4 border border-red-200 shadow-soft flex items-center justify-between gap-3">
        <div>
          <h4 className="text-sm font-extrabold text-red-900">
            કોઈ સમસ્યા કે ફરિયાદ છે? (Raise Dispute)
          </h4>
          <p className="text-[11px] text-red-700 font-medium">
            પેમેન્ટ અથવા કામ અંગે ફરિયાદ નોંધાવો — એડમિન તમને સીધો ફોન કરશે.
          </p>
        </div>
        <Button
          variant="danger"
          size="md"
          fullWidth={false}
          onClick={() => setDisputeOpen(true)}
          leftIcon={<AlertOctagon className="w-4 h-4" />}
          className="shrink-0 whitespace-nowrap"
        >
          ફરિયાદ કરો
        </Button>
      </div>

      <DisputeModal
        job={null}
        isOpen={disputeOpen}
        onClose={() => setDisputeOpen(false)}
      />

      {/* Experience & Availability Details */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="bg-card rounded-3xl p-4 border border-gray-100 shadow-soft">
          <span className="text-xs font-bold text-secondary block mb-1">
            {t('profile.experience')}
          </span>
          <span className="text-base font-extrabold text-primary">
            {t(`experience.${profile.experience.replace('-', '_').replace('+', '_plus')}`)}
          </span>
        </div>

        <div className="bg-card rounded-3xl p-4 border border-gray-100 shadow-soft">
          <span className="text-xs font-bold text-secondary block mb-1">
            {t('profile.availability')}
          </span>
          <div className="flex flex-wrap gap-1 mt-1">
            {profile.availability && profile.availability.length > 0 ? (
              profile.availability.map((slot) => (
                <span
                  key={slot}
                  className="text-[11px] font-bold bg-gray-100 px-2 py-0.5 rounded-md text-gray-700"
                >
                  {t(`availability.${slot}`)}
                </span>
              ))
            ) : (
              <span className="text-xs font-semibold text-gray-500">
                કોઈ સમય પસંદ કરેલ નથી (Flexible)
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
