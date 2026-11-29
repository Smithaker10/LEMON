import React, { useState, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { motion, AnimatePresence } from 'framer-motion';
import { 
  User, Users, Home, Heart, ArrowRight, ArrowLeft, 
  CheckCircle2, Plus, Link, Trash2, Share2, Copy, 
  Upload, QrCode, ShieldAlert, Check, Sparkles, ExternalLink
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { useAppStore } from '../store/useAppStore';
import { Button } from '../components/ui/Button';
import { WorkUnitType, SkillCategory, GroupMember, WorkerProfile } from '../types';
import { SKILLS_CATALOG } from '../data/skillsCatalog';

const ACCOUNT_TYPES: { id: WorkUnitType; icon: any; labelKey: string; color: string }[] = [
  { id: 'individual', icon: User, labelKey: 'onboarding.type_individual', color: 'bg-blue-50 text-blue-600 border-blue-200' },
  { id: 'group', icon: Users, labelKey: 'onboarding.type_group', color: 'bg-orange-50 text-orange-600 border-orange-200' },
  { id: 'family', icon: Home, labelKey: 'onboarding.type_family', color: 'bg-purple-50 text-purple-600 border-purple-200' },
  { id: 'friends', icon: Heart, labelKey: 'onboarding.type_friends', color: 'bg-pink-50 text-pink-600 border-pink-200' }
];

export const OnboardingScreen: React.FC = () => {
  const { t } = useTranslation();
  const { profile, setWorkUnitType, updateProfile, completeOnboarding, showToast } = useAppStore();
  const [step, setStep] = useState(1);
  const [unitType, setUnitType] = useState<WorkUnitType>('individual');
  const [skills, setSkills] = useState<string[]>(profile.skills || []);
  const [members, setMembers] = useState<GroupMember[]>([]);

  // Verification & Activation state
  const [activationMethod, setActivationMethod] = useState<'referral' | 'paid_50'>('referral');
  const [referralCount, setReferralCount] = useState<number>(0);
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedUpi, setCopiedUpi] = useState(false);
  const [paymentScreenshot, setPaymentScreenshot] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const totalSteps = unitType === 'individual' ? 3 : 4;
  const isActivationStep = step === totalSteps;

  const handleNext = () => setStep((s) => s + 1);
  const handleBack = () => setStep((s) => s - 1);

  const toggleSkill = (skillId: string) => {
    setSkills(prev => prev.includes(skillId) ? prev.filter(id => id !== skillId) : [...prev, skillId]);
  };

  const addMember = () => {
    const newMember: GroupMember = {
      id: `member-${Date.now()}`,
      name: `Member ${members.length + 1}`,
      role: 'Helper',
      wage: 500
    };
    setMembers([...members, newMember]);
  };

  const updateMember = (id: string, updates: Partial<GroupMember>) => {
    setMembers(members.map(m => m.id === id ? { ...m, ...updates } : m));
  };

  const removeMember = (id: string) => {
    setMembers(members.filter(m => m.id !== id));
  };

  const referralLink = `https://lemonapp.in/join?ref=${profile.phone || 'LEMON' + (profile.id.slice(-4) || '2026')}`;
  const upiId = 'koshtiyatharth7777-1@okicici';
  const upiPayload = `upi://pay?pa=${upiId}&pn=Yatharth%20Koshti&am=50&cu=INR&tn=LEMON%20Worker%20Registration%20Fee`;

  const handleCopyLink = () => {
    navigator.clipboard?.writeText(referralLink);
    setCopiedLink(true);
    showToast('રેફરલ લિંક કોપી થઈ ગઈ!', 'info');
    setTimeout(() => setCopiedLink(false), 2000);
  };

  const handleShareWhatsApp = () => {
    const text = encodeURIComponent(`નમસ્તે! LEMON એપ પર દરરોજ રોકડ કામ અને મજૂરી મેળવો. આજે જ જોડાવો:\n${referralLink}`);
    window.open(`https://api.whatsapp.com/send?text=${text}`, '_blank');
    // Simulate referral progress for testing
    setReferralCount(prev => Math.min(4, prev + 1));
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
    setWorkUnitType(unitType);

    const completedProfile: WorkerProfile = {
      ...profile,
      name: profile.name || 'નવો શ્રમિક (Worker)',
      skills,
      members,
      workUnitType: unitType,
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
      <div className="w-full max-w-md bg-white rounded-3xl shadow-xl overflow-hidden min-h-[640px] flex flex-col">
        {/* Header Progress */}
        <div className="p-6 bg-primary text-white">
          <div className="flex gap-2 mb-4">
            {Array.from({ length: totalSteps }, (_, i) => i + 1).map((i) => (
              <div 
                key={i} 
                className={`h-2 flex-1 rounded-full transition-all duration-300 ${
                  step >= i ? 'bg-accent' : 'bg-white/20'
                }`} 
              />
            ))}
          </div>
          <h1 className="text-2xl font-bold font-heading">
            {step === 1 && 'તમે કેવી રીતે કામ કરશો? (Work Mode)'}
            {step === 2 && 'તમારી કુશળતા પસંદ કરો (Skills)'}
            {step === 3 && unitType !== 'individual' && 'તમારી ટીમ જોડો (Add Team)'}
            {isActivationStep && 'પ્રોફાઇલ સક્રિય કરો (Activate Profile)'}
          </h1>
          <p className="text-xs text-gray-300 mt-1">
            {step === 1 && 'Choose how you want to join Lemon as a worker'}
            {step === 2 && 'Select all work categories you can do'}
            {step === 3 && unitType !== 'individual' && 'Add members to your group'}
            {isActivationStep && 'Refer 4 friends OR Pay ₹50 to get approved'}
          </p>
        </div>

        {/* Step Body */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6">
          <AnimatePresence mode="wait">
            
            {/* Step 1: Work Type */}
            {step === 1 && (
              <motion.div
                key="step1"
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -20 }}
                className="space-y-4"
              >
                <p className="text-gray-600 mb-4 font-medium text-sm">
                  લેમન પ્લેટફોર્મ પર કામ કરવા માટે તમારો પ્રકાર પસંદ કરો:
                </p>
                <div className="grid grid-cols-2 gap-3.5">
                  {ACCOUNT_TYPES.map((type) => {
                    const isSelected = unitType === type.id;
                    const Icon = type.icon;
                    return (
                      <button
                        key={type.id}
                        type="button"
                        onClick={() => setUnitType(type.id)}
                        className={`p-5 rounded-3xl border-2 flex flex-col items-center gap-2.5 transition-all ${
                          isSelected ? type.color + ' border-current scale-105 shadow-md ring-2 ring-accent/30' : 'bg-white border-gray-100 text-gray-500 hover:border-gray-200'
                        }`}
                      >
                        <Icon className={`w-9 h-9 ${isSelected ? '' : 'text-gray-400'}`} />
                        <span className="font-bold text-sm">{type.id.charAt(0).toUpperCase() + type.id.slice(1)}</span>
                      </button>
                    );
                  })}
                </div>
              </motion.div>
            )}

            {/* Step 2: Skills Selection */}
            {step === 2 && (
              <motion.div
                key="step2"
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -20 }}
                className="space-y-5"
              >
                <p className="text-gray-600 font-medium text-sm">
                  તમે જે કામ કરી શકો છો તે તમામ કુશળતાઓ પસંદ કરો:
                </p>
                <div className="flex flex-wrap gap-2">
                  {SKILLS_CATALOG.map((skill) => {
                    const isSelected = skills.includes(skill.id);
                    return (
                      <button
                        key={skill.id}
                        type="button"
                        onClick={() => toggleSkill(skill.id)}
                        className={`px-3.5 py-2.5 rounded-full border-2 text-xs font-bold flex items-center gap-2 transition-all ${
                          isSelected 
                            ? 'bg-accent border-accent text-primary shadow-xs scale-105' 
                            : 'bg-white border-gray-200 text-gray-600 hover:border-gray-300'
                        }`}
                      >
                        <span>{skill.icon}</span>
                        <span>{skill.id.split('_').join(' ').toUpperCase()}</span>
                      </button>
                    );
                  })}
                </div>
              </motion.div>
            )}

            {/* Step 3 (Group only): Members */}
            {step === 3 && unitType !== 'individual' && (
              <motion.div
                key="step3-group"
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -20 }}
                className="space-y-5"
              >
                <div className="flex justify-between items-center">
                  <p className="text-gray-600 font-medium text-sm">
                    તમારા {unitType} માં સભ્યો ઉમેરો:
                  </p>
                  <Button variant="secondary" size="md" onClick={addMember} leftIcon={<Plus className="w-4 h-4"/>}>
                    સભ્ય ઉમેરો
                  </Button>
                </div>

                <div className="space-y-3">
                  {members.length === 0 ? (
                    <div className="text-center py-8 text-gray-400 bg-gray-50 rounded-2xl border border-dashed border-gray-200">
                      સભ્ય ઉમેરવા માટે ઉપરનું 'સભ્ય ઉમેરો' બટન દબાવો
                    </div>
                  ) : (
                    members.map(member => (
                      <div key={member.id} className="bg-gray-50 p-4 rounded-2xl border border-gray-100 flex gap-3 relative">
                        <button 
                          onClick={() => removeMember(member.id)} 
                          className="absolute top-3 right-3 text-red-400 hover:text-red-500"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                        <div className="w-10 h-10 bg-primary text-accent rounded-full flex items-center justify-center font-bold">
                          {member.name.charAt(0)}
                        </div>
                        <div className="flex-1 space-y-2">
                          <input 
                            type="text" 
                            value={member.name}
                            onChange={(e) => updateMember(member.id, { name: e.target.value })}
                            className="bg-transparent font-bold text-primary w-full outline-none text-sm"
                            placeholder="સભ્યનું નામ"
                          />
                          <div className="flex gap-2">
                            <select 
                              value={member.role}
                              onChange={(e) => updateMember(member.id, { role: e.target.value })}
                              className="bg-white border border-gray-200 rounded-lg px-2 py-1 text-xs font-semibold"
                            >
                              <option>Mistri</option>
                              <option>Karigar</option>
                              <option>Helper</option>
                            </select>
                            <div className="bg-white border border-gray-200 rounded-lg px-2 py-1 text-xs font-semibold flex items-center gap-1">
                              ₹<input 
                                type="number" 
                                value={member.wage}
                                onChange={(e) => updateMember(member.id, { wage: parseInt(e.target.value) || 0 })}
                                className="w-12 outline-none font-bold"
                              />/day
                            </div>
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </motion.div>
            )}

            {/* Final Step: Verification & Activation (Referral vs ₹50 Platform Fee) */}
            {isActivationStep && (
              <motion.div
                key="step-activation"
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

                {/* Option 1: Referral */}
                {activationMethod === 'referral' && (
                  <div className="space-y-4 bg-gray-50 p-4 rounded-3xl border border-gray-200/80">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-gray-700">રેફરલ પ્રગતિ (Referral Goal):</span>
                      <span className="text-xs font-black text-primary px-2.5 py-0.5 rounded-full bg-accent">
                        {referralCount} / ૪ મિત્રો
                      </span>
                    </div>

                    {/* Progress Bar */}
                    <div className="h-3 w-full bg-gray-200 rounded-full overflow-hidden">
                      <div 
                        className="h-full bg-emerald-500 transition-all duration-300"
                        style={{ width: `${(referralCount / 4) * 100}%` }}
                      />
                    </div>

                    <div className="space-y-2">
                      <label className="text-[11px] font-bold text-gray-600 block">
                        તમારી અંગત રેફરલ લિંક:
                      </label>
                      <div className="flex items-center gap-2 bg-white p-2.5 rounded-2xl border border-gray-200">
                        <input 
                          type="text" 
                          readOnly 
                          value={referralLink} 
                          className="text-xs font-semibold text-gray-700 bg-transparent flex-1 outline-none truncate"
                        />
                        <button
                          type="button"
                          onClick={handleCopyLink}
                          className="px-2.5 py-1 rounded-xl bg-gray-100 hover:bg-gray-200 text-xs font-bold text-primary flex items-center gap-1"
                        >
                          {copiedLink ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                          <span>{copiedLink ? 'Copied' : 'Copy'}</span>
                        </button>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={handleShareWhatsApp}
                        className="flex-1 py-2.5 px-3 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center justify-center gap-2 shadow-xs"
                      >
                        <Share2 className="w-4 h-4" />
                        <span>WhatsApp પર શેર કરો</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setReferralCount(prev => Math.min(4, prev + 1))}
                        className="px-3 py-2.5 rounded-2xl bg-gray-200 hover:bg-gray-300 text-gray-800 font-bold text-xs"
                        title="Simulate Referral"
                      >
                        +1 ટેસ્ટ
                      </button>
                    </div>

                    <p className="text-[11px] text-gray-500 italic text-center">
                      * રેફરલ પૂર્ણ થયા વગર પણ એડમિન સીધા તમારી પ્રોફાઇલ મંજૂર કરી શકે છે.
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

                    {/* QR Code Container */}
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

                    {/* Screenshot Upload Input */}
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
            <Button variant="secondary" size="md" onClick={handleBack} className="px-4">
              <ArrowLeft className="w-5 h-5" />
            </Button>
          )}
          <Button 
            variant="primary" 
            size="lg"
            className="flex-1" 
            onClick={isActivationStep ? finishOnboarding : handleNext}
            rightIcon={!isActivationStep ? <ArrowRight className="w-5 h-5"/> : <CheckCircle2 className="w-5 h-5"/>}
            disabled={step === 2 && skills.length === 0}
          >
            {isActivationStep ? 'પ્રોફાઇલ ચકાસણી માટે મોકલો' : 'આગળ વધો (Continue)'}
          </Button>
        </div>
      </div>
    </div>
  );
};
