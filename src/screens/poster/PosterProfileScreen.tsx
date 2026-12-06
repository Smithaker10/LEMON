import React, { useState, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Building2, Mail, Phone, MapPin, ShieldCheck, LogOut, Edit3, Check, Briefcase, Users, IndianRupee, CheckCircle2, Camera } from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { Button } from '../../components/ui/Button';
import { Dialog } from '../../components/ui/Dialog';
import { Avatar } from '../../components/ui/Avatar';
import { compressImageUnderLimit } from '../../utils/imageCompress';
import { uploadMediaToCloud } from '../../utils/s3Upload';
import { isJobOwnedByPoster } from '../../utils/jobMatching';

interface PosterProfileScreenProps {
  onOpenRoleModal: () => void;
}

export const PosterProfileScreen: React.FC<PosterProfileScreenProps> = ({ onOpenRoleModal }) => {
  const { t } = useTranslation();
  const { posterProfile, phone, jobs, setPosterTab, updatePosterProfile, addCloudMediaItem, logout, showToast } = useAppStore();

  const myJobs = jobs.filter((j) => isJobOwnedByPoster(j, posterProfile, phone));
  const liveJobsCount = myJobs.filter(j => j.status === 'upcoming' || j.status === 'assigned' || j.status === 'accepted').length;
  const totalAssignedWorkers = myJobs.reduce((sum, j) => sum + (j.workersAssignedCount || j.assignedWorkers?.length || 0), 0);
  const totalSpent = myJobs.filter(j => j.paymentStatus === 'paid').reduce((sum, j) => sum + (j.totalJobCost || 0), 0);

  const [isEditing, setIsEditing] = useState(false);
  const [name, setName] = useState(posterProfile.name);
  const [companyName, setCompanyName] = useState(posterProfile.companyName);
  const [email, setEmail] = useState(posterProfile.email);
  const [city, setCity] = useState(posterProfile.city);

  const [logoutOpen, setLogoutOpen] = useState(false);
  const liveCameraRef = useRef<HTMLInputElement>(null);

  const handleLiveSelfieChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const compressed = await compressImageUnderLimit(file, 480, 70000);
      updatePosterProfile({ photoUrl: compressed });
      const uploadRes = await uploadMediaToCloud(compressed, 'poster_photos', {
        ownerId: posterProfile.id,
        ownerName: posterProfile.name || posterProfile.companyName || 'Contractor',
        ownerPhone: posterProfile.phone || phone
      });
      addCloudMediaItem(uploadRes.item);
      if (uploadRes.url) {
        updatePosterProfile({ photoUrl: uploadRes.url });
      }
      showToast(
        uploadRes.cloudSaved
          ? '✓ કોન્ટ્રાક્ટર ફોટો ક્લાઉડ બકેટમાં સેવ થયો!'
          : t('profile.photo_updated', '✓ લાઇવ પ્રોફાઇલ ફોટો અપડેટ થયો!'),
        'success'
      );
    } catch {
      showToast('ફોટો અપડેટ કરવામાં ભૂલ થઈ', 'error');
    }
  };

  const handleSave = () => {
    updatePosterProfile({ name, companyName, email, city });
    setIsEditing(false);
    showToast('પ્રોફાઇલ સાચવવામાં આવી!', 'success');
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
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3.5">
            <div className="flex flex-col items-center gap-1">
              <Avatar
                src={posterProfile.photoUrl || ''}
                name={posterProfile.name || posterProfile.companyName || 'Contractor'}
                size="lg"
                verified={true}
              />
              <input
                id="poster-profile-selfie-input"
                ref={liveCameraRef}
                type="file"
                accept="image/*"
                className="sr-only"
                onChange={handleLiveSelfieChange}
              />
              <label
                htmlFor="poster-profile-selfie-input"
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-gray-100 hover:bg-gray-200 text-[10px] font-bold text-primary cursor-pointer"
              >
                <Camera className="w-3 h-3" />
                <span>{t('profile.change_live_selfie', 'સેલ્ફી બદલો')}</span>
              </label>
            </div>
            <div>
              <h3 className="text-xl font-extrabold text-primary">
                {posterProfile.companyName || 'મારી કંપની'}
              </h3>
              <span className="text-xs font-bold text-secondary block">
                સંપર્ક વ્યક્તિ: {posterProfile.name || 'Contractor'}
              </span>
              <span className="inline-flex items-center gap-1 mt-1 bg-emerald-50 text-emerald-800 border border-emerald-200 px-2.5 py-0.5 rounded-full text-[10px] font-black">
                <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                <span>ID: {posterProfile.id}</span>
              </span>
            </div>
          </div>

          <button
            onClick={() => setIsEditing(!isEditing)}
            className="p-2.5 rounded-2xl bg-gray-100 hover:bg-gray-200 text-primary transition-colors text-xs font-bold flex items-center gap-1"
          >
            <Edit3 className="w-4 h-4" />
            <span>{isEditing ? 'રદ કરો' : 'સુધારો'}</span>
          </button>
        </div>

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
              <label className="block text-xs font-bold text-secondary uppercase mb-1">કંપનીનું નામ</label>
              <input
                type="text"
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
                className="w-full px-4 py-2.5 rounded-2xl bg-gray-50 border text-sm font-bold"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-secondary uppercase mb-1">સંપર્ક વ્યક્તિ</label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-4 py-2.5 rounded-2xl bg-gray-50 border text-sm font-bold"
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
            <Button variant="primary" size="lg" onClick={handleSave}>
              સાચવો (Save Changes)
            </Button>
          </div>
        ) : (
          <div className="space-y-2.5 pt-2 text-xs font-semibold text-gray-700">
            {posterProfile.email && (
              <div className="flex items-center gap-2.5 p-2.5 bg-gray-50 rounded-xl">
                <Mail className="w-4 h-4 text-secondary" />
                <span>{posterProfile.email}</span>
              </div>
            )}
            <div className="flex items-center gap-2.5 p-2.5 bg-gray-50 rounded-xl">
              <Phone className="w-4 h-4 text-secondary" />
              <span>+91 {posterProfile.phone || phone}</span>
            </div>
            <div className="flex items-center gap-2.5 p-2.5 bg-gray-50 rounded-xl">
              <MapPin className="w-4 h-4 text-lemonRed" />
              <span>{posterProfile.city || 'અમદાવાદ'}</span>
            </div>
          </div>
        )}
      </div>

      {/* Contractor Dashboard & Live Jobs Metrics */}
      <div className="grid grid-cols-2 gap-3">
        <button
          type="button"
          onClick={() => setPosterTab('jobs')}
          className="bg-card rounded-3xl p-4 border border-gray-100 shadow-soft text-center hover:border-primary transition-all"
        >
          <div className="w-10 h-10 rounded-2xl bg-emerald-100 text-emerald-800 flex items-center justify-center mx-auto mb-2">
            <Briefcase className="w-5 h-5" />
          </div>
          <span className="text-xs font-bold text-secondary block">લાઇવ જોબ્સ (Live Jobs)</span>
          <span className="font-heading text-3xl text-emerald-700 block mt-0.5">{liveJobsCount}</span>
          <span className="text-[11px] font-semibold text-primary underline">જોવા માટે ક્લિક કરો</span>
        </button>

        <div className="bg-card rounded-3xl p-4 border border-gray-100 shadow-soft text-center">
          <div className="w-10 h-10 rounded-2xl bg-amber-100 text-amber-900 flex items-center justify-center mx-auto mb-2">
            <Users className="w-5 h-5" />
          </div>
          <span className="text-xs font-bold text-secondary block">કુલ શ્રમિકો (Workers)</span>
          <span className="font-heading text-3xl text-primary block mt-0.5">{totalAssignedWorkers}</span>
          <span className="text-[11px] font-semibold text-gray-500">કુલ કામ: {jobs.length}</span>
        </div>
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
          onClick={() => setPosterTab('analytics')}
          className="text-xs font-bold text-primary bg-gray-100 hover:bg-gray-200 px-3 py-1.5 rounded-xl"
        >
          ડેશબોર્ડ જુઓ
        </button>
      </div>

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
