import React, { useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { 
  Download, QrCode, ShieldCheck, Sparkles, Smartphone, 
  Share2, ArrowLeft, CheckCircle2, AlertCircle, Copy, Check 
} from 'lucide-react';
import { Button } from '../components/ui/Button';
import { CURRENT_APP_VERSION } from '../services/appUpdateService';

interface DownloadLandingPageProps {
  onBackToApp?: () => void;
}

export const DownloadLandingPage: React.FC<DownloadLandingPageProps> = ({ onBackToApp }) => {
  const [copied, setCopied] = useState(false);
  const currentBaseDir = typeof window !== 'undefined'
    ? new URL('.', window.location.href.split('#')[0].split('?')[0]).href
    : 'https://smithaker10.github.io/LEMON/';
  const currentUrl = typeof window !== 'undefined' && window.location.hostname !== 'localhost' && window.location.protocol !== 'file:'
    ? currentBaseDir
    : 'https://smithaker10.github.io/LEMON/';
  const downloadApkUrl = typeof window !== 'undefined' && window.location.hostname.endsWith('github.io')
    ? new URL('Digital-Labour-Naka.apk', currentBaseDir).href
    : 'https://smithaker10.github.io/LEMON/Digital-Labour-Naka.apk';

  const handleCopyLink = () => {
    navigator.clipboard?.writeText(currentUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleShare = async () => {
    if (navigator.share) {
      try {
        await navigator.share({
          title: 'Digital Labour Naka App - Download Android App',
          text: 'Digital Labour Naka એપ ડાઉનલોડ કરો - ડિજિટલ લેબર નાકા અને કોન્ટ્રાક્ટર નેટવર્ક:\n',
          url: currentUrl
        });
      } catch (e) {
        handleCopyLink();
      }
    } else {
      handleCopyLink();
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-b from-gray-900 via-gray-900 to-black text-white p-4 sm:p-6 pb-24 font-body">
      <div className="max-w-2xl mx-auto space-y-6">
        
        {/* Top Header */}
        <header className="flex items-center justify-between pt-2">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl overflow-hidden shadow-lg shrink-0">
              <img src="./logo.jpg" alt="Digital Labour Naka Logo" className="w-full h-full object-cover" />
            </div>
            <div>
              <h1 className="font-heading text-xl font-black tracking-tight text-white flex items-center gap-2">
                <span>Digital Labour Naka</span>
                <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-full bg-accent text-primary">
                  v{CURRENT_APP_VERSION}
                </span>
              </h1>
              <p className="text-xs text-gray-400 font-medium">Digital Labour Naka & Contractor App</p>
            </div>
          </div>

          {onBackToApp && (
            <button
              onClick={onBackToApp}
              className="px-4 py-2 rounded-xl bg-white text-primary hover:bg-gray-100 text-xs font-extrabold transition-colors flex items-center gap-1.5 shadow-sm"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>વેબ એપ / એડમિન લોગિન (Web App)</span>
            </button>
          )}
        </header>

        {/* Hero Banner */}
        <div className="bg-gradient-to-br from-gray-800 to-gray-850 p-6 rounded-4xl border border-gray-700/60 shadow-xl space-y-4 text-center sm:text-left">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-accent/20 border border-accent/40 text-accent text-xs font-bold">
            <Sparkles className="w-3.5 h-3.5" />
            <span>ગુજરાતનું પ્રથમ ડિજિટલ મજૂર નાકું</span>
          </div>

          <h2 className="font-heading text-2xl sm:text-3xl font-extrabold text-white leading-tight">
            કામ આપો, કામ મેળવો અને સાઇટ પર હાજરી પૂરો.
          </h2>
          <p className="text-sm text-gray-300 font-medium leading-relaxed">
            કોન્ટ્રાક્ટર્સ અને શ્રમિકો માટે સીધું પ્લેટફોર્મ. કોઈ દલાલી નહીં, માત્ર ₹૨૦ માં જોબ પોસ્ટિંગ અને QR કોડ આધારિત સાઇટ હાજરી.
          </p>

          {/* Download Buttons */}
          <div className="pt-2 flex flex-col sm:flex-row gap-3">
            <a
              href={downloadApkUrl}
              download="Digital-Labour-Naka.apk"
              className="flex-1 py-4 px-6 rounded-2xl bg-accent hover:bg-accent-dark text-primary font-heading font-black text-base flex items-center justify-center gap-2.5 shadow-xl active:scale-95 transition-all text-center"
            >
              <Download className="w-5 h-5" />
              <span>Download Android APK (v{CURRENT_APP_VERSION})</span>
            </a>

            <button
              onClick={handleShare}
              className="py-4 px-5 rounded-2xl bg-gray-700 hover:bg-gray-600 text-white font-bold text-sm flex items-center justify-center gap-2 transition-all"
            >
              <Share2 className="w-4 h-4" />
              <span>શેર કરો</span>
            </button>
          </div>

          {onBackToApp && (
            <button
              onClick={onBackToApp}
              className="w-full py-3.5 px-5 rounded-2xl bg-white/10 hover:bg-white/20 border border-white/20 text-white font-bold text-sm flex items-center justify-center gap-2 transition-all"
            >
              <span>💻 લેપટોપ / વેબ પર એપ & એડમિન ખોલો (Open Web App / Admin Login)</span>
            </button>
          )}

          <div className="flex items-center justify-center sm:justify-start gap-4 text-[11px] text-gray-400 font-semibold pt-1">
            <span>📦 સાઇઝ: ~9.0 MB</span>
            <span>•</span>
            <span>📱 Android 7.0+</span>
            <span>•</span>
            <span className="text-emerald-400">✓ 100% સુરક્ષિત (Safe APK)</span>
          </div>
        </div>

        {/* QR Code Section for Scanning */}
        <div className="bg-white text-primary rounded-4xl p-6 shadow-2xl border border-gray-200 text-center space-y-4">
          <div className="inline-block p-2 rounded-2xl bg-accent/30 text-primary">
            <QrCode className="w-6 h-6" />
          </div>

          <div className="space-y-1">
            <h3 className="font-heading text-xl font-extrabold text-primary">
              ફોનથી સ્કેન કરી એપ ડાઉનલોડ કરો
            </h3>
            <p className="text-xs text-gray-500 max-w-md mx-auto font-medium">
              આ QR કોડ કોઈપણ વ્યક્તિના કેમેરા અથવા Google Lens થી સ્કેન કરાવો જેથી તે સીધો એપ ડાઉનલોડ પેજ પર પહોંચી જશે!
            </p>
          </div>

          {/* QR Code Display */}
          <div className="inline-block p-4 bg-gray-50 rounded-3xl border-2 border-dashed border-gray-300 shadow-inner">
            <QRCodeSVG
              value={currentUrl}
              size={180}
              level="H"
              includeMargin={false}
              className="rounded-xl"
            />
          </div>

          <div className="flex items-center justify-center gap-2">
            <button
              onClick={handleCopyLink}
              className="px-4 py-2 rounded-xl bg-gray-100 hover:bg-gray-200 text-xs font-bold text-gray-700 flex items-center gap-1.5 transition-colors"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'લિંક કોપી થઈ ગઈ!' : 'વેબસાઇટ લિંક કોપી કરો'}</span>
            </button>
          </div>
        </div>

        {/* Google Play Store Coming Soon Badge */}
        <div className="bg-gray-800/80 rounded-3xl p-5 border border-gray-700 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gray-700 flex items-center justify-center text-xl shrink-0">
              ▶️
            </div>
            <div>
              <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-400">
                Coming Soon
              </span>
              <h4 className="font-heading text-sm font-bold text-white mt-0.5">
                Google Play Store પર ટૂંક સમયમાં
              </h4>
              <p className="text-xs text-gray-400">હાલમાં સીધું ઉપર આપેલ APK બટનથી ઇન્સ્ટોલ કરો.</p>
            </div>
          </div>
        </div>

        {/* Installation Guide */}
        <div className="bg-gray-800/50 rounded-3xl p-5 border border-gray-700/60 space-y-3">
          <h4 className="text-xs font-bold uppercase tracking-wider text-accent flex items-center gap-1.5">
            <Smartphone className="w-4 h-4" />
            <span>APK કેવી રીતે ઇન્સ્ટોલ કરવું? (Installation Steps)</span>
          </h4>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs text-gray-300">
            <div className="bg-gray-900/60 p-3 rounded-2xl border border-gray-800 space-y-1">
              <span className="w-5 h-5 rounded-full bg-accent text-primary font-black flex items-center justify-center text-[10px]">1</span>
              <p className="font-bold text-white">APK ડાઉનલોડ કરો</p>
              <p className="text-[11px] text-gray-400">ઉપરના પીળા બટન પર ક્લિક કરી ફાઇલ સેવ કરો.</p>
            </div>

            <div className="bg-gray-900/60 p-3 rounded-2xl border border-gray-800 space-y-1">
              <span className="w-5 h-5 rounded-full bg-accent text-primary font-black flex items-center justify-center text-[10px]">2</span>
              <p className="font-bold text-white">પરવાનગી આપો</p>
              <p className="text-[11px] text-gray-400">જો બ્રાઉઝર પૂછે તો "Install from this source" પરવાનગી ચાલુ કરો.</p>
            </div>

            <div className="bg-gray-900/60 p-3 rounded-2xl border border-gray-800 space-y-1">
              <span className="w-5 h-5 rounded-full bg-accent text-primary font-black flex items-center justify-center text-[10px]">3</span>
              <p className="font-bold text-white">ઇન્સ્ટોલ કરો</p>
              <p className="text-[11px] text-gray-400">"Install" દબાવો અને એપ તરત જ શરૂ થઈ જશે!</p>
            </div>
          </div>
        </div>

      </div>
    </div>
  );
};
