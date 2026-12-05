import React, { useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  Gift, Copy, Check, Share2, Upload, ShieldAlert, CheckCircle2,
  Clock, QrCode, Users, Briefcase, Sparkles, IndianRupee
} from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { compressImageFile } from '../../utils/imageCompress';

interface ReferralProfileSectionProps {
  ownerName: string;
  ownerPhone: string;
  ownerRole: 'worker' | 'job_poster';
}

export const ReferralProfileSection: React.FC<ReferralProfileSectionProps> = ({
  ownerName,
  ownerPhone,
  ownerRole
}) => {
  const {
    referralAccounts,
    generateMyReferralCode,
    uploadReferralUpiScanner,
    showToast
  } = useAppStore();

  const [copied, setCopied] = useState(false);
  const [showQr, setShowQr] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const cleanPhone = (ownerPhone || '').replace(/\D/g, '');
  const myAccount = referralAccounts.find(
    (r) => cleanPhone.length > 0 && r.ownerPhone.replace(/\D/g, '') === cleanPhone
  );

  const appDownloadUrl = typeof window !== 'undefined' && window.location.hostname !== 'localhost' && window.location.protocol !== 'file:'
    ? `${window.location.origin}${window.location.pathname}#download`
    : 'https://smithaker10.github.io/LEMON/#download';

  const handleGenerate = () => {
    const code = generateMyReferralCode(ownerName, ownerPhone, ownerRole);
    showToast(`✓ તમારો યુનિક રેફરલ કોડ તૈયાર છે: ${code}`, 'success');
  };

  const handleCopy = () => {
    if (!myAccount) return;
    navigator.clipboard?.writeText(myAccount.code);
    setCopied(true);
    showToast(`કોડ ${myAccount.code} કોપી થયો!`, 'success');
    setTimeout(() => setCopied(false), 2000);
  };

  const handleShare = async () => {
    if (!myAccount) return;
    const text = `Digital Labour Chowk એપ ડાઉનલોડ કરો: ${appDownloadUrl}\nજોડાતી વખતે મારો રેફરલ કોડ દાખલ કરો: ${myAccount.code}`;
    if (navigator.share) {
      try {
        await navigator.share({
          title: 'Digital Labour Chowk App - Join with my Referral Code',
          text,
          url: appDownloadUrl
        });
      } catch {
        navigator.clipboard?.writeText(text);
        showToast('શેર મેસેજ કોપી થયો!', 'success');
      }
    } else {
      navigator.clipboard?.writeText(text);
      showToast('શેર મેસેજ કોપી થયો!', 'success');
    }
  };

  const handleScannerUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !myAccount) return;

    try {
      const compressed = await compressImageFile(file, 480, 0.65);
      uploadReferralUpiScanner(myAccount.code, compressed);
      showToast('✓ UPI સ્કેનર સ્ક્રીનશોટ અપલોડ થયો! ચકાસણી પછી ૧ મહિનામાં ઉપાડ પ્રોસેસ થશે.', 'success');
    } catch {
      showToast('સ્ક્રીનશોટ અપલોડ કરવામાં ભૂલ થઈ', 'error');
    }
  };

  return (
    <div className="bg-card rounded-4xl p-5 border border-gray-200 shadow-soft space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="w-10 h-10 rounded-2xl bg-amber-100 text-amber-800 flex items-center justify-center">
            <Gift className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-heading text-base font-extrabold text-primary">
              રેફર અને કમાઓ (Refer & Earn)
            </h3>
            <p className="text-[11px] font-semibold text-secondary">
              મજૂર દીઠ ₹૨૦ • કોન્ટ્રાક્ટર દીઠ ₹૧૦૦
            </p>
          </div>
        </div>

        {myAccount && (
          <span
            className={`px-2.5 py-1 rounded-full text-[10px] font-black uppercase ${
              myAccount.payoutStatus === 'paid'
                ? 'bg-emerald-100 text-emerald-800'
                : myAccount.payoutStatus === 'verified'
                ? 'bg-green-100 text-green-800'
                : myAccount.payoutStatus === 'pending_verification'
                ? 'bg-blue-100 text-blue-800'
                : 'bg-amber-100 text-amber-900'
            }`}
          >
            {myAccount.payoutStatus === 'paid'
              ? '✓ Paid'
              : myAccount.payoutStatus === 'verified'
              ? '✓ Verified'
              : myAccount.payoutStatus === 'pending_verification'
              ? 'Pending Verification'
              : 'Unverified'}
          </span>
        )}
      </div>

      {!myAccount ? (
        <div className="bg-amber-50/70 rounded-3xl p-4 border border-amber-200 text-center space-y-3">
          <p className="text-xs font-semibold text-gray-700 leading-relaxed">
            તમારો યુનિક રેફરલ કોડ બનાવો અને લોકોને Digital Labour Chowk એપમાં જોડો.
            <br />
            <strong className="text-primary">મજૂર જોડાય તો ₹૨૦</strong> અને{' '}
            <strong className="text-primary">કોન્ટ્રાક્ટર જોડાય તો ₹૧૦૦</strong> મેળવો!
          </p>
          <button
            type="button"
            onClick={handleGenerate}
            className="w-full py-3 px-4 rounded-2xl bg-primary hover:bg-primary/90 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-sm active:scale-95 transition-all"
          >
            <Sparkles className="w-4 h-4 text-accent" />
            <span>મારો યુનિક રેફરલ કોડ બનાવો (Generate Code)</span>
          </button>
        </div>
      ) : (
        <>
          {/* Referral Code Box */}
          <div className="bg-gray-900 text-white rounded-3xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-gray-400 block">
                  તમારો યુનિક રેફરલ કોડ (Your Referral Code)
                </span>
                <span className="font-heading text-2xl font-black tracking-widest text-accent">
                  {myAccount.code}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleCopy}
                  className="p-2.5 rounded-xl bg-gray-800 hover:bg-gray-700 text-white transition-colors"
                  title="Copy code"
                >
                  {copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
                </button>
                <button
                  type="button"
                  onClick={handleShare}
                  className="p-2.5 rounded-xl bg-accent hover:bg-accent-dark text-primary font-bold transition-colors"
                  title="Share code"
                >
                  <Share2 className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setShowQr(!showQr)}
                  className="p-2.5 rounded-xl bg-gray-800 hover:bg-gray-700 text-white transition-colors"
                  title="Show App QR"
                >
                  <QrCode className="w-4 h-4" />
                </button>
              </div>
            </div>

            {showQr && (
              <div className="bg-white text-primary rounded-2xl p-3 text-center space-y-2">
                <div className="inline-block p-2 bg-gray-50 rounded-xl border border-gray-200">
                  <QRCodeSVG value={appDownloadUrl} size={130} level="M" />
                </div>
                <p className="text-[11px] font-bold text-gray-600">
                  સ્કેન કરી એપ ડાઉનલોડ કરો અને કોડ <span className="text-primary font-black">{myAccount.code}</span> નાખો
                </p>
              </div>
            )}
          </div>

          {/* Earnings Stats */}
          <div className="grid grid-cols-3 gap-2">
            <div className="bg-emerald-50 rounded-2xl p-3 border border-emerald-200 text-center">
              <div className="flex items-center justify-center gap-1 text-emerald-700 text-[11px] font-bold">
                <Users className="w-3.5 h-3.5" />
                <span>મજૂર (₹20)</span>
              </div>
              <span className="font-heading text-xl font-black text-emerald-800 block mt-0.5">
                {myAccount.workersReferred}
              </span>
            </div>

            <div className="bg-blue-50 rounded-2xl p-3 border border-blue-200 text-center">
              <div className="flex items-center justify-center gap-1 text-blue-700 text-[11px] font-bold">
                <Briefcase className="w-3.5 h-3.5" />
                <span>કોન્ટ્રાક્ટર (₹100)</span>
              </div>
              <span className="font-heading text-xl font-black text-blue-800 block mt-0.5">
                {myAccount.contractorsReferred}
              </span>
            </div>

            <div className="bg-amber-50 rounded-2xl p-3 border border-amber-300 text-center">
              <div className="flex items-center justify-center gap-1 text-amber-900 text-[11px] font-bold">
                <IndianRupee className="w-3.5 h-3.5" />
                <span>કુલ કમાણી</span>
              </div>
              <span className="font-heading text-xl font-black text-primary block mt-0.5">
                ₹{myAccount.totalEarned}
              </span>
            </div>
          </div>

          {/* Enrolled Members List */}
          {myAccount.enrollments && myAccount.enrollments.length > 0 && (
            <div className="bg-gray-50 rounded-2xl p-3 border border-gray-200 space-y-2">
              <p className="text-[11px] font-black uppercase text-secondary tracking-wider">
                તમારા કોડથી જોડાયેલા લોકો ({myAccount.enrollments.length})
              </p>
              <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                {myAccount.enrollments.map((enr) => (
                  <div
                    key={enr.id}
                    className="flex items-center justify-between bg-white px-3 py-2 rounded-xl border border-gray-100 text-xs"
                  >
                    <div>
                      <p className="font-bold text-primary">{enr.name}</p>
                      <p className="text-[10px] text-secondary">
                        +91 {enr.phone} • {enr.role === 'worker' ? 'શ્રમિક' : 'કોન્ટ્રાક્ટર'}
                      </p>
                    </div>
                    <span className="font-black text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-lg border border-emerald-200">
                      +₹{enr.rewardAmount}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Payout Verification & UPI Scanner Upload */}
          <div
            className={`rounded-3xl p-4 border space-y-3 ${
              myAccount.payoutStatus === 'verified' || myAccount.payoutStatus === 'paid'
                ? 'bg-emerald-50/70 border-emerald-200'
                : 'bg-amber-50/80 border-amber-300'
            }`}
          >
            <div className="flex items-start gap-2.5">
              {myAccount.payoutStatus === 'verified' || myAccount.payoutStatus === 'paid' ? (
                <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
              ) : myAccount.payoutStatus === 'pending_verification' ? (
                <Clock className="w-5 h-5 text-blue-600 shrink-0 mt-0.5" />
              ) : (
                <ShieldAlert className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
              )}
              <div className="text-xs space-y-1">
                <p className="font-extrabold text-primary">
                  {myAccount.payoutStatus === 'paid'
                    ? '✓ તમારી રકમ ચૂકવાઈ ગઈ છે (Payout Processed)'
                    : myAccount.payoutStatus === 'verified'
                    ? '✓ UPI સ્કેનર ચકાસાયેલ છે (Verified for Withdrawal)'
                    : myAccount.payoutStatus === 'pending_verification'
                    ? 'ચકાસણી બાકી છે (Pending Admin Verification)'
                    : 'ચુકવણી ચકાસાયેલ નથી (Not Verified for Withdrawal)'}
                </p>
                <p className="text-gray-700 font-medium leading-relaxed">
                  {myAccount.payoutStatus === 'verified'
                    ? 'તમારો ઉપાડ ૧ મહિનાની અંદર (within a month) તમારા UPI ખાતામાં પ્રોસેસ કરવામાં આવશે.'
                    : 'પૈસા ઉપાડવા (Withdrawal) માટે જ્યાં પૈસા જોઈએ છે તે તમારા UPI સ્કેનર (QR Code) નો સ્ક્રીનશોટ અપલોડ કરો. ચકાસણી પછી ૧ મહિનાની અંદર ઉપાડ પ્રોસેસ થશે.'}
                </p>
              </div>
            </div>

            {myAccount.upiScannerUrl && (
              <div className="flex items-center gap-3 bg-white p-2.5 rounded-2xl border border-gray-200">
                <img
                  src={myAccount.upiScannerUrl}
                  alt="UPI Scanner QR"
                  className="w-16 h-16 object-cover rounded-xl border border-gray-200"
                />
                <div className="text-[11px] text-gray-600 font-semibold flex-1">
                  <span className="text-primary font-bold block">UPI સ્કેનર અપલોડ કરેલ છે</span>
                  <span>એડમિન ચકાસણી પછી ૧ મહિનામાં પેમેન્ટ થશે</span>
                </div>
              </div>
            )}

            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleScannerUpload}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="w-full py-2.5 px-4 rounded-2xl bg-white hover:bg-gray-50 border border-gray-300 text-primary font-bold text-xs flex items-center justify-center gap-2 transition-colors shadow-2xs"
            >
              <Upload className="w-4 h-4 text-primary" />
              <span>
                {myAccount.upiScannerUrl
                  ? 'નવો UPI સ્કેનર સ્ક્રીનશોટ અપલોડ કરો'
                  : 'UPI સ્કેનર સ્ક્રીનશોટ અપલોડ કરો (Upload UPI QR)'}
              </span>
            </button>
          </div>
        </>
      )}
    </div>
  );
};
